import AnalyticsIcon from "@mui/icons-material/Analytics";
import SpeedIcon from "@mui/icons-material/Speed";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import { Box, Container, Grid, Stack, Typography } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useShowMarketInfo } from "../../../hooks/useShowMarketInfo";
import { analysisTheme, semanticTokens } from "../../../theme";
import { FutureIds } from "../../../types";
import MarketIndexBox from "../List/components/MarketIndexBox";
import MarketLinkBox from "../List/components/MarketLinkBox";
import CnnFearGreedBox from "./CnnFearGreedBox";
import MarketAnalysisBox from "./MarketAnalysisBox";
import TwMarginMaintenanceBox from "./TwMarginMaintenanceBox";
import TwdExchangeRateBox from "./TwdExchangeRateBox";

const sectionTitleSx = {
  mb: 3,
  fontSize: "0.875rem",
  fontWeight: 750,
  color: semanticTokens.analysis.textMuted,
};

export default function Market() {
  const { t } = useTranslation();
  const visibility = useShowMarketInfo();
  const indices = useMemo(
    () =>
      [
        {
          id: FutureIds.TWSE,
          name: t("home.indices.twse"),
          group: t("home.groups.tw"),
          visible: visibility.twse,
        },
        {
          id: FutureIds.OTC,
          name: t("home.indices.otc"),
          group: t("home.groups.tw"),
          visible: visibility.otc,
        },
        {
          id: FutureIds.NASDAQ,
          name: t("home.indices.nasdaq"),
          group: t("home.groups.us"),
          visible: visibility.nasdaq,
        },
        {
          id: FutureIds.SOX,
          name: t("home.indices.sox"),
          group: t("home.groups.us"),
          visible: visibility.sox,
        },
        {
          id: FutureIds.WTX,
          name: t("home.indices.wtx"),
          group: t("home.groups.futures"),
          visible: visibility.wtx,
        },
      ].filter((item) => item.visible),
    [t, visibility],
  );
  const links = useMemo(
    () =>
      [
        {
          title: t("home.links.cnn"),
          url: "https://www.macromicro.me/charts/50108/cnn-fear-and-greed",
          icon: <SpeedIcon />,
          visible: visibility.cnn,
        },
        {
          title: t("home.links.mm"),
          url: "https://www.macromicro.me/charts/128747/taiwan-mm-fear-and-greed-index-vs-taiex",
          icon: <AnalyticsIcon />,
          visible: visibility.mm,
        },
        {
          title: t("home.links.margin"),
          url: "https://www.macromicro.me/charts/53117/taiwan-taiex-maintenance-margin",
          icon: <TrendingUpIcon />,
          visible: visibility.margin,
        },
      ].filter((item) => item.visible),
    [t, visibility],
  );
  return (
    <ThemeProvider theme={analysisTheme}>
      <Box
        sx={{
          height: "100%",
          overflowY: "auto",
          bgcolor: semanticTokens.analysis.canvas,
          color: semanticTokens.analysis.text,
          colorScheme: "dark",
        }}
      >
        <Container maxWidth="xl" disableGutters sx={{ px: { xs: 3, sm: 5, lg: 7 }, pt: { xs: 4, sm: 5, lg: 6 }, pb: 7 }}>
          <Typography component="h1" sx={{ mb: 5, fontSize: { xs: "1.3rem", sm: "1.65rem" }, fontWeight: 750, lineHeight: 1.2, letterSpacing: "-0.025em" }}>
            {t("home.marketOverview")}
          </Typography>
          <Stack spacing={6}>
            {indices.length > 0 && (
              <Box component="section" aria-labelledby="market-indices-title">
                <Typography id="market-indices-title" component="h2" sx={sectionTitleSx}>
                  {t("home.marketIndices")}
                </Typography>
                <Grid container spacing={4}>
                  {indices.map((index) => (
                    <Grid key={index.id} size={{ xs: 12, sm: 6, lg: 4, xl: "grow" }} sx={{ minWidth: 0, flexGrow: { lg: 1 } }}>
                      <MarketIndexBox {...index} />
                    </Grid>
                  ))}
                </Grid>
              </Box>
            )}
            <Box component="section" aria-labelledby="market-indicators-title">
              <Typography id="market-indicators-title" component="h2" sx={sectionTitleSx}>
                {t("home.marketIndicators")}
              </Typography>
              <Grid container spacing={3} sx={{ "& > .MuiGrid-root": { minWidth: 0, display: "flex" } }}>
                <Grid size={{ xs: 12, md: 6 }}><MarketAnalysisBox /></Grid>
                <Grid size={{ xs: 12, md: 6 }}><CnnFearGreedBox /></Grid>
                <Grid size={{ xs: 12, md: 6 }}><TwMarginMaintenanceBox /></Grid>
                <Grid size={{ xs: 12, md: 6 }}><TwdExchangeRateBox /></Grid>
              </Grid>
            </Box>
            {links.length > 0 && (
              <Box component="section" aria-labelledby="market-macro-title">
                <Typography id="market-macro-title" component="h2" sx={sectionTitleSx}>
                  {t("home.macro")}
                </Typography>
                <Grid container spacing={3}>
                  {links.map((link) => (
                    <Grid key={link.title} size={{ xs: 12, sm: 4 }} sx={{ minWidth: 0, display: "flex" }}>
                      <MarketLinkBox {...link} />
                    </Grid>
                  ))}
                </Grid>
              </Box>
            )}
          </Stack>
        </Container>
      </Box>
    </ThemeProvider>
  );
}
