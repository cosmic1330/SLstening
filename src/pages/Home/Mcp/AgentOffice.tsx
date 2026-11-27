import { Box, Stack, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AgentClientActivity } from "../../../account/native";
import { normalizeLanguage } from "../../../i18n";
import type { McpGatewayStatus } from "../../../store/mcp.store";
import { primitiveTokens, semanticTokens } from "../../../theme";
import OfficeScene, { OFFICE_DESKS } from "./OfficeScene";

export default function AgentOffice({ clients, status }: {
  clients: readonly AgentClientActivity[];
  status: McpGatewayStatus;
}) {
  const { t, i18n } = useTranslation();
  const [seats, setSeats] = useState<(string | null)[]>(() =>
    Array.from({ length: OFFICE_DESKS }, (_, index) => clients[index]?.id ?? null),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
  const timeFormat = new Intl.DateTimeFormat(normalizeLanguage(i18n.resolvedLanguage), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const accent = status === "unavailable" ? "#a4a9b4" : "#90dfbf";
  const agents = clients.map((client, index) => {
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
      name: client.name || t("mcp.office.unnamed", { number: index + 1 }),
      message,
      finishedAt: finished?.finishedAt ?? 0,
    };
  });
  const occupants = agents.filter(({ seat }) => seat >= 0);
  const mostRecent = occupants.reduce<(typeof occupants)[number] | undefined>(
    (latest, agent) => agent.finishedAt > (latest?.finishedAt ?? 0) ? agent : latest,
    undefined,
  );
  const selected = agents.find(({ client }) => client.id === selectedId) ?? mostRecent;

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

      <OfficeScene occupants={occupants} selectedId={selected?.client.id} message={selected?.message} onSelect={setSelectedId} />

      {agents.length ? (
        <Box component="ul" aria-label={t("mcp.office.roster")} sx={{
          display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
          borderTop: "1px solid #465360", p: 2, m: 0, gap: 2, listStyle: "none",
        }}>
          {agents.map(({ client, seat, name, message, finishedAt }) => (
            <Box component="li" key={client.id} sx={{
              display: "flex", flexDirection: "column", justifyContent: "center",
              height: 56, minWidth: 0, px: 2,
              borderLeft: "2px solid",
              borderColor: selected?.client.id === client.id ? "#86b19c" : "#34424e",
              bgcolor: selected?.client.id === client.id ? "#243531" : "transparent",
            }}>
              <Stack direction="row" gap={2} justifyContent="space-between" alignItems="baseline" sx={{ minWidth: 0 }}>
                <Typography noWrap title={name} variant="body2" fontWeight={800} sx={{ minWidth: 0 }}>{name}</Typography>
                {seat < 0 && <Typography noWrap variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>{t("mcp.office.outside")}</Typography>}
              </Stack>
              {message && (
                <Stack direction="row" alignItems="baseline" gap={2} sx={{ minWidth: 0 }}>
                  <Typography noWrap title={message} variant="caption" color="text.secondary" sx={{ minWidth: 0, flex: 1 }}>{message}</Typography>
                  {finishedAt > 0 && (
                    <Typography noWrap component="time" dateTime={new Date(finishedAt).toISOString()} variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                      {timeFormat.format(finishedAt)}
                    </Typography>
                  )}
                  {client.runningCount > 1 && (
                    <Typography noWrap variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>{t("mcp.office.concurrent", { count: client.runningCount })}</Typography>
                  )}
                </Stack>
              )}
            </Box>
          ))}
        </Box>
      ) : (
        <Box sx={{ px: 3, py: 2.5, borderTop: "1px solid #405463" }}>
          <Typography fontWeight={750}>{t("mcp.office.empty")}</Typography>
          <Typography variant="body2" color="text.secondary">{t("mcp.office.emptyHint")}</Typography>
        </Box>
      )}
      <Typography component="p" variant="caption" sx={{ px: { xs: 3, sm: 4 }, py: 2.5, color: semanticTokens.analysis.textMuted }}>
        {t("mcp.office.scope")}
      </Typography>
    </Box>
  );
}
