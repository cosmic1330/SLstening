import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import HistoryIcon from "@mui/icons-material/History";
import PushPinIcon from "@mui/icons-material/PushPin";
import { Button, Stack, Typography } from "@mui/material";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import useStocksStore from "../../../../store/Stock.store";
import { categoryDisplayName, groupCategories } from "../categoryGroups";
import CategorySection from "./CategorySection";
import WatchlistDialog from "./WatchlistDialog";
import { dialogButtonSx } from "./watchlistDialogStyles";

interface CategoryPickerDialogProps {
  open: boolean;
  onClose: () => void;
  onManage: () => void;
}

export default function CategoryPickerDialog({ open, onClose, onManage }: CategoryPickerDialogProps) {
  const { t, i18n } = useTranslation();
  const categories = useStocksStore((state) => state.categories);
  const activeCategoryId = useStocksStore((state) => state.activeCategoryId);
  const pinnedCategoryIds = useStocksStore((state) => state.pinnedCategoryIds);
  const recentCategoryIds = useStocksStore((state) => state.recentCategoryIds);
  const setActiveCategory = useStocksStore((state) => state.setActiveCategory);
  const groups = useMemo(() => groupCategories({ categories, pinnedCategoryIds, recentCategoryIds, query: "", locale: i18n.resolvedLanguage ?? i18n.language }), [categories, i18n.language, i18n.resolvedLanguage, pinnedCategoryIds, recentCategoryIds]);
  const activeCategory = categories.find((category) => category.id === activeCategoryId);
  const activeName = activeCategory ? categoryDisplayName(activeCategory) : t("watchlist.noCategorySelected");

  const selectCategory = (id: string) => {
    if (id === activeCategoryId) { onClose(); return; }
    onClose();
    try {
      void Promise.resolve(setActiveCategory(id)).catch(() => undefined);
    } catch {
      // Persistence errors are reflected by the account sync notice.
    }
  };

  const sectionProps = { pending: false, activeCategoryId, onSelect: selectCategory };
  return (
    <WatchlistDialog
      open={open}
      onClose={onClose}
      title={t("watchlist.chooseCategory")}
      description={t("watchlist.currentCategoryName", { name: activeName })}
      actions={
        <Button variant="outlined" sx={dialogButtonSx} onClick={() => { onClose(); onManage(); }}>
          {t("watchlist.manage")}
        </Button>
      }
    >
      <Stack spacing={4}>
        {!categories.length && <Typography variant="body2" color="text.secondary">{t("watchlist.noCustomCategories")}</Typography>}
        <CategorySection {...sectionProps} label={t("watchlist.pinned")} items={groups.pinned} icon={<PushPinIcon fontSize="small" />} columns={{ xs: 1, sm: 2 }} />
        <CategorySection {...sectionProps} label={t("watchlist.recent")} items={groups.recent} icon={<HistoryIcon fontSize="small" />} columns={{ xs: 1, sm: 2 }} />
        <CategorySection {...sectionProps} label={t("watchlist.allCategories")} items={groups.others} icon={<FolderOutlinedIcon fontSize="small" />} columns={{ xs: 1, sm: 2 }} />
      </Stack>
    </WatchlistDialog>
  );
}
