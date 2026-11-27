import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { disconnectAgentClient, type AgentClientActivity } from "../../../account/native";
import useMcpGatewayStore, { type McpGatewayStatus } from "../../../store/mcp.store";
import { shortOfficeName, type McpOfficeNumbers } from "../../../store/mcpOfficeNames";
import { primitiveTokens, semanticTokens } from "../../../theme";
import OfficeScene, { OFFICE_DESKS } from "./OfficeScene";

export default function AgentOffice({ clients, status, officeNumbers }: {
  clients: readonly AgentClientActivity[];
  status: McpGatewayStatus;
  officeNumbers: McpOfficeNumbers;
}) {
  const { t } = useTranslation();
  const refresh = useMcpGatewayStore((state) => state.refresh);
  const [seats, setSeats] = useState<(string | null)[]>(() =>
    Array.from({ length: OFFICE_DESKS }, (_, index) => clients[index]?.id ?? null),
  );
  const [selection, setSelection] = useState<{ id: string | null; dismissedThrough: number }>({ id: null, dismissedThrough: 0 });
  const [disconnecting, setDisconnecting] = useState<ReadonlySet<string>>(() => new Set());
  const [disconnectError, setDisconnectError] = useState<string | null>(null);

  useEffect(() => {
    const connected = new Set(clients.map(({ id }) => id));
    setSeats((previous) => {
      const existing = new Set(previous);
      const arrivals = clients.filter(({ id }) => !existing.has(id))[Symbol.iterator]();
      const next = previous.map((id) => id && connected.has(id) ? id : arrivals.next().value?.id ?? null);
      return next.every((id, index) => id === previous[index]) ? previous : next;
    });
  }, [clients]);

  const workingCount = clients.filter((client) => client.runningCount > 0).length;
  const accent = status === "unavailable" ? "#a4a9b4" : "#90dfbf";
  const agents = clients.map((client, index) => {
    const shortName = shortOfficeName(client.name ?? "");
    const number = officeNumbers.get(client.id)?.number ?? (shortName ? undefined : index + 1);
    const name = shortName
      ? number ? `${shortName} ${number}` : shortName
      : t("mcp.office.unnamed", { number });
    const working = client.runningCount > 0;
    const finished = working ? null : client.lastTask;
    const message = finished?.succeeded
      ? t(`mcp.office.results.${finished.task}`)
      : finished
        ? t("mcp.office.failed", { task: t(`mcp.office.tasks.${finished.task}`) })
        : working && client.activeTask ? t(`mcp.office.tasks.${client.activeTask}`) : undefined;
    return {
      client,
      seat: seats.indexOf(client.id),
      name,
      shortName: shortName || t("mcp.office.assistant"),
      number,
      message,
      finishedAt: finished?.finishedAt ?? 0,
    };
  });
  const occupants = agents.filter(({ seat }) => seat >= 0);
  const mostRecent = occupants.reduce<(typeof occupants)[number] | undefined>(
    (latest, agent) => (agent.client.lastTask?.finishedAt ?? 0) > (latest?.client.lastTask?.finishedAt ?? 0) ? agent : latest,
    undefined,
  );
  const selectedManually = occupants.find(({ client }) => client.id === selection.id);
  const selected = selectedManually ?? (mostRecent && mostRecent.finishedAt > selection.dismissedThrough ? mostRecent : undefined);
  const selectedMessage = selected?.client.runningCount
    ? selected.message ? t("mcp.office.workingOn", { task: selected.message }) : t("mcp.office.working")
    : selected?.message ?? t("mcp.office.waitingInLounge");

  const selectActor = (id: string) => {
    if (selected?.client.id === id) {
      const dismissedThrough = clients.reduce((latest, client) => Math.max(latest, client.lastTask?.finishedAt ?? 0), selection.dismissedThrough);
      setSelection({ id: null, dismissedThrough });
    } else {
      setSelection({ ...selection, id });
    }
  };

  const disconnect = async (id: string, name: string) => {
    setDisconnectError(null);
    setDisconnecting((pending) => new Set(pending).add(id));
    try {
      await disconnectAgentClient(id);
      await refresh();
    } catch {
      setDisconnectError(name);
    } finally {
      setDisconnecting((pending) => {
        const remaining = new Set(pending);
        remaining.delete(id);
        return remaining;
      });
    }
  };

  return (
    <Box component="section" aria-labelledby="agent-office-status" sx={{ border: "1px solid #45505a", borderRadius: "14px", overflow: "hidden", bgcolor: "#171f26" }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" gap={3} flexWrap="wrap" sx={{ p: { xs: 3, sm: 4 }, bgcolor: "#202b34" }}>
        <Typography id="agent-office-status" component="h2" variant="body2" fontWeight={750} sx={{ display: "flex", gap: 2, alignItems: "center" }}>
          <Box component="span" aria-hidden="true" sx={{ width: 8, height: 8, bgcolor: accent, boxShadow: "0 0 0 3px #293b47", borderRadius: "2px" }} />
          {t(status === "unavailable" ? "mcp.status.unavailable" : "mcp.office.online")}
        </Typography>
        <Stack direction="row" alignItems="baseline" gap={{ xs: 2, sm: 4 }} flexWrap="wrap" aria-live="polite">
          <Typography sx={{ color: "#adf1cf", fontWeight: 800, fontFamily: primitiveTokens.font.numeric, fontSize: "0.875rem" }}>
            {t("mcp.office.connected", { count: clients.length })}
          </Typography>
          <Typography sx={{ color: "#ffcf9b", fontWeight: 750, fontFamily: primitiveTokens.font.numeric, fontSize: "0.875rem" }}>
            {t("mcp.office.workingCount", { count: workingCount })}
          </Typography>
        </Stack>
      </Stack>

      <OfficeScene occupants={occupants} selectedId={selected?.client.id} message={selectedMessage} manual={Boolean(selectedManually)} onSelect={selectActor} />

      {agents.length ? (
        <Box component="ul" aria-label={t("mcp.office.roster")} sx={{
          display: "flex", flexWrap: "wrap",
          borderTop: "1px solid #465360", p: 2, m: 0, gap: 2, listStyle: "none",
        }}>
          {agents.map(({ client, name }) => (
            <Box component="li" key={client.id} sx={{
              display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2,
              width: "min(100%, 248px)", minHeight: 52, boxSizing: "border-box", px: 2,
              borderLeft: "2px solid",
              borderColor: selected?.client.id === client.id ? "#86b19c" : "#34424e",
              bgcolor: selected?.client.id === client.id ? "#243531" : "#202b34",
            }}>
              <Typography noWrap title={name} variant="body2" fontWeight={800} sx={{ minWidth: 0 }}>{name}</Typography>
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                loading={disconnecting.has(client.id)}
                aria-label={t("mcp.office.disconnectAgent", { name })}
                onClick={() => void disconnect(client.id, name)}
                sx={{ flexShrink: 0, minWidth: 0, minHeight: 36, px: 2, borderColor: "#52616e", textTransform: "none" }}
              >
                {t("mcp.office.disconnect")}
              </Button>
            </Box>
          ))}
        </Box>
      ) : (
        <Box sx={{ px: 3, py: 2.5, borderTop: "1px solid #405463" }}>
          <Typography fontWeight={750}>{t("mcp.office.empty")}</Typography>
          <Typography variant="body2" color="text.secondary">{t("mcp.office.emptyHint")}</Typography>
        </Box>
      )}
      {disconnectError && (
        <Alert severity="error" sx={{ mx: { xs: 3, sm: 4 }, mt: 2 }}>
          {t("mcp.office.disconnectFailed", { name: disconnectError })}
        </Alert>
      )}
      <Typography component="p" variant="caption" sx={{ px: { xs: 3, sm: 4 }, py: 2.5, color: semanticTokens.analysis.textMuted }}>
        {t("mcp.office.scope")}
      </Typography>
    </Box>
  );
}
