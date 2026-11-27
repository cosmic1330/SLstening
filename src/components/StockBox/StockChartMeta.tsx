import { Box, Typography } from "@mui/material";
import { semanticTokens } from "../../theme";

interface StockChartMetaProps {
  periodLabel: string;
}

export default function StockChartMeta({ periodLabel }: StockChartMetaProps) {
  return (
    <Box sx={{ minHeight: 20, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, color: semanticTokens.analysis.textMuted, fontVariantNumeric: "tabular-nums" }}>
      <Typography variant="caption" noWrap sx={{ fontSize: "0.6875rem", fontWeight: 700 }}>{periodLabel}</Typography>
    </Box>
  );
}
