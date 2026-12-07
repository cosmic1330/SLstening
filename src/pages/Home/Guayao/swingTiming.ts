import type { HistoryPoint } from "../../../../src-tauri/bindings/HistoryPoint";
import type { TxSessionBar } from "./txDaily";
import { collectTxHours, txHourMs as hour, txMonthlyExpiryAt, txSessionStartAt } from "./txHourly";

const day = 24 * hour;
const weekOf = (timestamp: number) => Math.floor((timestamp + 8 * hour - Date.UTC(1970, 0, 5)) / (7 * day));

export function swingTiming(bars: readonly TxSessionBar[], quarters: readonly HistoryPoint[], now: number) {
  const weekly = new Map<number, TxSessionBar>();
  const currentWeek = weekOf(now);
  for (const bar of bars) {
    const week = weekOf(bar.closedAt);
    if (week < currentWeek) weekly.set(week, bar);
  }
  const [oldestWeek, priorWeek, lastWeek] = [...weekly.values()].slice(-3);
  const weeklyAverage = oldestWeek && priorWeek && lastWeek ? (oldestWeek.c + priorWeek.c + lastWeek.c) / 3 : undefined;
  const week = weeklyAverage === undefined ? "missing" :
    lastWeek.c > priorWeek.c && lastWeek.c >= weeklyAverage ? "up" :
      lastWeek.c < priorWeek.c && lastWeek.c <= weeklyAverage ? "down" : "mixed";

  const hours = collectTxHours(quarters, now);
  const sessionHours = hours.bars.filter(bar => bar.sessionStart === hours.newestSession);
  const lastSession = bars[bars.length - 1];
  const currentHour = sessionHours[sessionHours.length - 1];
  const previousHour = sessionHours[sessionHours.length - 2];
  const activeSession = txSessionStartAt(now);
  const lastExpectedHour = activeSession === undefined ? lastSession.closedAt - hour :
    activeSession + Math.floor((now - activeSession) / hour) * hour;
  const hourly = currentHour && previousHour && currentHour.closedAt - previousHour.closedAt === hour &&
    currentHour.closedAt >= lastExpectedHour
    ? currentHour.close > previousHour.close ? "up" : currentHour.close < previousHour.close ? "down" : "mixed"
    : "missing";
  // Yahoo's continuous series omits the delivery month. Require the official
  // unadjusted close to line up before comparing prices with its contract levels.
  const alignedHourClose = hourly !== "missing" && currentHour.closedAt >= lastSession.closedAt &&
    now < txMonthlyExpiryAt(lastSession.contract) &&
    hours.closes.get(lastSession.closedAt) === lastSession.c - lastSession.adjustment
    ? currentHour.close : undefined;
  return { week, weekAt: lastWeek?.closedAt, hour: hourly, hourAt: currentHour?.closedAt, alignedHourClose };
}
