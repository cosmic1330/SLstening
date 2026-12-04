/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { FutureIds } from "../../types";
import Detail from ".";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", async (importOriginal) => ({
  ...await importOriginal<typeof import("@tauri-apps/api/core")>(),
  invoke,
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => undefined }));
vi.mock("./Tooltip/Fundamental", () => ({ default: () => null }));
vi.mock("./constants/chartConfig", async () => {
  const { useContext } = await import("react");
  const { DealsContext } = await import("../../context/DealsContext");
  function CandleTimes() {
    const deals = useContext(DealsContext);
    return <output>{deals.map(bar => bar.t).join(" · ")}</output>;
  }

  return {
    CHART_CONFIG: [{ id: "ma", title: "Candles", docContent: "", component: () => <CandleTimes /> }],
    getChartTitle: () => "Candles",
    getChartAdvice: () => "",
    getChartLabel: () => "Candles",
  };
});

beforeEach(async () => {
  localStorage.removeItem("detail:perd:type");
  await i18n.changeLanguage("en");
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 4, 7, 31));
  invoke.mockReset();
  invoke.mockImplementation(async (_command, { symbol, period }) => ({
    type: "History",
    payload: {
      id: symbol, name: null, price: 40000, change: null,
      data: (period === "15m" ? [15, 30, 45] : [15, 45])
        .map(minute => Date.UTC(2026, 11, 4, 7, minute))
        .map(t => ({ t: t / 1000, o: 40000, h: 40050, l: 39950, c: 40000, v: 100 })),
    },
  }));
});

afterEach(() => { vi.restoreAllMocks(); });

const openDetail = (symbol: string) => render(
  <MemoryRouter initialEntries={[`/detail/${symbol}`]}>
    <Routes>
      <Route path="/detail/:id" element={<Detail />} />
    </Routes>
  </MemoryRouter>,
);

it("fetches WTX 15-minute candles from the existing market endpoint and preserves each bar's Taiwan time", async () => {
  openDetail(FutureIds.WTX);

  const period = screen.getByRole("button", { name: "15 min" });
  fireEvent.click(period);

  await waitFor(() => expect(invoke).toHaveBeenCalledWith(
    "get_market_data", { symbol: FutureIds.WTX, dataType: "history", period: "15m" },
  ));
  expect(period.getAttribute("aria-pressed")).toBe("true");
  expect(await screen.findByText("202612041515 · 202612041530")).toBeTruthy();
  expect(document.querySelector("header time")?.getAttribute("datetime")).toBe("2026-12-04T07:30:00.000Z");
  expect(screen.getByText(/Yahoo.*Taiwan/)).toBeTruthy();
});

it("falls back to an available period when a stock is opened with a saved WTX 15-minute selection", async () => {
  localStorage.setItem("detail:perd:type", "15m");
  openDetail("2330");

  expect(screen.queryByRole("button", { name: "15 min" })).toBeNull();
  expect(screen.getByRole("button", { name: "Hourly" }).getAttribute("aria-pressed")).toBe("true");
  await waitFor(() => expect(invoke).toHaveBeenCalledWith("get_market_data", { symbol: "2330", dataType: "history", period: "60m" }));
});
