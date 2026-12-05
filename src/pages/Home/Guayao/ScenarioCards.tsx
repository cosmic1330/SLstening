import { Box, Typography } from "@mui/material";
import { semanticTokens } from "../../../theme";

type Scenario = { id: string; title: string; detail: string; color: string };

export function ScenarioCards({ items, active, activeLabel, heading = "h3" }: {
  items: readonly Scenario[];
  active?: string;
  activeLabel?: string;
  heading?: "h3" | "h4";
}) {
  return (
    <Box component="ul" role="list" sx={{
      display: "grid", gap: 1.25, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(3, minmax(0, 1fr))" },
      listStyle: "none", m: 0, p: 0,
    }}>
      {items.map(({ id, title, detail, color }) => (
        <Box component="li" key={id} aria-current={active === id ? "true" : undefined} sx={{
          p: 1.75, borderRadius: "9px", bgcolor: "#13201e",
          border: `1px solid ${active === id ? color : "transparent"}`,
        }}>
          <Typography component={heading} variant="body2" fontWeight={800} sx={{ color, mb: 0.5 }}>
            {title}
            {active === id && activeLabel && (
              <Typography component="span" variant="caption" sx={{ ml: 1, fontWeight: 750 }}>{activeLabel}</Typography>
            )}
          </Typography>
          <Typography variant="body2" color={semanticTokens.analysis.textMuted} sx={{ lineHeight: 1.7 }}>{detail}</Typography>
        </Box>
      ))}
    </Box>
  );
}
