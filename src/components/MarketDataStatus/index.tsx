import RefreshIcon from "@mui/icons-material/Refresh";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import HourglassEmptyIcon from "@mui/icons-material/HourglassEmpty";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { Box, Button, CircularProgress, Stack, Typography, useMediaQuery } from "@mui/material";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "../../i18n";
import { MarketResourceState } from "../../utils/marketResourceState";

interface MarketDataStatusProps {
  state: MarketResourceState;
  retry?: () => void;
  compact?: boolean;
  radius?: string | number;
}

export default function MarketDataStatus({ state, retry, compact = false, radius }: MarketDataStatusProps) {
  const { t, i18n } = useTranslation();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const stopRetry = (event: React.MouseEvent) => { event.stopPropagation(); retry?.(); };
  const withData = state.phase === "ready";
  const phaseMessage = state.phase === "loading" ? t("marketData.loading")
    : state.phase === "empty" ? t("marketData.empty")
    : state.phase === "error" ? t("marketData.error")
    : null;
  const closed = withData && state.marketSession === "closed";
  const delayed = withData && state.marketSession === "open" && state.freshness === "stale" && !state.error;
  const alert = state.phase === "error";
  const warning = withData && Boolean(state.error);
  const refreshing = withData && state.isRefreshing;
  if (!phaseMessage && !closed && !delayed && !warning && !refreshing) return null;
  const lastUpdate = (closed || delayed || warning) && state.updatedAt !== undefined
    ? new Date(state.updatedAt)
    : null;
  return <Box
    role={alert ? "alert" : "status"}
    aria-live={alert ? undefined : "polite"}
    sx={{
      position: "relative",
      zIndex: retry ? 6 : undefined,
      pointerEvents: "none",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      minHeight: compact ? 24 : 48,
      py: 0.5,
      px: 1.5,
      color: "text.secondary",
      textAlign: "center",
    }}
  >
    <Stack direction="row" gap={1} alignItems="center" justifyContent="center" flexWrap="wrap">
      {state.phase === "loading" || state.isRefreshing ? reducedMotion ? <HourglassEmptyIcon fontSize="inherit" aria-label={t("marketData.loading")} /> : <CircularProgress size={12} aria-label={t("marketData.loading")} /> : alert ? <ErrorOutlineIcon fontSize="inherit" aria-label={t("marketData.error")} /> : warning ? <WarningAmberIcon fontSize="inherit" aria-label={t("marketData.staleError")} /> : null}
      {warning && (state.phase === "loading" || state.isRefreshing) ? <WarningAmberIcon fontSize="inherit" aria-label={t("marketData.staleError")} /> : null}
      {phaseMessage && <Typography variant="caption" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{phaseMessage}</Typography>}
      {closed && <Typography variant="caption" fontWeight={700}>{t("marketData.closed")}</Typography>}
      {delayed && <Typography variant="caption" color="warning.light" fontWeight={700}>{t("marketData.delayed")}</Typography>}
      {warning && <Typography variant="caption" color="warning.light" fontWeight={700}>{t("marketData.staleError")}</Typography>}
      {refreshing && <Typography variant="caption">{t("marketData.refreshing")}</Typography>}
      {lastUpdate && (
        <Typography component="time" dateTime={lastUpdate.toISOString()} variant="caption" sx={{ fontVariantNumeric: "tabular-nums" }}>
          {t("marketData.updated", {
            time: new Intl.DateTimeFormat(normalizeLanguage(i18n.resolvedLanguage), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(lastUpdate),
          })}
        </Typography>
      )}
      {(state.phase === "empty" || alert || warning || delayed) && retry && (
        // A disabled MUI button can still bubble a synthetic click in jsdom
        // and in a few WebView versions. Keep retry controls from activating
        // an enclosing stock-card click in every state.
        <Box component="span" sx={{ pointerEvents: "auto" }} onClick={(event) => event.stopPropagation()}>
          <Button size="small" startIcon={<RefreshIcon />} onClick={stopRetry} disabled={state.isRefreshing} sx={{ minHeight: 28, borderRadius: radius ?? 1 }}>{t("marketData.retry")}</Button>
        </Box>
      )}
    </Stack>
  </Box>;
}
