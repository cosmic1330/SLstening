import { Box, Stack, Tooltip, Typography } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { semanticTokens } from "../../../theme";
import { WATCHLIST_RADIUS } from "../constants";
import MetricTooltipTrigger from "./MetricTooltipTrigger";
import StockMetricValue from "./StockMetricValue";

export interface MovingAverageMetricProps {
  period: 5 | 10 | 20;
  lastPrice: number;
  ma: number;
  deductionValue: number;
  tomorrowDeductionValue: number;
  deductionTime: string;
  tomorrowDeductionTime: string;
}

export default function MovingAverageMetric({ period, lastPrice, ma, deductionValue, tomorrowDeductionValue, deductionTime, tomorrowDeductionTime }: MovingAverageMetricProps) {
  const { t } = useTranslation();
  const isUpward = useMemo(() => lastPrice > deductionValue && lastPrice > tomorrowDeductionValue && lastPrice > ma, [deductionValue, lastPrice, ma, tomorrowDeductionValue]);
  const diffColor = (value: number) => lastPrice > value ? semanticTokens.market.gain : semanticTokens.market.neutral;
  const label = t("stock.ma", { period });
  return (
    <Tooltip
      describeChild
      title={(
        <Box sx={{ p: 2, minWidth: 210, maxWidth: "calc(100vw - 32px)" }}>
          <Typography variant="subtitle2" fontWeight={750} sx={{ mb: 1.5 }}>{label}</Typography>
          <Stack spacing={1}>
            <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="body2">{label}</Typography><Typography variant="body2" sx={{ fontWeight: 800, color: diffColor(ma) }}>{ma}</Typography></Stack>
            <Box sx={{ height: "1px", width: "100%", bgcolor: semanticTokens.analysis.divider }} />
            {([
              ["stock.maDeductionCurrent", deductionTime, deductionValue],
              ["stock.maDeductionNext", tomorrowDeductionTime, tomorrowDeductionValue],
            ] as const).map(([key, date, price]) => (
              <Stack key={key} direction="row" justifyContent="space-between" alignItems="center" gap={3}>
                <Box>
                  <Typography variant="caption" sx={{ display: "block", fontWeight: 700 }}>{t(key)}</Typography>
                  <Typography variant="caption" sx={{ color: semanticTokens.analysis.textMuted }}>{date}</Typography>
                </Box>
                <Typography variant="body2" sx={{ fontWeight: 750, color: diffColor(price), fontVariantNumeric: "tabular-nums" }}>
                  {price.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Box>
      )}
      arrow
      enterTouchDelay={0}
      leaveTouchDelay={5000}
      slotProps={{ tooltip: { sx: { borderRadius: WATCHLIST_RADIUS } } }}
    >
      <MetricTooltipTrigger ariaLabel={`${label}: ${ma}, ${t(isUpward ? "stock.signalPositive" : "stock.signalNeutral")}`}>
        <StockMetricValue label={label} value={ma.toLocaleString(undefined, { maximumFractionDigits: 2 })} indicatorColor={isUpward ? semanticTokens.market.gain : undefined} />
      </MetricTooltipTrigger>
    </Tooltip>
  );
}
