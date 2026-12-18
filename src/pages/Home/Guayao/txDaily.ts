import { fetch } from "@tauri-apps/plugin-http";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { FutureIds } from "../../../types";
import { deriveMarketResourceState, type MarketResourceState } from "../../../utils/marketResourceState";
import { getTaipeiDateTimeParts, taipeiMinutesSinceMidnight } from "../../../utils/taipeiTime";
import { useFreshnessNow, useMarketSession } from "../../../hooks/useMarketSession";

export type TxDailyBar = {
  t: number;
  contract: string;
  o: number;
  h: number;
  l: number;
  c: number;
  adjustment: number;
};

export interface TxDailyQueryWindow {
  start: string;
  end: string;
}

const TAIFEX_DAILY_ENDPOINT = "https://www.taifex.com.tw/cht/3/futDataDown";
const DAILY_CLOSE_MINUTES = 13 * 60 + 50;
export const TX_DAILY_REFRESH_INTERVAL_MS = 15 * 60_000;
const TX_DAILY_SWR_KEY = "guayao/tx-daily";

type RawTxDailyBar = Omit<TxDailyBar, "adjustment">;

const finite = (value: string | undefined) => {
  if (value === undefined) return undefined;
  const normalized = value.replace(/,/g, "").trim();
  if (!normalized || normalized === "-" || normalized === "--") return undefined;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : undefined;
};

const parseDate = (value: string | undefined) => {
  if (!value) return undefined;
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 8) return undefined;
  const year = Number(digits.slice(0, 4));
  const month = Number(digits.slice(4, 6));
  const day = Number(digits.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  return year * 10_000 + month * 100 + day;
};

const parseCsvRows = (text: string) => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n") {
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = "";
    } else if (character !== "\r") {
      cell += character;
    }
  }

  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
};

const parseDocument = (text: string): RawTxDailyBar[] => {
  const rows = parseCsvRows(text);
  if (!rows.length) return [];
  const headers = rows[0].map((header) => header.replace(/^\uFEFF/, "").trim());
  const dateIndex = headers.findIndex(header => header === "交易日期" || header === "日期");
  const contractIndex = headers.indexOf("契約");
  const monthIndex = headers.findIndex(header => header.includes("到期月份"));
  const sessionIndex = headers.indexOf("交易時段");
  const openIndex = headers.indexOf("開盤價");
  const highIndex = headers.indexOf("最高價");
  const lowIndex = headers.indexOf("最低價");
  const closeIndex = headers.findIndex(header => header === "收盤價" || header === "最後成交價");
  const volumeIndex = headers.findIndex(header => header === "成交量" || header === "*成交量");

  if ([dateIndex, contractIndex, monthIndex, sessionIndex, openIndex, highIndex, lowIndex, closeIndex, volumeIndex].some((index) => index < 0)) {
    throw new Error("Invalid TAIFEX TX daily CSV columns");
  }

  const result: RawTxDailyBar[] = [];
  for (const row of rows.slice(1)) {
    const contractName = row[contractIndex]?.trim();
    const label = row[sessionIndex]?.trim();
    if (contractName !== "TX" || label !== "一般") continue;
    const contract = row[monthIndex]?.trim() ?? "";
    if (!/^\d{6}$/.test(contract) || Number(contract.slice(4, 6)) < 1 || Number(contract.slice(4, 6)) > 12) continue;
    const t = parseDate(row[dateIndex]);
    const o = finite(row[openIndex]);
    const h = finite(row[highIndex]);
    const l = finite(row[lowIndex]);
    const c = finite(row[closeIndex]);
    const volume = finite(row[volumeIndex]);
    if (t === undefined || o === undefined || h === undefined || l === undefined || c === undefined || volume === undefined ||
        volume <= 0 || l <= 0 || l > Math.min(o, c) || h < Math.max(o, c)) continue;
    result.push({ t, contract, o, h, l, c });
  }
  return result;
};

const addDays = (date: Date, days: number) => {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
};

const formatDate = (date: Date) => `${date.getUTCFullYear()}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${String(date.getUTCDate()).padStart(2, "0")}`;

export const getTxDailyQueryWindows = (now = new Date()): [TxDailyQueryWindow, TxDailyQueryWindow] => {
  const parts = getTaipeiDateTimeParts(now);
  if (!parts) throw new Error("Invalid Taipei date");
  const end = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (taipeiMinutesSinceMidnight(parts) < DAILY_CLOSE_MINUTES) end.setUTCDate(end.getUTCDate() - 1);
  return [
    { start: formatDate(addDays(end, -59)), end: formatDate(addDays(end, -30)) },
    { start: formatDate(addDays(end, -29)), end: formatDate(end) },
  ];
};

/** Parse official Big5 CSV documents and build a causally adjusted front-month series. */
export const parseTxDailyCsv = (documents: string | readonly string[]): TxDailyBar[] => {
  const raw = (typeof documents === "string" ? [documents] : documents).flatMap(parseDocument);
  const byDate = new Map<number, RawTxDailyBar[]>();
  for (const bar of raw) {
    const day = byDate.get(bar.t);
    if (day) day.push(bar);
    else byDate.set(bar.t, [bar]);
  }

  const selected = [...byDate.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, day]) => day.sort((left, right) => left.contract.localeCompare(right.contract))[0]);

  let adjustment = 0;
  let previous: RawTxDailyBar | undefined;
  return selected.map((bar) => {
    if (previous && previous.contract !== bar.contract) {
      const priorNew = byDate.get(previous.t)?.find(candidate => candidate.contract === bar.contract);
      if (!priorNew) {
        throw new Error(`Missing prior-day TX rollover quote for ${previous.contract} -> ${bar.contract}`);
      }
      adjustment += previous.c - priorNew.c;
    }
    previous = bar;
    return { t: bar.t, contract: bar.contract, o: bar.o + adjustment, h: bar.h + adjustment, l: bar.l + adjustment, c: bar.c + adjustment, adjustment };
  });
};

export const fetchTxDailyWindow = async (window: TxDailyQueryWindow) => {
  const body = new URLSearchParams({
    down_type: "1",
    commodity_id: "TX",
    commodity_id2: "",
    queryStartDate: window.start,
    queryEndDate: window.end,
  });
  const response = await fetch(TAIFEX_DAILY_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/csv,*/*" },
    body: body.toString(),
  });
  if (!response.ok) throw new Error(`TAIFEX TX daily request failed: ${response.status}`);
  return new TextDecoder("big5").decode(await response.arrayBuffer());
};

let dailyRequest: Promise<TxDailyBar[]> | undefined;
export const fetchTxDaily = () => dailyRequest ??= Promise.all(getTxDailyQueryWindows().map(fetchTxDailyWindow))
  .then(parseTxDailyCsv)
  .finally(() => { dailyRequest = undefined; });

export default function useTxDaily(): { bars: TxDailyBar[] | undefined; state: MarketResourceState; retry: () => void } {
  const [updatedAt, setUpdatedAt] = useState<number>();
  const marketSession = useMarketSession(FutureIds.WTX);
  const { data: bars, error, isLoading, isValidating, mutate } = useSWR<TxDailyBar[]>(TX_DAILY_SWR_KEY, fetchTxDaily, {
    revalidateOnFocus: false,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
    shouldRetryOnError: true,
    errorRetryInterval: TX_DAILY_REFRESH_INTERVAL_MS,
    dedupingInterval: TX_DAILY_REFRESH_INTERVAL_MS,
    refreshInterval: TX_DAILY_REFRESH_INTERVAL_MS,
    onSuccess: () => setUpdatedAt(Date.now()),
  });
  const now = useFreshnessNow(updatedAt, TX_DAILY_REFRESH_INTERVAL_MS, marketSession);
  const state = useMemo(() => deriveMarketResourceState({
    enabled: true,
    hasData: Boolean(bars?.length),
    resolved: bars !== undefined,
    isLoading,
    isValidating,
    error,
    updatedAt,
    marketSession,
    staleAfterMs: TX_DAILY_REFRESH_INTERVAL_MS,
    now,
  }), [bars, error, isLoading, isValidating, marketSession, now, updatedAt]);
  return { bars, state, retry: () => void mutate() };
}
