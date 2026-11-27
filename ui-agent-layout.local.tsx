import { createRoot } from "react-dom/client";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { MemoryRouter, Route, Routes } from "react-router";
import "./src/i18n";
import Home from "./src/pages/Home";
import McpPage from "./src/pages/Home/Mcp";
import useMcpGatewayStore from "./src/store/mcp.store";
import type { AgentClientActivity } from "./src/account/native";
import { appTheme } from "./src/theme";

const now = Date.parse("2026-11-27T01:02:00Z");
const second: AgentClientActivity = { id: "agent-2", name: "Claude Code", activeTask: "analysis", runningCount: 1, lastTask: null };
useMcpGatewayStore.setState({ refresh: async () => {}, status: "active" });
window.updateLayoutPreview = (state: string) => {
  const working = state === "working" || state === "parallel";
  const codex: AgentClientActivity = {
    id: "agent-1", name: "Codex", activeTask: working ? "chip" : null,
    runningCount: state === "parallel" ? 2 : working ? 1 : 0,
    lastTask: state === "done" || state === "failed" ? { task: "editIndicators", finishedAt: now, succeeded: state === "done" } : null,
  };
  const clients = state === "offline" ? [second] : [codex, second];
  useMcpGatewayStore.setState({
    config: { available: true, endpoint: "", discoveryPath: "", bridgePath: "/preview/bridge.mjs", protocolVersion: "", error: null, lastClientActivityAt: now, clients },
  });
};
window.updateLayoutPreview("working");
createRoot(document.getElementById("root")!).render(
  <ThemeProvider theme={appTheme}>
    <CssBaseline />
    <MemoryRouter initialEntries={["/dashboard/mcp"]}>
      <Routes>
        <Route path="/dashboard" element={<Home />}>
          <Route path="mcp" element={<McpPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  </ThemeProvider>,
);
