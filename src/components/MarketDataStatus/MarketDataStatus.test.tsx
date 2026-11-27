/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import type { MarketResourceState } from "../../utils/marketResourceState";
import MarketDataStatus from ".";

let reducedMotion = false;

beforeEach(async () => {
  reducedMotion = false;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation(() => ({
      matches: reducedMotion,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  await i18n.changeLanguage("en");
});

const state = (overrides: Partial<MarketResourceState>): MarketResourceState => ({
  phase: "ready",
  freshness: "fresh",
  isRefreshing: false,
  marketSession: "open",
  ...overrides,
});

describe("MarketDataStatus", () => {
  it("keeps closed-market, refresh failure, and last successful update visible together", () => {
    const retry = vi.fn();
    const parentClick = vi.fn();
    render(
      <div onClick={parentClick}>
        <MarketDataStatus
          state={state({
            freshness: "stale",
            isRefreshing: true,
            marketSession: "closed",
            error: new Error("offline"),
            updatedAt: new Date("2024-01-01T01:02:00Z").getTime(),
          })}
          retry={retry}
          compact
        />
      </div>,
    );

    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Refreshing…")).toBeTruthy();
    expect(screen.getByText("Temporarily unable to update. Showing the last available data.")).toBeTruthy();
    expect(screen.getByText("Market closed")).toBeTruthy();
    expect(screen.queryByText("Delayed market data")).toBeNull();
    expect(screen.getByText(/Last updated/).getAttribute("datetime")).toBe("2024-01-01T01:02:00.000Z");

    expect(screen.getByRole("progressbar", { name: "Loading market data…" })).toBeTruthy();
    const retryButton = screen.getByRole("button", { name: "Retry" });
    expect(retryButton.hasAttribute("disabled")).toBe(true);
    fireEvent.click(retryButton);
    expect(retry).not.toHaveBeenCalled();
    expect(parentClick).not.toHaveBeenCalled();
  });

  it("shows a closed-market snapshot without an error or retry", () => {
    render(<MarketDataStatus state={state({ marketSession: "closed" })} retry={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toContain("Market closed");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("renders no DOM for ready fresh data with an updatedAt value", () => {
    const view = render(
      <MarketDataStatus
        state={state({ updatedAt: new Date("2024-01-01T01:02:00Z").getTime() })}
      />,
    );

    expect(view.container.innerHTML).toBe("");
  });

  it("distinguishes successful empty data from a request error", () => {
    const view = render(<MarketDataStatus state={state({ phase: "empty", freshness: "unknown" })} retry={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toContain("No market data is available.");

    view.rerender(<MarketDataStatus state={state({ phase: "error", freshness: "unknown", error: new Error("offline") })} retry={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toContain("Market data is temporarily unavailable.");
  });

  it("retries an empty resource without propagating the click", () => {
    const retry = vi.fn();
    const parentClick = vi.fn();
    render(
      <div onClick={parentClick}>
        <MarketDataStatus state={state({ phase: "empty", freshness: "unknown" })} retry={retry} />
      </div>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(retry).toHaveBeenCalledOnce();
    expect(parentClick).not.toHaveBeenCalled();
  });

  it("shows delayed quotes and offers a refresh while the market is open", () => {
    const retry = vi.fn();
    render(
      <MarketDataStatus
        state={state({ freshness: "stale", updatedAt: new Date("2024-01-01T01:02:00Z").getTime() })}
        retry={retry}
      />,
    );

    expect(screen.getByText("Delayed market data")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(/Last updated/).getAttribute("datetime")).toBe("2024-01-01T01:02:00.000Z");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("keeps refreshing visible when its ready data is stale", () => {
    render(<MarketDataStatus state={state({ freshness: "stale", isRefreshing: true })} />);

    expect(screen.getByText("Refreshing…")).toBeTruthy();
  });

  it("uses a static loading icon when reduced motion is requested", () => {
    reducedMotion = true;
    render(<MarketDataStatus state={state({ phase: "loading", freshness: "unknown" })} />);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByLabelText("Loading market data…")).toBeTruthy();
  });
});
