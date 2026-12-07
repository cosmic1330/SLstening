import type { HistoryPoint } from "../../../../src-tauri/bindings/HistoryPoint";
import type { Trigram } from "./analysis";
import { swingTiming } from "./swingTiming";
import type { TxSessions } from "./txDaily";

export const markets = ["tsmc", "taiex", "nasdaq"] as const;
export type ComparisonMarket = typeof markets[number];
type ComparisonBar = Pick<HistoryPoint, "h" | "l" | "c" | "v"> & { closedAt: number };
export type ComparisonHistory = { market: ComparisonMarket; bars: readonly ComparisonBar[] };
export type SwingSide = "long" | "short";
type Action = "wait" | "trial" | "build" | "buy" | "hold";
type Phase = 1 | 2 | 3 | 4 | 5 | 6;
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const last = <T,>(values: readonly T[], offset = 0): T | undefined => values[values.length - 1 - offset];

// Seed with a simple average, then apply Wilder's smoothing.
function wilder(values: readonly number[], period: number): number[] {
  const result = values.slice(0, period - 1).map(() => NaN);
  if (values.length < period) return result;
  result.push(mean(values.slice(0, period)));
  for (let i = period; i < values.length; i++) {
    result.push((result[i - 1] * (period - 1) + values[i]) / period);
  }
  return result;
}

function ema(values: readonly number[], period: number): number[] {
  const result = values.slice(0, period - 1).map(() => NaN);
  if (values.length < period) return result;
  result.push(mean(values.slice(0, period)));
  for (let i = period; i < values.length; i++) {
    result.push(result[i - 1] + (values[i] - result[i - 1]) * (2 / (period + 1)));
  }
  return result;
}

function trueRanges(bars: readonly Pick<ComparisonBar, "h" | "l" | "c">[]) {
  return bars.slice(1).map((bar, i) => Math.max(bar.h - bar.l, Math.abs(bar.h - bars[i].c), Math.abs(bar.l - bars[i].c)));
}

export function analyzeRegime(
  sessions: TxSessions,
  references: readonly ComparisonHistory[],
  now: number,
  quarters: readonly HistoryPoint[] = [],
  side: SwingSide = "long",
) {
  const day = last(sessions.day.filter(bar => bar.closedAt <= now));
  const night = last(sessions.night.filter(bar => bar.closedAt <= now));
  const latest = night && (!day || night.closedAt > day.closedAt) ? night : day;
  const bars = latest ? sessions[latest.session].filter(bar => bar.closedAt <= latest.closedAt) : [];
  const current = bars.length - 1;
  const close = latest ? latest.c - latest.adjustment : undefined;
  const change = latest && current > 0 ? latest.c - bars[current - 1].c : undefined;
  const ranges = wilder(trueRanges(bars), 14);
  const atr = last(ranges);
  const move5 = latest && close !== undefined && current >= 5
    ? (latest.c - bars[current - 5].c) / (close - (latest.c - bars[current - 5].c))
    : undefined;
  const comparisons = references.flatMap(({ market, bars: source }) => {
    const visible = source.filter(bar => bar.closedAt <= (latest?.closedAt ?? now));
    const bar = last(visible);
    if (!bar) return [];
    const base = last(visible, 5);
    const referenceAtr = last(wilder(trueRanges(visible), 14));
    const recentMove = base ? (bar.c - base.c) / base.c : undefined;
    const comparable = latest !== undefined && latest.closedAt - bar.closedAt <= 4 * 86_400_000 &&
      atr !== undefined && atr > 0 && referenceAtr !== undefined && referenceAtr > 0;
    const divergence = comparable && close !== undefined && move5 !== undefined && recentMove !== undefined &&
      Math.sign(move5) === -Math.sign(recentMove) && Math.abs(move5) >= atr / close &&
      Math.abs(recentMove) >= referenceAtr / bar.c;
    return [{ market, closedAt: bar.closedAt, close: bar.c, volume: bar.v > 0 ? bar.v : undefined,
      recentMove, comparable, divergence }];
  });
  const base = { day, night, latest, change, move5, comparisons, samples: bars.length };
  const requiredSamples = 75; // 14 prior changes, 60 historical ATR values, then the current session.
  if (!latest || close === undefined || change === undefined || atr === undefined || bars.length < requiredSamples) {
    return { ...base, requiredSamples, analysis: undefined, action: "wait" as Action };
  }

  const closes = bars.map(bar => bar.c);
  const p = latest.c;
  const previous = bars[current - 1];
  const previous20 = bars.slice(-21, -1);
  const volume5 = mean(bars.slice(-6, -1).map(bar => bar.volume));
  const volume20 = mean(previous20.map(bar => bar.volume));
  const volumeRatio = latest.volume / volume20;
  const [ma5, ma10, ma20, ma60] = [5, 10, 20, 60].map(period => mean(closes.slice(-period)));
  const ma5Before = mean(closes.slice(-6, -1));
  const ma20Slope = ma20 - mean(closes.slice(-25, -5));
  const gains = last(wilder(closes.slice(1).map((value, i) => Math.max(0, value - closes[i])), 14))!;
  const losses = last(wilder(closes.slice(1).map((value, i) => Math.max(0, closes[i] - value)), 14))!;
  const rsi = losses > 0 ? 100 - 100 / (1 + gains / losses) : gains > 0 ? 100 : 50;
  const fast = ema(closes, 12);
  const macdLines = ema(closes, 26).slice(25).map((slow, i) => fast[i + 25] - slow);
  const signals = ema(macdLines, 9);
  const histograms = macdLines.map((line, i) => line - signals[i]);
  const macd = last(macdLines)!;
  const signal = last(signals)!;
  const histogram = last(histograms)!;
  const priorHistogram = last(histograms, 1)!;
  const momentumSlope = (histogram - last(histograms, 5)!) / 5;
  const atrPercent = atr / close * 100;
  const historicalAtr = ranges.slice(-61, -1).map((value, i) => {
    const bar = bars[current - 60 + i];
    return value / (bar.c - bar.adjustment) * 100;
  }).sort((a, b) => a - b);
  const atr80 = historicalAtr[Math.ceil(historicalAtr.length * 0.8) - 1];
  const trend = p > ma20 ? ma20 > ma60 ? 2 : 1 : p < ma20 ? ma20 < ma60 ? -2 : -1 : 0;
  const momentum = rsi >= 70 ? 2 : rsi >= 55 ? 1 : rsi >= 45 ? 0 : rsi >= 30 ? -1 : -2;
  const volume = Math.sign(change) * (volumeRatio >= 1.5 ? 2 : volumeRatio >= 1.2 ? 1 : 0);
  const total = trend + momentum + volume;
  const high20 = Math.max(...previous20.map(bar => bar.h));
  const recent10 = bars.slice(-10);
  const range10 = Math.max(...recent10.map(bar => bar.h)) - Math.min(...recent10.map(bar => bar.l));
  const divergence = comparisons.some(reference => reference.divergence);
  const risingHistogram = histogram > priorHistogram && priorHistogram > last(histograms, 2)!;
  const crossedBelowMa5 = p < ma5 && previous.c >= ma5Before;
  const crossedBelowZero = histogram < 0 && priorHistogram > 0;
  const previousChange = previous.c - bars[current - 2].c;
  const overheated = atr > 0 && rsi >= 75 && p - ma20 >= 2 * atr && volumeRatio >= 1.5 &&
    change >= 0 && change < previousChange && histogram <= priorHistogram;
  const entries: [Trigram, boolean][] = [
    ["kan", atrPercent > atr80 && total <= -3],
    ["zhen", p > high20 && change > atr && volumeRatio >= 1.5],
    ["dui", overheated],
    ["qian", p > ma5 && ma5 > ma20 && ma20 > ma60 && total >= 4 && histogram > 0 && risingHistogram],
    ["gen", previous.c > mean(closes.slice(-21, -1)) && momentumSlope < 0 && (crossedBelowMa5 || crossedBelowZero)],
    ["xun", p > ma20 && ma20Slope > 0 && total >= 2 && total <= 3],
    ["kun", range10 < 2 * atr && volumeRatio < 1 && Math.abs(total) <= 1],
    ["li", divergence],
  ];
  const matches = entries.filter(([, matches]) => matches).map(([regime]) => regime);
  const primary = matches[0];

  // The six stages describe the observed trend, independent of the ranking of trigrams.
  const direction = Math.sign(p - ma20);
  const trendSides = bars.slice(19).map((bar, i) => Math.sign(bar.c - mean(closes.slice(i, i + 20))));
  let streak = 0;
  for (let i = trendSides.length - 1; direction !== 0 && trendSides[i] === direction; i--) streak++;
  const breakouts = bars.slice(-10).filter((bar, i) => {
    const past = bars.slice(bars.length - 30 + i, bars.length - 10 + i);
    return direction > 0 ? bar.c > Math.max(...past.map(point => point.h)) :
      bar.c < Math.min(...past.map(point => point.l));
  }).length;
  const distance = atr > 0 ? Math.abs(p - ma20) / atr : undefined;
  let phase: Phase | undefined;
  if (direction !== 0 && distance !== undefined) {
    if (primary === "gen" || (streak >= 5 && direction * momentumSlope < 0 && direction * (p - ma5) < 0)) phase = 6;
    else if (streak >= 10 && distance >= 2) phase = 5;
    else if (streak >= 5 && breakouts >= 2 && volume5 >= volume20 && direction * momentumSlope > 0) phase = 4;
    else if (streak >= 3 && direction * momentumSlope > 0 && volumeRatio >= 1.2) phase = 3;
    else if (streak >= 2 && breakouts > 0 && direction * (p - ma5) >= 0) phase = 2;
    else if (streak === 1 && distance >= 0.5) phase = 1;
  }

  const supporting = comparisons.filter(reference => reference.comparable && reference.recentMove !== undefined &&
    (primary === "li" ? reference.divergence : Math.sign(reference.recentMove) === Math.sign(total)));
  const evidence = primary ? {
    price: 25,
    momentum: primary === "kun" ? (momentum === 0 ? 25 : 15) :
      primary === "gen" || primary === "dui" ? (momentumSlope < 0 ? 25 : 10) :
      Math.sign(momentum) === Math.sign(total) ? 25 : 10,
    volume: primary === "kun" ? (volumeRatio < 1 ? 25 : 10) :
      volume !== 0 && Math.sign(volume) === Math.sign(total) ? 25 : 10,
    markets: Math.floor(25 * supporting.reduce((sum, item) => sum + (item.volume === undefined ? 0.5 : 1), 0) / markets.length),
  } : undefined;
  const confidence = evidence ? Object.values(evidence).reduce((sum, points) => sum + points, 0) : undefined;
  const timing = swingTiming(bars, quarters, now);
  const change3 = p - bars[current - 3].c;
  const change5 = p - bars[current - 5].c;
  const dayTrend = p >= ma5 && change3 > 0 && change5 > 0 ? "up" :
    p <= ma5 && change3 < 0 && change5 < 0 ? "down" : "mixed";
  const short = side === "short";
  const swingSign = short ? -1 : 1;
  const alignedTrend = short ? "down" : "up";
  const opposingTrend = short ? "up" : "down";
  const priorFive = bars.slice(-6, -1);
  const lastThree = bars.slice(-3);
  const priorExtreme = (short ? Math.min(...priorFive.map(bar => bar.l)) :
    Math.max(...priorFive.map(bar => bar.h))) - latest.adjustment;
  const invalidation = short ? Math.floor(Math.max(...lastThree.map(bar => bar.h)) - latest.adjustment) + 1 :
    Math.ceil(Math.min(...lastThree.map(bar => bar.l)) - latest.adjustment) - 1;
  const targetSource = (close - priorExtreme) * swingSign > 0 ? "range" : short ? "low" : "high";
  // Project from the broken boundary rather than from the latest close.
  const extension = targetSource === "range" ? 1.5 * atr : 0;
  const target = short ? Math.max(1, Math.ceil(priorExtreme - extension)) : Math.floor(priorExtreme + extension);
  const average5 = ma5 - latest.adjustment;
  // Reserving two thirds of the interval for the target keeps reward at least twice the risk.
  const riskBudget = Math.floor((target - invalidation) * swingSign / 3);
  const minEntry = short ? invalidation - riskBudget : Math.max(invalidation + 1, Math.ceil(average5));
  const maxEntry = short ? Math.min(invalidation - 1, Math.floor(average5)) : invalidation + riskBudget;
  const reference = short ? timing.alignedHourClose ?? close : close;
  const risk = short ? invalidation - reference : reference - invalidation;
  const room = short ? reference - target : target - reference;
  const oversold = atr > 0 && rsi <= 25 && ma20 - p >= 2 * atr && volumeRatio >= 1.5 &&
    change <= 0 && change > previousChange && histogram >= priorHistogram;
  const outsideEntry = reference > maxEntry || minEntry > maxEntry || (short && reference < minEntry);
  const reason = dayTrend !== alignedTrend ? "shortWeak" :
    short && timing.hour !== "missing" && timing.alignedHourClose === undefined ? "hourUnaligned" :
    outsideEntry ? "room" :
      timing.week === "missing" ? "weekMissing" : timing.week === opposingTrend ? short ? "weekUp" : "weekDown" :
        primary === "kan" || (short ? oversold : primary === "dui") ? "volatile" :
          divergence ? "conflict" : timing.hour === "missing" ? "hourMissing" :
            timing.hour !== alignedTrend ? "hourWeak" :
              !comparisons.some(reference => reference.comparable && (reference.recentMove ?? 0) * swingSign > 0) ? "marketMissing" : "ready";
  const action: Action = reason !== "ready" ? "wait" : short ? "hold" :
    timing.week === alignedTrend && volumeRatio >= 1.2 ? "build" : "trial";
  const swing = { ...timing, side, reason, dayTrend, change3, change5, reference,
    invalidation, target, targetSource, minEntry, maxEntry, risk, room };

  return { ...base, requiredSamples, action, analysis: {
    matches, confidence, evidence, phase, streak, breakouts: direction === 0 ? 0 : breakouts, distance, swing,
    scores: { trend, momentum, volume, total },
    indicators: { ma5, ma10, ma20, ma60, volume5, volume20, volumeRatio, rsi, macd, signal, histogram,
      priorHistogram, momentumSlope, atr, atrPercent, atr80, ma20Slope, range10 },
    levels: { up: Math.floor(high20 - latest.adjustment) + 1,
      ma5: ma5 - latest.adjustment, ma20: ma20 - latest.adjustment },
    lookbacks: [5, 10, 20, 60].map(period => ({ period, close: bars[current - period].c - bars[current - period].adjustment,
      change: p - bars[current - period].c })),
  } };
}
