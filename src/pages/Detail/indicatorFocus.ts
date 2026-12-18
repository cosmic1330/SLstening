import { FutureIds, UrlTaPerdOptions } from "../../types";

export const indicatorFocusStrokeWidth = 4;
export const indicatorFocusDot = {
  r: 6,
  stroke: "#111820",
  strokeWidth: 2,
  ifOverflow: "visible",
  isFront: true,
} as const;

/** Uses the timestamp of the rightmost visible candle in Taipei chart time. */
export function detailIndicatorScope(
  symbol: string | undefined,
  period: UrlTaPerdOptions | undefined,
  lastBarTime?: number | string | null,
) {
  if (symbol !== FutureIds.WTX) return undefined;
  if (period === UrlTaPerdOptions.Day) return "daily";
  if (period === UrlTaPerdOptions.Week) return "weekly";
  if (period !== UrlTaPerdOptions.Hour || lastBarTime == null) return undefined;

  const hhmm = Number(lastBarTime) % 10_000;
  // The feed can label the final night candle with its 05:00 close.
  if (hhmm >= 1500 || hhmm <= 500) return "hourlyNight";
  return undefined;
}
