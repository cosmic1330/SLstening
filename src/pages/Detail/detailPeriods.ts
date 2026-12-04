import { FutureIds, UrlTaPerdOptions } from "../../types";

const standardPeriods = [UrlTaPerdOptions.Hour, UrlTaPerdOptions.Day, UrlTaPerdOptions.Week] as const;
const wtxPeriods = [UrlTaPerdOptions.FifteenMinute, ...standardPeriods] as const;

export type DetailPeriod = (typeof wtxPeriods)[number];

export const detailPeriodLabel = {
  [UrlTaPerdOptions.FifteenMinute]: "fifteenMinute",
  [UrlTaPerdOptions.Hour]: "hour",
  [UrlTaPerdOptions.Day]: "day",
  [UrlTaPerdOptions.Week]: "week",
} as const satisfies Record<DetailPeriod, string>;

export function detailPeriodsForSymbol(symbol?: string): readonly DetailPeriod[] {
  return symbol === FutureIds.WTX ? wtxPeriods : standardPeriods;
}

export function isDetailIntradayPeriod(period?: UrlTaPerdOptions) {
  return period === UrlTaPerdOptions.FifteenMinute || period === UrlTaPerdOptions.Hour;
}
