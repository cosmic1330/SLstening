import { Alert, Box, Snackbar } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { STOCK_BOX_HEIGHT } from "../../../components/StockBox/constants";
import LazyStockBox from "../../../components/StockBox/LazyStockBox";
import VirtualizedStockList from "../../../components/VirtualizedStockList";
import useElementHeight from "../../../hooks/useElementHeight";
import useStocksStore from "../../../store/Stock.store";
import { analysisTheme, semanticTokens } from "../../../theme";
import { StockStoreType } from "../../../types";
import AddStockDialog from "./components/AddStockDialog";
import CategoryManageDialog from "./components/CategoryManageDialog";
import CategoryPickerDialog from "./components/CategoryPickerDialog";
import WatchlistEmptyState from "./components/WatchlistEmptyState";
import WatchlistLoadingState from "./components/WatchlistLoadingState";
import WatchlistToolbar from "./components/WatchlistToolbar";
import { WATCHLIST_RADIUS } from "../../../components/StockBox/constants";

export default function Watchlist() {
  const { t } = useTranslation();
  const { ref, height } = useElementHeight<HTMLDivElement>();
  const categories = useStocksStore((state) => state.categories);
  const stocks = useStocksStore((state) => state.stocks);
  const menu = useStocksStore((state) => state.menu);
  const activeCategoryId = useStocksStore((state) => state.activeCategoryId);
  const hydrated = useStocksStore((state) => state.hydrated);
  const removeStockFromCategory = useStocksStore(
    (state) => state.removeStockFromCategory,
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [blocked, setBlocked] = useState(false);

  const active = useMemo(
    () =>
      categories.find((category) => category.id === activeCategoryId) ??
      categories[0],
    [activeCategoryId, categories],
  );
  const currentStocks = useMemo(
    () =>
      !active
        ? []
        : active.stockIds
            .map(
              (id) =>
                menu.find((stock) => stock.id === id) ??
                stocks.find((stock) => stock.id === id),
            )
            .filter((stock): stock is StockStoreType => Boolean(stock)),
    [active, menu, stocks],
  );
  const filteredStocks = useMemo(() => {
    const value = query.trim().toLocaleLowerCase();
    return value
      ? currentStocks.filter((stock) =>
          `${stock.id} ${stock.name}`.toLocaleLowerCase().includes(value),
        )
      : currentStocks;
  }, [currentStocks, query]);
  const activeName = active?.name ?? t("watchlist.noCategorySelected");
  const hasCategory = categories.length > 0;

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listen("api-blocked", () => setBlocked(true)).then((value) => {
      unlisten = value;
    });
    return () => unlisten?.();
  }, []);

  const renderItem = useCallback(
    (stock: StockStoreType) => (
      <LazyStockBox
        stock={stock}
        canDelete={false}
        onRemove={() => {
          if (active) void removeStockFromCategory(active.id, stock.id);
        }}
      />
    ),
    [active, removeStockFromCategory],
  );
  if (!hydrated) return <WatchlistLoadingState />;

  return (
    <ThemeProvider theme={analysisTheme}>
      <Box
        sx={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          bgcolor: semanticTokens.analysis.canvas,
          color: semanticTokens.analysis.text,
          "@media (max-height: 320px)": { overflowY: "auto" },
        }}
      >
        <WatchlistToolbar
          activeName={activeName}
          stockCount={currentStocks.length}
          showAddStock={hasCategory}
          query={query}
          onOpenPicker={() => setPickerOpen(true)}
          onOpenAdd={() => setAddOpen(true)}
          onOpenManage={() => setManageOpen(true)}
          onQueryChange={setQuery}
          onClearQuery={() => setQuery("")}
        />
        <Box ref={ref} sx={{ flex: 1, minHeight: 0, mt: { xs: 1, sm: 2 }, overflow: "hidden", "@media (max-height: 320px)": { minHeight: 100 } }}>
          {filteredStocks.length > 0 ? (
            <VirtualizedStockList
              stocks={filteredStocks}
              height={height}
              itemHeight={STOCK_BOX_HEIGHT}
              renderItem={renderItem}
            />
          ) : (
            <WatchlistEmptyState
              empty={!currentStocks.length}
              noMatches={currentStocks.length > 0}
              hasCategory={hasCategory}
              onAdd={() => {
                if (!hasCategory) setQuery("");
                setAddOpen(true);
              }}
            />
          )}
        </Box>
        <AddStockDialog
          open={addOpen}
          activeCategoryId={active?.id ?? ""}
          onClose={() => setAddOpen(false)}
        />
        <CategoryPickerDialog
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onManage={() => setManageOpen(true)}
        />
        <CategoryManageDialog
          open={manageOpen}
          onClose={() => setManageOpen(false)}
        />
        <Snackbar
          open={blocked}
          autoHideDuration={6000}
          onClose={() => setBlocked(false)}
        >
          <Alert severity="warning" sx={{ borderRadius: WATCHLIST_RADIUS }}>{t("home.yahooRateLimited")}</Alert>
        </Snackbar>
      </Box>
    </ThemeProvider>
  );
}
