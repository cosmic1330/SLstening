import useIndicatorSettings from "../../../hooks/useIndicatorSettings";
import { Box, Button, styled, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { primitiveTokens, semanticTokens } from "../../../theme";

const palette = semanticTokens.analysis;

const SettingGridItem = styled(Box)({
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  gap: 6,
  minWidth: 0,
  minHeight: 74,
  padding: "10px 11px",
  border: "1px solid " + palette.border,
  borderRadius: 10,
  backgroundColor: palette.panelMuted,
  transition: "background-color 150ms ease",
  "&:hover": {
    backgroundColor: palette.surfaceSubtle,
  },
  "&:focus-within": {
    borderColor: palette.focus,
    backgroundColor: palette.focusTint,
  },
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
  },
});

const StyledInput = styled("input")({
  boxSizing: "border-box",
  minWidth: 0,
  width: "100%",
  minHeight: 44,
  padding: "2px 0",
  background: "transparent",
  border: "none",
  color: palette.text,
  fontFamily: primitiveTokens.font.numeric,
  fontSize: "1.08rem",
  fontVariantNumeric: "tabular-nums",
  fontWeight: 750,
  lineHeight: 1.2,
  outline: "none",
  "&::-webkit-inner-spin-button, &::-webkit-outer-spin-button": {
    appearance: "none",
    margin: 0,
  },
});

const ResetButton = styled(Button)({
  minHeight: 44,
  padding: "7px 12px",
  borderColor: palette.border,
  borderRadius: 10,
  color: palette.text,
  fontSize: "0.76rem",
  fontWeight: 750,
  lineHeight: 1.15,
  textTransform: "none",
  "&:hover": {
    borderColor: palette.focusBorder,
    backgroundColor: palette.focusTint,
  },
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
  },
});

export default function IndicatorSettingsSection() {
  const { t } = useTranslation();
  const { settings, updateSetting, resetSettings } = useIndicatorSettings();

  const settingItems = [
    "ma5",
    "ma10",
    "ma20",
    "ma60",
    "ma240",
    "emaShort",
    "emaLong",
    "boll",
    "donchian",
    "kd",
    "rsi",
    "mfi",
    "cmf",
    "cmfEma",
    "cci",
    "atrLenIntraday",
    "atrLen",
    "atrMultHourly",
    "atrMult",
  ] as const;

  return (
    <Box component="section" aria-labelledby="indicator-settings-heading">
      <Box sx={{ display: "flex", alignItems: { xs: "flex-start", sm: "center" }, justifyContent: "space-between", gap: 1.5, mb: 1.25, flexWrap: "wrap" }}>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography id="indicator-settings-heading" component="h3" sx={{ color: palette.text, fontSize: "0.92rem", fontWeight: 750, lineHeight: 1.2 }}>
            {t("settings.indicatorControls")}
          </Typography>
          <Typography id="indicator-settings-help" component="p" sx={{ mt: 1, color: palette.textMuted, fontSize: "0.75rem", lineHeight: 1.4 }}>
            {t("settings.indicatorHelp")}
          </Typography>
        </Box>
        <ResetButton type="button" variant="outlined" onClick={resetSettings} aria-describedby="indicator-settings-help">
          {t("settings.resetIndicators")}
        </ResetButton>
      </Box>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "repeat(2, minmax(0, 1fr))",
            sm: "repeat(3, minmax(0, 1fr))",
            md: "repeat(4, minmax(0, 1fr))",
            lg: "repeat(5, minmax(0, 1fr))",
          },
          gap: 2,
        }}
      >
        {settingItems.map((item) => (
          <SettingGridItem key={item}>
            <Typography
              component="label"
              htmlFor={`indicator-${item}`}
              sx={{
                minWidth: 0,
                color: palette.textMuted,
                fontSize: "0.75rem",
                fontWeight: 650,
                letterSpacing: "0.02em",
                lineHeight: 1.25,
                overflowWrap: "anywhere",
              }}
            >
              {t(`settings.indicator.${item}`)}
            </Typography>
            <StyledInput
              id={`indicator-${item}`}
              type="number"
              value={settings[item]}
              step={item === "atrMultHourly" || item === "atrMult" ? 0.1 : 1}
              onChange={(event) => updateSetting(item, parseFloat(event.target.value) || 0)}
              onWheel={(event) => (event.target as HTMLInputElement).blur()}
              aria-label={t(`settings.indicator.${item}`)}
              aria-describedby="indicator-settings-help"
              inputMode={item === "atrMultHourly" || item === "atrMult" ? "decimal" : "numeric"}
            />
          </SettingGridItem>
        ))}
      </Box>
    </Box>
  );
}
