import type { HistoryPoint } from "../../../../src-tauri/bindings/HistoryPoint";
import type { Forecast } from "./analysis";
import type { TxDailyBar } from "./txDaily";
import { collectTxHours, txHourMs } from "./txHourly";

export function hourlyScenarioPrices(day: TxDailyBar, reference: Forecast) {
  const close = day.c - day.adjustment;
  const sign = reference.direction === "down" ? 1 : -1;
  const halfway = (close + reference.price) / 2;
  const near = sign === 1 ? Math.ceil(halfway) : Math.floor(halfway);
  const beforeCross = reference.price - sign;
  return {
    sign, near, far: near - sign, crosses: reference.price,
    nearBand: sign * (beforeCross - near) >= 0 ? [Math.min(near, beforeCross), Math.max(near, beforeCross)] : undefined,
  };
}

export function assessHourlyObservation(day: TxDailyBar, reference: Forecast, quarters: readonly HistoryPoint[], now: number) {
  const year = Math.floor(day.t / 10_000);
  const month = Math.floor(day.t / 100) % 100 - 1;
  const dayOfMonth = day.t % 100;
  const expiry = 15 + (10 - new Date(Date.UTC(year, month, 15)).getUTCDay()) % 7;
  if (reference.contract !== day.contract || (Math.floor(day.t / 100) === Number(day.contract) && dayOfMonth >= expiry)) {
    return { status: "roll" } as const;
  }

  const officialCloseAt = Date.UTC(year, month, dayOfMonth, 5, 45);
  const { bars, closes } = collectTxHours(quarters, now);
  const closeOfDay = 13.75 * txHourMs;
  if ([...closes.keys()].some(timestamp => timestamp > officialCloseAt &&
      (timestamp + 8 * txHourMs) % (24 * txHourMs) === closeOfDay)) return { status: "pendingDaily" } as const;

  const latest = bars[bars.length - 1];
  if (!latest || latest.closedAt <= officialCloseAt) return { status: "pending" } as const;
  const dailyClose = day.c - day.adjustment;
  if (closes.get(officialCloseAt) !== dailyClose) return { status: "unaligned" } as const;
  const prices = hourlyScenarioPrices(day, reference);
  const remaining = prices.sign * (prices.crosses - latest.close);
  const status = remaining <= 0 ? "crossed" : prices.sign * (latest.close - prices.near) >= 0 ? "near" : "far";
  return { status, close: latest.close, closedAt: latest.closedAt, remaining };
}
