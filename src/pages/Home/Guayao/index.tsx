import RefreshIcon from "@mui/icons-material/Refresh";
import { Box, Button, Container, Stack, ThemeProvider, Typography } from "@mui/material";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import MarketDataStatus from "../../../components/MarketDataStatus";
import { normalizeLanguage } from "../../../i18n";
import { analysisTheme, primitiveTokens, semanticTokens } from "../../../theme";
import { formatMarketTime } from "../../../utils/marketAnalysis";
import { alertProbabilityThreshold, analyzeTx, forecastWindow, holdoutResults, type Trigram } from "./analysis";
import { MarketPhaseReading, ReversalLabel, reversalColors } from "./MarketVisuals";
import MasterTwo from "./MasterTwo";
import artwork from "./trigram-landscapes.webp";
import useTxDaily from "./txDaily";
import undecidedArtwork from "./undecided-trigram.webp";

const { analysis } = semanticTokens;
const changedLineColor = "#F3D47D";
const positionDotColor = "#DCECF2";
const panel = {
  minWidth: 0,
  border: `1px solid ${analysis.borderSubtle}`,
  borderRadius: `${primitiveTokens.radius.sm}px`,
  bgcolor: "#172024",
};
const artworkTiles: Trigram[] = ["qian", "xun", "li", "gen", "kan", "kun", "zhen", "dui"];

function TrigramArtwork({ trigram, name }: { trigram?: Trigram; name?: string }) {
  const { t } = useTranslation();
  const tile = trigram ? artworkTiles.indexOf(trigram) : 0;
  const label = trigram
    ? t("guayao.trigramArtwork", { name, scene: t(`guayao.nature.${trigram}`) })
    : t("guayao.undecidedArtwork");
  return (
    <Box role="img" aria-label={label} sx={{
      width: "clamp(92px, 39%, 169px)", flexShrink: 0, aspectRatio: "3 / 4", borderRadius: "6px",
      bgcolor: analysis.panel,
      backgroundImage: `url(${trigram ? artwork : undecidedArtwork})`,
      backgroundSize: trigram ? "400% 200%" : "cover",
      backgroundPosition: trigram ? `${tile % 4 / 3 * 100}% ${tile < 4 ? 0 : 100}%` : "center",
    }} />
  );
}

export default function Guayao() {
  const { t } = useTranslation();
  const [second, setSecond] = useState(false);
  return (
    <ThemeProvider theme={analysisTheme}>
      <Box sx={{ height: "100%", overflowY: "auto", bgcolor: "#11191b", color: analysis.text, colorScheme: "dark" }}>
        <Container maxWidth="lg" disableGutters sx={{ px: { xs: 3, sm: 6, lg: 8 }, pt: { xs: 4, md: 6 }, pb: 8 }}>
          <Stack role="group" aria-label={t("regime.select")} direction="row" spacing={0.75}
            sx={{ width: "fit-content", mb: 4, p: 0.5, border: `1px solid ${analysis.borderSubtle}`, borderRadius: "10px", bgcolor: analysis.inset }}>
            {([false, true] as const).map(value => (
              <Button key={String(value)} aria-pressed={second === value} onClick={() => setSecond(value)}
                sx={{ px: 2, borderRadius: "7px", fontWeight: 750, textTransform: "none", color: second === value ? "#d6f8eb" : analysis.textMuted,
                  bgcolor: second === value ? "#29463e" : "transparent",
                  "&:hover": { bgcolor: second === value ? "#35564d" : "#21332f" } }}>
                {t(value ? "regime.second" : "regime.first")}
              </Button>
            ))}
          </Stack>
          {second ? <MasterTwo artwork={(trigram, name) => <TrigramArtwork trigram={trigram} name={name} />} /> : <MasterOne />}
        </Container>
      </Box>
    </ThemeProvider>
  );
}

function MasterOne() {
  const { t, i18n } = useTranslation();
  const { bars, state, retry } = useTxDaily();
  const reading = useMemo(() => analyzeTx(bars ?? []), [bars]);
  const { latest, today, hexagram, priorAlerts, phase, confirmedReversal: confirmed, observation, observationDays } = reading;
  const active = today?.alert ? today : undefined;
  const earlierAlerts = priorAlerts.filter(alert => alert.date !== confirmed?.date && alert.date !== observation?.date);
  const number = new Intl.NumberFormat(normalizeLanguage(i18n.resolvedLanguage));
  const hexagramName = hexagram ? t("guayao.hexagramName", hexagram) : undefined;
  const hexagramDate = hexagram?.date;
  const previousHexagramName = hexagram?.previous ? t("guayao.hexagramName", hexagram.previous) : undefined;
  const changedLines = [3, 4, 1, 0, 2, 5].filter(line => (hexagram?.changes ?? 0) & (1 << line));
  const toYang = changedLines.filter(line => (hexagram?.mask ?? 0) & (1 << line)).length;
  const toYin = changedLines.length - toYang;
  const lineChanges = [
    toYin > 0 && t("guayao.toYin", { count: toYin }),
    toYang > 0 && t("guayao.toYang", { count: toYang }),
  ].filter(Boolean).join(t("guayao.polaritySeparator"));
  const label = t("guayao.forecast", { days: observationDays });
  const showReading = state.phase === "ready" || state.phase === "empty";

  return (
    <>
          <Stack component="header" direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={3} sx={{ mb: 5 }}>
            <Box>
              <Typography component="h1" sx={{ fontSize: { xs: "1.45rem", md: "2rem" }, fontWeight: 800, letterSpacing: "-0.035em", lineHeight: 1.2 }}>
                {t("guayao.title")}
              </Typography>
              <Typography variant="body2" sx={{ mt: 1.5, color: analysis.textMuted }}>
                {t("guayao.scope", { days: forecastWindow })}
              </Typography>
            </Box>
            {state.phase === "ready" && (
              <Button variant="outlined" size="small" startIcon={<RefreshIcon />} disabled={state.isRefreshing} onClick={() => void retry()}
                sx={{ textTransform: "none", borderRadius: "6px", borderColor: analysis.border, color: analysis.textMuted }}>
                {t("guayao.refresh")}
              </Button>
            )}
          </Stack>

          {(state.phase !== "ready" || state.error || state.isRefreshing || state.freshness === "stale") && (
            <Box sx={{ ...panel, mb: 4, py: 2 }}><MarketDataStatus state={state} retry={retry} /></Box>
          )}

          {showReading && (
            <>
              <Box component="section" aria-labelledby="guayao-forecast" sx={{ ...panel, p: { xs: 4, sm: 5 }, mb: 4.5 }}>
                <Box sx={{ display: "grid", gap: { xs: 3, md: 6 },
                  gridTemplateColumns: earlierAlerts.length > 0 ? { md: "minmax(0, 1.1fr) minmax(0, 0.9fr)" } : "minmax(0, 1fr)" }}>
                  <Box>
                    <Typography id="guayao-forecast" component="h2" variant="body2" color={analysis.textMuted} fontWeight={750}>{label}</Typography>
                    <Stack direction="row" flexWrap="wrap" gap={2} sx={{ mt: 1, mb: 1.5 }}>
                      <Typography component="p" sx={{ fontSize: { xs: "1.4rem", sm: "1.8rem" }, fontWeight: 800,
                        color: active ? reversalColors[active.direction] : analysis.text }}>
                        {active ? t(`guayao.alert.${active.direction}`) : t(!today && observation ? "guayao.observation.continued" : "guayao.watch")}
                      </Typography>
                      {observation && <ReversalLabel direction={observation.direction} watching />}
                    </Stack>
                    {!active && (
                      <Typography variant="body2" sx={{ lineHeight: 1.7 }} color={analysis.textMuted}>
                        {t(today ? "guayao.watchFar" : observation ? "guayao.observation.continuedDetail" : reading.assessable ? "guayao.watchFlat" : "guayao.watchData")}
                      </Typography>
                    )}
                    {observation && (
                      <Box sx={{ mt: 2, bgcolor: analysis.inset, borderRadius: "6px", px: 3, py: 2.5 }}>
                        <Stack direction="row" gap={{ xs: 1, sm: 2 }} flexWrap="wrap" alignItems="baseline">
                          <Typography variant="body2" fontWeight={750}>{t("guayao.observation.threshold")}</Typography>
                          <Typography sx={{ color: reversalColors[observation.direction], fontSize: "1.25rem", fontWeight: 800 }}>
                            {t("guayao.points", { price: number.format(observation.price) })}
                          </Typography>
                          <Typography component="time" dateTime={formatMarketTime(observation.date)} variant="caption" color={analysis.textMuted}>
                            {t("guayao.observation.setAt", { date: formatMarketTime(observation.date) })}
                          </Typography>
                        </Stack>
                        <Typography variant="body2" sx={{ mt: 0.75, lineHeight: 1.65 }} color={analysis.textMuted}>
                          {t(`guayao.observation.condition.${observation.direction}`, { days: observationDays })}
                        </Typography>
                      </Box>
                    )}
                  </Box>
                  {earlierAlerts.length > 0 && (
                    <Stack spacing={2} divider={<Box sx={{ borderBottom: `1px solid ${analysis.dividerSubtle}` }} />}
                      sx={{ bgcolor: analysis.inset, borderRadius: "6px", px: 3.5, py: 2.5, alignSelf: "start" }}>
                      <Typography variant="body2" color={analysis.textMuted} fontWeight={750}>{t("guayao.observation.pastAlerts")}</Typography>
                      {earlierAlerts.map(priorAlert => (
                        <Box key={priorAlert.date}>
                          <Typography variant="caption" color={analysis.textMuted} fontWeight={700}>
                            {t("guayao.priorAlert", { date: formatMarketTime(priorAlert.date), kind: t(`guayao.alert.${priorAlert.direction}`) })}
                          </Typography>
                          <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1.5} sx={{ mt: 0.5 }}>
                            <Typography variant="body2" fontWeight={750}>
                              {t(`guayao.outcome.${priorAlert.status}`, { day: priorAlert.elapsed, days: forecastWindow })}
                            </Typography>
                            {(priorAlert.status === "open" || priorAlert.status === "confirmed") &&
                              <ReversalLabel direction={priorAlert.direction} watching={priorAlert.status === "open"} />}
                          </Stack>
                          {priorAlert.status !== "rolled" && <Typography variant="caption" color={analysis.textMuted} sx={{ lineHeight: 1.65, display: "block", mt: 1 }}>
                            {priorAlert.status === "confirmed" && priorAlert.resultDate && priorAlert.resultClose !== undefined
                              ? t("guayao.confirmedClose", { date: formatMarketTime(priorAlert.resultDate), price: number.format(priorAlert.resultClose) })
                              : t(`guayao.marker.${priorAlert.direction}`, { price: number.format(priorAlert.price) })}
                          </Typography>}
                        </Box>
                      ))}
                    </Stack>
                  )}
                </Box>
                <Box component="details" sx={{ mt: 3.5, pt: 2.5, borderTop: `1px solid ${analysis.dividerSubtle}`,
                  "& > summary": { cursor: "pointer", color: analysis.textMuted, fontSize: "0.875rem", fontWeight: 700, width: "fit-content" } }}>
                  <summary>{t("guayao.backtest")}</summary>
                  <Stack spacing={1.5} sx={{ mt: 2, color: analysis.textMuted }}>
                    <Typography variant="body2">
                      {t("guayao.backtestResult.sample", {
                        year: holdoutResults.year,
                        cases: holdoutResults.byOriginalTrend.down.cases + holdoutResults.byOriginalTrend.up.cases,
                      })}
                    </Typography>
                    <Typography variant="body2">
                      {t("guayao.backtestResult.outcomeRule", { days: forecastWindow })}
                    </Typography>
                    <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none", display: "grid", gap: 1.5,
                      gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" } }}>
                      {(["down", "up"] as const).map(direction => {
                        const result = holdoutResults.byOriginalTrend[direction];
                        return (
                          <Stack component="li" key={direction} spacing={0.5} sx={{ bgcolor: analysis.inset, borderRadius: "6px", p: 2 }}>
                            <Typography component="h3" variant="body2" fontWeight={750} color={reversalColors[direction]}>
                              {t(`guayao.backtestResult.direction.${direction}`)}
                            </Typography>
                            <Typography variant="body2">
                              {t("guayao.backtestResult.observed", { cases: result.cases, reversals: result.reversals })}
                            </Typography>
                            <Typography variant="body2">
                              {t("guayao.backtestResult.displayedAlert", { alerts: result.alerts, name: t(`guayao.alert.${direction}`) })}
                              {result.alerts > 0 && <>{" "}{t("guayao.backtestResult.afterAlert", { confirmed: result.confirmed })}</>}
                            </Typography>
                          </Stack>
                        );
                      })}
                    </Box>
                    <Typography variant="body2">
                      {t("guayao.backtestResult.alertRule", { threshold: alertProbabilityThreshold * 100 })}
                    </Typography>
                  </Stack>
                </Box>
              </Box>

              <Box component="section" aria-labelledby="guayao-current" sx={{
                ...panel, overflow: "hidden", display: "grid",
                gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) minmax(0, 1fr)" },
                gridTemplateAreas: { xs: '"reading" "levels"', md: '"reading levels"' },
              }}>
                <Box sx={{ gridArea: "reading", minWidth: 0, p: { xs: 4, sm: 5 }, background: "radial-gradient(ellipse at top left, #263b3c 0%, #182629 72%)" }}>
                  <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1.5} sx={{ color: analysis.textMuted, mb: 2.5 }}>
                    <Typography id="guayao-current" variant="body2" fontWeight={750}>
                      {t(hexagram?.carried ? "guayao.previousHexagram" : "guayao.current")}
                    </Typography>
                    {hexagramDate !== undefined && (
                      <Typography component="time" dateTime={formatMarketTime(hexagramDate)} variant="body2">
                        {formatMarketTime(hexagramDate)}
                      </Typography>
                    )}
                  </Stack>
                  <Stack direction="row" gap={3.5} alignItems="center">
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography component="h2" sx={{ color: hexagram ? "#b9e5d9" : analysis.text,
                        fontSize: { xs: "1.6rem", sm: "2.1rem" }, lineHeight: 1.2, fontWeight: 800, mb: 2 }}>
                        {hexagramName ?? t("guayao.noHexagram")}
                      </Typography>
                      {hexagram && (
                        <Box aria-hidden="true" sx={{ display: "grid", gap: "4px", width: 72, my: 2.5 }}>
                          {Array.from({ length: 6 }, (_, row) => {
                            const line = 5 - row;
                            const flag = 1 << line;
                            const color = hexagram.changes & flag ? changedLineColor : "#a7d3c8";
                            return (
                              <Box key={flag} sx={{ display: "flex", gap: "10px", height: "4px", position: "relative" }}>
                                <Box sx={{ flex: 1, bgcolor: color, borderRadius: "1px" }} />
                                {!(hexagram.mask & flag) && <Box sx={{ flex: 1, bgcolor: color, borderRadius: "1px" }} />}
                                {phase?.position === line && (
                                  <Box sx={{ position: "absolute", left: 78, top: -1.5, width: 7, height: 7, bgcolor: positionDotColor, borderRadius: "50%" }} />
                                )}
                              </Box>
                            );
                          })}
                        </Box>
                      )}
                      {(changedLines.length > 0 || phase) && (
                        <Stack direction="row" flexWrap="wrap" columnGap={2} rowGap={0.75} sx={{ mb: 2 }}>
                          {changedLines.length > 0 && (
                            <Stack direction="row" alignItems="center" gap={1}>
                              <Box aria-hidden="true" sx={{ width: 12, height: 3, bgcolor: changedLineColor, borderRadius: "1px" }} />
                              <Typography variant="caption" color={analysis.textMuted}>{t("guayao.changedLineLegend")}</Typography>
                            </Stack>
                          )}
                          {phase && (
                            <Stack direction="row" alignItems="center" gap={1}>
                              <Box aria-hidden="true" sx={{ width: 7, height: 7, bgcolor: positionDotColor, borderRadius: "50%" }} />
                              <Typography variant="caption" color={analysis.textMuted}>{t("guayao.positionDotLegend")}</Typography>
                            </Stack>
                          )}
                        </Stack>
                      )}
                      <Typography variant="body2" color={analysis.textMuted} sx={{ lineHeight: 1.6 }}>
                        {hexagram ? t(`guayao.meanings.${hexagram.number - 1}`) : t("guayao.hexagramWaiting")}
                      </Typography>
                    </Box>
                    <TrigramArtwork trigram={hexagram?.upper} name={hexagramName} />
                  </Stack>
                  {hexagram && !hexagram.carried && reading.closeChange !== undefined && reading.closePosition !== undefined && (
                    <Typography variant="body2" sx={{ mt: 3, lineHeight: 1.65 }}>
                      {t("guayao.closeContext", {
                        move: t(`guayao.closeMove.${reading.closeChange + 1}`),
                        position: t(`guayao.closePosition.${reading.closePosition + 1}`),
                      })}
                    </Typography>
                  )}
                  {hexagram?.carried ? (
                    <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 3, lineHeight: 1.65 }}>{t("guayao.carriedNote")}</Typography>
                  ) : hexagram?.previous ? (
                    <Typography variant="body2" sx={{ mt: 3, lineHeight: 1.65 }}>
                      {t("guayao.change", {
                        from: hexagram.previous.skippedSession
                          ? t("guayao.previousDated", { date: formatMarketTime(hexagram.previous.date), name: previousHexagramName })
                          : previousHexagramName,
                        lines: lineChanges,
                      })}{" "}
                      <Box component="span" sx={{ color: analysis.textMuted }}>
                        {changedLines.length > 2 && t("guayao.changesExcerpt")}
                        {changedLines.slice(0, 2).map(line => t(`guayao.changes.${line}.${hexagram.mask & (1 << line) ? "up" : "down"}`)).join(t("guayao.listSeparator"))}
                        {t("guayao.sentenceEnd")}
                      </Box>
                    </Typography>
                  ) : hexagram && (
                    <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 3, lineHeight: 1.65 }}>
                      {t(hexagram.hasComparison ? "guayao.stable" : "guayao.firstHexagram")}
                    </Typography>
                  )}
                </Box>
                <MarketPhaseReading phase={phase} assessable={reading.assessable} latest={latest} />
              </Box>
            </>
          )}
    </>
  );
}
