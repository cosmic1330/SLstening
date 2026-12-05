import type { HistoryPoint } from "../../../../src-tauri/bindings/HistoryPoint";
import { getTaipeiDateTimeParts, taipeiMinutesSinceMidnight } from "../../../utils/taipeiTime";
import type { TxSessionBar } from "./txDaily";

const quarter = 15 * 60_000;
const hour = 4 * quarter;
const day = 24 * hour;
const weekOf = (timestamp: number) => Math.floor((timestamp + 8 * hour - Date.UTC(1970, 0, 5)) / (7 * day));

function sessionStartAt(timestamp: number) {
  const parts = getTaipeiDateTimeParts(timestamp);
  if (!parts || parts.weekday === "Sun") return undefined;
  const minutes = taipeiMinutesSinceMidnight(parts);
  const sessionMinute = minutes >= 15 * 60 && parts.weekday !== "Sat" ? 15 * 60 :
    minutes < 5 * 60 && parts.weekday !== "Mon" ? -9 * 60 :
      minutes >= 8 * 60 + 45 && minutes < 13 * 60 + 45 && parts.weekday !== "Sat" ? 8 * 60 + 45 : undefined;
  return sessionMinute === undefined ? undefined : Date.UTC(parts.year, parts.month - 1, parts.day, 0, sessionMinute - 8 * 60);
}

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

  const quoteCloses = new Map<number, number>();
  let newestSession: number | undefined;
  for (const quote of quarters.slice(-160)) {
    const timestamp = quote.t * 1000;
    if (timestamp >= now) continue;
    const sessionStart = sessionStartAt(timestamp);
    if (sessionStart === undefined || (timestamp - sessionStart) % quarter !== 0) continue;
    newestSession = Math.max(newestSession ?? sessionStart, sessionStart);
    quoteCloses.set(timestamp, quote.c);
  }

  const lastDailyClose = bars[bars.length - 1].closedAt;
  const sessionHours: { closedAt: number; close: number }[] = [];
  if (newestSession !== undefined) {
    for (let start = newestSession; start + hour <= now && start - newestSession < 14 * hour; start += hour) {
      const close = quoteCloses.get(start + 3 * quarter);
      if (close !== undefined && [0, 1, 2].every(offset => quoteCloses.has(start + offset * quarter))) {
        sessionHours.push({ closedAt: start + hour, close });
      }
    }
  }
  const currentHour = sessionHours[sessionHours.length - 1];
  const previousHour = sessionHours[sessionHours.length - 2];
  const activeSession = sessionStartAt(now);
  const lastExpectedHour = activeSession === undefined ? lastDailyClose - hour :
    activeSession + Math.floor((now - activeSession) / hour) * hour;
  const hourly = currentHour && previousHour && currentHour.closedAt - previousHour.closedAt === hour &&
    currentHour.closedAt >= lastExpectedHour
    ? currentHour.close > previousHour.close ? "up" : currentHour.close < previousHour.close ? "down" : "mixed"
    : "missing";
  return { week, weekAt: lastWeek?.closedAt, hour: hourly, hourAt: currentHour?.closedAt };
}
