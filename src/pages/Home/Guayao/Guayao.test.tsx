/** @vitest-environment jsdom */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import Guayao from ".";
import type { TxDailyBar } from "./txDaily";

const mock = vi.hoisted(() => ({ history: vi.fn() }));
vi.mock("./txDaily", async importOriginal => ({ ...await importOriginal<typeof import("./txDaily")>(), default: mock.history }));

beforeEach(async () => { await i18n.changeLanguage("zh-tw"); });

const ready = { phase: "ready", freshness: "fresh", isRefreshing: false, marketSession: "closed" };
const closes = [...Array.from({ length: 14 }, (_, i) => 1000 - i * 4), 950, 960, 961];
const bars: TxDailyBar[] = closes.map((c, i) => ({
  t: 20261102 + i, contract: "202611", o: c + 1, h: c + 10, l: c - 10, c, adjustment: 0,
}));

it("opens the second master's report and returns to the first master's reading", () => {
  mock.history.mockReturnValue({ bars, state: ready, retry: vi.fn() });
  render(<Guayao />);

  fireEvent.click(screen.getByRole("button", { name: "大師二號" }));
  expect(screen.getByRole("heading", { name: "接下來 3～5 個交易日，值得進場嗎？" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "目前卦象" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "大師一號" }));
  expect(screen.getByRole("region", { name: "目前卦象" })).toBeTruthy();
});

it("shows the official daily scope, explained hexagram and frozen alert, then marks its confirmation", () => {
  mock.history.mockReturnValue({ bars: bars.slice(0, 15), state: ready, retry: vi.fn() });
  const view = render(<Guayao />);

  expect(screen.getByRole("heading", { name: "八卦易經 × 台指期" })).toBeTruthy();
  expect(screen.getByText("期交所日盤收盤 · 觀察未來 3 個交易日")).toBeTruthy();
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

it("explains the difference between alerts and actual market reversals in the historical results", () => {
  mock.history.mockReturnValue({ bars, state: ready, retry: vi.fn() });
  render(<Guayao />);

  const summary = screen.getByText("查看歷史驗證");
  fireEvent.click(summary);
  const results = within(summary.closest("details")!);

  expect(results.getByText(/2025 年的 138 個交易日/)).toBeTruthy();
  const turnUp = within(results.getByText("轉多（從跌變漲）").closest("li")!);
  expect(turnUp.getByText("47 個測試日中，有 22 次真的轉向。")).toBeTruthy();
  expect(turnUp.getByText(/頁面顯示 26 次「衰轉盛提醒」。\s*其中 16 次後來真的轉向。/)).toBeTruthy();
  const turnDown = within(results.getByText("轉空（從漲變跌）").closest("li")!);
  expect(turnDown.getByText("91 個測試日中，有 28 次真的轉向。")).toBeTruthy();
  expect(turnDown.getByText("頁面顯示 0 次「盛轉衰提醒」。")).toBeTruthy();
  expect(results.getByText(/機率達到 50%，頁面才會顯示提醒/)).toBeTruthy();
  expect(results.getByText(/接下來 3 個交易日.*每個測試日都有自己的轉折價位/)).toBeTruthy();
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
