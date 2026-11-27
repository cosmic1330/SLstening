import CheckIcon from "@mui/icons-material/Check";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import EditIcon from "@mui/icons-material/Edit";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SearchIcon from "@mui/icons-material/Search";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Stack,
  ThemeProvider,
  Typography,
} from "@mui/material";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import useMcpGatewayStore from "../../../store/mcp.store";
import { analysisTheme, primitiveTokens, semanticTokens } from "../../../theme";
import AgentOffice from "./AgentOffice";
import { MCP_TOOL_GROUPS } from "./toolCatalog";

type Translate = (key: string, options?: Record<string, unknown>) => string;

export function escapeTomlBasicString(value: string): string {
  const escapes: Record<string, string> = {
    "\\": "\\\\",
    '"': '\\"',
    "\b": "\\b",
    "\t": "\\t",
    "\n": "\\n",
    "\f": "\\f",
    "\r": "\\r",
  };
  return Array.from(value, (character) => {
    if (escapes[character]) return escapes[character];
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return `\\u${code.toString(16).padStart(4, "0")}`;
    return character;
  }).join("");
}

export function buildCodexMcpConfig(bridgePath: string): string {
  return [
    "[mcp_servers.slistening]",
    'command = "node"',
    `args = ["${escapeTomlBasicString(bridgePath)}"]`,
  ].join("\n");
}

export function buildGenericMcpConfig(bridgePath: string): string {
  return JSON.stringify({
    mcpServers: {
      slistening: {
        command: "node",
        args: [bridgePath],
      },
    },
  }, null, 2);
}

const palette = semanticTokens.analysis;
const panelSx = {
  minWidth: 0,
  bgcolor: palette.panel,
  backgroundImage: "none",
  border: "1px solid " + palette.border,
  borderRadius: "12px",
  boxShadow: "none",
} as const;
const cardContentSx = { p: { xs: 4, sm: 5 }, "&:last-child": { pb: { xs: 4, sm: 5 } } };

function MoreDetails({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <Accordion disableGutters elevation={0} slotProps={{ transition: { unmountOnExit: true } }}
      sx={{ ...panelSx, "&:before": { display: "none" }, "&:first-of-type, &:last-of-type": { borderRadius: "12px" } }}>
      <AccordionSummary id={id + "-heading"} aria-controls={id + "-content"} expandIcon={<ExpandMoreIcon />} sx={{ minHeight: 52, px: { xs: 4, sm: 5 } }}>
        <Typography fontWeight={750}>{title}</Typography>
      </AccordionSummary>
      <AccordionDetails sx={{ px: { xs: 3, sm: 5 }, pb: 5 }}>{children}</AccordionDetails>
    </Accordion>
  );
}

function SetupCard({ title, description, code, steps, copyLabel, copiedLabel, copied, detailsLabel, runtimeHint, onCopy }: {
  title: string;
  description: string;
  code: string;
  steps: string[];
  copyLabel: string;
  copiedLabel: string;
  copied: boolean;
  detailsLabel: string;
  runtimeHint: string;
  onCopy: () => void;
}) {
  return (
    <Card component="section" sx={panelSx}>
      <CardContent sx={cardContentSx}>
        <Stack direction={{ xs: "column", sm: "row" }} alignItems="flex-start" justifyContent="space-between" gap={3}>
          <Box sx={{ minWidth: 0 }}>
            <Typography component="h2" sx={{ fontSize: "1.125rem", fontWeight: 750 }}>{title}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{description}</Typography>
          </Box>
          <Button type="button" variant="contained" disableElevation onClick={onCopy} disabled={!code}
            startIcon={copied ? <CheckIcon aria-hidden="true" /> : <ContentCopyIcon aria-hidden="true" />}
            sx={{ flexShrink: 0, minHeight: 44, textTransform: "none", fontWeight: 750 }}>
            {copied ? copiedLabel : copyLabel}
          </Button>
        </Stack>
        <Stack component="ol" spacing={2} sx={{ mt: 3, mb: 0, pl: 5, color: palette.textMuted }}>
          {steps.map((step) => <Typography component="li" variant="body2" key={step}>{step}</Typography>)}
        </Stack>
        {code && (
          <Box component="details" sx={{ mt: 4, "& > summary": { color: palette.focus, fontSize: "0.875rem", cursor: "pointer" } }}>
            <Box component="summary">{detailsLabel}</Box>
            <Box component="pre" sx={{ mt: 2, mb: 2, p: 3, maxHeight: 220, overflow: "auto", borderRadius: "8px", bgcolor: palette.panelMuted, border: "1px solid " + palette.border, fontFamily: primitiveTokens.font.numeric, fontSize: "0.78rem", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{code}</Box>
            <Typography variant="caption" color="text.secondary">{runtimeHint}</Typography>
          </Box>
        )}
      </CardContent>
    </Card>
  );
}

function ToolCatalog({ t }: { t: Translate }) {
  return (
    <Box component="section" aria-labelledby="mcp-tools-title">
      <Stack spacing={0.5} sx={{ mb: 1.25 }}>
        <Typography id="mcp-tools-title" component="h2" sx={{ color: palette.text, fontSize: "1.125rem", fontWeight: 750 }}>{t("mcp.tools.title")}</Typography>
        <Typography sx={{ color: palette.textMuted, lineHeight: 1.5 }}>{t("mcp.tools.description")}</Typography>
      </Stack>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: { xs: 1.5, sm: 2 } }}>
        {MCP_TOOL_GROUPS.map(({ id, tools }) => {
          const Icon = id === "read" ? SearchIcon : EditIcon;
          return (
          <Card component="section" key={id} aria-labelledby={`mcp-tools-${id}-title`} sx={panelSx}>
            <CardContent sx={cardContentSx}>
              <Stack direction="row" spacing={1} alignItems="flex-start">
                <Icon aria-hidden="true" sx={{ color: palette.focus, mt: 0.25 }} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography id={`mcp-tools-${id}-title`} component="h3" variant="h6" sx={{ color: palette.text, fontWeight: 900 }}>{t(`mcp.tools.${id}.title`)}</Typography>
                  <Typography sx={{ color: palette.textMuted, fontSize: "0.84rem", lineHeight: 1.45 }}>{t(`mcp.tools.${id}.description`)}</Typography>
                  <Typography sx={{ mt: 0.4, color: palette.textMuted, fontSize: "0.8rem", fontVariantNumeric: "tabular-nums", fontWeight: 800 }}>{t(`mcp.tools.${id}.count`, { count: tools.length })}</Typography>
                </Box>
              </Stack>
              <Box component="ul" sx={{ display: "grid", gap: 0.8, m: 0, mt: 1.25, p: 0, listStyle: "none" }}>
                {tools.map((tool) => (
                  <Box component="li" key={tool} sx={{ minWidth: 0, p: 1, borderRadius: "8px", bgcolor: palette.panelMuted, border: "1px solid " + palette.border }}>
                    <Typography component="code" sx={{ display: "block", color: palette.text, fontFamily: primitiveTokens.font.numeric, fontSize: "0.78rem", fontWeight: 800, overflowWrap: "anywhere" }}>{tool}</Typography>
                    <Typography sx={{ mt: 0.35, color: palette.textMuted, fontSize: "0.82rem", lineHeight: 1.4 }}>{t(`mcp.tools.items.${tool}`)}</Typography>
                  </Box>
                ))}
              </Box>
            </CardContent>
          </Card>
          );
        })}
      </Box>
    </Box>
  );
}

export default function McpPage() {
  const { t } = useTranslation();
  const status = useMcpGatewayStore((state) => state.status);
  const config = useMcpGatewayStore((state) => state.config);
  const officeNumbers = useMcpGatewayStore((state) => state.officeNumbers);
  const [copyState, setCopyState] = useState<"idle" | "codex" | "generic" | "error">("idle");
  const resetCopyTimer = useRef<number | null>(null);
  const bridgePath = config?.available && config.bridgePath ? config.bridgePath : "";
  const codexConfig = useMemo(() => bridgePath ? buildCodexMcpConfig(bridgePath) : "", [bridgePath]);
  const genericConfig = useMemo(() => bridgePath ? buildGenericMcpConfig(bridgePath) : "", [bridgePath]);

  useEffect(() => () => {
    if (resetCopyTimer.current !== null) window.clearTimeout(resetCopyTimer.current);
  }, []);

  const copyConfig = async (kind: "codex" | "generic", value: string) => {
    if (!value) return;
    if (resetCopyTimer.current !== null) window.clearTimeout(resetCopyTimer.current);
    try {
      await writeText(value);
      setCopyState(kind);
      resetCopyTimer.current = window.setTimeout(() => setCopyState("idle"), 2_500);
    } catch {
      setCopyState("error");
    }
  };

  return (
    <ThemeProvider theme={analysisTheme}>
      <Box component="section" aria-labelledby="mcp-page-title" data-testid="mcp-page" sx={{ height: "100%", overflowY: "scroll", bgcolor: palette.canvas, color: palette.text, colorScheme: "dark" }}>
        <Container maxWidth="lg" disableGutters sx={{ px: { xs: 3, sm: 5, lg: 7 }, pt: { xs: 4, sm: 5, lg: 6 }, pb: 7 }}>
          <Stack spacing={4}>
            <Box component="header">
              <Typography id="mcp-page-title" component="h1" sx={{ fontSize: { xs: "1.3rem", sm: "1.65rem" }, fontWeight: 750, lineHeight: 1.2, letterSpacing: "-0.025em" }}>
                {t("mcp.title")}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>{t("mcp.subtitle")}</Typography>
            </Box>

            <AgentOffice status={status} clients={config?.available ? config.clients ?? [] : []} officeNumbers={officeNumbers} />

            {copyState === "error" && <Alert role="alert" severity="error">{t("mcp.copyFailed")}</Alert>}
            {(copyState === "codex" || copyState === "generic") && <Alert role="status" severity="success">{t("mcp.copied")}</Alert>}

            <MoreDetails id="mcp-setup" title={t("mcp.office.setup")}>
              <Stack spacing={3}>
                {!bridgePath && <Alert severity="info">{t("mcp.desktopOnly")}</Alert>}
                <SetupCard
                  title={t("mcp.codexTitle")}
                  description={t("mcp.codexDescription")}
                  code={codexConfig}
                  copyLabel={t("mcp.copyConfig")}
                  copiedLabel={t("mcp.copied")}
                  copied={copyState === "codex"}
                  detailsLabel={t("mcp.configDetails")}
                  runtimeHint={t("mcp.runtimeHint")}
                  onCopy={() => { void copyConfig("codex", codexConfig); }}
                  steps={[t("mcp.codexStepSave"), t("mcp.codexStepRestart"), t("mcp.codexStepVerify")]}
                />
                <Typography variant="body2" color="text.secondary">{t("mcp.securityDescription")}</Typography>
              </Stack>
            </MoreDetails>

            <MoreDetails id="mcp-other" title={t("mcp.otherClients")}>
              <SetupCard
                title={t("mcp.genericTitle")}
                description={t("mcp.genericDescription")}
                code={genericConfig}
                copyLabel={t("mcp.copyConfig")}
                copiedLabel={t("mcp.copied")}
                copied={copyState === "generic"}
                detailsLabel={t("mcp.configDetails")}
                runtimeHint={t("mcp.runtimeHint")}
                onCopy={() => { void copyConfig("generic", genericConfig); }}
                steps={[t("mcp.genericStepPaste"), t("mcp.genericStepRestart"), t("mcp.genericStepVerify")]}
              />
            </MoreDetails>
            <MoreDetails id="mcp-permissions" title={t("mcp.reviewTools")}>
              <ToolCatalog t={t} />
            </MoreDetails>
          </Stack>
        </Container>
      </Box>
    </ThemeProvider>
  );
}
