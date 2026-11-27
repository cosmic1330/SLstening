import { Box, Grid, Skeleton, Stack } from "@mui/material";
import { semanticTokens } from "../../../../theme";
import { STOCK_BOX_HEIGHT, STOCK_CARD_RADIUS, WATCHLIST_GRID_GAP, WATCHLIST_RADIUS } from "../../../../components/StockBox/constants";

export default function WatchlistLoadingState() {
  return (
    <Box px={{ xs: 3, sm: 5, lg: 7 }} py={3} height="100%" bgcolor={semanticTokens.analysis.canvas}>
      <Stack spacing={2}>
        <Skeleton variant="rounded" animation={false} height={56} sx={{ bgcolor: semanticTokens.analysis.surfaceSubtle, borderRadius: WATCHLIST_RADIUS }} />
        <Skeleton variant="rounded" animation={false} height={44} sx={{ bgcolor: semanticTokens.analysis.surfaceSubtle, borderRadius: WATCHLIST_RADIUS }} />
        <Grid container spacing={WATCHLIST_GRID_GAP + "px"}>
          {Array.from({ length: 6 }, (_, index) => (
            <Grid key={index} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Skeleton variant="rounded" animation={false} height={STOCK_BOX_HEIGHT - WATCHLIST_GRID_GAP} sx={{ bgcolor: semanticTokens.analysis.surfaceGlass, borderRadius: STOCK_CARD_RADIUS }} />
            </Grid>
          ))}
        </Grid>
      </Stack>
    </Box>
  );
}
