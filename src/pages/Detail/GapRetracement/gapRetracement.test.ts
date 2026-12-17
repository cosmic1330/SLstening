import { describe, expect, it } from "vitest";
import type { TaType } from "../../../types";
import { detectGaps, GapType } from "../../../utils/detectGaps";
import { gapRetracement } from "./gapRetracement";

const bars: TaType = [
  { t: 20261208, o: 88, h: 90, l: 85, c: 89, v: 20 },
  { t: 20261209, o: 100, h: 105, l: 100, c: 104, v: 25 },
  { t: 20261210, o: 105, h: 111, l: 104, c: 109, v: 23 },
  { t: 20261211, o: 109, h: 120, l: 109, c: 115, v: 24 },
  { t: 20261214, o: 115, h: 116, l: 105, c: 107, v: 24 },
  { t: 20261215, o: 106, h: 106, l: 96, c: 99, v: 30 },
  { t: 20261216, o: 99, h: 104, l: 98, c: 102, v: 28 },
];
const gap = detectGaps(bars).find(candidate => candidate.type === GapType.UP)!;

describe("gap retracement", () => {
  it("measures the preceding decline from the swing high to the support test low", () => {
    const result = gapRetracement(gap, bars);
    expect(result).toMatchObject({ status: "ready", low: 96, high: 120, furthestPrice: 104 });
    if (result.status !== "ready") throw new Error("Expected rebound levels");
    expect(result.levels.map(level => level.price)).toEqual([100.584, 105.168, 108, 110.832, 115.416]);
    expect(result.levels.map(level => level.hitDate)).toEqual([20261216, undefined, undefined, undefined, undefined]);
  });

  it("uses the full 120 to 96 decline even when a smaller bounce reaches 112 along the way", () => {
    const result = gapRetracement(gap, [
      ...bars.slice(0, 4),
      { t: 20261214, o: 110, h: 110, l: 104, c: 105, v: 24 },
      { t: 20261215, o: 105, h: 112, l: 105, c: 109, v: 24 },
      { t: 20261216, o: 108, h: 108, l: 102, c: 103, v: 24 },
      { t: 20261217, o: 103, h: 104, l: 96, c: 97, v: 24 },
    ]);
    expect(result).toMatchObject({ status: "ready", highDate: 20261211, high: 120, lowDate: 20261217, low: 96 });
    if (result.status === "ready") {
      expect(result.levels.slice(1, 4).map(level => level.price)).toEqual([105.168, 108, 110.832]);
    }
  });

  it("keeps the original high across a decline longer than 20 bars", () => {
    const decline = Array.from({ length: 22 }, (_, index) => ({
      t: 20270101 + index, o: 112, h: 114, l: 104, c: 110, v: 24,
    }));
    const result = gapRetracement(gap, [
      ...bars.slice(0, 4), ...decline,
      { t: 20270123, o: 110, h: 111, l: 96, c: 100, v: 24 },
    ]);
    expect(result).toMatchObject({ high: 120, highDate: 20261211, low: 96, lowDate: 20270123 });
  });

  it("keeps the support test low after price leaves the gap and reaches the pre-decline high", () => {
    const result = gapRetracement(gap, [
      ...bars,
      { t: 20261217, o: 102, h: 121, l: 101, c: 120, v: 20 },
    ]);
    expect(result).toMatchObject({ status: "ready", low: 96, high: 120, furthestPrice: 121 });
  });

  it("locks each first hit on a wick even if the price closes below and falls back", () => {
    const result = gapRetracement(gap, [
      ...bars,
      { t: 20261217, o: 102, h: 108, l: 101, c: 103, v: 20 },
      { t: 20261218, o: 103, h: 108, l: 101, c: 102, v: 20 },
    ]);
    if (result.status !== "ready") throw new Error("Expected a test");
    expect(result.levels.slice(1, 4).map(level => level.hitDate)).toEqual([20261217, 20261217, undefined]);
    expect(result.furthestPrice).toBe(108);
  });

  it("starts a fresh round on a separate revisit and excludes the high before the new low", () => {
    const manualHigh = { gapDate: gap.date, touchDate: 20261215, date: 20261214 };
    expect(gapRetracement(gap, bars, manualHigh)).toMatchObject({ high: 116, manual: true });
    const result = gapRetracement(gap, [
      ...bars,
      { t: 20261217, o: 102, h: 115, l: 101, c: 110, v: 20 },
      { t: 20261218, o: 110, h: 112, l: 95, c: 97, v: 20 },
    ], manualHigh);
    expect(result).toMatchObject({
      status: "ready", high: 115, highDate: 20261217, low: 95, lowDate: 20261218, furthestPrice: 97, manual: false,
    });
    if (result.status === "ready") expect(result.levels.every(level => !level.hitDate)).toBe(true);
  });

  it("marks the support invalidated when price trades below the actual gap floor", () => {
    const result = gapRetracement(gap, [
      ...bars,
      { t: 20261217, o: 99, h: 101, l: 89, c: 95, v: 20 },
    ]);
    expect(result).toEqual({ status: "broken", brokenDate: 20261217 });
  });

  it("waits for a later test of the support instead of counting the gap creation candle", () => {
    expect(gapRetracement(gap, bars.slice(0, 5))).toEqual({ status: "untested" });
  });

  it("measures a pullback from the resistance touch, records later lows, and stops at a full fill", () => {
    const series = [
      ...bars.slice(0, 4),
      { t: 20261214, o: 101, h: 102, l: 98, c: 100, v: 25 },
      { t: 20261215, o: 100, h: 101, l: 96, c: 99, v: 25 },
      { t: 20261216, o: 99, h: 104, l: 97, c: 103, v: 25 },
      { t: 20261217, o: 103, h: 104, l: 100, c: 102, v: 25 },
    ];
    const resistance = detectGaps(series).find(candidate => candidate.type === GapType.DOWN)!;
    expect(gapRetracement(resistance, series.slice(0, -2))).toEqual({ status: "untested" });
    const result = gapRetracement(resistance, series);
    expect(result).toMatchObject({
      status: "ready", direction: GapType.DOWN, high: 104, highDate: 20261216,
      low: 96, lowDate: 20261215, furthestPrice: 100,
    });
    if (result.status !== "ready") throw new Error("Expected pullback levels");
    expect(result.levels[1].price).toBeCloseTo(100.944);
    expect(result.levels.map(level => level.hitDate)).toEqual([
      20261217, 20261217, 20261217, undefined, undefined,
    ]);
    expect(gapRetracement(resistance, [
      ...series, { t: 20261218, o: 102, h: resistance.high, l: 101, c: 104, v: 25 },
    ])).toEqual({ status: "broken", brokenDate: 20261218 });
  });
});
