import { beforeEach, expect, it, vi } from "vitest";
import { listenForGuayaoRequests } from "./agent";
import type { TxDailyBar } from "./txDaily";

const fake = vi.hoisted(() => ({
  fetch: vi.fn(), invoke: vi.fn(), listen: vi.fn(), unlisten: vi.fn(), label: "main",
}));
vi.mock("./txDaily", () => ({ fetchTxDaily: fake.fetch }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: fake.invoke }));
vi.mock("@tauri-apps/api/webviewWindow", () => ({
  getCurrentWebviewWindow: () => ({ label: fake.label, listen: fake.listen }),
}));

const rising = [...Array.from({ length: 15 }, (_, index) => 1000 + index * 5), 1058];
const bars: TxDailyBar[] = rising.map((c, index) => ({
  t: 20261102 + index, contract: "202611", o: c + 1, h: c + 10, l: c - 10, c, adjustment: 0,
}));

beforeEach(() => {
  vi.resetAllMocks();
  fake.label = "main";
  fake.listen.mockResolvedValue(fake.unlisten);
  fake.invoke.mockResolvedValue(undefined);
  fake.fetch.mockResolvedValue(bars);
});

it("answers a native request with the same current watch and prior confirmation shown in the page", async () => {
  const stop = await listenForGuayaoRequests();
  expect(fake.fetch).not.toHaveBeenCalled();
  expect(fake.listen.mock.calls[0][0]).toBe("agent-guayao-request");
  await fake.listen.mock.calls[0][1]({ payload: 7 });

  expect(fake.invoke).toHaveBeenCalledWith("agent_complete_guayao", {
    requestId: 7,
    result: expect.objectContaining({
      instrument: "TX",
      observed_at: "2026-11-17",
      latest_close: 1058,
      forecast_window_trading_days: 3,
      observation: expect.objectContaining({ reversal_direction: "bearish", target_close: 1047, close_condition: "at_or_below", alert_issued: false }),
      confirmed_reversal: expect.objectContaining({ reversal_direction: "bearish", target_close: 1059, confirmed_close: 1058, set_at: "2026-11-16" }),
      market_phase: expect.objectContaining({ position: 6, label: "轉折成立" }),
      historical_validation: expect.objectContaining({ bearish: expect.objectContaining({ alerts: 0, reversals: 28 }) }),
    }),
  });
  stop?.();
  expect(fake.unlisten).toHaveBeenCalledOnce();
});

it("distinguishes short history from a failed provider request", async () => {
  fake.fetch.mockResolvedValueOnce(bars.slice(0, 2)).mockRejectedValueOnce(new Error("upstream failed"));
  await listenForGuayaoRequests();
  const request = fake.listen.mock.calls[0][1];
  await request({ payload: 8 });
  await request({ payload: 9 });

  expect(fake.invoke).toHaveBeenNthCalledWith(1, "agent_complete_guayao", {
    requestId: 8, result: expect.objectContaining({ state: "insufficient_data", observation: null }),
  });
  expect(fake.invoke).toHaveBeenNthCalledWith(2, "agent_complete_guayao", { requestId: 9, result: null });
});

it("leaves handling to the main window when a detail window is open", async () => {
  fake.label = "detail";
  await listenForGuayaoRequests();
  expect(fake.listen).not.toHaveBeenCalled();
});
