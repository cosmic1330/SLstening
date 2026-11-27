import AddIcon from "@mui/icons-material/Add";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import PushPinIcon from "@mui/icons-material/PushPin";
import PushPinOutlinedIcon from "@mui/icons-material/PushPinOutlined";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { Reorder, useDragControls, useReducedMotion } from "framer-motion";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import useStocksStore from "../../../../store/Stock.store";
import { CategoryType } from "../../../../types";
import { semanticTokens } from "../../../../theme";
import WatchlistDialog from "./WatchlistDialog";
import { dialogButtonSx, dialogDangerIconSx, dialogIconSx, dialogPanelSx } from "./watchlistDialogStyles";

const palette = semanticTokens.analysis;
const reorderListStyle = { listStyle: "none", margin: 0, padding: 0 };

interface CategoryManageDialogProps {
  open: boolean;
  onClose: () => void;
}

const move = (ids: string[], index: number, offset: number) => {
  const nextIndex = index + offset;
  if (nextIndex < 0 || nextIndex >= ids.length) return ids;
  const next = [...ids];
  [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
  return next;
};

const sameOrder = (left: string[], right: string[]) =>
  left.length === right.length &&
  left.every((id, index) => id === right[index]);

const reconcileIds = (draft: string[], validIds: string[]) => {
  const valid = new Set(validIds);
  const next = [
    ...draft.filter((id) => valid.has(id)),
    ...validIds.filter((id) => !draft.includes(id)),
  ];
  return sameOrder(draft, next) ? draft : next;
};

interface SortableCategoryRowProps {
  category: CategoryType;
  index: number;
  total: number;
  pending: boolean;
  reduceMotion: boolean | null;
  onMove: (offset: -1 | 1) => void;
  actions?: ReactNode;
}

function SortableCategoryRow({
  category,
  index,
  total,
  pending,
  reduceMotion,
  onMove,
  actions,
}: SortableCategoryRowProps) {
  const { t } = useTranslation();
  const controls = useDragControls();

  return (
    <Reorder.Item
      value={category.id}
      drag={reduceMotion ? false : "y"}
      dragListener={false}
      dragControls={controls}
      layout={reduceMotion ? (false as unknown as true) : true}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.16 }}
      style={{ listStyle: "none" }}
    >
      <Stack
        direction="row"
        alignItems="center"
        gap={1}
        sx={{ minWidth: 0, minHeight: 58, px: 2, py: 1.5 }}
      >
        {reduceMotion ? (
          <Stack direction="row" spacing={0} sx={{ flexShrink: 0 }}>
            <IconButton
              disabled={pending || index === 0}
              aria-label={t("watchlist.moveUp", { name: category.name })}
              onClick={() => onMove(-1)}
              sx={dialogIconSx}
            >
              <ArrowUpwardIcon aria-hidden="true" />
            </IconButton>
            <IconButton
              disabled={pending || index === total - 1}
              aria-label={t("watchlist.moveDown", { name: category.name })}
              onClick={() => onMove(1)}
              sx={dialogIconSx}
            >
              <ArrowDownwardIcon aria-hidden="true" />
            </IconButton>
          </Stack>
        ) : (
          <IconButton
            disabled={pending}
            aria-label={t("watchlist.dragHandle", { name: category.name })}
            aria-keyshortcuts="ArrowUp ArrowDown"
            onPointerDown={(event) => {
              if (pending || reduceMotion) return;
              controls.start(event);
            }}
            onKeyDown={(event) => {
              if (pending) return;
              if (event.key === "ArrowUp") {
                event.preventDefault();
                onMove(-1);
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                onMove(1);
              }
            }}
            sx={{
              ...dialogIconSx,
              touchAction: "none",
              cursor: pending ? "default" : "grab",
              "&:active": { cursor: "grabbing" },
            }}
          >
            <DragIndicatorIcon aria-hidden="true" />
          </IconButton>
        )}
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            noWrap
            component="p"
            title={category.name}
            sx={{
              color: palette.text,
              fontSize: "0.86rem",
              fontWeight: 750,
            }}
          >
            {category.name}
          </Typography>
          <Typography
            component="p"
            sx={{
              mt: 0.25,
              color: palette.textMuted,
              fontSize: "0.7rem",
              fontWeight: 650,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {t("watchlist.stockCount", { count: category.stockIds.length })}
          </Typography>
        </Box>
        {actions ? (
          <Stack direction="row" spacing={0} sx={{ flexShrink: 0 }}>
            {actions}
          </Stack>
        ) : null}
      </Stack>
    </Reorder.Item>
  );
}

export default function CategoryManageDialog({
  open,
  onClose,
}: CategoryManageDialogProps) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const categories = useStocksStore((state) => state.categories);
  const stocks = useStocksStore((state) => state.stocks);
  const pinnedCategoryIds = useStocksStore((state) => state.pinnedCategoryIds);
  const addCategory = useStocksStore((state) => state.addCategory);
  const renameCategory = useStocksStore((state) => state.renameCategory);
  const removeCategory = useStocksStore((state) => state.removeCategory);
  const togglePinnedCategory = useStocksStore(
    (state) => state.togglePinnedCategory,
  );
  const reorderPinnedCategories = useStocksStore(
    (state) => state.reorderPinnedCategories,
  );
  const updateCategories = useStocksStore((state) => state.updateCategories);
  const [categoryDraftIds, setCategoryDraftIds] = useState<string[]>([]);
  const [categoryBaselineIds, setCategoryBaselineIds] = useState<string[]>([]);
  const [pinnedDraft, setPinnedDraft] = useState<string[]>([]);
  const [pinnedBaselineIds, setPinnedBaselineIds] = useState<string[]>([]);
  const [editor, setEditor] = useState<{ id?: string; name: string } | null>(
    null,
  );
  const [deleteCandidate, setDeleteCandidate] = useState<CategoryType | null>(
    null,
  );
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const categoryIds = useMemo(
    () => categories.map((category) => category.id),
    [categories],
  );
  const categoryIdSignature = categoryIds.join("\u0001");
  const pinnedIdSignature = pinnedCategoryIds.join("\u0001");

  useEffect(() => {
    if (!open) return;
    setCategoryDraftIds(categoryIds);
    setCategoryBaselineIds(categoryIds);
    setPinnedDraft([...pinnedCategoryIds]);
    setPinnedBaselineIds([...pinnedCategoryIds]);
    setEditor(null);
    setDeleteCandidate(null);
    setError("");
    // Seed the draft only when the dialog opens; store updates must not erase an in-progress reorder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setCategoryDraftIds((draft) => reconcileIds(draft, categoryIds));
    setCategoryBaselineIds((baseline) => reconcileIds(baseline, categoryIds));
  }, [categoryIdSignature, open]);

  useEffect(() => {
    if (!open) return;
    setPinnedDraft((draft) => reconcileIds(draft, pinnedCategoryIds));
    setPinnedBaselineIds((baseline) =>
      reconcileIds(baseline, pinnedCategoryIds),
    );
  }, [categoryIdSignature, open, pinnedIdSignature]);

  const orderedCategories = useMemo(() => {
    const byId = new Map(categories.map((category) => [category.id, category]));
    return categoryDraftIds.flatMap((id) => {
      const category = byId.get(id);
      return category ? [category] : [];
    });
  }, [categories, categoryDraftIds]);
  const pinnedCategories = useMemo(
    () =>
      pinnedDraft
        .map((id) => categories.find((category) => category.id === id))
        .filter((category): category is CategoryType => Boolean(category)),
    [categories, pinnedDraft],
  );
  const orphanCount = useMemo(() => {
    if (!deleteCandidate) return 0;
    const otherIds = new Set(
      categories
        .filter((category) => category.id !== deleteCandidate.id)
        .flatMap((category) => category.stockIds),
    );
    return deleteCandidate.stockIds.filter(
      (id) => !otherIds.has(id) && stocks.some((stock) => stock.id === id),
    ).length;
  }, [categories, deleteCandidate, stocks]);
  const categoryOrderDirty = !sameOrder(categoryDraftIds, categoryBaselineIds);
  const pinnedOrderDirty = !sameOrder(pinnedDraft, pinnedBaselineIds);
  const isDraftDirty = categoryOrderDirty || pinnedOrderDirty;

  const errorText = (value: unknown) => {
    const code = value instanceof Error ? value.message : "";
    return t(`watchlist.errors.${code}`, {
      defaultValue: t("watchlist.saveFailed"),
    });
  };

  const saveName = async () => {
    if (!editor || pending) return;
    setPending(true);
    setError("");
    try {
      if (editor.id) await renameCategory(editor.id, editor.name);
      else await addCategory(editor.name);
      setEditor(null);
    } catch (value) {
      setError(errorText(value));
    } finally {
      setPending(false);
    }
  };

  const togglePin = async (id: string) => {
    if (pending) return;
    const shouldPin = !pinnedDraft.includes(id);
    setPending(true);
    setError("");
    try {
      await togglePinnedCategory(id);
      setPinnedDraft((current) =>
        shouldPin
          ? current.includes(id)
            ? current
            : [...current, id]
          : current.filter((item) => item !== id),
      );
    } catch (value) {
      setError(errorText(value));
    } finally {
      setPending(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteCandidate || pending) return;
    setPending(true);
    setError("");
    try {
      await removeCategory(deleteCandidate.id);
      setPinnedDraft((current) =>
        current.filter((id) => id !== deleteCandidate.id),
      );
      setDeleteCandidate(null);
    } catch {
      setError(t("watchlist.saveFailed"));
    } finally {
      setPending(false);
    }
  };

  const saveDraftOrdersAndClose = async () => {
    if (pending) return;
    if (!isDraftDirty) {
      onClose();
      return;
    }
    setPending(true);
    setError("");
    try {
      if (categoryOrderDirty) await updateCategories(orderedCategories);
      if (pinnedOrderDirty) await reorderPinnedCategories(pinnedDraft);
      setCategoryBaselineIds(categoryDraftIds);
      setPinnedBaselineIds(pinnedDraft);
      onClose();
    } catch {
      setError(t("watchlist.saveFailed"));
    } finally {
      setPending(false);
    }
  };

  const close = useCallback(() => {
    if (!pending) onClose();
  }, [onClose, pending]);

  return (
    <WatchlistDialog
      open={open}
      onClose={close}
      busy={pending}
      wide
      title={t("watchlist.manage")}
      description={t("watchlist.manageHint")}
      actions={
        <>
          {isDraftDirty && <Typography variant="caption" color="text.secondary" sx={{ mr: "auto" }}>{t("watchlist.orderPending")}</Typography>}
          <Button
            disabled={pending || editor !== null || deleteCandidate !== null}
            type="button"
            variant={isDraftDirty ? "contained" : "outlined"}
            disableElevation
            onClick={() => void saveDraftOrdersAndClose()}
            sx={dialogButtonSx}
          >
            {t("watchlist.save")}
          </Button>
        </>
      }
    >
      <Stack spacing={4}>
        {error && <Alert role="alert" severity="error">{error}</Alert>}
        {pending && (
          <Stack direction="row" spacing={2} alignItems="center" role="status" aria-live="polite" sx={{ color: palette.textMuted, fontSize: "0.8125rem" }}>
            <CircularProgress size={14} aria-hidden="true" />
            {t("watchlist.saving")}
          </Stack>
        )}

        {deleteCandidate ? (
          <Box component="section" aria-labelledby="delete-category-title" sx={{ ...dialogPanelSx, p: { xs: 4, sm: 5 }, borderColor: "error.dark" }}>
            <Stack direction="row" alignItems="flex-start" gap={3}>
              <DeleteOutlineIcon color="error" aria-hidden="true" sx={{ flexShrink: 0, mt: 0.5 }} />
              <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                <Typography id="delete-category-title" component="h3" fontWeight={750}>
                  {t("watchlist.deleteTitle", { name: deleteCandidate.name })}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                  {t("watchlist.deleteMessage", { count: orphanCount })}
                </Typography>
              </Box>
            </Stack>
            <Stack direction="row" justifyContent="flex-end" flexWrap="wrap" gap={2} sx={{ mt: 4 }}>
              <Button disabled={pending} onClick={() => setDeleteCandidate(null)} sx={dialogButtonSx}>
                {t("watchlist.cancel")}
              </Button>
              <Button type="button" color="error" variant="contained" disableElevation disabled={pending} onClick={() => void confirmDelete()} sx={dialogButtonSx}>
                {t("watchlist.confirmDelete")}
              </Button>
            </Stack>
          </Box>
        ) : (
          <>
            {editor && (
              <Box
                component="form"
                aria-labelledby="category-editor-title"
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveName();
                }}
                sx={{ ...dialogPanelSx, p: { xs: 4, sm: 5 } }}
              >
                <Typography id="category-editor-title" component="h3" fontWeight={750}>
                  {editor.id ? t("watchlist.rename") : t("watchlist.newCategory")}
                </Typography>
                <TextField
                  autoFocus
                  fullWidth
                  disabled={pending}
                  label={t("watchlist.categoryName")}
                  value={editor.name}
                  onChange={(event) => setEditor({ ...editor, name: event.target.value })}
                  error={Boolean(error)}
                  sx={{ mt: 4 }}
                />
                <Stack direction="row" justifyContent="flex-end" flexWrap="wrap" gap={2} sx={{ mt: 3 }}>
                  <Button disabled={pending} type="button" onClick={() => { setEditor(null); setError(""); }} sx={dialogButtonSx}>
                    {t("watchlist.cancel")}
                  </Button>
                  <Button disabled={pending} type="submit" variant="contained" disableElevation sx={dialogButtonSx}>
                    {t("watchlist.save")}
                  </Button>
                </Stack>
              </Box>
            )}

            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1.65fr) minmax(0, 1fr)" }, alignItems: "start", gap: 4 }}>
              <Box component="section" aria-labelledby="custom-category-list-title" sx={{ ...dialogPanelSx, overflow: "hidden" }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={2} sx={{ px: 3, py: 2.5, borderBottom: "1px solid " + palette.dividerSubtle }}>
                  <Typography id="custom-category-list-title" component="h3" fontWeight={750}>{t("watchlist.categories")}</Typography>
                  {!editor && (
                    <Button
                      type="button"
                      variant="contained"
                      disableElevation
                      disabled={pending}
                      startIcon={<AddIcon aria-hidden="true" />}
                      onClick={() => { setError(""); setEditor({ name: "" }); }}
                      sx={dialogButtonSx}
                    >
                      {t("watchlist.newCategory")}
                    </Button>
                  )}
                </Stack>
                {orderedCategories.length ? (
                  <Box sx={{ "& li + li": { borderTop: "1px solid " + palette.dividerSubtle } }}>
                    <Reorder.Group axis="y" values={categoryDraftIds} onReorder={(ids) => { if (!pending) setCategoryDraftIds(ids); }} style={reorderListStyle}>
                      {orderedCategories.map((category, index) => {
                        const pinned = pinnedDraft.includes(category.id);
                        return (
                          <SortableCategoryRow
                            key={category.id}
                            category={category}
                            index={index}
                            total={orderedCategories.length}
                            pending={pending}
                            reduceMotion={reduceMotion}
                            onMove={(offset) => setCategoryDraftIds((ids) => move(ids, index, offset))}
                            actions={(
                              <>
                                <Tooltip title={t(pinned ? "watchlist.unpin" : "watchlist.pin")}>
                                  <IconButton
                                    disabled={pending}
                                    aria-label={t(pinned ? "watchlist.unpinCategory" : "watchlist.pinCategory", { name: category.name })}
                                    aria-pressed={pinned}
                                    onClick={() => void togglePin(category.id)}
                                    sx={{ ...dialogIconSx, ...(pinned ? { color: palette.focus, bgcolor: palette.focusTint } : {}) }}
                                  >
                                    {pinned ? <PushPinIcon fontSize="small" aria-hidden="true" /> : <PushPinOutlinedIcon fontSize="small" aria-hidden="true" />}
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title={t("watchlist.rename")}>
                                  <IconButton
                                    disabled={pending}
                                    aria-label={t("watchlist.renameCategory", { name: category.name })}
                                    onClick={() => { setError(""); setEditor({ id: category.id, name: category.name }); }}
                                    sx={dialogIconSx}
                                  >
                                    <EditOutlinedIcon fontSize="small" aria-hidden="true" />
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title={t("watchlist.delete")}>
                                  <IconButton
                                    disabled={pending}
                                    aria-label={t("watchlist.deleteCategory", { name: category.name })}
                                    onClick={() => setDeleteCandidate(category)}
                                    sx={dialogDangerIconSx}
                                  >
                                    <DeleteOutlineIcon fontSize="small" aria-hidden="true" />
                                  </IconButton>
                                </Tooltip>
                              </>
                            )}
                          />
                        );
                      })}
                    </Reorder.Group>
                  </Box>
                ) : (
                  <Typography variant="body2" color="text.secondary" sx={{ p: 4 }}>{t("watchlist.noCustomCategories")}</Typography>
                )}
              </Box>

              <Box component="section" aria-labelledby="pinned-order-title" sx={{ ...dialogPanelSx, overflow: "hidden" }}>
                <Box sx={{ p: 3, borderBottom: "1px solid " + palette.dividerSubtle }}>
                  <Stack direction="row" spacing={2} alignItems="center">
                    <PushPinIcon fontSize="small" aria-hidden="true" sx={{ color: palette.focus }} />
                    <Typography id="pinned-order-title" component="h3" fontWeight={750}>{t("watchlist.pinnedOrder")}</Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>{t("watchlist.pinnedOrderHint")}</Typography>
                </Box>
                {pinnedCategories.length ? (
                  <Box sx={{ "& li + li": { borderTop: "1px solid " + palette.dividerSubtle } }}>
                    <Reorder.Group axis="y" values={pinnedDraft} onReorder={(ids) => { if (!pending) setPinnedDraft(ids); }} style={reorderListStyle}>
                      {pinnedCategories.map((category, index) => (
                        <SortableCategoryRow
                          key={category.id}
                          category={category}
                          index={index}
                          total={pinnedCategories.length}
                          pending={pending}
                          reduceMotion={reduceMotion}
                          onMove={(offset) => setPinnedDraft((ids) => move(ids, index, offset))}
                        />
                      ))}
                    </Reorder.Group>
                  </Box>
                ) : (
                  <Typography variant="body2" color="text.secondary" sx={{ p: 3 }}>{t("watchlist.noPinnedCategories")}</Typography>
                )}
              </Box>
            </Box>
          </>
        )}
      </Stack>
    </WatchlistDialog>
  );
}
