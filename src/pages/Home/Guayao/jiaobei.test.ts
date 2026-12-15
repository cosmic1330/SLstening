import { expect, it } from "vitest";
import { FutureIds, type TickDealsType } from "../../../types";
import { readJiaobei } from "./jiaobei";
import type { TxDailyBar } from "./txDaily";

const timestamp = (time: string, date = "2026-12-11") => Date.parse(`${date}T${time}:00+08:00`);
const makeTick = (ts: number, price: number, samples: [number, number][]): TickDealsType => ({
  id: FutureIds.WTX, ts: ts / 1000, price, previousClose: 450,
  avgPrices: samples.map(([, close]) => close), changePercent: 0,
  timestamps: samples.map(([time]) => time / 1000), closes: samples.map(([, close]) => close),
});
const daily: TxDailyBar[] = [
  { t: 20261209, contract: "202612", o: 450, h: 510, l: 450, c: 480, adjustment: 0 },
  { t: 20261210, contract: "202701", o: 490, h: 510, l: 480, c: 490, adjustment: -20 },
];

it("uses the adjusted daily change and the first 15 minutes to give an early bullish reading", () => {
  const now = timestamp("09:00");
  const tick = makeTick(now, 505, [[timestamp("08:45"), 500], [now, 505]]);
  expect(readJiaobei(tick, daily, now)).toMatchObject({
    status: "ready", direction: "up", changes: { m15: 5, m60: undefined, day: 10 }, price: 505, at: now, until: timestamp("10:00"),
  });
});

it("waits when the 60-minute change disagrees with the other two windows", () => {
  const now = timestamp("10:00");
  const tick = makeTick(now, 505, [[timestamp("09:00"), 520], [timestamp("09:45"), 500]]);
  expect(readJiaobei(tick, daily, now)).toMatchObject({ status: "ready", direction: "wait", changes: { m15: 5, m60: -15, day: 10 } });
});

it("uses two falling intraday windows when daily history is unavailable", () => {
  const now = timestamp("10:00");
  const tick = makeTick(now, 490, [[timestamp("09:00"), 520], [timestamp("09:45"), 500]]);
  expect(readJiaobei(tick, [], now)).toMatchObject({ status: "ready", direction: "down", changes: { m15: -10, m60: -30, day: undefined } });
});

it("captures the prior hour's same-session range without including the quote being assessed", () => {
  const now = timestamp("09:15");
  const tick = makeTick(now, 525, [
    [timestamp("05:00"), 470], [timestamp("08:46"), 510], [timestamp("09:00"), 500], [now, 525],
  ]);
  expect(readJiaobei(tick, daily, now)).toMatchObject({
    status: "ready", session: "day", quotedAt: now, range: { low: 500, high: 510 },
  });
  expect(readJiaobei(makeTick(now, 525, [[now, 525]]), daily, now))
    .toMatchObject({ status: "ready", range: undefined });
});

it("ignores opening windows whose comparison price is from a different session or a gap", () => {
  const now = timestamp("15:11");
  const early = makeTick(now, 505, [[timestamp("13:45"), 490], [timestamp("15:01"), 500]]);
  expect(readJiaobei(early, daily, now)).toMatchObject({ status: "ready", direction: "wait", changes: { m15: undefined, m60: undefined, day: 10 } });
  const later = timestamp("15:21");
  const gap = makeTick(later, 505, [[timestamp("15:01"), 500]]);
  expect(readJiaobei(gap, daily, later)).toMatchObject({ status: "ready", direction: "wait", changes: { m15: undefined } });
});

it("permits a provisional quote label and reads Friday night prices after midnight", () => {
  const now = timestamp("00:10", "2026-12-12") + 35_000;
  const tick = makeTick(timestamp("00:11", "2026-12-12"), 510,
    [[timestamp("23:11"), 500], [timestamp("23:56"), 505]]);
  expect(readJiaobei(tick, daily, now)).toMatchObject({ status: "ready", direction: "up", changes: { m15: 5, m60: 10, day: 10 } });
});

it("uses the last quote as a replay after it ages out or its session ends", () => {
  const now = timestamp("13:20");
  const tick = makeTick(now, 505, []);
  expect(readJiaobei(tick, daily, now)).toMatchObject({ status: "ready", mode: "live", until: timestamp("13:45") });
  for (const time of ["13:23", "13:45", "15:00"]) {
    const result = readJiaobei(tick, daily, timestamp(time));
    expect(result).toMatchObject({ status: "ready", mode: "replay", quotedAt: now, session: "day", price: 505 });
    expect(result).not.toHaveProperty("until");
  }
});

it("uses completed closes as of the last quote when replaying on a weekend", () => {
  const now = timestamp("12:00", "2026-12-12");
  const quoteAt = timestamp("13:45");
  const tick = makeTick(quoteAt, 505, [[timestamp("12:45"), 490], [timestamp("13:30"), 500]]);
  const closes = [...daily, { ...daily[1], t: 20261211, c: 500 }, { ...daily[1], t: 20261214, c: 450 }];
  expect(readJiaobei(tick, closes, now)).toMatchObject({
    status: "ready", mode: "replay", session: "day", price: 505, direction: "up", quotedAt: quoteAt,
    changes: { m15: 5, m60: 15, day: 10 },
  });
  expect(readJiaobei(undefined, daily, now)).toEqual({ status: "waiting" });
  expect(readJiaobei(makeTick(timestamp("13:45", "2026-12-14"), 505, []), daily, now)).toEqual({ status: "waiting" });
});

it("ends the day session early when the latest official contract expires", () => {
  const at = (time: string) => timestamp(time, "2026-12-16");
  const prior = [{ ...daily[0], t: 20261215 }];
  const tick = makeTick(at("13:25"), 505, []);
  expect(readJiaobei(tick, prior, at("13:25"))).toMatchObject({ status: "ready", until: at("13:30") });
  const afterExpiry = makeTick(at("13:31"), 505, []);
  expect(readJiaobei(afterExpiry, prior, at("13:31"))).toMatchObject({ status: "ready", mode: "replay" });
  expect(readJiaobei(afterExpiry, [{ ...daily[1], t: 20261215 }], at("13:31"))).toMatchObject({
    status: "ready", until: at("13:45"),
  });
});

it("ends the night-session observation at 05:00", () => {
  const now = timestamp("04:45", "2026-12-12");
  const tick = makeTick(now, 505, []);
  const close = timestamp("05:00", "2026-12-12");
  expect(readJiaobei(tick, daily, now)).toMatchObject({ status: "ready", until: close });
  expect(readJiaobei(tick, daily, close)).toMatchObject({ status: "ready", mode: "replay", session: "night", quotedAt: now });
});
