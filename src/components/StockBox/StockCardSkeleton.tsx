import { Box, Skeleton, Stack, Typography } from "@mui/material";
import { semanticTokens } from "../../theme";
import type { StockStoreType } from "../../types";
import { STOCK_CARD_CHART_HEIGHT, STOCK_CARD_RADIUS, stockBoxTokens } from "./constants";

export default function StockCardSkeleton({ stock }: { stock: StockStoreType }) {
  return (
    <Stack sx={{ height: "100%", border: "1px solid " + stockBoxTokens.border, borderRadius: STOCK_CARD_RADIUS, bgcolor: stockBoxTokens.surface, overflow: "hidden" }}>
      <Stack spacing={2} sx={{ px: { xs: 3, sm: 4 }, pt: { xs: 3, sm: 4 }, pb: 2, flex: 1 }}>
        <Box>
          <Typography noWrap sx={{ fontSize: "1.0625rem", fontWeight: 750, lineHeight: 1.3, color: stockBoxTokens.text }}>{stock.name}</Typography>
          <Typography variant="caption" sx={{ color: stockBoxTokens.textMuted }}>{stock.id} · {stock.type}</Typography>
        </Box>
        <Skeleton animation={false} variant="rounded" width="36%" height={30} sx={{ bgcolor: semanticTokens.analysis.surfaceSubtle }} />
        <Box sx={{ flex: 1 }} />
        <Skeleton animation={false} variant="text" width="24%" height={16} sx={{ bgcolor: semanticTokens.analysis.surfaceSubtle }} />
        <Skeleton animation={false} variant="rounded" height={STOCK_CARD_CHART_HEIGHT} sx={{ bgcolor: semanticTokens.analysis.surfaceSubtle }} />
      </Stack>
      <Box sx={{ px: { xs: 3, sm: 4 }, py: 2, display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 2, bgcolor: semanticTokens.analysis.panelMuted, borderTop: "1px solid " + semanticTokens.analysis.dividerSubtle }}>
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} animation={false} variant="text" width="72%" height={38} sx={{ bgcolor: semanticTokens.analysis.surfaceSubtle }} />
        ))}
      </Box>
    </Stack>
  );
}
