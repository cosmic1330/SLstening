/** @vitest-environment jsdom */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { cloneElement, Suspense, useState, type ReactElement } from "react";
import { expect, it, vi } from "vitest";
import { DealsContext } from "../../../context/DealsContext";
import i18n from "../../../i18n";
import { UrlTaPerdOptions, type TaType } from "../../../types";
import ChartMenu from "../GlassBar/ChartMenu";
import { CHART_CONFIG } from "../constants/chartConfig";
import GapRetracementChart from "./GapRetracementChart";

vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  ResponsiveContainer: ({ children }: { children: ReactElement<{ width: number; height: number }> }) =>
    cloneElement(children, { width: 720, height: 280 }),
}));

const bars: TaType = [
  { t: 20261208, o: 88, h: 90, l: 85, c: 89, v: 20 },
  { t: 20261209, o: 100, h: 105, l: 100, c: 104, v: 25 },
  { t: 20261210, o: 105, h: 120, l: 104, c: 115, v: 23 },
  { t: 20261211, o: 115, h: 116, l: 105, c: 107, v: 24 },
  { t: 20261214, o: 106, h: 106, l: 96, c: 99, v: 30 },
  { t: 20261215, o: 99, h: 104, l: 98, c: 102, v: 28 },
];

function AnalysisCharts() {
  const [current, setCurrent] = useState(CHART_CONFIG.findIndex(chart => chart.id === "ma"));
  return (
    <DealsContext.Provider value={bars}>
      <ChartMenu current={current} goToSlide={setCurrent} perd={UrlTaPerdOptions.Day} />
      <Suspense>
        {CHART_CONFIG[current].component({
          perd: UrlTaPerdOptions.Day, visibleCount: bars.length, rightOffset: 0,
        })}
      </Suspense>
    </DealsContext.Provider>
  );
}

it("opens Gap Rebound as its own candlestick chart with five levels and three fixed stages", async () => {
  await i18n.changeLanguage("zh-TW");
  render(<AnalysisCharts />);
  expect(screen.queryByRole("region", { name: "缺口反彈" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "選擇分析圖表" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "缺口反彈" }));

  const region = await screen.findByRole("region", { name: "缺口反彈" }, { timeout: 5000 });
  const chart = within(region);
  expect(chart.queryByRole("slider")).toBeNull();
  expect(chart.queryByRole("combobox")).toBeNull();
  expect(chart.getByText("最新收盤")).toBeTruthy();
  expect(chart.getByText("第一關 · 0.382")).toBeTruthy();
  expect(chart.getByText("105.168", { selector: "p" })).toBeTruthy();
  expect(chart.getByText("還差 3.168")).toBeTruthy();
  expect(chart.getByText("紅色缺口 90～100")).toBeTruthy();
  expect(region.querySelector(".recharts-reference-area-rect")).toBeTruthy();
  const decline = region.querySelector(".rebound-decline line")!;
  expect(Number(decline.getAttribute("x1"))).toBeLessThan(Number(decline.getAttribute("x2")));
  expect(Number(decline.getAttribute("y1"))).toBeLessThan(Number(decline.getAttribute("y2")));
  expect(region.querySelectorAll(".recharts-rectangle").length).toBeGreaterThanOrEqual(bars.length * 2);
  expect(region.querySelectorAll("[data-ratio]")).toHaveLength(5);
  expect(chart.getByText("下一關").closest(".MuiPaper-root")?.textContent).toContain("105.168");
  expect(chart.getAllByText("未到達")).toHaveLength(2);
});

it("waits for price to touch the gap before showing an upward reference price", async () => {
  await i18n.changeLanguage("zh-TW");
  render(<DealsContext.Provider value={bars.slice(0, 4)}><GapRetracementChart /></DealsContext.Provider>);
  expect(screen.getByRole("status").textContent).toContain("價格還沒跌到紅色缺口");
  expect(screen.queryByText("第一關 · 0.382")).toBeNull();
});

it("drags the candles into history and back, hiding levels before the first touch", async () => {
  await i18n.changeLanguage("zh-TW");
  const { container } = render(<DealsContext.Provider value={bars}><GapRetracementChart /></DealsContext.Provider>);
  const plot = container.querySelector(".recharts-wrapper")!.parentElement!;
  plot.setPointerCapture = vi.fn();
  Object.defineProperty(plot, "clientWidth", { value: 835 });
  fireEvent(plot, new MouseEvent("pointerdown", { bubbles: true, clientX: 20 }));
  fireEvent(plot, new MouseEvent("pointermove", { bubbles: true, clientX: 220 }));
  expect(screen.getByText("回看至 2026-12-11")).toBeTruthy();
  expect(container.querySelector("[data-ratio]")).toBeNull();
  fireEvent(plot, new MouseEvent("pointermove", { bubbles: true, clientX: 20 }));
  expect(screen.getByText("最新 2026-12-15")).toBeTruthy();
  expect(container.querySelectorAll("[data-ratio]")).toHaveLength(5);
});

it("snaps the blue marker to a candle high, recalculates the hits, and restores the original high", async () => {
  await i18n.changeLanguage("zh-TW");
  const { container } = render(<DealsContext.Provider value={bars}><GapRetracementChart /></DealsContext.Provider>);
  const marker = screen.getByLabelText("拖曳藍點調整高點");
  marker.setPointerCapture = vi.fn();
  marker.hasPointerCapture = vi.fn(() => true);
  const candle = container.querySelector(".rebound-decline line")!;
  const start = Number(candle.getAttribute("x1"));
  const low = Number(candle.getAttribute("x2"));
  fireEvent(marker, new MouseEvent("pointerdown", { bubbles: true, clientX: start }));
  fireEvent(marker, new MouseEvent("pointermove", { bubbles: true, clientX: (start + low) / 2 }));
  expect(screen.getByText(/下跌前高點 116（2026-12-11）/)).toBeTruthy();
  expect(screen.getByText("103.64", { selector: "p" })).toBeTruthy();
  expect(screen.getAllByText("已到達")).toHaveLength(1);
  expect(screen.getByText("最新 2026-12-15")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "恢復自動高點" }));
  expect(screen.getByText(/下跌前高點 120（2026-12-10）/)).toBeTruthy();
  expect(screen.getAllByText("未到達")).toHaveLength(2);
});

it("reveals an offscreen high without moving the replay date", async () => {
  await i18n.changeLanguage("zh-TW");
  const dates = Array.from({ length: 73 }, (_, index) =>
    Number(new Date(Date.UTC(2026, 11, 11 + index)).toISOString().slice(0, 10).replace(/-/g, "")));
  const series = [
    ...bars.slice(0, 3),
    ...dates.slice(0, 72).map(t => ({
      t, o: 105, h: 110, l: 104, c: 108, v: 24,
    })),
    { t: dates[72], o: 104, h: 106, l: 96, c: 100, v: 30 },
  ];
  render(<DealsContext.Provider value={series}><GapRetracementChart /></DealsContext.Provider>);
  expect(screen.queryByLabelText("拖曳藍點調整高點")).toBeNull();
  const latest = screen.getByText(/^最新 \d/).textContent;
  fireEvent.click(screen.getByRole("button", { name: "顯示高點" }));
  expect(screen.getByLabelText("拖曳藍點調整高點")).toBeTruthy();
  expect(screen.getByText(/^最新 \d/).textContent).toBe(latest);
  expect(screen.queryByRole("button", { name: "顯示高點" })).toBeNull();
});

it("replays only the bars seen at the selected time, including before a later breakdown", async () => {
  await i18n.changeLanguage("zh-TW");
  const series = [
    ...bars,
    { t: 20261216, o: 103, h: 108, l: 101, c: 102, v: 25 },
    { t: 20261217, o: 102, h: 104, l: 89, c: 91, v: 24 },
  ];
  const { container } = render(<DealsContext.Provider value={series}><GapRetracementChart /></DealsContext.Provider>);
  expect(screen.getByRole("status").textContent).toBe("已跌破缺口，這一輪反彈失效");
  expect(container.querySelector(".gap-zone--up.gap-zone--filled .recharts-reference-area-rect")).toBeTruthy();
  expect(screen.getAllByText("已到達")).toHaveLength(2);
  expect(screen.queryByText("下一關")).toBeNull();
  const previous = screen.getByRole("button", { name: "前一根 K 棒" });
  fireEvent.click(previous);
  fireEvent.click(previous);
  expect(screen.queryByText("已跌破缺口，這一輪反彈失效")).toBeNull();
  expect(screen.getByText("回看至 2026-12-15")).toBeTruthy();
  expect(screen.queryByText("已到達")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "下一根 K 棒" }));
  expect(screen.getAllByText("已到達")).toHaveLength(2);
  expect(screen.getAllByText("2026-12-16", { selector: ".MuiPaper-root span" })).toHaveLength(2);
  fireEvent.wheel(container.querySelector("svg.recharts-surface")!, { deltaX: -12, deltaY: 0 });
  expect(screen.getByText("回看至 2026-12-15")).toBeTruthy();
  expect(screen.queryByText("已到達")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "回到最新" }));
  expect(screen.getByText("最新 2026-12-17")).toBeTruthy();
  expect(container.querySelectorAll("[data-ratio]")).toHaveLength(5);
  expect(screen.getByRole("status").textContent).toBe("已跌破缺口，這一輪反彈失效");
});

it("shows overhead resistance before the touch and switches between both sets of levels afterward", async () => {
  await i18n.changeLanguage("zh-TW");
  const series = [
    ...bars,
    { t: 20261216, o: 109, h: 117, l: 108, c: 110, v: 25 },
    { t: 20261217, o: 104, h: 105, l: 101, c: 104, v: 25 },
    { t: 20261218, o: 104, h: 107, l: 102, c: 106, v: 25 },
    { t: 20261221, o: 106, h: 108, l: 103, c: 107, v: 25 },
  ];
  const { container } = render(<DealsContext.Provider value={series}><GapRetracementChart /></DealsContext.Provider>);
  expect(screen.getByRole("status").textContent).toBe("上方缺口已回補，這一輪回落失效");
  fireEvent.click(screen.getByRole("button", { name: "前一根 K 棒" }));
  expect(screen.getByText("上方缺口壓力 105～108")).toBeTruthy();
  expect(screen.getByRole("button", { name: "回落參考" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText(/上漲前低點 101.*壓力高點 107/)).toBeTruthy();
  expect(screen.getByText("104.708", { selector: "p" })).toBeTruthy();
  expect(container.querySelectorAll(".gap-zone--unfilled .recharts-reference-area-rect")).toHaveLength(2);
  expect(container.querySelectorAll(".gap-zone--filled .recharts-reference-area-rect")).toHaveLength(1);
  expect(container.querySelectorAll("[data-ratio]")).toHaveLength(5);
  fireEvent.click(screen.getByRole("button", { name: "反彈參考" }));
  expect(screen.getByText("105.168", { selector: "p" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "前一根 K 棒" }));
  expect(screen.getByText("上方缺口壓力 105～108")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "回落參考" })).toBeNull();
  expect(screen.queryByText("104.708")).toBeNull();
});

it("shows multiple unfilled down gaps, fades a filled gap, and replays its earlier state", async () => {
  await i18n.changeLanguage("zh-TW");
  const series: TaType = [
    { t: 20261208, o: 128, h: 130, l: 120, c: 125, v: 20 },
    { t: 20261209, o: 113, h: 115, l: 110, c: 112, v: 20 },
    { t: 20261210, o: 103, h: 105, l: 100, c: 102, v: 20 },
    { t: 20261211, o: 104, h: 108, l: 101, c: 107, v: 20 },
    { t: 20261214, o: 107, h: 110, l: 105, c: 108, v: 20 },
    { t: 20261215, o: 108, h: 109, l: 104, c: 106, v: 20 },
  ];
  const { container } = render(<DealsContext.Provider value={series}><GapRetracementChart /></DealsContext.Provider>);
  const downAreas = (status: "filled" | "unfilled") =>
    container.querySelectorAll(`.gap-zone--down.gap-zone--${status} .recharts-reference-area-rect`);
  expect(downAreas("unfilled")).toHaveLength(1);
  expect(downAreas("filled")).toHaveLength(1);
  const [filled] = downAreas("filled");
  const [unfilled] = downAreas("unfilled");
  expect(unfilled.getAttribute("fill")).toBe("#52c41a");
  expect(Number(filled.getAttribute("fill-opacity"))).toBeLessThan(Number(unfilled.getAttribute("fill-opacity")));
  expect(Number(filled.getAttribute("x")) + Number(filled.getAttribute("width")))
    .toBeLessThan(Number(unfilled.getAttribute("x")) + Number(unfilled.getAttribute("width")));

  const previous = screen.getByRole("button", { name: "前一根 K 棒" });
  fireEvent.click(previous);
  fireEvent.click(previous);
  expect(downAreas("unfilled")).toHaveLength(2);
  expect(downAreas("filled")).toHaveLength(0);

  fireEvent.click(previous);
  expect(screen.getByText("回看至 2026-12-10")).toBeTruthy();
  expect(downAreas("unfilled")).toHaveLength(2);

  fireEvent.click(previous);
  expect(downAreas("unfilled")).toHaveLength(1);
});

it.each<{ status: "filled" | "unfilled"; series: TaType }>([
  {
    status: "filled",
    series: [
      { t: 202612160500, o: 36029, h: 36130, l: 35751, c: 35788, v: 0.743 },
      { t: 202612160900, o: 35590, h: 35683, l: 35456, c: 35660, v: 2.787 },
      { t: 202612161000, o: 35663, h: 35681, l: 34815, c: 35115, v: 10.555 },
      { t: 202612161100, o: 35105, h: 36120, l: 35051, c: 35959, v: 9.323 },
    ],
  },
  {
    status: "unfilled",
    series: [
      { t: 202612180500, o: 39982, h: 40111, l: 39946, c: 40075, v: 1.578 },
      { t: 202612180900, o: 39500, h: 39667, l: 39350, c: 39539, v: 5.667 },
      { t: 202612181000, o: 39542, h: 39595, l: 38857, c: 39123, v: 22.548 },
    ],
  },
])("shows the $status TX hourly down gap from the screenshot", ({ status, series }) => {
  const { container } = render(<DealsContext.Provider value={series}><GapRetracementChart /></DealsContext.Provider>);
  expect(container.querySelector(`.gap-zone--down.gap-zone--${status} .recharts-reference-area-rect`)).toBeTruthy();
});
