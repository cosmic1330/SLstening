import type { TickDealsType } from "../../../types";
import { getTaipeiDateTimeParts } from "../../../utils/taipeiTime";
import type { TxDailyBar } from "./txDaily";
import { txHourMs, txMonthlyExpiryAt, txSessionStartAt } from "./txHourly";

const minute = 60_000;
export const jiaobeiPeriods = ["m15", "m60", "day"] as const;

export type JiaobeiSnapshot = {
  status: "ready";
  direction: "up" | "wait" | "down";
  changes: Record<typeof jiaobeiPeriods[number], number | undefined>;
  price: number;
  quotedAt: number;
  session: "day" | "night";
  range: { low: number; high: number } | undefined;
  at: number;
} & ({ mode: "live"; until: number } | { mode: "replay"; until?: never });

export function txDailyBarsAt(daily: readonly TxDailyBar[], asOf: number) {
  const quoteDate = getTaipeiDateTimeParts(asOf);
  if (!quoteDate) return [];
  const { year, month, day } = quoteDate;
  const date = year * 10_000 + month * 100 + day;
  const usualDayClose = Date.UTC(year, month - 1, day, 5, 45);
  return daily.filter(bar => {
    if (bar.t !== date) return bar.t < date;
    const expiry = txMonthlyExpiryAt(bar.contract);
    return asOf >= (expiry === usualDayClose - 15 * minute ? expiry : usualDayClose);
  });
}

export function readJiaobei(tick: TickDealsType | undefined, daily: readonly TxDailyBar[], now: number):
  JiaobeiSnapshot | { status: "waiting" } {
  if (!tick || tick.price <= 0) return { status: "waiting" };
  const quotedAt = tick.ts * 1000;
  if (quotedAt <= 0 || quotedAt > now + minute) return { status: "waiting" };

  // A quote at the exact close belongs to the session that just ended.
  const session = txSessionStartAt(quotedAt - 1) ?? txSessionStartAt(quotedAt);
  const asOf = Math.min(quotedAt, now);
  if (session === undefined) return { status: "waiting" };

  const completedDays = txDailyBarsAt(daily, asOf);
  const latestDay = completedDays[completedDays.length - 1];
  const daySession = getTaipeiDateTimeParts(session)?.hour === 8;
  const normalClose = session + (daySession ? 5 : 14) * txHourMs;
  const expiry = latestDay ? txMonthlyExpiryAt(latestDay.contract) : undefined;
  const close = expiry !== undefined && expiry > session && expiry < normalClose ? expiry : normalClose;
  const live = txSessionStartAt(now) === session && now < close && quotedAt <= close && now - quotedAt <= 2 * minute;

  const [m15, m60] = [15, 60].map(period => {
    const target = quotedAt - period * minute;
    let bestTime = Math.max(session, target - minute);
    let bestPrice: number | undefined;
    for (const [index, seconds] of tick.timestamps.entries()) {
      const time = seconds * 1000;
      const price = tick.closes[index];
      if (time >= bestTime && time <= target && price > 0) {
        bestTime = time;
        bestPrice = price;
      }
    }
    return bestPrice === undefined ? undefined : tick.price - bestPrice;
  });
  // These closes already include the series' contract-roll adjustments.
  const previousDay = completedDays[completedDays.length - 2];
  const day = latestDay && previousDay ? latestDay.c - previousDay.c : undefined;
  const changes = { m15, m60, day };
  const deltas = [m15 ?? 0, m60 ?? 0, day ?? 0];
  const up = deltas.filter(delta => delta > 0).length;
  const down = deltas.filter(delta => delta < 0).length;
  const direction = up >= 2 && down === 0 ? "up" : down >= 2 && up === 0 ? "down" : "wait";

  // Keep the current quote out of the prior range so a fresh break can be shown.
  const rangeStart = Math.max(session, quotedAt - txHourMs);
  const priorPrices = tick.closes.filter((price, index) => {
    const time = tick.timestamps[index] * 1000;
    return price > 0 && time >= rangeStart && time < quotedAt && time <= now;
  });
  const range = priorPrices.length >= 2 ? { low: Math.min(...priorPrices), high: Math.max(...priorPrices) } : undefined;
  return {
    status: "ready", direction, changes, price: tick.price, quotedAt, session: daySession ? "day" : "night",
    range, at: now, ...(live ? { mode: "live", until: Math.min(now + txHourMs, close) } : { mode: "replay" }),
  };
}
