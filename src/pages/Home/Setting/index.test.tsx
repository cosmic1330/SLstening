/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import useUIStore from "../../../store/UI.store";
import type { CategoryType, StockStoreType } from "../../../types";

const mocks = vi.hoisted(() => ({
  stockState: {
    accountUserId: null,
    hydrated: false,
    indicatorSettings: {},
    updateIndicatorSetting: vi.fn(),
    resetIndicatorSettings: vi.fn(),
    update_menu: vi.fn(),
    cloudBackupEnabled: false,
    cloudBackupLastSuccessAt: null as string | null,
    stocks: [] as StockStoreType[],
    categories: [] as CategoryType[],
    setCloudBackupEnabled: vi.fn().mockResolvedValue(undefined),
    restoreCloudBackup: vi.fn().mockResolvedValue("restored"),
  },
  stockStore: vi.fn(),
  download: {
    disable: false,
    handleDownloadMenu: vi.fn(),
  },
  setAlwaysOnTop: vi.fn(),
  openLogDirectory: vi.fn().mockResolvedValue(undefined),
  getAutoUpdateEnabled: vi.fn().mockResolvedValue(true),
  setAutoUpdateEnabled: vi.fn().mockResolvedValue(undefined),
  user: {
    session: { user: { email: "person@example.com", id: "user-123456789" } } as {
      user: { email?: string; id?: string };
    },
    signOut: vi.fn().mockResolvedValue(undefined),
    isSigningOut: false,
    signOutError: null as string | null,
  },
}));
mocks.stockStore.mockImplementation((selector?: (state: typeof mocks.stockState) => unknown) => (
  selector ? selector(mocks.stockState) : mocks.stockState
));

vi.mock("../../../hooks/useDownloadStocks", () => ({
  default: () => mocks.download,
}));

vi.mock("../../../store/debug.store", () => ({
  default: () => ({ isVisible: false, toggleVisibility: vi.fn() }),
}));

vi.mock("../../../context/UserContext", () => ({
  useUser: () => mocks.user,
}));

vi.mock("../../../supabase", () => ({
  supabase: { auth: {} },
}));

vi.mock("../../../store/Stock.store", () => ({
  default: mocks.stockStore,
}));

vi.mock("../../../account/native", () => ({
  clearNativeSession: vi.fn(),
  establishNativeSession: vi.fn(),
  invalidateNativeSession: vi.fn(),
  isNativeRuntime: vi.fn(() => false),
  openNativeLogDirectory: mocks.openLogDirectory,
  getAutoUpdateEnabled: mocks.getAutoUpdateEnabled,
  setAutoUpdateEnabled: mocks.setAutoUpdateEnabled,
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: vi.fn(() => ({ setAlwaysOnTop: mocks.setAlwaysOnTop })),
}));

import Setting from ".";

const renderSetting = () =>
  render(
    <MemoryRouter initialEntries={["/dashboard/setting"]}>
      <Setting />
    </MemoryRouter>,
  );

const selectTab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));

const openDisclosure = (name: RegExp) => {
  const summary = screen.getByRole("button", { name });
  if (summary.getAttribute("aria-expanded") !== "true") fireEvent.click(summary);
  return summary;
};

beforeEach(async () => {
  localStorage.clear();
  useUIStore.setState({ stockBoxChartType: "tick" });
  mocks.download.disable = false;
  mocks.download.handleDownloadMenu.mockReset();
  mocks.setAlwaysOnTop.mockReset();
  mocks.openLogDirectory.mockReset();
  mocks.openLogDirectory.mockResolvedValue(undefined);
  mocks.getAutoUpdateEnabled.mockReset();
  mocks.getAutoUpdateEnabled.mockResolvedValue(true);
  mocks.setAutoUpdateEnabled.mockReset();
  mocks.setAutoUpdateEnabled.mockResolvedValue(undefined);
  mocks.user.session = { user: { email: "person@example.com", id: "user-123456789" } };
  mocks.user.signOut.mockReset();
  mocks.user.signOut.mockResolvedValue(undefined);
  mocks.user.isSigningOut = false;
  mocks.user.signOutError = null;
  mocks.stockState.cloudBackupEnabled = false;
  mocks.stockState.cloudBackupLastSuccessAt = null;
  mocks.stockState.stocks = [];
  mocks.stockState.categories = [];
  mocks.stockState.hydrated = true;
  mocks.stockState.setCloudBackupEnabled.mockReset();
  mocks.stockState.setCloudBackupEnabled.mockResolvedValue(undefined);
  mocks.stockState.restoreCloudBackup.mockReset();
  mocks.stockState.restoreCloudBackup.mockResolvedValue("restored");
  await i18n.changeLanguage("en");
});

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("en");
});

describe("Settings page", () => {
  it("opens general settings and keeps task-specific controls in their own tabs", () => {
    renderSetting();

    expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "General" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel", { name: "General" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Language" })).toBeTruthy();
    expect(screen.getByLabelText("Always on top")).toBeTruthy();
    expect(screen.queryByLabelText("CNN Fear & Greed")).toBeNull();
    expect(screen.queryByRole("button", { name: "Restore from cloud" })).toBeNull();

    selectTab("Market & charts");
    expect(screen.getByRole("tabpanel", { name: "Market & charts" })).toBeTruthy();
    expect(screen.getByLabelText("CNN Fear & Greed")).toBeTruthy();
    expect(screen.getByText("Showing 8 of 8")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Live" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Candlestick" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Technical indicator settings" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByLabelText("Always on top")).toBeNull();

    selectTab("Backup & data");
    expect(screen.getByRole("button", { name: "Restore from cloud" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Update" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Troubleshooting" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Open Log Folder" })).toBeNull();
  });

  it("persists the selected stock card chart type through the UI store", () => {
    renderSetting();
    selectTab("Market & charts");

    fireEvent.click(screen.getByRole("button", { name: "Candlestick" }));

    expect(useUIStore.getState().stockBoxChartType).toBe("mak");
    expect(localStorage.getItem("slitenting-stockbox-chart")).toBe("mak");
    expect(screen.getByRole("button", { name: "Candlestick" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("writes the existing always-on-top key and calls the Tauri window API", () => {
    renderSetting();

    fireEvent.click(screen.getByLabelText("Always on top"));

    expect(localStorage.getItem("slitenting-alwaysOnTop")).toBe("true");
    expect(mocks.setAlwaysOnTop).toHaveBeenCalledWith(true);
  });

  it("enables automatic updates by default and persists the user's choice", async () => {
    renderSetting();

    const automaticUpdates = screen.getByLabelText("Check for updates at launch") as HTMLInputElement;
    await waitFor(() => expect(automaticUpdates.disabled).toBe(false));
    expect(automaticUpdates.checked).toBe(true);

    fireEvent.click(automaticUpdates);

    expect(automaticUpdates.checked).toBe(false);
    expect(mocks.setAutoUpdateEnabled).toHaveBeenCalledWith(false);
  });

  it("falls back to all eight market modules when stored visibility is malformed", () => {
    localStorage.setItem("slitenting-market-info-visibility", "{not-json");
    renderSetting();
    selectTab("Market & charts");

    [
      "CNN Fear & Greed",
      "MacroMicro",
      "NASDAQ",
      "PHLX Semiconductor Index",
      "TAIEX",
      "TPEx",
      "TAIEX futures",
      "Taiwan margin maintenance ratio",
    ].forEach((label) => {
      expect((screen.getByLabelText(label) as HTMLInputElement).checked).toBe(true);
    });
  });

  it("persists market visibility with the eight-key JSON shape", () => {
    renderSetting();
    selectTab("Market & charts");

    fireEvent.click(screen.getByLabelText("NASDAQ"));

    const saved = JSON.parse(localStorage.getItem("slitenting-market-info-visibility") ?? "{}");
    expect(Object.keys(saved).sort()).toEqual(["cnn", "margin", "mm", "nasdaq", "otc", "sox", "twse", "wtx"]);
    expect(saved.nasdaq).toBe(false);
  });

  it("can hide and restore every market from the top-level controls", () => {
    renderSetting();
    selectTab("Market & charts");

    fireEvent.click(screen.getByRole("button", { name: "Hide all" }));
    expect(screen.getByText("Showing 0 of 8")).toBeTruthy();
    expect((screen.getByLabelText("PHLX Semiconductor Index") as HTMLInputElement).checked).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getByText("Showing 8 of 8")).toBeTruthy();
    expect((screen.getByLabelText("PHLX Semiconductor Index") as HTMLInputElement).checked).toBe(true);
  });

  it("edits and resets an indicator without using the obsolete settings key", () => {
    renderSetting();
    selectTab("Market & charts");
    openDisclosure(/Technical indicator settings/);

    const ma5 = screen.getByRole("spinbutton", { name: "Short MA (5)" }) as HTMLInputElement;
    const intradayAtr = screen.getByRole("spinbutton", { name: "ATR length (intraday)" }) as HTMLInputElement;
    const longAtr = screen.getByRole("spinbutton", { name: "ATR length (daily / weekly)" }) as HTMLInputElement;
    expect(intradayAtr.value).toBe("18");
    expect(longAtr.value).toBe("10");
    fireEvent.change(intradayAtr, { target: { value: "21" } });
    expect(intradayAtr.value).toBe("21");
    expect(longAtr.value).toBe("10");
    fireEvent.change(ma5, { target: { value: "17" } });
    expect(localStorage.getItem("slitenting-indicator-settings")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Restore defaults" }));
    expect(ma5.value).toBe("5");
    expect(intradayAtr.value).toBe("18");
    expect(localStorage.getItem("slitenting-indicator-settings")).toBeNull();
  });

  it("keeps the update action readable while busy", () => {
    mocks.download.disable = true;
    renderSetting();
    selectTab("Backup & data");

    const update = screen.getByRole("button", { name: /Updating/ });
    expect(update.getAttribute("aria-busy")).toBe("true");
    expect(update.textContent).toContain("Updating");
  });

  it("opens the local log folder from diagnostics", async () => {
    renderSetting();
    selectTab("Backup & data");
    openDisclosure(/Troubleshooting/);

    fireEvent.click(screen.getByRole("button", { name: "Open Log Folder" }));

    await waitFor(() => expect(mocks.openLogDirectory).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/could not be opened/i)).toBeNull();
  });

  it("shows a localized safe error when the log folder cannot be opened", async () => {
    mocks.openLogDirectory.mockRejectedValue(new Error("/Users/private/raw-path"));
    renderSetting();
    selectTab("Backup & data");
    openDisclosure(/Troubleshooting/);

    fireEvent.click(screen.getByRole("button", { name: "Open Log Folder" }));

    expect((await screen.findByRole("alert")).textContent).toContain("The log folder could not be opened. Please try again.");
    expect(screen.queryByText(/raw-path/)).toBeNull();
  });

  it("offers automatic cloud upload and an independent restore action", () => {
    renderSetting();
    selectTab("Backup & data");

    expect(screen.getByLabelText("Automatic backup")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Restore from cloud" })).toBeTruthy();
    expect(screen.getByText(/Never backed up/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Automatic backup"));
    expect(mocks.stockState.setCloudBackupEnabled).toHaveBeenCalledWith(true);
  });

  it("confirms restore before calling the store once and closes after success", async () => {
    renderSetting();
    selectTab("Backup & data");

    fireEvent.click(screen.getByRole("button", { name: "Restore from cloud" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mocks.stockState.restoreCloudBackup).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Restore from cloud" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(mocks.stockState.restoreCloudBackup).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("status").textContent).toContain("cloud watchlist was restored");
  });

  it("ignores a same-turn double click while restore is in flight", async () => {
    let resolveRestore!: (value: "restored") => void;
    const pendingRestore = new Promise<"restored">((resolve) => { resolveRestore = resolve; });
    mocks.stockState.restoreCloudBackup.mockImplementationOnce(() => pendingRestore);
    renderSetting();
    selectTab("Backup & data");

    fireEvent.click(screen.getByRole("button", { name: "Restore from cloud" }));
    const confirm = screen.getByRole("button", { name: "Restore" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(mocks.stockState.restoreCloudBackup).toHaveBeenCalledTimes(1);

    resolveRestore("restored");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows localized restore not-found and failure feedback without raw errors", async () => {
    mocks.stockState.restoreCloudBackup.mockResolvedValueOnce("not_found");
    renderSetting();
    selectTab("Backup & data");
    fireEvent.click(screen.getByRole("button", { name: "Restore from cloud" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("No cloud backup"));

    mocks.stockState.restoreCloudBackup.mockRejectedValueOnce(new Error("/private/raw-path"));
    fireEvent.click(screen.getByRole("button", { name: "Restore from cloud" }));
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("could not be restored"));
    expect(screen.queryByText(/raw-path/)).toBeNull();
  });

  it("keeps the capacity alert visible while the local backup is oversized", () => {
    mocks.stockState.stocks = [{ id: "2330", name: "台".repeat(15_000), group: "TW", type: "stock" }];
    mocks.stockState.categories = [{ id: "group-a", name: "A", stockIds: ["2330"] }];
    renderSetting();
    selectTab("Backup & data");

    expect(screen.getByRole("alert").textContent).toContain("45000");
    expect((screen.getByLabelText("Automatic backup") as HTMLInputElement).disabled).toBe(true);
  });

  it("shows the signed-in account and starts local sign-out", () => {
    renderSetting();
    selectTab("Account");

    expect(screen.getByRole("heading", { name: "Account" })).toBeTruthy();
    expect(screen.getByText("person@example.com")).toBeTruthy();
    expect(screen.queryByText("User ID")).toBeNull();
    openDisclosure(/Account details/);
    expect(screen.getByText("User ID")).toBeTruthy();
    expect(screen.getByText("user-123456789")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(mocks.user.signOut).toHaveBeenCalledTimes(1);
  });

  it("falls back safely when the session user has no id", () => {
    mocks.user.session = { user: { email: "person@example.com" } };
    renderSetting();
    selectTab("Account");

    expect(screen.getByText("person@example.com")).toBeTruthy();
    expect(screen.queryByText("User ID")).toBeNull();
    openDisclosure(/Account details/);
    expect(screen.getByText("User ID")).toBeTruthy();
    expect(screen.getByText("Unknown account")).toBeTruthy();
  });

  it("disables the logout action while sign-out is pending", () => {
    mocks.user.isSigningOut = true;
    renderSetting();
    selectTab("Account");

    const logout = screen.getByRole("button", { name: "Signing out…" });
    expect((logout as HTMLButtonElement).disabled).toBe(true);
    expect(logout.getAttribute("aria-busy")).toBe("true");
  });

  it("shows a safe sign-out error while keeping the account visible", () => {
    mocks.user.signOutError = "Network unavailable";
    renderSetting();
    selectTab("Account");

    expect(screen.getByRole("alert").textContent).toContain("Could not sign out: Network unavailable");
    expect(screen.getByText("person@example.com")).toBeTruthy();
  });

  it("changes the i18next language from the explicit language options", async () => {
    renderSetting();

    fireEvent.click(screen.getByRole("button", { name: "繁體中文" }));

    await waitFor(() => expect(i18n.resolvedLanguage).toBe("zh-TW"));
    expect(screen.getByRole("heading", { name: "設定" })).toBeTruthy();
    expect(localStorage.getItem("i18nextLng")).toBe("zh-TW");
  });
});
