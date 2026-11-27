import CheckIcon from "@mui/icons-material/Check";
import { ListItem, ListItemButton, ListItemText, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { semanticTokens } from "../../../../theme";
import { CategoryType } from "../../../../types";
import { categoryDisplayName } from "../categoryGroups";
import { WATCHLIST_RADIUS } from "../../../../components/StockBox/constants";

interface CategoryListItemProps {
  category: CategoryType;
  selected: boolean;
  pending: boolean;
  onSelect: (id: string) => void;
}

export default function CategoryListItem({ category, selected, pending, onSelect }: CategoryListItemProps) {
  const { t } = useTranslation();
  const name = categoryDisplayName(category);
  const palette = semanticTokens.analysis;

  return (
    <ListItem disablePadding sx={{ minWidth: 0 }}>
      <ListItemButton
        disabled={pending}
        aria-current={selected ? "true" : undefined}
        onClick={() => onSelect(category.id)}
        sx={{
          minHeight: 62, minWidth: 0, px: 3, py: 2,
          borderRadius: WATCHLIST_RADIUS,
          border: "1px solid",
          borderColor: selected ? palette.focusBorder : palette.border,
          bgcolor: selected ? palette.focusTint : palette.panelMuted,
          "&:hover": { bgcolor: selected ? palette.focusTintStrong : palette.surfaceSubtle },
          "&.Mui-focusVisible": { outline: "2px solid " + palette.focus, outlineOffset: 2 },
        }}
      >
        <ListItemText
          primary={<Typography noWrap title={name} fontWeight={750} sx={{ fontSize: "0.875rem" }}>{name}</Typography>}
          secondary={<Typography variant="caption" sx={{ display: "block", color: palette.textMuted, fontVariantNumeric: "tabular-nums" }}>{t("watchlist.stockCount", { count: category.stockIds.length })}</Typography>}
          sx={{ minWidth: 0, m: 0 }}
        />
        {selected && <CheckIcon color="primary" fontSize="small" aria-hidden="true" sx={{ flexShrink: 0, ml: 2 }} />}
      </ListItemButton>
    </ListItem>
  );
}
