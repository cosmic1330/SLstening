import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

type FocusLabel = "ma30" | "ma120" | "ma10" | "kijun" | "ichimokuNight" | "supertrendNight";

export default function IndicatorFocusLabel({
  label,
  colors,
}: {
  label: FocusLabel;
  colors: readonly string[];
}) {
  const { t } = useTranslation();

  return (
    <Typography
      variant="caption"
      component="div"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 1,
        px: 1.25,
        py: 0.5,
        minHeight: 28,
        border: "1px solid rgba(255,255,255,0.21)",
        borderLeft: `4px solid ${colors[0]}`,
        borderRadius: 1,
        bgcolor: "#192330",
        color: "#fff",
        fontSize: 13,
        fontWeight: 700,
        lineHeight: 1.4,
      }}
    >
      <Box component="span" aria-hidden="true" sx={{ display: "grid", gap: "2px" }}>
        {colors.map(color => (
          <Box
            key={color}
            component="span"
            sx={{ width: 18, height: 4, borderRadius: 1, bgcolor: color }}
          />
        ))}
      </Box>
      {t(`Pages.Detail.indicatorFocus.${label}`)}
    </Typography>
  );
}
