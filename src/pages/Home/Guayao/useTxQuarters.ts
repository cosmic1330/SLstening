import useSWR from "swr";
import type { MarketHistory } from "../../../../src-tauri/bindings/MarketHistory";
import { marketApi } from "../../../api/marketApi";
import { FutureIds } from "../../../types";
import { TX_DAILY_REFRESH_INTERVAL_MS } from "./txDaily";

export function useTxQuarters(enabled = true) {
  return useSWR(enabled ? "guayao/tx-quarters" : null, async () => {
    const history: MarketHistory = await marketApi.getHistoryData(FutureIds.WTX, "15m");
    return history.data;
  }, { refreshInterval: TX_DAILY_REFRESH_INTERVAL_MS, dedupingInterval: 30_000 });
}
