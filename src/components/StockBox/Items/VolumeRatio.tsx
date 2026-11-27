import { Tooltip } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import MetricTooltipTrigger from "./MetricTooltipTrigger";
import StockMetricValue from "./StockMetricValue";
import { semanticTokens } from "../../../theme";
import { WATCHLIST_RADIUS } from "../constants";

const sections = [
  { min: 0, max: 0.5, labelKey: "extremelyLow", color: semanticTokens.market.loss },
  { min: 0.5, max: 0.8, labelKey: "low", color: semanticTokens.market.loss },
  { min: 0.8, max: 1.5, labelKey: "normal", color: semanticTokens.analysis.textMuted },
  { min: 1.5, max: 2.5, labelKey: "moderatelyHigh", color: semanticTokens.market.gain },
  { min: 2.5, max: 5, labelKey: "high", color: semanticTokens.market.gain },
  { min: 5, max: Infinity, labelKey: "extreme", color: semanticTokens.market.gain },
];

export default function VolumeRatio({
  estimatedVolume,
  avgDaysVolume,
}: {
  estimatedVolume: number;
  avgDaysVolume: number;
}) {
  const { t } = useTranslation();
  const ratio = useMemo(
    () => Math.round((estimatedVolume / avgDaysVolume) * 10) / 10,
    [estimatedVolume, avgDaysVolume],
  );

  const section = useMemo(() => {
    return sections.find((s) => ratio >= s.min && ratio < s.max) || sections[2];
  }, [ratio]);
  const status = t("stock.volumeRatioStatus." + section.labelKey);
  const description = t("stock.volumeRatio") + " · " + status;

  return (
    <Tooltip describeChild title={t("stock.volumeRatioMeaning")} arrow enterTouchDelay={0} slotProps={{ tooltip: { sx: { borderRadius: WATCHLIST_RADIUS } } }}>
      <MetricTooltipTrigger ariaLabel={description}>
        <StockMetricValue label={t("stock.volumeRatioShort")} value={status} indicatorColor={section.labelKey === "normal" ? undefined : section.color} />
      </MetricTooltipTrigger>
    </Tooltip>
  );
}
