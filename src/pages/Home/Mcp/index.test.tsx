/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const clipboard = vi.hoisted(() => ({ writeText: vi.fn() }));
const gateway = vi.hoisted(() => ({
  config: null as Record<string, unknown> | null,
  status: "unavailable" as "unavailable" | "ready" | "active",
}));

vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText: clipboard.writeText }));
vi.mock("../../../store/mcp.store", () => ({
  default: (selector: (state: typeof gateway) => unknown) => selector(gateway),
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...await importOriginal<typeof import("react-i18next")>(),
  useTranslation: () => ({
    i18n: { resolvedLanguage: "en" },
    t: (key: string, options?: { count?: number; task?: string }) => {
      const suffix = options?.count !== undefined ? `:${options.count}` : options?.task ? `:${options.task}` : "";
      return `${key}${suffix}`;
    },
  }),
}));

import McpPage, { buildCodexMcpConfig, buildGenericMcpConfig, escapeTomlBasicString } from ".";
import { MCP_TOOL_GROUPS } from "./toolCatalog";

describe("MCP setup page", () => {
  beforeEach(() => {
    clipboard.writeText.mockReset().mockResolvedValue(undefined);
    gateway.config = null;
    gateway.status = "unavailable";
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

  it("moves a finished assistant to the lounge and updates its activity when work resumes", () => {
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
    expect(screen.getByText("Codex")).toBeTruthy();
    expect(screen.getByText("mcp.office.tasks.quotes")).toBeTruthy();
    expect(screen.getByText("mcp.office.concurrent:2")).toBeTruthy();
    const room = within(screen.getByRole("region", { name: "mcp.office.room" }));
    const claudeActor = room.getByRole("button", { name: "Claude" });
    const claudeCard = within(screen.getByText("Claude").closest("li")!);
    expect(screen.getByRole("status").textContent).toBe("mcp.office.results.watchlist");
    expect(claudeActor.getAttribute("aria-description")).toBe("mcp.office.idle");
    expect(claudeCard.queryByText("mcp.office.idle")).toBeNull();
    expect(screen.getByRole("list", { name: "mcp.office.roster" }).querySelector("button")).toBeNull();

    gateway.config = { available: true, clients: [{ ...claude, activeTask: "quotes", runningCount: 1 }] };
    view.rerender(<McpPage />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(claudeActor.getAttribute("aria-description")).toBe("mcp.office.working");
    expect(claudeCard.getByText("mcp.office.tasks.quotes")).toBeTruthy();

    gateway.config = { available: true, clients: [{ ...claude, lastTask: { ...claude.lastTask, task: "quotes", succeeded: false } }] };
    view.rerender(<McpPage />);
    expect(screen.getByText("mcp.office.connected:1")).toBeTruthy();
    expect(screen.getByText("mcp.office.workingCount:0")).toBeTruthy();
    expect(screen.queryByText("Codex")).toBeNull();
    expect(claudeCard.getByText("mcp.office.failed:mcp.office.tasks.quotes")).toBeTruthy();
    expect(claudeActor.getAttribute("aria-description")).toBe("mcp.office.idle");
    expect(claudeCard.queryByText("mcp.office.idle")).toBeNull();

    gateway.config = { available: true, clients: [{ ...claude, lastTask: null }] };
    view.rerender(<McpPage />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(claudeActor.getAttribute("aria-description")).toBe("mcp.office.idle");
    expect(claudeCard.queryByText("mcp.office.idle")).toBeNull();
    fireEvent.click(claudeActor);
    expect(claudeActor.getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps eight positions and shows any additional connections in the activity list", () => {
    gateway.status = "active";
    gateway.config = { available: true, clients: Array.from({ length: 9 }, (_, index) => ({
      id: `client-${index}`,
      name: `Client ${index + 1}`,
      activeTask: null,
      runningCount: 0,
      lastTask: null,
    })) };
    render(<McpPage />);

    const room = screen.getByRole("region", { name: "mcp.office.room" });
    expect(within(room).getAllByRole("button")).toHaveLength(8);
    expect(screen.getByText("mcp.office.connected:9")).toBeTruthy();
    expect(screen.getByText("Client 9")).toBeTruthy();
    expect(screen.getByText("mcp.office.outside")).toBeTruthy();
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
    expect(readTools).toHaveLength(8);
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
    expect(screen.getByText("mcp.tools.read.count:8")).toBeTruthy();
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
