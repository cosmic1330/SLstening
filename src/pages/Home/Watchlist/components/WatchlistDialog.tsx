import CloseIcon from "@mui/icons-material/Close";
import { Box, Dialog, DialogActions, DialogContent, IconButton, Stack, Typography, useMediaQuery, useTheme } from "@mui/material";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { semanticTokens } from "../../../../theme";
import { dialogIconSx } from "./watchlistDialogStyles";

interface WatchlistDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  busy?: boolean;
  wide?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}

export default function WatchlistDialog({ open, onClose, title, description, busy = false, wide = false, actions, children }: WatchlistDialogProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const id = useId();
  const palette = semanticTokens.analysis;

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      fullScreen={fullScreen}
      fullWidth
      maxWidth={wide ? "md" : "sm"}
      aria-labelledby={id + "-title"}
      aria-describedby={description ? id + "-description" : undefined}
      slotProps={{
        paper: { sx: {
          bgcolor: palette.panel,
          backgroundImage: "none",
          color: palette.text,
          colorScheme: "dark",
          border: { xs: 0, sm: "1px solid " + palette.border },
          borderRadius: { xs: 0, sm: "16px" },
          boxShadow: { xs: "none", sm: "0 24px 72px rgba(0, 0, 0, 0.4)" },
        } },
      }}
    >
      <Box component="header" sx={{ flexShrink: 0, px: { xs: 4, sm: 6 }, py: { xs: 4, sm: 5 }, borderBottom: "1px solid " + palette.divider }}>
        <Stack direction="row" gap={3} justifyContent="space-between" alignItems="flex-start">
          <Box sx={{ minWidth: 0 }}>
            <Typography id={id + "-title"} component="h2" sx={{ fontSize: { xs: "1.25rem", sm: "1.45rem" }, fontWeight: 750, letterSpacing: "-0.02em", lineHeight: 1.2 }}>
              {title}
            </Typography>
            {description && (
              <Typography id={id + "-description"} component="p" variant="body2" sx={{ mt: 1.5, color: palette.textMuted, overflowWrap: "anywhere" }}>
                {description}
              </Typography>
            )}
          </Box>
          <IconButton type="button" aria-label={t("watchlist.close")} disabled={busy} onClick={onClose} sx={dialogIconSx}>
            <CloseIcon fontSize="small" aria-hidden="true" />
          </IconButton>
        </Stack>
      </Box>
      <DialogContent
        aria-busy={busy}
        sx={{ p: { xs: 4, sm: 6 }, minHeight: 0, overflowX: "hidden", overflowY: "auto" }}
      >
        {children}
      </DialogContent>
      {actions && (
        <DialogActions sx={{ px: { xs: 4, sm: 6 }, py: 3, borderTop: "1px solid " + palette.divider, gap: 2, flexWrap: "wrap" }}>
          {actions}
        </DialogActions>
      )}
    </Dialog>
  );
}
