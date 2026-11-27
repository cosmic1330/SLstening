import { semanticTokens } from "../../../../theme";
import { WATCHLIST_RADIUS } from "../../../../components/StockBox/constants";

const palette = semanticTokens.analysis;

export const dialogPanelSx = {
  minWidth: 0,
  border: "1px solid " + palette.border,
  borderRadius: "12px",
  bgcolor: palette.panelMuted,
} as const;

export const dialogButtonSx = {
  minHeight: 40,
  borderRadius: WATCHLIST_RADIUS,
  textTransform: "none",
  fontWeight: 750,
} as const;

export const dialogIconSx = {
  width: 36,
  height: 36,
  minWidth: 36,
  flexShrink: 0,
  color: palette.textMuted,
  borderRadius: WATCHLIST_RADIUS,
  "&:hover": { bgcolor: palette.surfaceSubtle, color: palette.text },
} as const;

export const dialogDangerIconSx = {
  ...dialogIconSx,
  "&:hover": { bgcolor: "rgba(244, 67, 54, 0.12)", color: "error.light" },
} as const;
