import { Tooltip } from "@mui/material";
import { TickDealsType } from "../../../types";
import { useTranslation } from "react-i18next";
import { semanticTokens } from "../../../theme";
import { WATCHLIST_RADIUS } from "../constants";
import MetricTooltipTrigger from "./MetricTooltipTrigger";
import StockMetricValue from "./StockMetricValue";

export default function AvgPrice({
  lastPrice,
  tickDeals,
}: {
  lastPrice: number;
  tickDeals: TickDealsType;
}) {
  const { t } = useTranslation();
  const avgPrice = tickDeals.avgPrices[tickDeals.avgPrices.length - 1] ?? 0;
  const isAbove = lastPrice >= avgPrice;
  const label = t("stock.averagePrice");
  if (avgPrice <= 0) return <StockMetricValue label={label} value="—" />;
  const value = avgPrice.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const description = label + " · " + value + " · " + t(isAbove ? "stock.aboveAverage" : "stock.belowAverage");

  return (
    <Tooltip describeChild title={description} arrow enterTouchDelay={0} slotProps={{ tooltip: { sx: { borderRadius: WATCHLIST_RADIUS } } }}>
      <MetricTooltipTrigger ariaLabel={description}>
        <StockMetricValue label={label} value={value} indicatorColor={isAbove ? semanticTokens.market.gain : semanticTokens.market.loss} />
      </MetricTooltipTrigger>
    </Tooltip>
  );
}
