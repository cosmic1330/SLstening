import { semanticTokens } from "../../../theme";
import ExpandMore from "@mui/icons-material/ExpandMore";
import ShowChart from "@mui/icons-material/ShowChart";
import { Button, Menu, MenuItem, Typography } from "@mui/material";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { UrlTaPerdOptions } from "../../../types";
import { CHART_CONFIG, getChartLabel, getChartTitle } from "../constants/chartConfig";
import { isDetailIntradayPeriod } from "../detailPeriods";

interface ChartMenuProps {
  current: number;
  goToSlide: (index: number) => void;
  perd: UrlTaPerdOptions;
}

const ChartMenu: React.FC<ChartMenuProps> = ({ current, goToSlide, perd }) => {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);
  const activeTitle = getChartTitle(CHART_CONFIG[current], t);
  const highlightedHorizon =
    isDetailIntradayPeriod(perd) ? "short" : "mediumLong";

  const handleSelect = (index: number) => {
    goToSlide(index);
    setAnchorEl(null);
  };

  return (
    <>
      <Button
        onClick={(event) => setAnchorEl(event.currentTarget)}
        aria-label={t("Pages.Detail.GlassBar.selectChart")}
        aria-haspopup="menu"
        aria-expanded={open}
        title={activeTitle}
        startIcon={<ShowChart sx={{ fontSize: 17 }} />}
        endIcon={<ExpandMore sx={{ fontSize: 15 }} />}
        sx={{
          minWidth: 0,
          maxWidth: { xs: 216, sm: 290 },
          height: 36,
          px: 2,
          color: semanticTokens.analysis.text,
          border: "1px solid " + semanticTokens.analysis.border,
          bgcolor: open ? semanticTokens.analysis.focusTint : semanticTokens.analysis.surfaceSubtle,
          textTransform: "none",
          "&:hover": { bgcolor: semanticTokens.analysis.focusTint },
          "& .MuiButton-startIcon, & .MuiButton-endIcon": { flexShrink: 0 },
          "& .MuiButton-startIcon": { mr: 1.25 },
          "& .MuiButton-endIcon": { ml: 1 },
        }}
      >
        <Typography variant="caption" fontWeight={750} noWrap>
          {activeTitle}
        </Typography>
      </Button>

      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              maxHeight: 360,
              minWidth: 190,
              bgcolor: "rgba(24,28,35,0.98)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 2,
            },
          },
        }}
      >
        {CHART_CONFIG.map((chart, index) => {
          const highlighted = chart.horizon === highlightedHorizon;
          return (
            <MenuItem
              key={chart.id}
              selected={current === index}
              onClick={() => handleSelect(index)}
              sx={{
                minHeight: 40,
                mx: 0.5,
                borderRadius: 1,
                color: highlighted
                  ? semanticTokens.analysis.focus
                  : "rgba(255,255,255,0.76)",
                bgcolor: highlighted ? "rgba(144,202,249,0.08)" : "transparent",
                borderLeft: highlighted
                  ? `3px solid ${semanticTokens.analysis.focus}`
                  : "3px solid transparent",
                "&.Mui-selected": {
                  color: "#fff",
                  bgcolor: "rgba(144,202,249,0.22)",
                },
              }}
            >
              <Typography variant="body2" sx={{ flex: 1 }}>
                {getChartLabel(chart, t)}
              </Typography>
              {highlighted && (
                <Typography variant="caption" sx={{ ml: 1, opacity: 0.8 }}>
                  {t("Pages.Detail.GlassBar.recommended")}
                </Typography>
              )}
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
};

export default ChartMenu;
