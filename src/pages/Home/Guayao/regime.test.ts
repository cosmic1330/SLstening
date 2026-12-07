import { expect, it } from "vitest";
import { analyzeRegime, type ComparisonHistory } from "./regime";
import { parseTxSessions, type TxSessionBar } from "./txDaily";

const header = "交易日期,契約,到期月份(週別),交易時段,開盤價,最高價,最低價,收盤價,成交量,結算價";
const csv = [
  header,
  "2026/12/04,TX,202612,一般,100,110,90,105,150,106",
  "2026/12/04,TX,202612,盤後,90,100,80,99,50,-",
  "2026/12/07,TX,202612,盤後,110,120,100,115,120,-",
  "2026/12/07,TX,202612,一般,116,126,110,125,170,124",
].join("\n");

it("uses the physical close time for the Friday night session and its reported trading date", () => {
  const sessions = parseTxSessions(csv);
  const afterFriday = analyzeRegime(sessions, [], Date.parse("2026-12-05T05:01:00+08:00"));
  expect(afterFriday.latest).toMatchObject({ session: "night", t: 20261207, c: 115, volume: 120 });
  expect(afterFriday.latest?.closedAt).toBe(Date.parse("2026-12-05T05:00:00+08:00"));
  expect(afterFriday.day).toMatchObject({ c: 105, settlement: 106 });
  const beforeFridayClose = analyzeRegime(sessions, [], Date.parse("2026-12-05T04:59:00+08:00"));
  expect(beforeFridayClose.latest).toMatchObject({ session: "day", c: 105 });
});

it("bridges a night-series rollover using the incoming contract's previous night close", () => {
  const sessions = parseTxSessions(csv + "\n" + [
    "2026/12/07,TX,202701,盤後,210,220,200,215,10,-",
    "2026/12/08,TX,202701,盤後,215,225,205,220,130,-",
  ].join("\n"));
  expect(sessions.night[1]).toMatchObject({ contract: "202701", c: 120, adjustment: -100, volume: 130 });
});

const sample = (session: TxSessionBar["session"], count = 85): TxSessionBar[] =>
  Array.from({ length: count }, (_, index) => {
    const closedAt = Date.UTC(2026, 7, index + 1, session === "night" ? 0 : 5);
    const c = session === "night" ? 1000 + index * 2 : 2000 - index * 2;
    return { session, t: 20260801 + index, closedAt, c, o: c, h: c + 4, l: c - 4,
      adjustment: 0, contract: "202612", volume: index === count - 1 ? 150 : 100 };
  });

it("scores the latest session against the same session history, using the previous 20 volumes", () => {
  const night = sample("night");
  const result = analyzeRegime({ day: sample("day").slice(0, -1), night }, [], night[84].closedAt);
  expect(result.analysis?.scores).toEqual({ trend: 2, momentum: 2, volume: 2, total: 6 });
  expect(result.analysis?.indicators).toMatchObject({ ma5: 1164, ma20: 1149, volumeRatio: 1.5 });
});

it("withholds a regime and waits when the latest session has insufficient history", () => {
  const night = sample("night", 10);
  const result = analyzeRegime({ day: [], night }, [], night[9].closedAt);
  expect(result.analysis).toBeUndefined();
  expect(result.action).toBe("wait");
});

it("waits on an upward market when the 3–5 day target offers too little room", () => {
  const night = sample("night");
  const current = night[84];
  const result = analyzeRegime({ day: [], night }, [], current.closedAt);
  expect(result.analysis?.swing).toMatchObject({
    reason: "room", reference: 1168, invalidation: 1159, target: 1170,
  });
  expect(result.action).toBe("wait");
});

it("uses the three-day low and five-day high to give a feasible swing a real entry limit", () => {
  const night = sample("night");
  night[80] = { ...night[80], h: 1190 };
  night[82] = { ...night[82], l: 1162 };
  night[83] = { ...night[83], l: 1162 };
  night[84] = { ...night[84], l: 1163 };
  const result = analyzeRegime({ day: [], night }, [], night[84].closedAt);
  expect(result.analysis?.swing).toMatchObject({
    invalidation: 1161, target: 1190, minEntry: 1164, maxEntry: 1170, risk: 7, room: 22, reason: "hourMissing",
  });
  expect(result.action).toBe("wait");
});

it("requires two completed hourly bars in the same session for a swing entry", () => {
  const night = sample("night");
  night[80] = { ...night[80], h: 1190 };
  for (const i of [82, 83, 84]) night[i] = { ...night[i], l: 1162 };
  const cutoff = Date.parse("2026-10-23T05:00:00+08:00");
  const start = cutoff - 2 * 3_600_000;
  const finalized = night.map((bar, i) => ({ ...bar, closedAt: cutoff + (i - 84) * 86_400_000 }));
  const comparisons: ComparisonHistory[] = [{ market: "tsmc", bars: finalized.map(bar => ({ ...bar, v: bar.volume })) }];
  const quotes = Array.from({ length: 8 }, (_, index) => ({
    t: (start + (index + 1) * 900_000) / 1000, o: 100 + index, h: 101 + index, l: 99 + index, c: 100 + index, v: 100,
  }));
  const incomplete = analyzeRegime({ day: [], night: finalized }, comparisons, cutoff, quotes.slice(0, 7));
  expect(incomplete.analysis?.swing?.reason).toBe("hourMissing");
  expect(incomplete.action).toBe("wait");
  const complete = analyzeRegime({ day: [], night: finalized }, comparisons, cutoff, quotes);
  expect(complete.analysis?.swing).toMatchObject({ reason: "ready", hour: "up", week: "up" });
  expect(complete.action).toBe("build");

  const fallingHour = quotes.map((item, i) => ({ ...item, c: 120 - i }));
  const noTiming = analyzeRegime({ day: [], night: finalized }, comparisons, cutoff, fallingHour);
  expect(noTiming.analysis?.swing?.reason).toBe("hourWeak");
  expect(noTiming.action).toBe("wait");

  const nextSession = analyzeRegime({ day: [], night: finalized }, comparisons, cutoff + 5 * 3_600_000, quotes);
  expect(nextSession.analysis?.swing?.reason).toBe("hourMissing");
  expect(nextSession.action).toBe("wait");
});

it("takes the weekly direction from completed weeks even if the current week reverses", () => {
  const night = sample("night");
  const cutoff = Date.parse("2026-10-23T05:00:00+08:00");
  const bars = night.map((bar, i) => ({
    ...bar, closedAt: cutoff + (i - 84) * 86_400_000,
    c: i >= 80 ? 1040 - (i - 80) * 10 : bar.c, l: i >= 80 ? 990 : bar.l,
  }));
  const result = analyzeRegime({ day: [], night: bars }, [], cutoff);
  expect(result.analysis?.swing).toMatchObject({
    dayTrend: "down", week: "up", weekAt: Date.parse("2026-10-18T05:00:00+08:00"),
  });
  expect(result.action).toBe("wait");
});

it("reports a cross-market divergence and excludes quotes from after the TX close", () => {
  const night = sample("night");
  const cutoff = night[84].closedAt;
  const comparisons: ComparisonHistory[] = [{ market: "tsmc", bars: sample("day").map(bar => ({
    ...bar, v: bar.volume, closedAt: bar.closedAt - 6 * 3_600_000,
  })).concat({ ...night[0], v: 100, closedAt: cutoff + 1, c: 2900 }) }];
  const result = analyzeRegime({ day: [], night }, comparisons, cutoff);
  expect(result.analysis?.matches).toContain("li");
  expect(result.comparisons[0]).toMatchObject({ market: "tsmc", divergence: true, close: 1832 });
  expect(result.action).toBe("wait");
});

const shortMarket = () => {
  const cutoff = Date.parse("2026-10-23T13:45:00+08:00");
  const day = sample("day").map((bar, index) => ({
    ...bar,
    closedAt: cutoff + (index - 84) * 86_400_000,
    h: index < 65 ? bar.c + 10 : index >= 82 ? 1838 : bar.h,
    l: index < 65 ? bar.c - 10 : index === 80 ? 1810 : bar.l,
    adjustment: index >= 83 ? 100 : 0,
  }));
  const comparisons: ComparisonHistory[] = [{ market: "tsmc", bars: day.map(bar => ({ ...bar, v: bar.volume })) }];
  return { day, comparisons, quotes: shortQuotes(cutoff, 1732), cutoff };
};

const shortQuotes = (end: number, close: number) => Array.from({ length: 8 }, (_, index) => {
  const c = close + 7 - index;
  return { t: end / 1000 - (7 - index) * 900, o: c, h: c + 1, l: c - 1, c, v: 100 };
});

it("evaluates a selected swing short in current-contract prices while the long setup waits", () => {
  const { day, comparisons, quotes, cutoff } = shortMarket();
  const sessions = { day, night: [] };
  const result = analyzeRegime(sessions, comparisons, cutoff, quotes, "short");
  expect(result.analysis?.swing).toMatchObject({
    side: "short", reason: "ready", week: "down", dayTrend: "down", hour: "down",
    reference: 1732, target: 1710, targetSource: "low", invalidation: 1739, minEntry: 1730, maxEntry: 1736, risk: 7, room: 22,
  });
  expect(result.action).toBe("hold");
  expect(analyzeRegime(sessions, comparisons, cutoff, quotes).action).toBe("wait");
});

it.each([
  [1730, "hold", "ready", 9, 20],
  [1736, "hold", "ready", 3, 26],
  [1729, "wait", "room", 10, 19],
  [1737, "wait", "room", 2, 27],
  [1739, "wait", "room", 0, 29],
  [1793, "wait", "room", -54, 83],
  [1710, "wait", "room", 29, 0],
  [1700, "wait", "room", 39, -10],
])("evaluates a fresh hourly short entry and its remaining room at %i", (price, action, reason, risk, room) => {
  const { day, comparisons, quotes, cutoff } = shortMarket();
  const evening = cutoff + 195 * 60_000;
  const result = analyzeRegime({ day, night: [] }, comparisons, evening,
    [quotes[7], ...shortQuotes(evening, price)], "short");
  expect(result.action).toBe(action);
  expect(result.analysis?.swing).toMatchObject({ reference: price, reason, risk, room });
});

it("allows a short entry when the current hourly close returns to the range", () => {
  const { day, comparisons, cutoff } = shortMarket();
  day[84] = { ...day[84], c: 1829 };
  const evening = cutoff + 195 * 60_000;
  const result = analyzeRegime({ day, night: [] }, comparisons, evening,
    [shortQuotes(cutoff, 1729)[7], ...shortQuotes(evening, 1732)], "short");
  expect(result.action).toBe("hold");
  expect(result.analysis?.swing).toMatchObject({ reference: 1732, reason: "ready" });
});

it("withholds a short entry when the hourly series does not match the official contract close", () => {
  const { day, comparisons, quotes, cutoff } = shortMarket();
  const evening = cutoff + 195 * 60_000;
  const result = analyzeRegime({ day, night: [] }, comparisons, evening,
    [{ ...quotes[7], c: 1733 }, ...shortQuotes(evening, 1732)], "short");
  expect(result.action).toBe("wait");
  expect(result.analysis?.swing).toMatchObject({ reason: "hourUnaligned", reference: 1732 });
});

it("withholds a short entry after the reference contract expires even when the quotes align", () => {
  const { day, comparisons, quotes, cutoff } = shortMarket();
  day[84] = { ...day[84], contract: "202610" };
  const evening = cutoff + 195 * 60_000;
  const result = analyzeRegime({ day, night: [] }, comparisons, evening,
    [quotes[7], ...shortQuotes(evening, 1732)], "short");
  expect(result.action).toBe("wait");
  expect(result.analysis?.swing.reason).toBe("hourUnaligned");
});

it.each([
  [1830, "hold", "ready"],
  [1829, "wait", "room"],
])("checks the lowest acceptable short entry against a close of %i", (close, action, reason) => {
  const { day, comparisons, cutoff } = shortMarket();
  day[84] = { ...day[84], c: close };
  const result = analyzeRegime({ day, night: [] }, comparisons, cutoff, shortQuotes(cutoff, close - 100), "short");
  expect(result.analysis?.swing).toMatchObject({ minEntry: 1730, reason });
  expect(result.action).toBe(action);
});

it("waits on a swing short until complete hourly bars and a comparable market confirm it", () => {
  const { day, comparisons, quotes, cutoff } = shortMarket();
  const sessions = { day, night: [] };
  const incomplete = analyzeRegime(sessions, comparisons, cutoff, quotes.slice(0, 7), "short");
  expect(incomplete.analysis?.swing.reason).toBe("hourMissing");
  expect(incomplete.action).toBe("wait");

  const risingHours = quotes.map((quote, index) => {
    const c = 1725 + index;
    return { ...quote, o: c, h: c + 1, l: c - 1, c };
  });
  const opposed = analyzeRegime(sessions, comparisons, cutoff, risingHours, "short");
  expect(opposed.analysis?.swing.reason).toBe("hourWeak");
  expect(opposed.action).toBe("wait");

  const unsupported = analyzeRegime(sessions, [], cutoff, quotes, "short");
  expect(unsupported.analysis?.swing.reason).toBe("marketMissing");
  expect(unsupported.action).toBe("wait");
});

it("signals a swing short when weekly direction is mixed and waits when it rises", () => {
  const { day, comparisons, quotes, cutoff } = shortMarket();
  const mixed = day.map((bar, i) => {
    if (i !== 72) return bar;
    return { ...bar, o: 1842, c: 1842, h: 1846, l: 1838 };
  });
  const hold = analyzeRegime({ day: mixed, night: [] }, comparisons, cutoff, quotes, "short");
  expect(hold.analysis?.swing).toMatchObject({ week: "mixed", reason: "ready" });
  expect(hold.action).toBe("hold");

  const rising = mixed.map((bar, i) => {
    if (i !== 65 && i !== 72) return bar;
    const c = i === 65 ? 1830 : 1838;
    return { ...bar, o: c, c, h: c + 4, l: c - 4 };
  });
  const wait = analyzeRegime({ day: rising, night: [] }, comparisons, cutoff, quotes, "short");
  expect(wait.analysis?.swing).toMatchObject({ week: "up", reason: "weekUp" });
  expect(wait.action).toBe("wait");
});

it("anchors a short projection to the prior low and waits if price has already passed its target", () => {
  const { day, comparisons, cutoff } = shortMarket();
  day[84] = { ...day[84], c: 1770, l: 1770 };
  const result = analyzeRegime({ day, night: [] }, comparisons, cutoff, shortQuotes(cutoff, 1670), "short");
  expect(result.analysis?.swing).toMatchObject({ targetSource: "range", reference: 1670, reason: "room" });
  expect(result.analysis!.swing.target).toBeGreaterThanOrEqual(1670);
  expect(result.analysis!.swing.target).toBeLessThan(1710);
  expect(result.action).toBe("wait");
});
