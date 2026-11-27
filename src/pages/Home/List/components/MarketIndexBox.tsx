import { Box, Stack, Typography, styled } from "@mui/material";
import { lazy, Suspense, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "../../../../i18n";
import useDetailWebviewWindow from "../../../../hooks/useDetailWebviewWindow";
import { useIsVisible } from "../../../../hooks/useIsVisible";
import useMarketSubscriber from "../../../../hooks/useMarketSubscriber";
import { useYahooHistoryDeals } from "../../../../hooks/useNasdaqDeals";
import useWtxDeals from "../../../../hooks/useWtxDeals";
import { FutureIds } from "../../../../types";
import useConditionalDeals from "../../../../hooks/useConditionalDeals";
import MarketDataStatus from "../../../../components/MarketDataStatus";
import { semanticTokens } from "../../../../theme";
import type { MarketResourceState } from "../../../../utils/marketResourceState";

const MakChart = lazy(() => import("../../../../components/CommonChart/MakChart"));
const StockTickChart = lazy(() => import("../../../../components/StockBox/StockTickChart"));
const INDEX_CHART_HEIGHT = 104;

function ChartAreaFallback() {
  const { t } = useTranslation();

  return (
    <Box role="status" aria-live="polite" sx={{ height: INDEX_CHART_HEIGHT, display: "grid", placeItems: "center", color: "text.secondary" }}>
      <Typography variant="caption">{t("app.loading")}</Typography>
    </Box>
  );
}

const StyledIndexCard = styled(Box)(() => ({
  position: "relative",
  background: semanticTokens.analysis.panel,
  borderRadius: "16px",
  border: "1px solid rgba(255, 255, 255, 0.12)",
  cursor: "pointer",
  transition: "all 0.2s ease",
  overflow: "hidden",
  height: "100%",
  display: "flex",
  flexDirection: "column",
  "&:hover": {
    background: "rgba(20, 20, 25, 0.95)",
    transform: "translateY(-2px)",
    borderColor: "rgba(255, 255, 255, 0.2)",
    boxShadow: "0 8px 30px rgba(0, 0, 0, 0.5)",
  },
  "&:focus-visible": {
    outline: "3px solid #90CAF9",
    outlineOffset: 2,
  },
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
    "&:hover": {
      transform: "none",
    },
  },
}));

interface MarketIndexBoxProps {
  id: string;
  name: string;
  group: string;
}

/**
 * 基礎佈局組件，用於統一市場指標卡片的外觀
 */
export const MarketIndexItemLayout = ({
  name,
  price,
  percent,
  change,
  mainColor,
  state,
  retry,
  children,
  onClick,
  ariaLabel,
  primaryActionEnabled,
  containerRef,
}: {
  name: string;
  price: number | null;
  percent: number | null;
  change: number | null;
  mainColor: string;
  state: MarketResourceState;
  retry?: () => void;
  children: React.ReactNode;
  onClick: () => void;
  ariaLabel: string;
  primaryActionEnabled: boolean;
  containerRef: React.RefObject<HTMLDivElement>;
}) => {
  const { i18n } = useTranslation();
  const locale = normalizeLanguage(i18n.resolvedLanguage);
  const safePrice = Number.isFinite(price) ? Number(price) : null;
  const safePercent = Number.isFinite(percent) ? Number(percent) : null;
  const safeChange = Number.isFinite(change) ? Number(change) : null;

  return (
    <StyledIndexCard
      ref={containerRef}
      sx={{ p: { xs: 3, sm: 4, lg: 5 }, cursor: primaryActionEnabled ? "pointer" : "default" }}
    >
      {primaryActionEnabled ? (
        <Box
          component="button"
          type="button"
          aria-label={ariaLabel}
          onClick={onClick}
          sx={{
            position: "absolute",
            inset: 0,
            zIndex: 5,
            border: 0,
            p: 0,
            bgcolor: "transparent",
            cursor: "pointer",
            "&:focus-visible": {
              outline: "3px solid #90CAF9",
              outlineOffset: -3,
            },
          }}
        />
      ) : null}
      <Stack sx={{ mb: 3 }} spacing={2}>
        <Typography
          component="h3"
          sx={{
            minWidth: 0,
            color: semanticTokens.analysis.textMuted,
            fontWeight: 750,
            fontSize: "0.875rem",
            lineHeight: 1.3,
            overflowWrap: "anywhere",
          }}
        >
          {name}
        </Typography>
        <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={2} flexWrap="wrap">
          <Typography
            sx={{
              fontWeight: 750,
              color: semanticTokens.analysis.text,
              fontSize: { xs: "1.5rem", lg: "1.75rem" },
              fontVariantNumeric: "tabular-nums",
              lineHeight: 1,
            }}
          >
            {safePrice === null ? "—" : safePrice.toLocaleString(locale, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            })}
          </Typography>
          <Stack direction="row" gap={1.25} sx={{ color: mainColor, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
            <Typography variant="body2" fontWeight={750}>
              {safeChange === null ? "—" : `${safeChange > 0 ? "+" : ""}${safeChange.toFixed(1)}`}
            </Typography>
            <Typography variant="body2" fontWeight={650}>
              {safePercent === null ? "—" : `(${safePercent > 0 ? "+" : ""}${safePercent.toFixed(2)}%)`}
            </Typography>
          </Stack>
        </Stack>
      </Stack>

      <Box
        sx={{
          minHeight: INDEX_CHART_HEIGHT,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          mt: "auto",
        }}
      >
        {children}
        <MarketDataStatus state={state} retry={retry} compact />
      </Box>
    </StyledIndexCard>
  );
};

/**
 * 處理 NASDAQ 市場指標
 */
function MarketIndexNasdaqItem({
  id,
  name,
  isVisible,
  openDetailWindow,
  containerRef,
}: any) {
  const dataSymbol = id === FutureIds.SOX ? FutureIds.SOX : FutureIds.NASDAQ_FUTURE;
  const { deals, state, retry } = useYahooHistoryDeals(
    dataSymbol,
    id === FutureIds.SOX ? "conditional" : "nasdaq",
    isVisible,
  );
  useMarketSubscriber(dataSymbol, true, isVisible);
  const { tickDeals } = useConditionalDeals(dataSymbol, true, isVisible, { fetchTick: true, fetchHistory: false });
  const { t } = useTranslation();

  const { price, percent, change, mainColor } = useMemo(() => {
    const hasTick = tickDeals !== undefined && tickDeals.price > 0;
    const p = hasTick ? tickDeals.price : (deals?.price ?? null);
    const c = hasTick && tickDeals.previousClose > 0 ? tickDeals.price - tickDeals.previousClose : (deals?.change ?? null);
    const prevPrice = p !== null && c !== null ? p - c : null;
    const pct = prevPrice ? (c! / prevPrice) * 100 : null;
    const color = (c ?? 0) > 0 ? "#FF5252" : (c ?? 0) < 0 ? "#69F0AE" : "#94A3B8";
    return { price: p, percent: pct, change: c, mainColor: color };
  }, [deals, tickDeals]);

  return (
    <MarketIndexItemLayout
      name={name}
      price={price}
      percent={percent}
      change={change}
      mainColor={mainColor}
      state={state}
      retry={retry}
      onClick={openDetailWindow}
      ariaLabel={t("a11y.openMarket", { name })}
      primaryActionEnabled={state.phase === "ready"}
      containerRef={containerRef}
    >
      {deals?.data.length ? (
        <Box role="img" aria-label={t("a11y.stockChart", { name })}><Suspense fallback={<ChartAreaFallback />}><MakChart deals={deals} height={INDEX_CHART_HEIGHT} hideTooltip={true} /></Suspense></Box>
      ) : null}
    </MarketIndexItemLayout>
  );
}

/**
 * 處理 WTX 市場指標
 */
function MarketIndexWtxItem({
  name,
  isVisible,
  openDetailWindow,
  containerRef,
}: any) {
  const { deals, state, retry } = useWtxDeals(isVisible);
  useMarketSubscriber(FutureIds.WTX, true, isVisible);
  const { tickDeals } = useConditionalDeals(FutureIds.WTX, true, isVisible, { fetchTick: true, fetchHistory: false });
  const { t } = useTranslation();

  const { price, percent, change, mainColor } = useMemo(() => {
    const hasTick = tickDeals !== undefined && tickDeals.price > 0;
    const p = hasTick ? tickDeals.price : (deals?.price ?? null);
    const c = hasTick && tickDeals.previousClose > 0 ? tickDeals.price - tickDeals.previousClose : (deals?.change ?? null);
    const prevPrice = p !== null && c !== null ? p - c : null;
    const pct = prevPrice ? (c! / prevPrice) * 100 : null;
    const color = (c ?? 0) > 0 ? "#FF5252" : (c ?? 0) < 0 ? "#69F0AE" : "#94A3B8";
    return { price: p, percent: pct, change: c, mainColor: color };
  }, [deals, tickDeals]);

  return (
    <MarketIndexItemLayout
      name={name}
      price={price}
      percent={percent}
      change={change}
      mainColor={mainColor}
      state={state}
      retry={retry}
      onClick={openDetailWindow}
      ariaLabel={t("a11y.openMarket", { name })}
      primaryActionEnabled={state.phase === "ready"}
      containerRef={containerRef}
    >
      {deals?.data?.length ? (
        <Box role="img" aria-label={t("a11y.stockChart", { name })}><Suspense fallback={<ChartAreaFallback />}><MakChart deals={deals} height={INDEX_CHART_HEIGHT} hideTooltip={true} /></Suspense></Box>
      ) : null}
    </MarketIndexItemLayout>
  );
}

/**
 * 處理一般市場指標 (Tick 數據)
 */
function MarketIndexTickItem({
  id,
  name,
  group,
  isVisible,
  openDetailWindow,
  containerRef,
}: any) {
  useMarketSubscriber(id, true, isVisible);
  const { t } = useTranslation();
  const { tickDeals, tickState, retryTick } = useConditionalDeals(id, true, isVisible, { fetchTick: true, fetchHistory: false, marketGroup: group });

  const { price, percent, change, mainColor } = useMemo(() => {
    const p = tickDeals?.price ?? null;
    const pct = tickDeals?.changePercent ?? null;
    const c = p !== null && tickDeals?.previousClose !== undefined ? p - tickDeals.previousClose : null;
    const color = (pct ?? 0) > 0 ? "#FF5252" : (pct ?? 0) < 0 ? "#69F0AE" : "#94A3B8";
    return { price: p, percent: pct, change: c, mainColor: color };
  }, [tickDeals]);

  return (
    <MarketIndexItemLayout
      name={name}
      price={price}
      percent={percent}
      change={change}
      mainColor={mainColor}
      state={tickState}
      retry={retryTick}
      onClick={openDetailWindow}
      ariaLabel={t("a11y.openMarket", { name })}
      primaryActionEnabled={tickState.phase === "ready"}
      containerRef={containerRef}
    >
      {tickDeals ? (
        <Box role="img" aria-label={t("a11y.stockChart", { name })}><Suspense fallback={<ChartAreaFallback />}><StockTickChart tickDeals={tickDeals} height={INDEX_CHART_HEIGHT} /></Suspense></Box>
      ) : null}
    </MarketIndexItemLayout>
  );
}

export default function MarketIndexBox({
  id,
  name,
  group,
}: MarketIndexBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isVisible = useIsVisible(containerRef);

  const { openDetailWindow } = useDetailWebviewWindow({
    id,
    name,
    group,
  });

  const props = { id, name, group, isVisible, openDetailWindow, containerRef };

  if (id === FutureIds.NASDAQ || id === FutureIds.SOX) {
    return <MarketIndexNasdaqItem {...props} />;
  }

  if (id === FutureIds.WTX) {
    return <MarketIndexWtxItem {...props} />;
  }

  return <MarketIndexTickItem {...props} />;
}
