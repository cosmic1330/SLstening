/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import useMarketDataStore from "../../../store/MarketData.store";
import { FutureIds } from "../../../types";
import Guayao from ".";
import type { useRegimeData } from "./regimeData";
import type { TxDailyBar, TxSessionBar } from "./txDaily";

const mock = vi.hoisted(() => ({ history: vi.fn(), quarters: vi.fn(), regime: vi.fn<typeof useRegimeData>() }));
vi.mock("@tauri-apps/api/core", async importOriginal => ({
  ...await importOriginal<typeof import("@tauri-apps/api/core")>(),
  // JSDOM has no native market subscription. The tests feed the real quote store.
  invoke: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("./txDaily", async importOriginal => ({ ...await importOriginal<typeof import("./txDaily")>(), default: mock.history }));
vi.mock("./useTxQuarters", () => ({ useTxQuarters: mock.quarters }));
vi.mock("./regimeData", () => ({ useRegimeData: mock.regime }));

beforeEach(async () => {
  mock.quarters.mockReturnValue({ data: [], mutate: vi.fn() });
  mock.regime.mockReturnValue({ sessions: undefined, comparisons: [], quarters: [], loading: false,
    refreshing: false, error: false, refresh: vi.fn() });
  await i18n.changeLanguage("zh-tw");
});

afterEach(() => {
  useMarketDataStore.getState().clearTick(FutureIds.WTX);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ready = { phase: "ready", freshness: "fresh", isRefreshing: false, marketSession: "closed" };
const closes = [...Array.from({ length: 14 }, (_, i) => 1000 - i * 4), 950, 960, 961];
const bars: TxDailyBar[] = closes.map((c, i) => ({
  t: 20261102 + i, contract: "202611", o: c + 1, h: c + 10, l: c - 10, c, adjustment: 0,
}));

it("animates the first master's cast and freezes the reversal level and distance", async () => {
  const now = Date.parse("2026-11-16T16:05:00+08:00");
  vi.spyOn(Date, "now").mockReturnValue(now);
  mock.history.mockReturnValue({ bars: bars.slice(0, 15), state: ready, retry: vi.fn() });
  const quarter = (time: string, price: number) => ({
    t: Date.parse(`2026-11-16T${time}:00+08:00`) / 1000, o: price, h: price, l: price, c: price, v: 1,
  });
  mock.quarters.mockReturnValue({ data: [
    quarter("13:45", 950),
    ...["15:15", "15:30", "15:45", "16:00"].map(time => quarter(time, 955)),
  ], mutate: vi.fn() });
  const tick = {
    id: FutureIds.WTX, ts: now / 1000, price: 956, previousClose: 950, changePercent: 0,
    timestamps: [now / 1000 - 3600, now / 1000 - 900], avgPrices: [950, 952], closes: [950, 952],
  };
  useMarketDataStore.getState().updateTick(tick);
  render(<Guayao />);

  const panel = within(screen.getByRole("region", { name: "台指期擲杯" }));
  fireEvent.click(panel.getByRole("button", { name: "擲杯" }));
  expect(screen.getByRole("img", { name: "兩枚筊杯翻落" })).toBeTruthy();
  act(() => useMarketDataStore.getState().updateTick({ ...tick, price: 963 }));
  expect(await screen.findByRole("heading", { name: "大師一號擲杯報告" }, { timeout: 3500 })).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "市場現在在哪" })).getByText("956 點")).toBeTruthy();
  expect(screen.getByRole("region", { name: "接下來可能往哪走" })).toBeTruthy();
  const reversal = within(screen.getByRole("region", { name: "轉折觀察" }));
  expect(reversal.getByText(/961 點/)).toBeTruthy();
  expect(reversal.getByText(/還差 5 點/)).toBeTruthy();
  expect(reversal.getByText(/日盤收盤確認/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "返回大師一號" }));
  expect(screen.getByRole("button", { name: "擲杯" })).toBeTruthy();
});

it("shows the official reversal threshold without comparing an unaligned intraday quote", () => {
  vi.stubGlobal("matchMedia", vi.fn((media: string) => ({
    matches: media === "(prefers-reduced-motion: reduce)", media,
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })));
  const now = Date.parse("2026-11-16T16:05:00+08:00");
  vi.spyOn(Date, "now").mockReturnValue(now);
  mock.history.mockReturnValue({ bars: bars.slice(0, 15), state: ready, retry: vi.fn() });
  useMarketDataStore.getState().updateTick({
    id: FutureIds.WTX, ts: now / 1000, price: 965, previousClose: 950, changePercent: 0,
    timestamps: [], avgPrices: [], closes: [],
  });
  render(<Guayao />);
  fireEvent.click(screen.getByRole("button", { name: "擲杯" }));
  const reversal = within(screen.getByRole("region", { name: "轉折觀察" }));
  expect(reversal.getByText(/961 點/)).toBeTruthy();
  expect(reversal.getByText(/尚未確認報價基準/)).toBeTruthy();
  expect(reversal.queryByText(/已達|還差/)).toBeNull();
});

it("animates the second master's cast and opens a report with the captured side and market levels", async () => {
  const now = Date.parse("2026-12-11T10:00:00+08:00");
  vi.spyOn(Date, "now").mockReturnValue(now);
  mock.history.mockReturnValue({ bars, state: ready, retry: vi.fn() });
  const tick = {
    id: FutureIds.WTX, ts: now / 1000, price: 2005, previousClose: 1990, changePercent: 0,
    timestamps: [now / 1000 - 3600, now / 1000 - 900], avgPrices: [1999, 2000], closes: [1999, 2000],
  };
  useMarketDataStore.getState().updateTick(tick);
  render(<Guayao />);
  fireEvent.click(screen.getByRole("button", { name: "大師二號" }));
  fireEvent.click(screen.getByRole("button", { name: "波段空" }));
  fireEvent.click(screen.getByRole("button", { name: "擲杯" }));
  expect(screen.queryByRole("heading", { name: "大師二號擲杯報告" })).toBeNull();
  expect(screen.getByRole("img", { name: "兩枚筊杯翻落" })).toBeTruthy();
  act(() => useMarketDataStore.getState().updateTick({ ...tick, price: 1998 }));

  expect(await screen.findByRole("heading", { name: "大師二號擲杯報告" }, { timeout: 3500 })).toBeTruthy();
  expect(screen.getByText("行情偏上，和這次看空的方向相反")).toBeTruthy();
  const location = within(screen.getByRole("region", { name: "市場現在在哪" }));
  expect(location.getByText("2,005 點")).toBeTruthy();
  expect(location.getByText(/高於區間上緣 5 點/)).toBeTruthy();
  const scenarios = within(screen.getByRole("region", { name: "接下來可能往哪走" }));
  expect(scenarios.getByText("往上突破")).toBeTruthy();
  expect(scenarios.getByText("留在區間")).toBeTruthy();
  expect(scenarios.getByText("往下跌破")).toBeTruthy();
  expect(screen.getByRole("region", { name: "波段背景 · 3～5 個交易日" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "返回大師二號" }));
  expect(screen.getByRole("button", { name: "波段空", pressed: true })).toBeTruthy();
  expect(screen.getByRole("button", { name: "擲杯" })).toBeTruthy();
});

it("opens the report directly for reduced motion and explains missing price history", () => {
  vi.stubGlobal("matchMedia", vi.fn((media: string) => ({
    matches: media === "(prefers-reduced-motion: reduce)", media,
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })));
  const now = Date.parse("2026-12-11T08:46:00+08:00");
  vi.spyOn(Date, "now").mockReturnValue(now);
  mock.history.mockReturnValue({ bars, state: ready, retry: vi.fn() });
  useMarketDataStore.getState().updateTick({
    id: FutureIds.WTX, ts: now / 1000, price: 2005, previousClose: 1990, changePercent: 0,
    timestamps: [now / 1000], avgPrices: [2005], closes: [2005],
  });
  render(<Guayao />);
  fireEvent.click(screen.getByRole("button", { name: "大師二號" }));
  fireEvent.click(screen.getByRole("button", { name: "擲杯" }));
  expect(screen.queryByRole("img", { name: "兩枚筊杯翻落" })).toBeNull();
  expect(screen.getByRole("heading", { name: "大師二號擲杯報告" })).toBeTruthy();
  expect(screen.getByText("同一盤的取樣還太少，暫時無法畫出區間。")).toBeTruthy();
});

it("loads quotes on a closed market and allows both masters to cast a dated replay", async () => {
  const now = Date.parse("2026-12-12T15:00:00+08:00");
  const quoteAt = Date.parse("2026-12-12T05:00:00+08:00");
  vi.spyOn(Date, "now").mockReturnValue(now);
  vi.stubGlobal("matchMedia", vi.fn((media: string) => ({
    matches: media === "(prefers-reduced-motion: reduce)", media,
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })));
  vi.mocked(invoke).mockClear();
  mock.history.mockReturnValue({ bars, state: ready, retry: vi.fn() });
  render(<Guayao />);

  await waitFor(() => expect(invoke).toHaveBeenCalledWith("subscribe_stock", { symbol: FutureIds.WTX }));
  act(() => useMarketDataStore.getState().updateTick({
    id: FutureIds.WTX, ts: quoteAt / 1000, price: 2005, previousClose: 1990, changePercent: 0,
    timestamps: [quoteAt / 1000 - 3600, quoteAt / 1000 - 900], avgPrices: [1999, 2000], closes: [1999, 2000],
  }));
  const panel = within(screen.getByRole("region", { name: "台指期擲杯" }));
  fireEvent.click(panel.getByRole("button", { name: "擲杯" }));
  expect(screen.getByRole("heading", { name: "大師一號擲杯報告" })).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "市場現在在哪" })).getByText("2,005 點")).toBeTruthy();
  expect(screen.getByText(/最近行情回看.*2026\/12\/12/)).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "大師二號" }));
  fireEvent.click(screen.getByRole("button", { name: "擲杯" }));
  expect(screen.getByRole("heading", { name: "大師二號擲杯報告" })).toBeTruthy();
  expect(screen.getByText(/最近行情回看.*2026\/12\/12/)).toBeTruthy();
  expect(screen.getByRole("heading", { name: "回看當時的三種情境" })).toBeTruthy();
});

it("opens the second master's report and returns to the first master's reading", () => {
  mock.history.mockReturnValue({ bars, state: ready, retry: vi.fn() });
  render(<Guayao />);

  fireEvent.click(screen.getByRole("button", { name: "大師二號" }));
  expect(screen.getByRole("heading", { level: 1, name: "台指期波段進場評估" })).toBeTruthy();
  expect(screen.getByText("用週線、日線和小時線評估未來 3～5 個交易日的做多時機，並試算進場區間、失效價與目標價。")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "接下來 3～5 個交易日，值得進場嗎？" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "目前卦象" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "大師一號" }));
  expect(screen.getByRole("region", { name: "目前卦象" })).toBeTruthy();
});

it("switches between the original long report and the short report for the same market data", () => {
  const cutoff = Date.parse("2026-10-23T13:45:00+08:00");
  vi.spyOn(Date, "now").mockReturnValue(cutoff);
  const day: TxSessionBar[] = Array.from({ length: 85 }, (_, index) => {
    const c = 2000 - 2 * index;
    const closedAt = cutoff + (index - 84) * 86_400_000;
    return {
      t: Number(new Date(closedAt).toISOString().slice(0, 10).replace(/-/g, "")),
      closedAt, session: "day", contract: "202611", o: c, c, adjustment: 0,
      h: index < 65 ? c + 10 : index >= 82 ? 1838 : c + 4,
      l: index < 65 ? c - 10 : index === 80 ? 1810 : c - 4,
      volume: index === 84 ? 150 : 100,
    };
  });
  const quarters = Array.from({ length: 8 }, (_, index) => {
    const c = 1839 - index;
    return { t: cutoff / 1000 - (7 - index) * 900, o: c, h: c + 1, l: c - 1, c, v: 100 };
  });
  mock.history.mockReturnValue({ bars, state: ready, retry: vi.fn() });
  const regime = {
    sessions: { day, night: [] }, quarters, loading: false, refreshing: false, error: false, refresh: vi.fn(),
    comparisons: [{ market: "tsmc" as const, bars: day.map(bar => ({ ...bar, v: bar.volume })) }],
  };
  mock.regime.mockReturnValue(regime);
  const view = render(<Guayao />);
  fireEvent.click(screen.getByRole("button", { name: "大師二號" }));

  const choices = within(screen.getByRole("group", { name: "波段方向" }));
  const decision = within(screen.getByRole("region", { name: "接下來 3～5 個交易日，值得進場嗎？" }));
  const long = choices.getByRole("button", { name: "波段多", pressed: true });
  expect(decision.getByText("等待")).toBeTruthy();
  expect(screen.getByText("往上先看到哪裡")).toBeTruthy();

  fireEvent.click(choices.getByRole("button", { name: "波段空", pressed: false }));
  expect(choices.getByRole("button", { name: "波段空", pressed: true })).toBeTruthy();
  expect(decision.getByText("持有")).toBeTruthy();
  expect(decision.queryByText("空手")).toBeNull();
  expect(screen.getByText("1,830–1,836")).toBeTruthy();
  expect(screen.getByText("1,839")).toBeTruthy();
  expect(screen.getByText("1,810")).toBeTruthy();
  expect(screen.getByText("賣出放空區間")).toBeTruthy();
  expect(screen.getByText("買入回補目標")).toBeTruthy();
  expect(screen.getByText("買入回補停損")).toBeTruthy();
  expect(screen.getByText(/小時線走低、其他市場跟跌/)).toBeTruthy();
  expect(screen.getByText(/以最新完整小時線收盤 1,832 點計算/)).toBeTruthy();

  const evening = cutoff + 195 * 60_000;
  vi.mocked(Date.now).mockReturnValue(evening);
  const eveningQuotes = quarters.map((_, index) => {
    const c = 1900 - index;
    return { t: evening / 1000 - (7 - index) * 900, o: c, h: c + 1, l: c - 1, c, v: 100 };
  });
  mock.regime.mockReturnValue({ ...regime, quarters: [quarters[7], ...eveningQuotes] });
  view.rerender(<Guayao />);
  expect(decision.getByText("等待")).toBeTruthy();
  expect(decision.queryByText("持有")).toBeNull();
  expect(decision.getByText(/1,893 點已到或越過波段失效價 1,839 點/)).toBeTruthy();
  expect(screen.getByText(/最新完整小時線收盤 1,893 點已到或超過失效價/)).toBeTruthy();

  fireEvent.click(long);
  expect(choices.getByRole("button", { name: "波段多", pressed: true })).toBeTruthy();
  expect(decision.getByText("等待")).toBeTruthy();
  expect(screen.getByText("往上先看到哪裡")).toBeTruthy();
});

it("shows the official daily scope, explained hexagram and frozen alert, then marks its confirmation", () => {
  mock.history.mockReturnValue({ bars: bars.slice(0, 15), state: ready, retry: vi.fn() });
  const view = render(<Guayao />);

  expect(screen.getByRole("heading", { level: 1, name: "台指期短線轉折判讀" })).toBeTruthy();
  expect(screen.getByText("依期交所日盤收盤行情推算卦象與行情階段，找出未來 3 個交易日的轉多或轉空門檻。")).toBeTruthy();
  const current = within(screen.getByRole("region", { name: "目前卦象" }));
  expect(current.getByRole("heading", { name: "師卦" })).toBeTruthy();
  expect(current.getByRole("img", { name: "師卦的地景插圖" })).toBeTruthy();
  expect(current.getByText(/帶領眾人/)).toBeTruthy();
  expect(current.getByText("上一次是坤卦，這次 1 爻由陰轉陽。")).toBeTruthy();
  expect(current.getByText("收盤轉為高於前收。")).toBeTruthy();
  expect(current.queryByText("近期收盤走勢")).toBeNull();
  expect(current.queryByText(/最近 16 個交易日/)).toBeNull();
  const levels = within(current.getByRole("region", { name: "關鍵點位" }));
  expect(levels.getByText("最新日盤收盤")).toBeTruthy();
  expect(levels.getByText("950 點")).toBeTruthy();
  expect(levels.queryByText("961 點")).toBeNull();
  const phase = within(current.getByRole("region", { name: "行情階段" }));
  expect(phase.getByRole("heading", { name: "四爻 · 反向試探" })).toBeTruthy();
  expect(getComputedStyle(phase.getByText("留意轉多")).color).toBe("rgb(255, 82, 82)");
  const steps = within(phase.getByRole("list", { name: "六爻行情階段" }));
  expect(steps.getAllByRole("listitem")).toHaveLength(6);
  expect(steps.getByText("反向試探").closest("li")?.getAttribute("aria-current")).toBe("step");
  expect(phase.getByText(/原本是跌勢，這次收盤往上走/)).toBeTruthy();

  const forecast = within(screen.getByRole("region", { name: "本次觀察 · 未來 3 個交易日" }));
  expect(forecast.getByText("衰轉盛提醒")).toBeTruthy();
  expect(getComputedStyle(forecast.getByText("留意轉多")).color).toBe("rgb(255, 82, 82)");
  expect(forecast.getByText("本次觀察門檻")).toBeTruthy();
  expect(forecast.getByText("961 點")).toBeTruthy();
  expect(forecast.getByText(/日盤收盤 950 點，距觀察價 11 點/)).toBeTruthy();

  mock.history.mockReturnValue({ bars: bars.slice(0, 16), state: ready, retry: vi.fn() });
  view.rerender(<Guayao />);
  const continuing = within(screen.getByRole("region", { name: "本次觀察 · 未來 2 個交易日" }));
  expect(continuing.getByText("延續觀察")).toBeTruthy();
  expect(continuing.getByText("961 點")).toBeTruthy();
  expect(continuing.getByText("2026-11-16 收盤後設定")).toBeTruthy();

  mock.history.mockReturnValue({ bars, state: ready, retry: vi.fn() });
  view.rerender(<Guayao />);
  const confirmed = within(current.getByRole("region", { name: "已確認的轉折" }));
  expect(current.getByText(/卦象未變/)).toBeTruthy();
  expect(phase.getByRole("heading", { name: "上爻 · 轉折成立" })).toBeTruthy();
  expect(steps.getByText("轉折成立").closest("li")?.getAttribute("aria-current")).toBe("step");
  expect(getComputedStyle(phase.getByText("轉多")).color).toBe("rgb(255, 82, 82)");
  expect(phase.getByText(/第 2 個交易日確認反轉/)).toBeTruthy();
  expect(confirmed.getByText("確認收盤")).toBeTruthy();
  expect(confirmed.getByText("2026-11-18").getAttribute("datetime")).toBe("2026-11-18");
  expect(confirmed.getByText("2026-11-16 設定")).toBeTruthy();
});

it("shows the hourly crossing alongside the daily watch without marking a daily reversal", () => {
  const quote = (dateTime: string, p: number) => ({ t: Date.parse(dateTime) / 1000, o: p, h: p, l: p, c: p, v: 1 });
  mock.history.mockReturnValue({ bars: bars.slice(0, 15), state: ready, retry: vi.fn() });
  mock.quarters.mockReturnValue({ data: [
    quote("2026-11-16T13:45:00+08:00", 950),
    ...["15:15", "15:30", "15:45", "16:00"].map(hm => quote(`2026-11-16T${hm}:00+08:00`, 962)),
  ] });
  render(<Guayao />);

  const intraday = within(screen.getByRole("region", { name: "小時線觀察" }));
  const scenarioList = intraday.getByRole("list");
  const scenarios = within(scenarioList);
  expect(scenarios.getAllByRole("listitem")).toHaveLength(3);
  expect(scenarios.getByText(/收在 961 點或更高/).closest("li")?.getAttribute("aria-current")).toBe("true");
  expect(scenarios.getByText(/收在 956～960 點/).closest("li")?.hasAttribute("aria-current")).toBe(false);
  expect(scenarios.getByText(/收在 955 點或更低/)).toBeTruthy();
  const hourlyClose = intraday.getByText("962 點");
  expect(hourlyClose.compareDocumentPosition(scenarioList) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByRole("region", { name: "已確認的轉折" })).toBeNull();
});

it.each([
  ["zh-tw", /歷史驗證/],
  ["en", /historical results|backtested/i],
])("omits historical verification in %s", async (language, historicalCopy) => {
  await i18n.changeLanguage(language);
  mock.history.mockReturnValue({ bars: bars.slice(0, 15), state: ready, retry: vi.fn() });
  render(<Guayao />);

  expect(screen.queryByText(historicalCopy)).toBeNull();
});

it("lets the reader expand earlier alerts separately from the current watch", () => {
  const afterRoll = { ...bars[15], contract: "202612", adjustment: 10 };
  mock.history.mockReturnValue({ bars: [...bars.slice(0, 15), afterRoll], state: ready, retry: vi.fn() });
  render(<Guayao />);

  const summary = screen.getByText("先前提醒");
  const disclosure = summary.closest("details")!;
  expect(disclosure.open).toBe(false);
  fireEvent.click(summary);
  expect(disclosure.open).toBe(true);
  expect(within(disclosure).getByText("期貨換月，原提醒已結束")).toBeTruthy();
});

it("distinguishes a newly calculated watch level from the earlier confirmed downside threshold", () => {
  const rising = [...Array.from({ length: 15 }, (_, i) => 1000 + i * 5), 1058];
  const reversed = rising.map((c, i) => ({ ...bars[i], o: c + 1, h: c + 10, l: c - 10, c }));
  mock.history.mockReturnValue({ bars: reversed, state: ready, retry: vi.fn() });
  render(<Guayao />);

  const phase = within(screen.getByRole("region", { name: "行情階段" }));
  expect(getComputedStyle(phase.getByText("轉空")).color).toBe("rgb(105, 240, 174)");
  const forecast = within(screen.getByRole("region", { name: "本次觀察 · 未來 3 個交易日" }));
  const levels = within(screen.getByRole("region", { name: "已確認的轉折" }));
  expect(forecast.getByText("本次觀察門檻")).toBeTruthy();
  expect(forecast.getByText("1,047 點")).toBeTruthy();
  expect(forecast.getByText("2026-11-17 收盤後設定")).toBeTruthy();
  expect(forecast.queryByText("1,059 點")).toBeNull();
  expect(getComputedStyle(levels.getByText("已確認的轉空門檻")).color).toBe("rgb(105, 240, 174)");
  expect(levels.getByText("1,059 點")).toBeTruthy();
  expect(levels.getByText("2026-11-16 設定")).toBeTruthy();
  expect(levels.getByText("1,058 點")).toBeTruthy();
  expect(levels.getByText("2026-11-17")).toBeTruthy();
  expect(levels.queryByText("1,047 點")).toBeNull();
  expect(phase.queryByText(/能否維持/)).toBeNull();
});

it("explains the five changed lines from Qian to Bo and labels the current position separately", () => {
  const risingCloses = Array.from({ length: 15 }, (_, i) => 1000 + i * 4);
  const rising = risingCloses.map((c, i) => ({ ...bars[i], o: c - 1, h: c + 8, l: c - 12, c }));
  const reversal = { ...bars[15], o: 1045, h: 1051, l: 1037, c: 1039 };
  mock.history.mockReturnValue({ bars: [...rising, reversal], state: ready, retry: vi.fn() });
  render(<Guayao />);

  const current = within(screen.getByRole("region", { name: "目前卦象" }));
  expect(current.getByRole("heading", { name: "剝卦" })).toBeTruthy();
  expect(current.getByText("上一次是乾卦，這次 5 爻由陽轉陰。")).toBeTruthy();
  expect(current.queryByText(/本卦/)).toBeNull();
  expect(current.getByText("金線 · 變動的爻")).toBeTruthy();
  expect(current.getByText("圓點 · 目前爻位")).toBeTruthy();
  expect(current.getByRole("heading", { name: "上爻 · 轉折成立" })).toBeTruthy();
});

it("shows the neutral artwork if there is too little history to read any hexagram", () => {
  mock.history.mockReturnValue({ bars: bars.slice(0, 2), state: ready, retry: vi.fn() });
  render(<Guayao />);

  const current = within(screen.getByRole("region", { name: "目前卦象" }));
  expect(current.getByRole("heading", { name: "目前未定卦" })).toBeTruthy();
  expect(current.getByRole("img", { name: "未定卦的霧景插圖" })).toBeTruthy();
  expect(screen.getByText("觀望")).toBeTruthy();
  expect(screen.queryByText("卦象怎麼判定？")).toBeNull();
});

it("leaves the market stage open when a hexagram is readable but prices lack direction", () => {
  const flat = bars.map(bar => ({ ...bar, o: 1000, h: 1010, l: 990, c: 1000 }));
  mock.history.mockReturnValue({ bars: flat, state: ready, retry: vi.fn() });
  render(<Guayao />);

  expect(screen.getByRole("heading", { name: "坤卦" })).toBeTruthy();
  const phase = within(screen.getByRole("region", { name: "行情階段" }));
  expect(phase.getByText(/階段待定/)).toBeTruthy();
  expect(phase.getAllByRole("listitem").every(item => !item.hasAttribute("aria-current"))).toBe(true);
  expect(screen.queryByText("本次觀察門檻")).toBeNull();
});

it("offers a retry if the app can't load the exchange daily data", () => {
  const retry = vi.fn();
  mock.history.mockReturnValue({ bars: undefined, state: {
    phase: "error", freshness: "unknown", isRefreshing: false, marketSession: "closed", error: new Error("network error"),
  }, retry });
  render(<Guayao />);

  fireEvent.click(within(screen.getByRole("alert")).getByRole("button"));
  expect(retry).toHaveBeenCalledOnce();
});
