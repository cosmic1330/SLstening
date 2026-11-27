import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import DownloadIcon from "@mui/icons-material/Download";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  CircularProgress,
  createFilterOptions,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { Reorder, useDragControls, useReducedMotion } from "framer-motion";
import { type SyntheticEvent, type UIEvent, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AutocompleteInputChangeReason } from "@mui/material/Autocomplete";
import useDownloadStocks from "../../../../hooks/useDownloadStocks";
import useStocksStore from "../../../../store/Stock.store";
import { StockStoreType } from "../../../../types";
import { primitiveTokens, semanticTokens } from "../../../../theme";
import WatchlistDialog from "./WatchlistDialog";
import { dialogButtonSx, dialogDangerIconSx, dialogIconSx, dialogPanelSx } from "./watchlistDialogStyles";

const palette = semanticTokens.analysis;

interface AddStockDialogProps {
  open: boolean;
  activeCategoryId: string;
  onClose: () => void;
}

interface SortableStockRowProps {
  stock: StockStoreType;
  index: number;
  total: number;
  pending: boolean;
  onRemove: (stockId: string) => void;
  onMove: (stockId: string, offset: -1 | 1) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

function SortableStockRow({
  stock,
  index,
  total,
  pending,
  onRemove,
  onMove,
  onDragStart,
  onDragEnd,
}: SortableStockRowProps) {
  const { t } = useTranslation();
  const controls = useDragControls();
  const reduceMotion = useReducedMotion();

  return (
    <Reorder.Item
      value={stock.id}
      drag={reduceMotion ? false : "y"}
      dragListener={false}
      dragControls={controls}
      layout={reduceMotion ? (false as unknown as true) : true}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.16 }}
      style={{ listStyle: "none" }}
      onDragEnd={onDragEnd}
    >
      <Stack
        direction="row"
        alignItems="center"
        gap={2}
        sx={{ minHeight: 58, px: 2, py: 1.5 }}
      >
        {reduceMotion ? (
          <Stack
            direction="row"
            spacing={0.25}
            sx={{
              flexShrink: 0,
            }}
          >
            <IconButton
              disabled={pending || index === 0}
              aria-label={t("watchlist.moveUp", { name: stock.name })}
              onClick={() => onMove(stock.id, -1)}
              sx={dialogIconSx}
            >
              <ArrowUpwardIcon aria-hidden="true" />
            </IconButton>
            <IconButton
              disabled={pending || index === total - 1}
              aria-label={t("watchlist.moveDown", { name: stock.name })}
              onClick={() => onMove(stock.id, 1)}
              sx={dialogIconSx}
            >
              <ArrowDownwardIcon aria-hidden="true" />
            </IconButton>
          </Stack>
        ) : (
          <IconButton
            disabled={pending}
            aria-label={t("watchlist.dragHandle", { name: stock.name })}
            onPointerDown={(event) => {
              if (pending || reduceMotion) return;
              onDragStart();
              controls.start(event);
            }}
            sx={{
              cursor: pending ? "default" : "grab",
              "&:active": { cursor: "grabbing" },
              ...dialogIconSx,
            }}
          >
            <DragIndicatorIcon aria-hidden="true" />
          </IconButton>
        )}
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography noWrap title={stock.name} fontWeight={750} variant="body2">{stock.name}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ fontFamily: primitiveTokens.font.numeric }}>{stock.id}</Typography>
        </Box>
        <IconButton
          disabled={pending}
          aria-label={t("watchlist.removeFromCurrent", { name: stock.name })}
          onClick={() => onRemove(stock.id)}
          sx={dialogDangerIconSx}
        >
          <DeleteOutlineIcon aria-hidden="true" />
        </IconButton>
      </Stack>
    </Reorder.Item>
  );
}

const CATALOG_PAGE_SIZE = 100;
const CATALOG_SCROLL_THRESHOLD = 32;

export default function AddStockDialog({
  open,
  activeCategoryId,
  onClose,
}: AddStockDialogProps) {
  const { t } = useTranslation();
  const categories = useStocksStore((state) => state.categories);
  const menu = useStocksStore((state) => state.menu);
  const stocks = useStocksStore((state) => state.stocks);
  const setCategoryStockIds = useStocksStore(
    (state) => state.setCategoryStockIds,
  );
  const addCategory = useStocksStore((state) => state.addCategory);
  const { handleDownloadMenu, disable: catalogUpdating, failed: catalogFailed } = useDownloadStocks();

  const [draftIds, setDraftIds] = useState<string[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [firstStock, setFirstStock] = useState<StockStoreType | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [catalogOptionLimit, setCatalogOptionLimit] =
    useState(CATALOG_PAGE_SIZE);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const draftIdsRef = useRef<string[]>([]);
  const pendingRef = useRef(false);
  const dragStartIdsRef = useRef<string[] | null>(null);

  const activeCategory = useMemo(
    () => categories.find((category) => category.id === activeCategoryId),
    [activeCategoryId, categories],
  );
  const needsFirstCategory = !activeCategory;
  const stockById = useMemo(() => {
    const result = new Map<string, StockStoreType>();
    [...menu, ...stocks].forEach((stock) => {
      if (!result.has(stock.id)) result.set(stock.id, stock);
    });
    return result;
  }, [menu, stocks]);
  const currentStockIds = activeCategory?.stockIds ?? [];
  const currentStocks = useMemo(
    () =>
      draftIds
        .map((id) => stockById.get(id))
        .filter((stock): stock is StockStoreType => Boolean(stock)),
    [draftIds, stockById],
  );
  const options = useMemo(() => [...stockById.values()], [stockById]);
  const catalogFilter = useMemo(
    () => createFilterOptions<StockStoreType>({ limit: catalogOptionLimit }),
    [catalogOptionLimit],
  );
  const activeCategoryName =
    activeCategory?.name ?? t("watchlist.noCategorySelected");

  useEffect(() => {
    if (!open) {
      dragStartIdsRef.current = null;
      return;
    }
    const next = [...currentStockIds];
    draftIdsRef.current = next;
    setDraftIds(next);
    dragStartIdsRef.current = null;
    setSearchInput("");
    setFirstStock(null);
    setCategoryName(t("watchlist.firstCategoryName"));
    setCatalogOptionLimit(CATALOG_PAGE_SIZE);
    setError("");
  }, [activeCategoryId, open]);

  const setDraft = (next: string[]) => {
    draftIdsRef.current = next;
    setDraftIds(next);
  };

  const persistOrder = async (before: string[], next: string[]) => {
    if (pendingRef.current || areIdsEqual(before, next)) return;

    pendingRef.current = true;
    setPending(true);
    setError("");
    setDraft(next);

    try {
      await setCategoryStockIds(activeCategoryId, [...next]);
    } catch {
      setDraft(before);
      setError(t("watchlist.saveFailed"));
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  const handleRemove = (stockId: string) => {
    if (pendingRef.current) return;
    const before = [...draftIdsRef.current];
    const next = before.filter((id) => id !== stockId);
    void persistOrder(before, next);
  };

  const handleDragStart = () => {
    if (pendingRef.current) return;
    dragStartIdsRef.current = [...draftIdsRef.current];
  };

  const handleDragEnd = () => {
    const before = dragStartIdsRef.current;
    dragStartIdsRef.current = null;
    if (pendingRef.current || !before) return;
    void persistOrder(before, [...draftIdsRef.current]);
  };

  const handleReorder = (next: string[]) => {
    if (pendingRef.current) return;
    setDraft([...next]);
  };

  const handleMove = (stockId: string, offset: -1 | 1) => {
    if (pendingRef.current) return;
    const before = [...draftIdsRef.current];
    const index = before.indexOf(stockId);
    const nextIndex = index + offset;
    if (index < 0 || nextIndex < 0 || nextIndex >= before.length) return;
    const next = [...before];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    void persistOrder(before, next);
  };

  const handleStockSelect = (stock: StockStoreType | null) => {
    if (pendingRef.current) return;
    if (needsFirstCategory) {
      setFirstStock(stock);
      setSearchInput(stock ? `${stock.id} ${stock.name}` : "");
      setError("");
      return;
    }
    setSearchInput("");
    if (!stock) return;

    const before = [...draftIdsRef.current];
    if (before[0] === stock.id) return;
    void persistOrder(before, [stock.id, ...before.filter((id) => id !== stock.id)]);
  };

  const handleFirstAdd = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!firstStock || !categoryName.trim() || pendingRef.current) return;

    pendingRef.current = true;
    setPending(true);
    setError("");
    try {
      await addCategory(categoryName, firstStock.id);
      onClose();
    } catch (cause) {
      setError(t(cause instanceof Error && cause.message === "CATEGORY_NAME_DUPLICATE" ? "watchlist.errors.CATEGORY_NAME_DUPLICATE" : "watchlist.addFailed"));
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  const handleCatalogInputChange = (
    _: SyntheticEvent,
    value: string,
    reason: AutocompleteInputChangeReason,
  ) => {
    setSearchInput(value);
    if (needsFirstCategory && reason === "input") setFirstStock(null);
    if (reason === "input" || reason === "clear") {
      setCatalogOptionLimit(CATALOG_PAGE_SIZE);
    }
  };

  const handleCatalogScroll = (event: UIEvent<HTMLUListElement>) => {
    const listbox = event.currentTarget;
    if (
      listbox.scrollHeight - listbox.scrollTop - listbox.clientHeight >
      CATALOG_SCROLL_THRESHOLD
    )
      return;
    setCatalogOptionLimit((previous) =>
      Math.min(previous + CATALOG_PAGE_SIZE, options.length),
    );
  };

  const resetAndClose = () => {
    if (pendingRef.current) return;
    dragStartIdsRef.current = null;
    setSearchInput("");
    setError("");
    onClose();
  };

  return (
    <WatchlistDialog
      open={open}
      onClose={resetAndClose}
      busy={pending}
      title={t(needsFirstCategory ? "watchlist.emptyNoStocksTitle" : "watchlist.manageStocks")}
      description={needsFirstCategory ? t("watchlist.emptyNoCategoriesDescription") : t("watchlist.currentCategoryName", { name: activeCategoryName })}
    >
      <Stack spacing={5}>
        {error && <Alert severity="error" role="alert">{error}</Alert>}
        {pending && (
          <Stack direction="row" spacing={2} alignItems="center" role="status" aria-live="polite" sx={{ color: palette.textMuted, fontSize: "0.8125rem" }}>
            <CircularProgress size={14} aria-hidden="true" />
            {t("watchlist.saving")}
          </Stack>
        )}

        <Box component="section" aria-labelledby={needsFirstCategory ? undefined : "search-add-stock-title"}>
          {!needsFirstCategory && (
            <Typography id="search-add-stock-title" component="h3" fontWeight={750} sx={{ mb: 2.5 }}>
              {t("watchlist.searchAddStock")}
            </Typography>
          )}
          {menu.length === 0 ? (
            <Stack spacing={2} alignItems="flex-start" aria-live="polite" sx={{ ...dialogPanelSx, p: 4 }}>
              <Typography fontWeight={750}>{t("watchlist.catalogUnavailableTitle")}</Typography>
              <Typography variant="body2" color="text.secondary">{t("watchlist.catalogUnavailableDescription")}</Typography>
              {catalogFailed && <Alert severity="error">{t("watchlist.catalogUpdateFailed")}</Alert>}
              <Button
                type="button"
                variant="outlined"
                disabled={pending || catalogUpdating}
                aria-busy={pending || catalogUpdating}
                onClick={() => void handleDownloadMenu()}
                startIcon={catalogUpdating ? <CircularProgress size={16} color="inherit" aria-hidden="true" /> : <DownloadIcon aria-hidden="true" />}
                sx={dialogButtonSx}
              >
                {catalogUpdating ? t("settings.updating") : t("settings.updateStocks")}
              </Button>
            </Stack>
          ) : (
            <Autocomplete
              filterOptions={catalogFilter}
              options={options}
              value={needsFirstCategory ? firstStock : null}
              clearOnBlur={!needsFirstCategory}
              inputValue={searchInput}
              disabled={pending}
              onInputChange={handleCatalogInputChange}
              onChange={(_, value) => handleStockSelect(value)}
              getOptionLabel={(item) => item.id + " " + item.name}
              isOptionEqualToValue={(option, value) => option.id === value.id}
              noOptionsText={t("watchlist.noStockMatches")}
              slotProps={{
                paper: {
                  sx: {
                    ...dialogPanelSx,
                    mt: 1,
                    bgcolor: palette.panel,
                    backgroundImage: "none",
                    color: palette.text,
                    "& .MuiAutocomplete-noOptions": { color: palette.textMuted },
                    "& .MuiAutocomplete-option.Mui-focused": { bgcolor: palette.focusTint },
                  },
                },
                listbox: { onScroll: handleCatalogScroll },
              }}
              renderOption={(props, option) => {
                const { key, ...optionProps } = props;
                const isCurrent = draftIds.includes(option.id);
                return (
                  <Box component="li" key={key} {...optionProps} sx={{ minHeight: 56, minWidth: 0, borderBottom: "1px solid " + palette.dividerSubtle }}>
                    <Stack direction="row" alignItems="center" gap={3} sx={{ width: "100%", minWidth: 0 }}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={750} sx={{ fontFamily: primitiveTokens.font.numeric, overflowWrap: "anywhere" }}>{option.id}</Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{option.name}</Typography>
                      </Box>
                      {!needsFirstCategory && (
                        <Typography variant="caption" sx={{ maxWidth: "45%", textAlign: "right", color: palette.focus, fontWeight: 700 }}>
                          {t(isCurrent ? "watchlist.moveToTop" : "watchlist.addToCurrent")}
                        </Typography>
                      )}
                    </Stack>
                  </Box>
                );
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  autoFocus
                  label={t(needsFirstCategory ? "watchlist.searchStocks" : "watchlist.stockSearch")}
                  placeholder={t("watchlist.addStockPlaceholder")}
                  InputProps={{
                    ...params.InputProps,
                    startAdornment: <InputAdornment position="start"><SearchIcon aria-hidden="true" /></InputAdornment>,
                  }}
                />
              )}
            />
          )}
        </Box>

        {needsFirstCategory && firstStock && (
          <Stack component="form" spacing={3} onSubmit={(event) => void handleFirstAdd(event)}>
            <TextField
              autoFocus
              required
              fullWidth
              label={t("watchlist.categoryName")}
              value={categoryName}
              onChange={(event) => setCategoryName(event.target.value)}
              disabled={pending}
            />
            <Button type="submit" variant="contained" disabled={pending || !categoryName.trim()} sx={{ ...dialogButtonSx, alignSelf: "flex-end" }}>
              {t("watchlist.createCategoryAndAdd")}
            </Button>
          </Stack>
        )}

        {!needsFirstCategory && <Box component="section" aria-labelledby="current-category-stocks-title" sx={{ ...dialogPanelSx, overflow: "hidden" }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={2} sx={{ px: 4, py: 3, borderBottom: "1px solid " + palette.dividerSubtle }}>
            <Typography id="current-category-stocks-title" component="h3" fontWeight={750}>
              {t("watchlist.currentCategoryStocks")}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
              {t("watchlist.stockCount", { count: currentStocks.length })}
            </Typography>
          </Stack>
          <Box sx={{ "& li + li": { borderTop: "1px solid " + palette.dividerSubtle } }}>
            <Reorder.Group axis="y" values={draftIds} onReorder={handleReorder} style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {currentStocks.map((stock) => (
                <SortableStockRow
                  key={stock.id}
                  stock={stock}
                  index={draftIds.indexOf(stock.id)}
                  total={currentStocks.length}
                  pending={pending}
                  onRemove={handleRemove}
                  onMove={handleMove}
                  onDragStart={handleDragStart}
                  onDragEnd={handleDragEnd}
                />
              ))}
            </Reorder.Group>
          </Box>
          {!currentStocks.length && <Typography variant="body2" color="text.secondary" sx={{ p: 4 }}>{t("watchlist.currentCategoryEmpty")}</Typography>}
        </Box>}
      </Stack>
    </WatchlistDialog>
  );
}

function areIdsEqual(before: string[], next: string[]) {
  return before.length === next.length && before.every((id, index) => id === next[index]);
}
