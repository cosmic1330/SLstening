import HubIcon from "@mui/icons-material/Hub";
import InsightsIcon from "@mui/icons-material/Insights";
import SegmentIcon from "@mui/icons-material/Segment";
import SettingsIcon from "@mui/icons-material/Settings";
import VisibilityIcon from "@mui/icons-material/Visibility";
import type { SvgIconComponent } from "@mui/icons-material";
import { Box, ButtonBase, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import useMcpGatewayPolling from "../../../hooks/useMcpGatewayPolling";
import useMcpGatewayStore from "../../../store/mcp.store";
import useUIStore from "../../../store/UI.store";
import { primitiveTokens, semanticTokens } from "../../../theme";

const destinations: Array<{
  path: string;
  label: string;
  icon: SvgIconComponent;
  mcp?: boolean;
}> = [
  { path: "/dashboard", label: "navigation.tracking", icon: VisibilityIcon },
  { path: "/dashboard/market", label: "navigation.market", icon: InsightsIcon },
  { path: "/dashboard/guayao", label: "navigation.guayao", icon: SegmentIcon },
  { path: "/dashboard/mcp", label: "navigation.mcp", icon: HubIcon, mcp: true },
  { path: "/dashboard/setting", label: "navigation.settings", icon: SettingsIcon },
];

const MCP_STATUS_COLORS = {
  unavailable: primitiveTokens.color.disabledBorder,
  ready: semanticTokens.market.warning,
  active: semanticTokens.market.loss,
} as const;

export default function BottomBar() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const visible = useUIStore((state) => state.isBottomBarVisible);
  const mcpStatus = useMcpGatewayStore((state) => state.status);
  const pathname = location.pathname.replace(/\/$/, "");
  useMcpGatewayPolling(pathname === "/dashboard/mcp" ? 1_000 : undefined);

  return (
    <Box
      component="nav"
      aria-label={t("navigation.label")}
      sx={{
        display: visible ? "block" : "none",
        gridArea: "navigation",
        bgcolor: semanticTokens.analysis.panel,
        borderTop: { xs: `1px solid ${semanticTokens.analysis.divider}`, md: 0 },
        borderRight: { md: `1px solid ${semanticTokens.analysis.divider}` },
        width: { md: 176 },
        px: { xs: 2, md: 3 },
        pt: { xs: 1, md: 5 },
        pb: { xs: "calc(4px + env(safe-area-inset-bottom, 0px))", md: 3 },
        overflowY: { md: "auto" },
      }}
    >
      <Typography sx={{ display: { xs: "none", md: "block" }, pl: 3, mb: 5, color: semanticTokens.analysis.text, fontSize: "1.15rem", fontWeight: 750, letterSpacing: "-0.025em" }}>
        SLstening
      </Typography>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: `repeat(${destinations.length}, minmax(0, 1fr))`, md: "minmax(0, 1fr)" }, gap: { xs: 0.5, sm: 1, md: 2 }, maxWidth: { xs: 480, md: "none" }, mx: "auto" }}>
        {destinations.map(({ path, label, icon: Icon, mcp }) => {
          const active = pathname === path;
          const statusLabel = mcp ? t(`mcp.status.${mcpStatus}`) : null;
          const accessibleLabel = mcp
            ? t("navigation.mcpWithStatus", { status: statusLabel })
            : t(label);
          return (
            <ButtonBase
              key={path}
              onClick={() => navigate(path)}
              aria-current={active ? "page" : undefined}
              aria-label={accessibleLabel}
              title={mcp ? accessibleLabel : undefined}
              sx={{
                minHeight: { xs: 48, md: 44 },
                minWidth: 0,
                px: { xs: 0.25, sm: 1, md: 3 },
                color: active ? semanticTokens.analysis.focus : semanticTokens.analysis.textMuted,
                bgcolor: active ? semanticTokens.analysis.focusTint : "transparent",
                display: "flex",
                flexDirection: { xs: "column", md: "row" },
                justifyContent: { md: "flex-start" },
                gap: { xs: 0.5, md: 2 },
                borderRadius: `${primitiveTokens.radius.sm}px`,
                "&:hover": {
                  bgcolor: active ? semanticTokens.analysis.focusTintStrong : semanticTokens.analysis.surfaceSubtle,
                  color: active ? semanticTokens.analysis.focus : semanticTokens.analysis.text,
                },
                "&:focus-visible": {
                  outline: `2px solid ${semanticTokens.analysis.focus}`,
                  outlineOffset: -2,
                },
              }}
            >
              {mcp ? (
                <Box component="span" sx={{ position: "relative", display: "inline-flex", lineHeight: 1 }}>
                  <Icon fontSize="small" aria-hidden="true" />
                  <Box
                    component="span"
                    aria-hidden="true"
                    sx={{
                      position: "absolute",
                      right: -4,
                      top: -2,
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      bgcolor: MCP_STATUS_COLORS[mcpStatus],
                      boxShadow: `0 0 0 1px ${semanticTokens.analysis.panel}`,
                    }}
                  />
                </Box>
              ) : <Icon fontSize="small" aria-hidden="true" />}
              <Typography variant="caption" fontWeight={active ? 750 : 600} lineHeight={1.2} sx={{ textAlign: { xs: "center", md: "left" }, fontSize: { md: "0.875rem" } }}>
                {t(label)}
              </Typography>
            </ButtonBase>
          );
        })}
      </Box>
    </Box>
  );
}
