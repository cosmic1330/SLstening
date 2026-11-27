import { ButtonBase, type ButtonBaseProps } from "@mui/material";
import { forwardRef } from "react";
import { WATCHLIST_RADIUS } from "../constants";
import { semanticTokens } from "../../../theme";

interface MetricTooltipTriggerProps extends ButtonBaseProps {
  ariaLabel: string;
}

const MetricTooltipTrigger = forwardRef<HTMLButtonElement, MetricTooltipTriggerProps>(function MetricTooltipTrigger({ ariaLabel, children, ...props }, ref) {
  return (
    <ButtonBase
      {...props}
      ref={ref}
      type="button"
      disableRipple
      aria-label={ariaLabel}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      sx={{
        appearance: "none",
        border: 0,
        bgcolor: "transparent",
        color: "inherit",
        cursor: "help",
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-start",
        width: "100%",
        minWidth: 0,
        minHeight: 42,
        px: 1,
        py: 1,
        borderRadius: WATCHLIST_RADIUS,
        "&:hover": { bgcolor: semanticTokens.analysis.surfaceSubtle },
        "&:focus-visible": {
          outline: `2px solid ${semanticTokens.analysis.focus}`,
          outlineOffset: 1,
        },
      }}
    >
      {children}
    </ButtonBase>
  );
});

export default MetricTooltipTrigger;
