/** @vitest-environment jsdom */
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DEFAULT_INDICATOR_SETTINGS } from "../../../account/snapshot";
import { DealsContext } from "../../../context/DealsContext";
import "../../../i18n";
import { UrlTaPerdOptions } from "../../../types";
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
  ResponsiveContainer: () => null,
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
