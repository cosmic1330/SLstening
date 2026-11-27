import AddIcon from "@mui/icons-material/Add";
import ClearIcon from "@mui/icons-material/Clear";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SearchIcon from "@mui/icons-material/Search";
import TuneIcon from "@mui/icons-material/Tune";
import {
  Box,
  Button,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useTranslation } from "react-i18next";
import { semanticTokens } from "../../../../theme";
import { WATCHLIST_RADIUS } from "../../../../components/StockBox/constants";

interface WatchlistToolbarProps {
  activeName: string;
  stockCount: number;
  showAddStock: boolean;
  query: string;
  onOpenPicker: () => void;
  onOpenAdd: () => void;
  onOpenManage: () => void;
  onQueryChange: (query: string) => void;
  onClearQuery: () => void;
}

export default function WatchlistToolbar({
  activeName,
  stockCount,
  showAddStock,
  query,
  onOpenPicker,
  onOpenAdd,
  onOpenManage,
  onQueryChange,
  onClearQuery,
}: WatchlistToolbarProps) {
  const { t } = useTranslation();
  return (
    <Box
      sx={{
        flexShrink: 0,
        px: { xs: 3, sm: 5, lg: 7 },
        pt: { xs: 3, sm: 5, lg: 6 },
        pb: 3,
        bgcolor: semanticTokens.analysis.canvas,
        color: semanticTokens.analysis.text,
        borderBottom: `1px solid ${semanticTokens.analysis.divider}`,
      }}
    >
      <Stack
        direction="row"
        spacing={2}
        alignItems="center"
        justifyContent="space-between"
      >
        <Typography component="h1" sx={{ minWidth: 0, fontSize: { xs: "1.3rem", sm: "1.65rem" }, fontWeight: 750, lineHeight: 1.2, letterSpacing: "-0.025em", overflowWrap: "anywhere" }}>
          {t("home.watchlist")}
        </Typography>
        {showAddStock && <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={onOpenAdd}
          disableElevation
          sx={{ flexShrink: 0, minHeight: 40, borderRadius: WATCHLIST_RADIUS, textTransform: "none", fontWeight: 750, whiteSpace: "nowrap" }}
        >
          {t("watchlist.addStock")}
        </Button>}
      </Stack>

      <Box sx={{ mt: 3, display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr) auto", sm: "minmax(0, 15rem) auto minmax(12rem, 20rem)" }, gap: 2, alignItems: "center" }}>
        <Button
          onClick={onOpenPicker}
          aria-label={t("watchlist.openCategoryPicker", { name: activeName })}
          endIcon={<ExpandMoreIcon />}
          sx={{ minWidth: 0, minHeight: 40, px: 2, justifyContent: "space-between", color: "text.primary", bgcolor: semanticTokens.analysis.panel, border: `1px solid ${semanticTokens.analysis.border}`, borderRadius: WATCHLIST_RADIUS, textTransform: "none", "&:hover": { bgcolor: semanticTokens.analysis.surfaceSubtle } }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 2, minWidth: 0 }}>
            <Typography component="span" noWrap sx={{ minWidth: 0, fontSize: "0.875rem", fontWeight: 700 }}>
              {activeName}
            </Typography>
            <Typography component="span" variant="caption" noWrap color="text.secondary" sx={{ flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
              {t("watchlist.summary", { count: stockCount })}
            </Typography>
          </Box>
        </Button>
        <Tooltip title={t("watchlist.manage")}>
          <IconButton
            aria-label={t("watchlist.manage")}
            onClick={onOpenManage}
            size="small"
            sx={{ width: 40, height: 40, color: "text.secondary", border: `1px solid ${semanticTokens.analysis.border}`, borderRadius: WATCHLIST_RADIUS }}
          >
            <TuneIcon fontSize="small" />
          </IconButton>
        </Tooltip>

        {showAddStock && <TextField
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          fullWidth
          size="small"
          placeholder={t("watchlist.filterStocks")}
          slotProps={{
            htmlInput: { "aria-label": t("watchlist.filterStocks") },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: query ? (
                <InputAdornment position="end">
                  <IconButton
                    aria-label={t("watchlist.clearStockFilter")}
                    onClick={onClearQuery}
                    size="small"
                    sx={{ minWidth: 32, minHeight: 32, borderRadius: WATCHLIST_RADIUS }}
                  >
                    <ClearIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            },
          }}
          sx={{
            gridColumn: { xs: "1 / -1", sm: "auto" },
            "& .MuiOutlinedInput-root": { minHeight: 40, bgcolor: semanticTokens.analysis.panelMuted, borderRadius: WATCHLIST_RADIUS },
          }}
        />}
      </Box>
    </Box>
  );
}
