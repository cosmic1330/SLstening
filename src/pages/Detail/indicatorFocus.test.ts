import { expect, it } from "vitest";
import { FutureIds, UrlTaPerdOptions } from "../../types";
import { detailIndicatorScope } from "./indicatorFocus";

it("applies the daily and weekly annotations to TX only", () => {
  expect(detailIndicatorScope(FutureIds.WTX, UrlTaPerdOptions.Day)).toBe("daily");
  expect(detailIndicatorScope(FutureIds.WTX, UrlTaPerdOptions.Week)).toBe("weekly");
  expect(detailIndicatorScope("2330", UrlTaPerdOptions.Day)).toBeUndefined();
});

it("uses the visible hourly candle in Taipei time, including the night close", () => {
  const hour = UrlTaPerdOptions.Hour;
  expect(detailIndicatorScope(FutureIds.WTX, hour, 202612171500)).toBe("hourlyNight");
  expect(detailIndicatorScope(FutureIds.WTX, hour, 202612180500)).toBe("hourlyNight");
  expect(detailIndicatorScope(FutureIds.WTX, hour, 202612180845)).toBeUndefined();
  expect(detailIndicatorScope(FutureIds.WTX, hour, 202612181345)).toBeUndefined();
  expect(detailIndicatorScope(FutureIds.WTX, hour)).toBeUndefined();
  expect(detailIndicatorScope(FutureIds.WTX, UrlTaPerdOptions.FifteenMinute, 202612171500)).toBeUndefined();
  expect(detailIndicatorScope("2330", hour, 202612171500)).toBeUndefined();
});
