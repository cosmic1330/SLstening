/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const clipboard = vi.hoisted(() => ({ writeText: vi.fn() }));
const disconnectAgentClient = vi.hoisted(() => vi.fn());
const gateway = vi.hoisted(() => ({
  config: null as Record<string, unknown> | null,
  status: "unavailable" as "unavailable" | "ready" | "active",
  officeNumbers: new Map<string, { group: string; number: number }>(),
  refresh: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText: clipboard.writeText }));
vi.mock("../../../account/native", () => ({ disconnectAgentClient }));
vi.mock("../../../store/mcp.store", () => ({
  default: (selector: (state: typeof gateway) => unknown) => selector(gateway),
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...await importOriginal<typeof import("react-i18next")>(),
  useTranslation: () => ({
    i18n: { resolvedLanguage: "en" },
    t: (key: string, options?: { count?: number; task?: string; name?: string }) => {
      const value = options?.count ?? options?.task ?? options?.name;
      const suffix = value === undefined ? "" : `:${value}`;
      return `${key}${suffix}`;
    },
  }),
}));

import McpPage, { buildCodexMcpConfig, buildGenericMcpConfig, escapeTomlBasicString } from ".";
import { MCP_TOOL_GROUPS } from "./toolCatalog";

describe("MCP setup page", () => {
  beforeEach(() => {
    clipboard.writeText.mockReset().mockResolvedValue(undefined);
    disconnectAgentClient.mockReset().mockResolvedValue(undefined);
    gateway.config = null;
    gateway.status = "unavailable";
    gateway.officeNumbers = new Map();
    gateway.refresh.mockReset().mockResolvedValue(undefined);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  it("escapes bridge paths for Codex TOML and generic JSON", () => {
    const path = "C:\\Program Files\\SL\"stening\\bridge.mjs";
    expect(escapeTomlBasicString(path)).toBe("C:\\\\Program Files\\\\SL\\\"stening\\\\bridge.mjs");
    expect(buildCodexMcpConfig(path)).toContain(`args = ["${escapeTomlBasicString(path)}"]`);
    expect(JSON.parse(buildGenericMcpConfig(path))).toEqual({
      mcpServers: { slistening: { command: "node", args: [path] } },
    });
  });

  it("shows an empty office and disables copying outside the desktop gateway", async () => {
    render(<McpPage />);
    expect(screen.getByText("mcp.status.unavailable")).toBeTruthy();
    expect(screen.getByText("mcp.office.empty")).toBeTruthy();
    expect(screen.getByText("mcp.office.connected:0")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "mcp.office.setup" }));
    expect(await screen.findByText("mcp.desktopOnly")).toBeTruthy();
    expect((await screen.findByRole("button", { name: "mcp.copyConfig" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows work in the office and keeps the connection list focused on disconnecting", () => {
    const codex = { id: "a", name: "Codex", activeTask: "quotes", runningCount: 2, lastTask: null };
    const claude = {
      id: "b", name: "Claude", activeTask: null, runningCount: 0,
      lastTask: { task: "watchlist", succeeded: true, finishedAt: Date.now() },
    };
    gateway.config = { available: true, clients: [codex, claude] };
    gateway.status = "active";
    const view = render(<McpPage />);

    expect(screen.getByText("mcp.office.connected:2")).toBeTruthy();
    expect(screen.getByText("mcp.office.workingCount:1")).toBeTruthy();
    const roster = within(screen.getByRole("list", { name: "mcp.office.roster" }));
    expect(roster.getByText("Codex")).toBeTruthy();
    expect(roster.queryByText("mcp.office.tasks.quotes")).toBeNull();
    const room = within(screen.getByRole("region", { name: "mcp.office.room" }));
    const claudeActor = room.getByRole("button", { name: "Claude" });
    const claudeCard = within(roster.getByText("Claude").closest("li")!);
    const bubble = within(screen.getByRole("status"));
    expect(bubble.queryByText("Claude")).toBeNull();
    expect(bubble.getByText("mcp.office.results.watchlist")).toBeTruthy();
    expect(claudeActor.getAttribute("aria-description")).toBe("mcp.office.idle");
    expect(claudeCard.queryByText("mcp.office.idle")).toBeNull();
    expect(claudeCard.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["mcp.office.disconnectAgent:Claude"]);

    gateway.config = { available: true, clients: [{ ...claude, activeTask: "quotes", runningCount: 1 }] };
    view.rerender(<McpPage />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(claudeActor.getAttribute("aria-description")).toBe("mcp.office.working");
    expect(claudeCard.queryByText("mcp.office.tasks.quotes")).toBeNull();

    gateway.config = { available: true, clients: [{ ...claude, lastTask: { ...claude.lastTask, task: "quotes", succeeded: false } }] };
    view.rerender(<McpPage />);
    expect(screen.getByText("mcp.office.connected:1")).toBeTruthy();
    expect(screen.getByText("mcp.office.workingCount:0")).toBeTruthy();
    expect(roster.queryByText("Codex")).toBeNull();
    expect(claudeCard.queryByText("mcp.office.failed:mcp.office.tasks.quotes")).toBeNull();
    expect(claudeActor.getAttribute("aria-description")).toBe("mcp.office.idle");
    expect(claudeCard.queryByText("mcp.office.idle")).toBeNull();

    gateway.config = { available: true, clients: [{ ...claude, lastTask: null }] };
    view.rerender(<McpPage />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(claudeActor.getAttribute("aria-description")).toBe("mcp.office.idle");
    expect(claudeCard.queryByText("mcp.office.idle")).toBeNull();
    fireEvent.click(claudeActor);
    expect(claudeActor.getAttribute("aria-pressed")).toBe("true");
    expect(within(screen.getByRole("status")).getByText("mcp.office.waitingInLounge")).toBeTruthy();
  });

  it("disconnects the selected connection even when two assistants share a name", async () => {
    const clients = [
      { id: "a", name: "codex-mcp-client", activeTask: null, runningCount: 0, lastTask: null },
      { id: "b", name: "codex-mcp-client", activeTask: null, runningCount: 0, lastTask: null },
    ];
    gateway.config = { available: true, clients };
    gateway.officeNumbers = new Map([["a", { group: "codex", number: 1 }], ["b", { group: "codex", number: 2 }]]);
    const view = render(<McpPage />);

    const room = within(screen.getByRole("region", { name: "mcp.office.room" }));
    expect(room.getByRole("button", { name: "Codex 1" }).textContent).toBe("Codex1");
    const second = room.getByRole("button", { name: "Codex 2" });
    const first = room.getByRole("button", { name: "Codex 1" });
    fireEvent.click(second);
    expect(screen.getByRole("status").textContent).toBe("mcp.office.waitingInLounge");
    expect(within(screen.getByRole("list", { name: "mcp.office.roster" })).getByText("Codex 2")).toBeTruthy();
    expect(view.container.innerHTML).not.toContain("codex-mcp-client");

    gateway.refresh.mockImplementationOnce(async () => {
      gateway.config = { available: true, clients: [clients[0]] };
      gateway.officeNumbers.delete("b");
      view.rerender(<McpPage />);
    });
    const disconnect = screen.getByRole<HTMLButtonElement>("button", { name: "mcp.office.disconnectAgent:Codex 2" });
    fireEvent.click(disconnect);
    expect(disconnect.disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "mcp.office.disconnectAgent:Codex 1" }).disabled).toBe(false);
    expect(disconnectAgentClient).toHaveBeenCalledExactlyOnceWith("b");

    expect(await screen.findByText("mcp.office.connected:1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "mcp.office.disconnectAgent:Codex 2" })).toBeNull();
    expect(room.getByRole("button", { name: "Codex 1" })).toBe(first);
    expect(first.textContent).toBe("Codex1");
  });

  it("keeps a connection visible and offers a retry if disconnecting fails", async () => {
    gateway.config = { available: true, clients: [{ id: "a", name: "Codex", activeTask: null, runningCount: 0, lastTask: null }] };
    disconnectAgentClient.mockRejectedValueOnce(new Error("native command failed"));
    render(<McpPage />);

    const disconnect = screen.getByRole<HTMLButtonElement>("button", { name: "mcp.office.disconnectAgent:Codex" });
    fireEvent.click(disconnect);

    expect((await screen.findByRole("alert")).textContent).toBe("mcp.office.disconnectFailed:Codex");
    expect(disconnect.disabled).toBe(false);
    expect(screen.getByText("mcp.office.connected:1")).toBeTruthy();
    expect(gateway.refresh).not.toHaveBeenCalled();
  });

  it("keeps a manually selected bubble open and auto-shows only a new result after dismissal", () => {
    const codex = { id: "a", name: "Codex", activeTask: "quotes", runningCount: 1, lastTask: null };
    const claude = {
      id: "b", name: "Claude", activeTask: null, runningCount: 0,
      lastTask: { task: "watchlist", succeeded: true, finishedAt: 100 },
    };
    gateway.config = { available: true, clients: [codex, claude] };
    const view = render(<McpPage />);
    const room = within(screen.getByRole("region", { name: "mcp.office.room" }));
    const codexActor = room.getByRole("button", { name: "Codex" });
    const claudeActor = room.getByRole("button", { name: "Claude" });
    expect(claudeActor.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(codexActor);
    expect(claudeActor.getAttribute("aria-pressed")).toBe("false");
    expect(within(screen.getByRole("status")).getByText("mcp.office.workingOn:mcp.office.tasks.quotes")).toBeTruthy();

    gateway.config = { available: true, clients: [codex, { ...claude, lastTask: { ...claude.lastTask, task: "history", finishedAt: 200 } }] };
    view.rerender(<McpPage />);
    expect(within(screen.getByRole("status")).getByText("mcp.office.workingOn:mcp.office.tasks.quotes")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "mcp.office.roster" })).queryByText("mcp.office.results.history")).toBeNull();
    fireEvent.click(codexActor);
    expect(screen.queryByRole("status")).toBeNull();
    view.rerender(<McpPage />);
    expect(screen.queryByRole("status")).toBeNull();

    gateway.config = { available: true, clients: [codex, { ...claude, lastTask: { ...claude.lastTask, task: "market", finishedAt: 300 } }] };
    view.rerender(<McpPage />);
    expect(within(screen.getByRole("status")).getByText("mcp.office.results.market")).toBeTruthy();
    fireEvent.click(claudeActor);
    expect(screen.queryByRole("status")).toBeNull();
    expect(claudeActor.getAttribute("aria-pressed")).toBe("false");
  });

  it("keeps eight positions and lets any additional connection be disconnected", () => {
    gateway.status = "active";
    gateway.config = { available: true, clients: Array.from({ length: 9 }, (_, index) => ({
      id: `client-${index}`,
      name: `Agent${index + 1}`,
      activeTask: null,
      runningCount: 0,
      lastTask: null,
    })) };
    render(<McpPage />);

    const room = screen.getByRole("region", { name: "mcp.office.room" });
    expect(within(room).getAllByRole("button")).toHaveLength(8);
    expect(screen.getByText("mcp.office.connected:9")).toBeTruthy();
    const roster = within(screen.getByRole("list", { name: "mcp.office.roster" }));
    expect(roster.getByText("Agent9")).toBeTruthy();
    expect(roster.getByRole("button", { name: "mcp.office.disconnectAgent:Agent9" })).toBeTruthy();
  });

  it("uses one page heading without nesting another main landmark", () => {
    render(<McpPage />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 2, name: "mcp.status.unavailable" })).toBeTruthy();
    expect(screen.getByTestId("mcp-page").tagName).toBe("SECTION");
    expect(screen.queryByRole("main")).toBeNull();
  });

  it("shows the exact backend catalog only after the user reviews tools and permissions", async () => {
    render(<McpPage />);
    const disclosure = screen.getByRole("button", { name: "mcp.reviewTools" });
    expect(disclosure.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("get_context")).toBeNull();
    fireEvent.click(disclosure);
    await screen.findByRole("heading", { level: 2, name: "mcp.tools.title" });
    const readTools = MCP_TOOL_GROUPS.find((group) => group.id === "read")?.tools;
    const manageTools = MCP_TOOL_GROUPS.find((group) => group.id === "manage")?.tools;
    const allTools = [...(readTools ?? []), ...(manageTools ?? [])];
    expect(readTools).toHaveLength(9);
    expect(manageTools).toHaveLength(10);
    expect(allTools).toEqual([
      "get_context",
      "list_watchlists",
      "get_quotes",
      "get_history",
      "get_technical_indicators",
      "get_chip_analysis",
      "get_analysis_snapshot",
      "get_market_overview",
      "get_tx_guayao",
      "add_stock",
      "add_stocks",
      "remove_stock",
      "create_category",
      "rename_category",
      "delete_category",
      "set_category_members",
      "reorder_category",
      "update_indicator_settings",
      "reset_indicator_settings",
    ]);
    expect(screen.getByRole("heading", { level: 2, name: "mcp.tools.title" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "mcp.tools.read.title" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "mcp.tools.manage.title" })).toBeTruthy();
    for (const tool of allTools) expect(screen.getByText(tool)).toBeTruthy();
    expect(screen.getByText("mcp.tools.read.count:9")).toBeTruthy();
    expect(screen.getByText("mcp.tools.manage.count:10")).toBeTruthy();
  });

  it("keeps configuration text and alternate clients behind separate disclosures", async () => {
    gateway.config = {
      available: true,
      bridgePath: "/tmp/bridge.mjs",
      protocolVersion: "2025-06-18",
      lastClientActivityAt: null,
    };
    render(<McpPage />);
    expect(screen.queryByText(/2025-06-18/)).toBeNull();
    expect(screen.queryByText("mcp.bridgePath")).toBeNull();
    expect(screen.queryByText(/mcp_servers\.slistening/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "mcp.office.setup" }));
    const config = await screen.findByText(/mcp_servers\.slistening/);
    expect(config.closest("details")?.open).toBe(false);
    expect(screen.queryByText("mcp.genericTitle")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "mcp.otherClients" }));
    expect(await screen.findByRole("heading", { name: "mcp.genericTitle" })).toBeTruthy();
  });

  it("copies the generated Codex config without including a token", async () => {
    gateway.config = {
      available: true,
      bridgePath: "/tmp/bridge.mjs",
      protocolVersion: "2025-06-18",
      lastClientActivityAt: null,
    };
    gateway.status = "ready";
    render(<McpPage />);
    fireEvent.click(screen.getByRole("button", { name: "mcp.office.setup" }));
    fireEvent.click(await screen.findByRole("button", { name: "mcp.copyConfig" }));
    await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledTimes(1));
    expect(clipboard.writeText.mock.calls[0][0]).toBe(buildCodexMcpConfig("/tmp/bridge.mjs"));
    expect(clipboard.writeText.mock.calls[0][0]).not.toContain("token");
    expect(screen.getByRole("status")).toBeTruthy();
  });
});
