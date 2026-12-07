import type { HistoryPoint } from "../../../../src-tauri/bindings/HistoryPoint";
import { getTaipeiDateTimeParts, taipeiMinutesSinceMidnight } from "../../../utils/taipeiTime";

const quarter = 15 * 60_000;
export const txHourMs = 4 * quarter;

export function txMonthlyExpiryAt(contract: string) {
  const year = Number(contract.slice(0, 4));
  const month = Number(contract.slice(4)) - 1;
  const wednesday = 15 + (10 - new Date(Date.UTC(year, month, 15)).getUTCDay()) % 7;
  return Date.UTC(year, month, wednesday, 5, 30); // 13:30 Taipei time
}

export function txSessionStartAt(timestamp: number) {
  const parts = getTaipeiDateTimeParts(timestamp);
  if (!parts || parts.weekday === "Sun") return undefined;
  const minutes = taipeiMinutesSinceMidnight(parts);
  const sessionMinute = minutes >= 15 * 60 && parts.weekday !== "Sat" ? 15 * 60 :
    minutes < 5 * 60 && parts.weekday !== "Mon" ? -9 * 60 :
      minutes >= 8 * 60 + 45 && minutes < 13 * 60 + 45 && parts.weekday !== "Sat" ? 8 * 60 + 45 : undefined;
  return sessionMinute === undefined ? undefined : Date.UTC(parts.year, parts.month - 1, parts.day, 0, sessionMinute - 8 * 60);
}

export function collectTxHours(quotes: readonly HistoryPoint[], now: number) {
  const closes = new Map<number, number>();
  const candidates = new Map<number, number>();
  let newestSession: number | undefined;
  for (const quote of quotes) {
    // The provider labels a quarter by its end (09:00 covers 08:45–09:00).
    const closedAt = quote.t * 1000;
    if (closedAt > now) continue;
    const start = txSessionStartAt(closedAt - 1);
    if (start === undefined || (closedAt - start) % quarter !== 0) continue;
    const end = start + Math.ceil((closedAt - start) / txHourMs) * txHourMs;
    newestSession = Math.max(newestSession ?? start, start);
    closes.set(closedAt, quote.c);
    candidates.set(end, start);
  }
  const bars = [...candidates].flatMap(([closedAt, sessionStart]) => {
    const close = closes.get(closedAt);
    return close !== undefined && [1, 2, 3].every(offset => closes.has(closedAt - offset * quarter))
      ? [{ closedAt, sessionStart, close }] : [];
  }).sort((a, b) => a.closedAt - b.closedAt);
  return { bars, closes, newestSession };
}
