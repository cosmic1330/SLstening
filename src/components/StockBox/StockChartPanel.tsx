import { Box, Skeleton } from "@mui/material";
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { STOCK_CARD_CHART_HEIGHT, WATCHLIST_RADIUS } from "./constants";
import { semanticTokens } from "../../theme";
import { TaType, TickDealsType } from "../../types";
import MarketDataStatus from "../MarketDataStatus";
import { MarketResourceState } from "../../utils/marketResourceState";
import StockChartMeta from "./StockChartMeta";

const MakChart = lazy(() => import("../CommonChart/MakChart"));
const StockTickChart = lazy(() => import("./StockTickChart"));
const DAILY_CHART_COUNT = 60;

interface StockChartPanelProps {
  name: string;
  chartType: "mak" | "tick";
  deals: TaType;
  tickDeals: TickDealsType | null;
  state: MarketResourceState;
  retry: () => void;
}

export default function StockChartPanel({ name, chartType, deals, tickDeals, state, retry }: StockChartPanelProps) {
  const { t } = useTranslation();
  const daily = chartType === "mak";
  const hasPlot = daily ? deals.length > 0 : Boolean(tickDeals);
  const periodLabel = daily
    ? deals.length ? t("stock.chartDaily", { count: Math.min(deals.length, DAILY_CHART_COUNT) }) : t("Pages.Detail.GlassBar.dayShort")
    : t("stock.chartTick");

  return (
    <Box sx={{ position: "relative", mt: "auto", minWidth: 0 }}>
      <StockChartMeta periodLabel={periodLabel} />
      <Box sx={{ minHeight: STOCK_CARD_CHART_HEIGHT, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        {hasPlot && (
          <Box role="img" aria-label={t("a11y.stockChart", { name })} sx={{ minWidth: 0 }}>
            <Suspense fallback={<Skeleton variant="rounded" animation={false} height={STOCK_CARD_CHART_HEIGHT} sx={{ bgcolor: semanticTokens.analysis.surfaceSubtle }} />}>
              {daily ? (
                <MakChart deals={{ data: deals, change: null, price: null }} height={STOCK_CARD_CHART_HEIGHT} count={DAILY_CHART_COUNT} hideTooltip showPriceScale />
              ) : tickDeals && (
                <StockTickChart tickDeals={tickDeals} height={STOCK_CARD_CHART_HEIGHT} showPriceScale />
              )}
            </Suspense>
          </Box>
        )}
        <MarketDataStatus state={state} retry={retry} compact radius={WATCHLIST_RADIUS} />
      </Box>
    </Box>
  );
}
