import { Box, Typography } from "@mui/material";
import { stockBoxTokens } from "../constants";

export default function StockMetricValue({ label, value, indicatorColor }: { label: string; value: string | number; indicatorColor?: string }) {
  return (
    <Box component="span" sx={{ display: "grid", gap: 0.75, minWidth: 0, textAlign: "left" }}>
      <Typography component="span" sx={{ display: "flex", alignItems: "center", gap: 0.75, fontSize: "0.6875rem", color: stockBoxTokens.textMuted, lineHeight: 1.2 }}>
        {label}
        {indicatorColor && <Box component="span" aria-hidden="true" sx={{ width: 5, height: 5, flexShrink: 0, borderRadius: "50%", bgcolor: indicatorColor }} />}
      </Typography>
      <Typography component="span" sx={{ fontSize: "0.8125rem", fontWeight: 700, lineHeight: 1.2, color: stockBoxTokens.text, fontVariantNumeric: "tabular-nums" }}>
        {value}
      </Typography>
    </Box>
  );
}
