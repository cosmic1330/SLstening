/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import useTxDaily, { fetchTxDailyWindow, getTxDailyQueryWindows, parseTxDailyCsv } from "./txDaily";

const http = vi.hoisted(() => ({ fetch: vi.fn() }));
const swr = vi.hoisted(() => ({ useSWR: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: http.fetch }));
vi.mock("swr", () => ({ default: swr.useSWR }));
vi.mock("../../../hooks/useMarketSession", () => ({
  useFreshnessNow: (updatedAt: number | undefined) => updatedAt ?? 0,
  useMarketSession: () => "closed",
}));

const dailyCsv = [
  "交易日期,契約,到期月份(週別),交易時段,開盤價,最高價,最低價,收盤價,漲跌價,漲跌%,成交量,結算價",
  "資料說明：以下為期交所下載檔的欄位說明",
  "2026/12/01,TX,202612,一般,100,110,90,105,5,0.5,10,999",
  "2026/12/01,TX,202612,夜盤,101,111,91,106,6,0.6,11,1000",
  "2026/12/01,TX,202612W1,一般,102,112,92,107,7,0.7,12,1001",
  "2026/12/01,TX,202612/202701,一般,103,113,93,108,8,0.8,13,1002",
  "2026/12/01,TX,202701,一般,200,210,190,205,9,0.9,14,1999",
  "2026/12/02,TX,202612,一般,110,120,100,116,10,1,15,1000",
  "2026/12/02,TX,202701,一般,201,211,191,206,10,1,16,2000",
  "2026/12/04,TX,202612,一般,111,121,101,116,1,0.1,0,1001",
  "2026/12/03,TX,202612,一般,111,121,101,116,1,0.1,0,1001",
  "2026/12/03,TX,202701,一般,202,212,192,207,1,0.1,18,2001",
].join("\n");

describe("TX daily CSV parsing", () => {
  beforeEach(() => {
    http.fetch.mockReset();
    swr.useSWR.mockReset();
  });

  it("keeps only TX monthly contracts in the general session", () => {
    const bars = parseTxDailyCsv(dailyCsv);

    expect(bars.map(({ t, contract }) => [t, contract])).toEqual([
      [20261201, "202612"],
      [20261202, "202612"],
      [20261203, "202701"],
    ]);
  });

  it("ignores zero-volume rows and short explanatory rows", () => {
    const bars = parseTxDailyCsv(dailyCsv);

    expect(bars.some(({ t }) => t === 20261204)).toBe(false);
  });

  it("uses the raw close rather than settlement and carries a causal rollover adjustment", () => {
    const bars = parseTxDailyCsv(dailyCsv);

    expect(bars[1]).toMatchObject({ o: 110, h: 120, l: 100, c: 116, adjustment: 0 });
    expect(bars[2]).toMatchObject({ contract: "202701", c: 117, adjustment: -90 });
    expect(bars[2].c).not.toBe(2001);
  });

  it("rejects a rollover without a same-prior-date quote for the new contract", () => {
    const missingPriorNewQuote = [
      dailyCsv.split("\n")[0],
      "2026/12/01,TX,202612,一般,100,110,90,105,5,0.5,10,999",
      "2026/12/02,TX,202701,一般,201,211,191,207,10,1,16,2000",
    ].join("\n");

    expect(() => parseTxDailyCsv(missingPriorNewQuote)).toThrow("Missing prior-day TX rollover quote");
  });

  it("moves the query end back before the current Taipei day closes", () => {
    const beforeClose = getTxDailyQueryWindows(new Date("2026-12-04T05:49:00Z"));
    const afterClose = getTxDailyQueryWindows(new Date("2026-12-04T05:50:00Z"));

    expect(beforeClose[1].end).toBe("2026/12/03");
    expect(afterClose[1].end).toBe("2026/12/04");
    for (const window of [...beforeClose, ...afterClose]) {
      const span = (Date.parse(window.end.replace(/\//g, "-")) - Date.parse(window.start.replace(/\//g, "-"))) / 86_400_000;
      expect(span).toBeLessThanOrEqual(29);
    }
  });

  it("posts the official form fields through the Tauri HTTP client", async () => {
    http.fetch.mockResolvedValue({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0) });

    await fetchTxDailyWindow({ start: "2026/11/01", end: "2026/11/30" });

    expect(http.fetch).toHaveBeenCalledOnce();
    const [url, options] = http.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://www.taifex.com.tw/cht/3/futDataDown");
    expect(options.method).toBe("POST");
    const body = new URLSearchParams(String(options.body));
    expect(Object.fromEntries(body)).toMatchObject({
      down_type: "1",
      commodity_id: "TX",
      commodity_id2: "",
      queryStartDate: "2026/11/01",
      queryEndDate: "2026/11/30",
    });
  });

  it("makes retry call SWR mutate with revalidation enabled", () => {
    const mutate = vi.fn();
    swr.useSWR.mockReturnValue({ data: [], error: undefined, isLoading: false, isValidating: false, mutate });

    const { result } = renderHook(() => useTxDaily());
    act(() => result.current.retry());

    expect(mutate).toHaveBeenCalledWith();
  });
});
