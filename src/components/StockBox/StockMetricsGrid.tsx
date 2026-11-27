import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { semanticTokens } from "../../theme";
import { TaType, TickDealsType } from "../../types";
import { hasSamples, hasVolumeBaseline } from "../../utils/marketMetrics";
import AvgPrice from "./Items/AvgPrice";
import Ma10 from "./Items/Ma10";
import Ma20 from "./Items/Ma20";
import Ma5 from "./Items/Ma5";
import VolumeRatio from "./Items/VolumeRatio";
import StockMetricValue from "./Items/StockMetricValue";

const movingAverages = [[5, Ma5], [10, Ma10], [20, Ma20]] as const;

const UnavailableMetric = ({ label }: { label: string }) => (
  <Box sx={{ display: "flex", alignItems: "center", px: 1 }}>
    <StockMetricValue label={label} value="—" />
  </Box>
);

interface StockMetricsGridProps {
  chartType: "mak" | "tick";
  deals: TaType;
  tickDeals: TickDealsType | null;
  lastPrice: number;
  maData: {
    ma5: number;
    ma5_deduction_value: number;
    ma5_tomorrow_deduction_value: number;
    ma5_deduction_time: string;
    ma5_tomorrow_deduction_time: string;
    ma10: number;
    ma10_deduction_value: number;
    ma10_tomorrow_deduction_value: number;
    ma10_deduction_time: string;
    ma10_tomorrow_deduction_time: string;
    ma20: number;
    ma20_deduction_value: number;
    ma20_tomorrow_deduction_value: number;
    ma20_deduction_time: string;
    ma20_tomorrow_deduction_time: string;
  };
  volumeInfo: { avgDaysVolume: number; estimatedVolume: number };
}

export default function StockMetricsGrid({ chartType, deals, tickDeals, lastPrice, maData, volumeInfo }: StockMetricsGridProps) {
  const { t } = useTranslation();
  const daily = chartType === "mak";
  const hasVolume = daily && hasVolumeBaseline(deals);
  return (
    <Box component="footer" sx={{
      position: "relative",
      zIndex: 2,
      flexShrink: 0,
      px: { xs: 2.5, sm: 3.5 },
      py: 1.5,
      borderTop: "1px solid " + semanticTokens.analysis.dividerSubtle,
      bgcolor: semanticTokens.analysis.panelMuted,
      pointerEvents: "none",
      "& button": { pointerEvents: "auto" },
    }}>
      {daily && deals.length > 0 && (!hasSamples(deals, 20) || !hasVolume) && (
        <Typography variant="caption" color="text.secondary" sx={{ px: 1 }}>{t("marketData.insufficient")}</Typography>
      )}
      <Box sx={{ display: "grid", gridTemplateColumns: daily ? "repeat(4, minmax(0, 1fr))" : "minmax(0, 1fr)", alignItems: "stretch", gap: 1 }}>
        {daily ? (
          <>
            {movingAverages.map(([period, Metric]) => hasSamples(deals, period)
              ? <Metric key={period} lastPrice={lastPrice} {...maData} />
              : <UnavailableMetric key={period} label={t("stock.ma", { period })} />)}
            {hasVolume ? <VolumeRatio {...volumeInfo} /> : <UnavailableMetric label={t("stock.volumeRatioShort")} />}
          </>
        ) : tickDeals ? (
          <AvgPrice lastPrice={lastPrice} tickDeals={tickDeals} />
        ) : (
          <UnavailableMetric label={t("stock.averagePrice")} />
        )}
      </Box>
    </Box>
  );
}
