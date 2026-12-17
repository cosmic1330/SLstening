import type { TaType } from "../../../types";
import { GapType, type Gap } from "../../../utils/detectGaps";

const ratios = [0.191, 0.382, 0.5, 0.618, 0.809] as const;

export type ManualHigh = { gapDate: number; touchDate: number; date: number };

/** Measure a reversal after price tests support or resistance. */
export function gapRetracement(gap: Gap, bars: TaType, manualHigh?: ManualHigh) {
  const falling = gap.type === GapType.DOWN;
  const towardGap = (bar: TaType[number]) => falling ? bar.h : -bar.l;
  const awayFromGap = (bar: TaType[number]) => falling ? -bar.l : bar.h;
  const nearEdge = falling ? gap.low : -gap.high;
  const farEdge = falling ? gap.high : -gap.low;
  const gapIndex = bars.findIndex(bar => bar.t === gap.date);
  let peak = bars[gapIndex];
  let startBar = peak;
  let touchDate = 0;
  let turnIndex = -1;
  for (let index = gapIndex + 1; index < bars.length; index++) {
    const bar = bars[index];
    const approach = towardGap(bar);
    if (approach > farEdge || (falling && approach === farEdge)) {
      return { status: "broken" as const, brokenDate: bar.t };
    }
    const previousTouched = turnIndex >= 0 && towardGap(bars[index - 1]) >= nearEdge;
    if (approach < nearEdge) {
      // Track the next approach separately so the active targets stay fixed.
      if (previousTouched || awayFromGap(bar) >= awayFromGap(peak)) peak = bar;
    } else if (!previousTouched) {
      touchDate = bar.t;
      startBar = peak;
      turnIndex = index;
    } else if (approach > towardGap(bars[turnIndex])) {
      turnIndex = index;
    }
  }
  if (turnIndex === -1) return { status: "untested" as const };

  const turnBar = bars[turnIndex];
  const turnPrice = falling ? turnBar.h : turnBar.l;
  const selected = !falling && manualHigh?.gapDate === gap.date && manualHigh.touchDate === touchDate
    ? bars.find(bar => bar.t === manualHigh.date && bar.t < turnBar.t && bar.h > turnPrice)
    : undefined;
  startBar = selected ?? startBar;
  const startPrice = falling ? startBar.l : startBar.h;
  const high = falling ? turnPrice : startPrice;
  const low = falling ? startPrice : turnPrice;
  if (high <= low) return { status: "unavailable" as const };
  // On the turn candle only the close is known to follow the turning price.
  const sign = falling ? -1 : 1;
  let furthest = sign * turnBar.c;
  const levels = ratios.map(ratio => ({
    ratio,
    price: turnPrice + (startPrice - turnPrice) * ratio,
    hitDate: undefined as number | undefined,
  }));
  for (let index = turnIndex; index < bars.length; index++) {
    const bar = bars[index];
    const observed = index === turnIndex ? sign * bar.c : awayFromGap(bar);
    furthest = Math.max(furthest, observed);
    for (const level of levels) {
      if (level.hitDate === undefined && sign * level.price - observed <= Math.abs(level.price) * Number.EPSILON) {
        level.hitDate = bar.t;
      }
    }
  }

  return {
    status: "ready" as const,
    direction: gap.type,
    furthestPrice: sign * furthest,
    low,
    high,
    lowDate: falling ? startBar.t : turnBar.t,
    highDate: falling ? turnBar.t : startBar.t,
    turnDate: turnBar.t,
    touchDate,
    manual: !!selected,
    levels,
  };
}

export type Rebound = Extract<ReturnType<typeof gapRetracement>, { status: "ready" }>;
