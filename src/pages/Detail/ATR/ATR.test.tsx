/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { cloneElement, type ReactElement } from "react";
import { expect, it, vi } from "vitest";
import { DEFAULT_INDICATOR_SETTINGS } from "../../../account/snapshot";
import { DealsContext } from "../../../context/DealsContext";
import i18n from "../../../i18n";
import { FutureIds, UrlTaPerdOptions } from "../../../types";
import * as indicators from "../../../utils/indicatorUtils";
import ATR from "./ATR";

vi.mock("../../../hooks/useIndicatorSettings", () => ({
  default: () => ({
    settings: { ...DEFAULT_INDICATOR_SETTINGS, atrLen: 24 },
    updateSetting: vi.fn(),
    resetSettings: vi.fn(),
  }),
}));

vi.mock("recharts", async (importOriginal) => ({
  ...await importOriginal<typeof import("recharts")>(),
  ResponsiveContainer: ({ children }: { children: ReactElement<{ width: number; height: number }> }) =>
    cloneElement(children, { width: 760, height: 360 }),
}));

it("uses 18 candles for intraday ATR and the saved length for daily and weekly ATR", () => {
  const calculate = vi.spyOn(indicators, "calculateIndicators");
  const bars = [{ t: 20261218, o: 100, h: 104, l: 99, c: 103, v: 20 }];
  const props = {
    visibleCount: 30, rightOffset: 0, setVisibleCount: vi.fn(), setRightOffset: vi.fn(),
  };

  const view = render(<DealsContext.Provider value={bars}>
    <ATR {...props} perd={UrlTaPerdOptions.FifteenMinute} />
  </DealsContext.Provider>);
  expect(calculate).toHaveBeenLastCalledWith(bars, expect.objectContaining({ atrLen: 18, atrMult: 2.5 }));

  view.rerender(<DealsContext.Provider value={bars}>
    <ATR {...props} perd={UrlTaPerdOptions.Hour} />
  </DealsContext.Provider>);
  expect(calculate).toHaveBeenLastCalledWith(bars, expect.objectContaining({ atrLen: 18, atrMult: 1.4 }));

  for (const perd of [UrlTaPerdOptions.Day, UrlTaPerdOptions.Week]) {
    view.rerender(<DealsContext.Provider value={bars}><ATR {...props} perd={perd} /></DealsContext.Provider>);
    expect(calculate).toHaveBeenLastCalledWith(bars, expect.objectContaining({ atrLen: 24, atrMult: 2.5 }));
  }
  calculate.mockRestore();
});

it("draws a 3 px Supertrend line with nearby trade markers during the night session", () => {
  const bars = [
    { t: 202612182000, o: 100, h: 104, l: 99, c: 103, v: 20 },
    { t: 202612182100, o: 106, h: 112, l: 106, c: 111, v: 20 },
    { t: 202612182200, o: 107, h: 108, l: 90, c: 91, v: 20 },
  ];
  const view = render(<DealsContext.Provider value={bars}>
    <ATR
      symbol={FutureIds.WTX}
      perd={UrlTaPerdOptions.Hour}
      visibleCount={30}
      rightOffset={0}
      setVisibleCount={vi.fn()}
      setRightOffset={vi.fn()}
    />
  </DealsContext.Provider>);

  const curve = view.container.querySelector('.recharts-line-curve[stroke="#589bf3"][stroke-width="3"]');
  expect(curve).toBeTruthy();
  expect(view.container.querySelector(".recharts-reference-dot")).toBeNull();
  expect(screen.queryByText(/^Supertrend ·/)).toBeNull();

  const path = curve?.getAttribute("d") ?? "";
  const [, entryY, exitY] = [...path.matchAll(/[ML][^,]+,([\d.]+)/g)].map(([, y]) => Number(y));
  expect(Number(screen.getByText("進場").getAttribute("y")) - entryY).toBeCloseTo(24, 2);
  expect(exitY - Number(screen.getByText("出場").getAttribute("y"))).toBeCloseTo(16, 2);
});

it("shows each Supertrend threshold only in the price tooltip and recalculates it from the candle", async () => {
  await i18n.changeLanguage("zh-TW");
  const history = Array.from({ length: 18 }, (_, index) => ({
    t: 20261201 + index, o: 39780, h: 39820, l: 39620, c: 39780, v: 20,
  }));
  const candle = { t: 20261219, o: 39780, h: 39800, l: 39700, c: 39725, v: 20 };
  const props = {
    visibleCount: 30, rightOffset: 0, setVisibleCount: vi.fn(), setRightOffset: vi.fn(),
    perd: UrlTaPerdOptions.Hour,
  };
  const chart = (...recent: typeof history) => (
    <DealsContext.Provider value={[...history, ...recent]}><ATR {...props} /></DealsContext.Provider>
  );

  const view = render(chart(candle));
  const hoverCandle = (barsFromRight = 0) => {
    const line = view.container.querySelector(".atr-band-threshold line")!;
    const right = Number(line.getAttribute("x2"));
    const step = (right - Number(line.getAttribute("x1"))) / 8;
    const plot = line.closest(".recharts-wrapper")!;
    fireEvent.mouseLeave(plot);
    fireEvent.mouseEnter(plot, { clientX: right - step * barsFromRight - 1, clientY: 100 });
  };
  expect(screen.queryByText("39,647.3684")).toBeNull();
  expect(view.container.querySelector(".atr-band-threshold text")).toBeNull();
  hoverCandle();
  expect(screen.getByText("突破門檻:").parentElement?.style.color).toBe("rgb(255, 194, 122)");
  expect(screen.getByText("39,647.3684").closest(".recharts-tooltip-wrapper")).toBeTruthy();

  view.rerender(chart({ ...candle, l: 39600, c: 39600 }));
  hoverCandle();
  expect(screen.getByText("39,647.3684")).toBeTruthy();

  view.rerender(chart({ ...candle, h: 39850 }));
  hoverCandle();
  expect(screen.queryByText("39,647.3684")).toBeNull();
  expect(screen.getByText("39,578.9474")).toBeTruthy();

  const breakout = { ...candle, h: 40120, l: 39780, c: 40100 };
  const rising = { t: 20261220, o: 40100, h: 40130, l: 40000, c: 40060, v: 20 };
  view.rerender(chart(breakout, rising));
  hoverCandle();
  expect(screen.getByText("39,883.2346")).toBeTruthy();

  view.rerender(chart(breakout, { ...rising, h: 40180 }));
  hoverCandle();
  expect(screen.getByText("39,883.2346")).toBeTruthy();

  view.rerender(chart(breakout, { ...rising, l: 39900 }));
  hoverCandle();
  expect(screen.getByText("39,998.7901")).toBeTruthy();

  const turn = { t: 20261221, o: 40060, h: 40070, l: 39500, c: 39530, v: 20 };
  view.rerender(chart(breakout, rising, turn));
  hoverCandle();
  expect(screen.getByText("40,090.0933")).toBeTruthy();
  hoverCandle(1);
  expect(screen.getByText("39,883.2346")).toBeTruthy();
});
