import useSWR from "swr";
import type { MarketHistory } from "../../../../src-tauri/bindings/MarketHistory";
import { marketApi } from "../../../api/marketApi";
import { FutureIds } from "../../../types";
import { getTaipeiDateTimeParts } from "../../../utils/taipeiTime";
import { type ComparisonHistory, markets } from "./regime";
import { fetchTxSessions, TX_DAILY_REFRESH_INTERVAL_MS } from "./txDaily";

const symbols = { tsmc: "2330", taiex: FutureIds.TWSE, nasdaq: FutureIds.NASDAQ };
const easternDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric", timeZoneName: "shortOffset",
});

async function fetchComparisons(): Promise<ComparisonHistory[]> {
  const results = await Promise.allSettled(markets.map(async market => {
    const history: MarketHistory = await marketApi.getHistoryData(symbols[market]);
    const bars = history.data.flatMap(bar => {
      if (bar.l <= 0 || bar.c < bar.l || bar.c > bar.h) return [];
      const timestamp = bar.t * 1000;
      if (market === "nasdaq") {
        const fields = Object.fromEntries(easternDate.formatToParts(timestamp).map(part => [part.type, part.value]));
        const offset = Number(fields.timeZoneName.replace("GMT", ""));
        return [{ ...bar, closedAt: Date.UTC(+fields.year, +fields.month - 1, +fields.day, 16 - offset) }];
      }
      const date = getTaipeiDateTimeParts(timestamp);
      return date ? [{ ...bar, closedAt: Date.UTC(date.year, date.month - 1, date.day, 5, 30) }] : [];
    }).sort((a, b) => a.closedAt - b.closedAt);
    return { market, bars };
  }));
  return results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
}

export function useRegimeData() {
  const options = { refreshInterval: TX_DAILY_REFRESH_INTERVAL_MS, dedupingInterval: 30_000 };
  const tx = useSWR("guayao/tx-sessions", fetchTxSessions, options);
  const comparisons = useSWR("guayao/regime-comparisons", fetchComparisons, options);
  const intraday = useSWR("guayao/tx-quarters", async () => {
    const history: MarketHistory = await marketApi.getHistoryData(FutureIds.WTX, "15m");
    return history.data;
  }, options);
  return {
    sessions: tx.data,
    comparisons: comparisons.data ?? [],
    quarters: intraday.error ? [] : intraday.data ?? [],
    loading: tx.isLoading,
    refreshing: tx.isValidating || comparisons.isValidating || intraday.isValidating,
    error: tx.error !== undefined,
    refresh: () => void Promise.allSettled([tx.mutate(), comparisons.mutate(), intraday.mutate()]),
  };
}
