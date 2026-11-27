import { Box, Button, Card, CardContent, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { WATCHLIST_RADIUS } from "../../../../components/StockBox/constants";
import { semanticTokens } from "../../../../theme";

interface WatchlistEmptyStateProps {
  empty: boolean;
  noMatches: boolean;
  hasCategory: boolean;
  onAdd: () => void;
}

const EMPTY_STATE_ASSETS = {
  categories: "/watchlist-empty-categories.png",
  stocks: "/watchlist-empty-stocks.png",
} as const;

export default function WatchlistEmptyState({ empty, noMatches, hasCategory, onAdd }: WatchlistEmptyStateProps) {
  const { t } = useTranslation();
  if (!empty && !noMatches) return null;

  if (noMatches) {
    return (
      <Box component="section" role="status" aria-live="polite" sx={{ display: "flex", height: "100%", p: 4, overflowY: "auto", textAlign: "center" }}>
        <Typography sx={{ m: "auto", color: semanticTokens.analysis.textMuted, fontWeight: 650 }}>{t("watchlist.noStockMatches")}</Typography>
      </Box>
    );
  }

  const variant = hasCategory ? "stocks" : "categories";
  const titleKey = hasCategory ? "watchlist.emptyNoStocksTitle" : "watchlist.emptyNoCategoriesTitle";
  const descriptionKey = hasCategory ? "watchlist.emptyNoStocksDescription" : "watchlist.emptyNoCategoriesDescription";
  const actionKey = hasCategory ? "watchlist.addStock" : "watchlist.searchStocks";
  const titleId = `watchlist-empty-${variant}-title`;
  const descriptionId = `watchlist-empty-${variant}-description`;

  return (
    <Box
      component="section"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      sx={{
        display: "flex",
        height: "100%",
        p: { xs: 3, sm: 6 },
        overflowY: "auto",
      }}
    >
      <Card
        sx={{
          width: "100%",
          maxWidth: 420,
          flexShrink: 0,
          m: "auto",
          borderRadius: WATCHLIST_RADIUS,
          border: `1px solid ${semanticTokens.analysis.borderSubtle}`,
          bgcolor: semanticTokens.analysis.panel,
          boxShadow: "none",
        }}
      >
        <CardContent sx={{ display: "grid", justifyItems: "center", p: { xs: 4, sm: 6 }, textAlign: "center", "&:last-child": { pb: { xs: 4, sm: 6 } } }}>
          <Box
            component="img"
            src={EMPTY_STATE_ASSETS[variant]}
            alt=""
            aria-hidden="true"
            sx={{
              display: "block",
              width: "100%",
              maxWidth: variant === "categories" ? { xs: 128, sm: 152 } : { xs: 168, sm: 204 },
              maxHeight: { xs: 138, sm: 178 },
              objectFit: "contain",
            }}
          />
          <Typography id={titleId} component="h2" variant="h6" sx={{ mt: 0.25, color: semanticTokens.analysis.text, fontWeight: 900, fontSize: { xs: "1.08rem", sm: "1.22rem" }, lineHeight: 1.3 }}>
            {t(titleKey)}
          </Typography>
          <Typography id={descriptionId} sx={{ mt: 0.5, maxWidth: 310, color: semanticTokens.analysis.textMuted, fontSize: { xs: "0.84rem", sm: "0.9rem" }, lineHeight: 1.45 }}>
            {t(descriptionKey)}
          </Typography>
          <Button type="button" variant="contained" disableElevation sx={{ mt: 4, minHeight: 40, borderRadius: WATCHLIST_RADIUS, textTransform: "none", fontWeight: 750 }} onClick={onAdd}>
            {t(actionKey)}
          </Button>
        </CardContent>
      </Card>
    </Box>
  );
}
