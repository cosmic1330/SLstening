import { Card, CardActionArea, CardContent, styled } from "@mui/material";
import type { ReactNode } from "react";
import { STOCK_CARD_RADIUS, stockBoxTokens } from "./constants";
import { primitiveTokens, semanticTokens } from "../../theme";

const StyledCard = styled(Card)({
  position: "relative",
  background: stockBoxTokens.surface,
  borderRadius: STOCK_CARD_RADIUS,
  border: `1px solid ${stockBoxTokens.border}`,
  boxShadow: "none",
  overflow: "hidden",
  height: "100%",
  minWidth: 0,
  minHeight: 0,
  display: "flex",
  flexDirection: "column",
  boxSizing: "border-box",
  fontFamily: primitiveTokens.font.ui,
  transition: `border-color ${primitiveTokens.motion.duration.fast}ms ${primitiveTokens.motion.easing.standard}`,
  "&:hover": {
    borderColor: semanticTokens.analysis.focusBorder,
  },
  "@media (prefers-reduced-motion: reduce)": { transition: "none" },
});

interface StockCardProps {
  ariaLabel: string;
  isReady: boolean;
  onOpen: () => void;
  children: ReactNode;
  footer: ReactNode;
}

export default function StockCard({
  ariaLabel,
  isReady,
  onOpen,
  children,
  footer,
}: StockCardProps) {
  return (
    <StyledCard>
      <CardActionArea
        component="button"
        type="button"
        disableRipple
        disabled={!isReady}
        aria-label={ariaLabel}
        onClick={onOpen}
        sx={{
          position: "absolute",
          inset: 0,
          zIndex: 1,
          width: "100%",
          height: "100%",
          borderRadius: STOCK_CARD_RADIUS,
          bgcolor: "transparent",
          "& .MuiCardActionArea-focusHighlight": { display: "none" },
          "&:focus-visible": {
            outline: `3px solid ${semanticTokens.analysis.focus}`,
            outlineOffset: -3,
          },
        }}
      />
      <CardContent
        sx={{
          position: "relative",
          zIndex: 2,
          p: { xs: 3, sm: 4 },
          pb: 2,
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
          flex: 1,
          pointerEvents: "none",
          "& button, & [role='button'], & a": {
            pointerEvents: "auto",
          },
        }}
      >
        {children}
      </CardContent>
      {footer}
    </StyledCard>
  );
}
