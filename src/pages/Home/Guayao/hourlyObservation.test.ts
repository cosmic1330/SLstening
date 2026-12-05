import { expect, it } from "vitest";
import type { Forecast } from "./analysis";
import { assessHourlyObservation, hourlyScenarioPrices } from "./hourlyObservation";
import { collectTxHours } from "./txHourly";

const time = (hhmm: string, date = "2026-12-04") => Date.parse(`${date}T${hhmm}:00+08:00`);
const quote = (timestamp: number, c: number) => ({ t: timestamp / 1000, c, o: c, h: c, l: c, v: 1 });
const day = { t: 20261204, contract: "202612", o: 1000, c: 1000, h: 1000, l: 1000, adjustment: 0 };
const observation: Forecast = { date: day.t, contract: day.contract, direction: "down", price: 1020, alert: false, probability: 0.3 };
const anchor = quote(time("13:45"), 1000);
const night = (close: number) => [15, 30, 45, 60].map(minute => quote(time("15:00") + minute * 60_000, close));

it("uses four completed quarter-hour closes and the exchange closing endpoint", () => {
  const quarters = [0, 15, 30, 45].map((minute, i) => quote(time("13:00") + minute * 60_000, 1000 + i));
  expect(collectTxHours(quarters, time("13:44")).bars).toEqual([]);
  expect(collectTxHours(quarters, time("13:45")).bars).toEqual([
    { sessionStart: time("08:45"), closedAt: time("13:45"), close: 1003 },
  ]);
});

it("only reports that an hourly close crossed the daily price after that hour ends", () => {
  const quarters = [anchor, ...night(1020)];
  expect(assessHourlyObservation(day, observation, quarters, time("15:59")).status).toBe("pending");
  expect(assessHourlyObservation(day, observation, quarters, time("16:00"))).toMatchObject({
    status: "crossed", close: 1020, closedAt: time("16:00"),
  });
  expect(assessHourlyObservation(day, observation, [anchor, ...night(1010)], time("16:00"))).toMatchObject({
    status: "near", remaining: 10,
  });
});

it("gives a downward reversal non-overlapping price bands and handles a one-point gap", () => {
  expect(hourlyScenarioPrices(day, { ...observation, direction: "up", price: 979 })).toMatchObject({
    crosses: 979, nearBand: [980, 989], far: 990,
  });
  expect(hourlyScenarioPrices(day, { ...observation, price: 1001 })).toMatchObject({
    crosses: 1001, nearBand: undefined, far: 1000,
  });
});

it("withholds the comparison when the two feeds disagree or the contract is expiring", () => {
  expect(assessHourlyObservation(day, observation, [quote(time("13:45"), 1005), ...night(1020)], time("16:00")).status)
    .toBe("unaligned");
  const expiry = { ...day, t: 20261216 };
  expect(assessHourlyObservation(expiry, { ...observation, date: expiry.t }, [], time("16:00", "2026-12-16")).status)
    .toBe("roll");
});

it("waits for the official daily result once the next regular session has closed", () => {
  const nextClose = time("13:45", "2026-12-07");
  expect(assessHourlyObservation(day, observation, [anchor, ...night(1020), quote(nextClose, 1020)], nextClose).status)
    .toBe("pendingDaily");
});
