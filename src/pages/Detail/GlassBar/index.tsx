import { primitiveTokens, semanticTokens } from "../../../theme";
import ArrowBackIosNew from "@mui/icons-material/ArrowBackIosNew";
import ArrowForwardIos from "@mui/icons-material/ArrowForwardIos";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import Settings from "@mui/icons-material/Settings";
import {
  Box,
  Divider,
  IconButton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
} from "@mui/material";
import React from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { UrlTaPerdOptions } from "../../../types";
import Fundamental from "../Tooltip/Fundamental";
import { CHART_CONFIG, getChartAdvice, getChartTitle } from "../constants/chartConfig";
import ChartMenu from "./ChartMenu";
import { TOOLBAR_SETTINGS_EVENT } from "./useToolbarSettings";

export const chartDetailsTooltipSx = {
  width: "min(520px, calc(100vw - 16px))",
  maxWidth: "min(520px, calc(100vw - 16px))",
  overflow: "visible",
  p: 0,
  bgcolor: semanticTokens.analysis.surface,
  border: `1px solid ${semanticTokens.analysis.border}`,
} as const;

const actionSx = {
  width: 36,
  height: 36,
  borderRadius: primitiveTokens.radius.sm + "px",
  color: semanticTokens.analysis.textMuted,
  "&:hover": { color: semanticTokens.analysis.focus, bgcolor: semanticTokens.analysis.focusTint },
};

interface GlassBarProps {
  perd: UrlTaPerdOptions;
  setPerd: (perd: UrlTaPerdOptions) => void;
  current: number;
  goToSlide: (index: number) => void;
  onOpenDoc: () => void;
  currentId: string;
}

const GlassBar: React.FC<GlassBarProps> = ({
  perd,
  setPerd,
  current,
  goToSlide,
  onOpenDoc,
  currentId,
}) => {
  const { t } = useTranslation();
  const { id } = useParams();
  const currentChart = CHART_CONFIG[current];
  const hasSettings = [
    "ma",
    "ema",
    "atr",
    "bollean",
    "Donchian",
    "volume_profile",
  ].includes(currentId);
  return (
    <Box
      component="nav"
      aria-label={t("Pages.Detail.GlassBar.navigation")}
      sx={{
        position: "relative",
        zIndex: 20,
        flexShrink: 0,
        px: { xs: 3, sm: 5 },
        py: 1.5,
        bgcolor: semanticTokens.analysis.panel,
        borderTop: "1px solid " + semanticTokens.analysis.dividerSubtle,
        borderBottom: "1px solid " + semanticTokens.analysis.divider,
      }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1.5}>
        <Stack direction="row" alignItems="center" gap={1} sx={{ minWidth: 0 }}>
          <Tooltip title={t("Pages.Detail.GlassBar.previous")}>
            <IconButton
              onClick={() => goToSlide(current - 1)}
              aria-label={t("Pages.Detail.GlassBar.previous")}
              sx={actionSx}
            >
              <ArrowBackIosNew sx={{ fontSize: 17 }} />
            </IconButton>
          </Tooltip>

          <ChartMenu current={current} goToSlide={goToSlide} perd={perd} />

          <Tooltip title={t("Pages.Detail.GlassBar.next")}>
            <IconButton
              onClick={() => goToSlide(current + 1)}
              aria-label={t("Pages.Detail.GlassBar.next")}
              sx={actionSx}
            >
              <ArrowForwardIos sx={{ fontSize: 17 }} />
            </IconButton>
          </Tooltip>
        </Stack>

        <Stack direction="row" alignItems="center" gap={1}>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={perd}
            onChange={(_, next: UrlTaPerdOptions | null) => { if (next) setPerd(next); }}
            aria-label={t("Pages.Detail.GlassBar.period")}
            sx={{
              "& .MuiToggleButton-root": {
                minWidth: 34,
                height: 36,
                px: 1,
                color: semanticTokens.analysis.textMuted,
                borderColor: semanticTokens.analysis.border,
                fontSize: 12,
                fontWeight: 750,
                textTransform: "none",
                "&.Mui-selected": {
                  color: semanticTokens.analysis.focus,
                  bgcolor: semanticTokens.analysis.focusTint,
                  "&:hover": { bgcolor: semanticTokens.analysis.focusTintStrong },
                },
              },
            }}
          >
            <ToggleButton value={UrlTaPerdOptions.Hour}>
              {t("Pages.Detail.GlassBar.hourShort")}
            </ToggleButton>
            <ToggleButton value={UrlTaPerdOptions.Day}>
              {t("Pages.Detail.GlassBar.dayShort")}
            </ToggleButton>
            <ToggleButton value={UrlTaPerdOptions.Week}>
              {t("Pages.Detail.GlassBar.weekShort")}
            </ToggleButton>
          </ToggleButtonGroup>

          <Divider orientation="vertical" flexItem sx={{ mx: 1, borderColor: semanticTokens.analysis.divider }} />

          {hasSettings && (
            <Tooltip title={t("Pages.Detail.GlassBar.settings")}>
              <IconButton
                onClick={(event) =>
                  window.dispatchEvent(
                    new CustomEvent(TOOLBAR_SETTINGS_EVENT, {
                      detail: { anchor: event.currentTarget },
                    }),
                  )
                }
                aria-label={t("Pages.Detail.GlassBar.settings")}
                sx={actionSx}
              >
                <Settings sx={{ fontSize: 19 }} />
              </IconButton>
            </Tooltip>
          )}

          <Tooltip
            arrow
            placement="bottom-end"
            slotProps={{
              popper: {
                modifiers: [
                  { name: "preventOverflow", options: { padding: 8 } },
                  { name: "flip", options: { padding: 8 } },
                ],
              },
              tooltip: {
                sx: chartDetailsTooltipSx,
              },
            }}
            title={
              <Box sx={{ minWidth: 0 }}>
                <Box sx={{ px: 1.25, pt: 1, pb: 0.75 }}>
                  <Box sx={{ fontWeight: 750, fontSize: 13, lineHeight: 1.35 }}>
                    {getChartTitle(currentChart, t)}
                  </Box>
                  <Box sx={{ mt: 0.35, fontSize: 12, lineHeight: 1.45, color: semanticTokens.analysis.textMuted }}>
                    {getChartAdvice(currentChart, t)}
                  </Box>
                </Box>
                {id && <>
                  <Divider sx={{ borderColor: semanticTokens.analysis.divider }} />
                  <Fundamental id={id} />
                </>}
              </Box>
            }
          >
            <IconButton
              onClick={onOpenDoc}
              aria-label={t("Pages.Detail.GlassBar.details")}
              sx={actionSx}
            >
              <InfoOutlined sx={{ fontSize: 19 }} />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>
    </Box>
  );
};

export default GlassBar;
