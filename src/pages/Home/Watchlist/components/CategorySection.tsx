import { Box, List, Stack, Typography } from "@mui/material";
import { ReactNode } from "react";
import { semanticTokens } from "../../../../theme";
import { CategoryType } from "../../../../types";
import CategoryListItem from "./CategoryListItem";

interface CategorySectionProps {
  label: string;
  items: CategoryType[];
  icon: ReactNode;
  pending: boolean;
  activeCategoryId: string | null;
  columns: { xs: number; sm: number };
  onSelect: (id: string) => void;
}

export default function CategorySection({ label, items, icon, pending, activeCategoryId, columns, onSelect }: CategorySectionProps) {
  if (!items.length) return null;
  return (
    <Box component="section">
      <Stack direction="row" alignItems="center" spacing={2} sx={{ mb: 2, color: semanticTokens.analysis.textMuted }}>
        {icon}
        <Typography component="h3" variant="subtitle2" fontWeight={750}>{label}</Typography>
      </Stack>
      <List disablePadding sx={{ display: "grid", gridTemplateColumns: { xs: `repeat(${columns.xs}, minmax(0, 1fr))`, sm: `repeat(${columns.sm}, minmax(0, 1fr))` }, gap: 2, minWidth: 0 }}>
        {items.map((category) => (
          <CategoryListItem key={category.id} category={category} selected={category.id === activeCategoryId} pending={pending} onSelect={onSelect} />
        ))}
      </List>
    </Box>
  );
}
