import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import RefreshIcon from "@mui/icons-material/Refresh";
import ScheduleIcon from "@mui/icons-material/Schedule";
import { Box, Button, Container, Stack, ThemeProvider, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import MarketDataStatus from "../../../components/MarketDataStatus";
import { normalizeLanguage } from "../../../i18n";
import { analysisTheme, primitiveTokens, semanticTokens } from "../../../theme";
import { formatMarketTime } from "../../../utils/marketAnalysis";
import { analyzeTx, forecastWindow, type Trigram } from "./analysis";
import { assessHourlyObservation, hourlyScenarioPrices } from "./hourlyObservation";
import { txDailyBarsAt } from "./jiaobei";
import { JiaobeiPanel, JiaobeiQuoteSubscription } from "./JiaobeiPanel";
import { JiaobeiReport, type MasterOneCast } from "./JiaobeiReport";
import { MarketPhaseReading, ReversalLabel, reversalColors } from "./MarketVisuals";
import MasterTwo from "./MasterTwo";
import type { SwingSide } from "./regime";
import { ScenarioCards } from "./ScenarioCards";
import artwork from "./trigram-landscapes.webp";
import useTxDaily from "./txDaily";
import { txMonthlyExpiryAt } from "./txHourly";
import undecidedArtwork from "./undecided-trigram.webp";
import { useTxQuarters } from "./useTxQuarters";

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
  const [swingSide, setSwingSide] = useState<SwingSide>("long");
  const daily = useTxDaily();
  return (
    <ThemeProvider theme={analysisTheme}>
      <JiaobeiQuoteSubscription />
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
          {second ? (
            <MasterTwo daily={daily.bars ?? []} side={swingSide} onSideChange={setSwingSide}
              artwork={(trigram, name) => <TrigramArtwork trigram={trigram} name={name} />} />
          ) : <MasterOne daily={daily} />}
        </Container>
      </Box>
    </ThemeProvider>
  );
}

function MasterOne({ daily: { bars, state, retry } }: { daily: ReturnType<typeof useTxDaily> }) {
  const { t, i18n } = useTranslation();
  const [cast, setCast] = useState<MasterOneCast>();
  const reading = useMemo(() => analyzeTx(bars ?? []), [bars]);
  const { latest, today, hexagram, priorAlerts, phase, confirmedReversal: confirmed, observation, observationDays } = reading;
  const quarters = useTxQuarters(Boolean(observation));
  const hourly = latest && observation && quarters.data && !quarters.error
    ? assessHourlyObservation(latest, observation, quarters.data, Date.now()) : undefined;
  const hourlyStatus = hourly?.status ?? (observation
    ? quarters.error ? "error" : quarters.isLoading ? "loading" : "pending" : "noThreshold");
  const hasHourlyClose = hourly?.status === "near" || hourly?.status === "crossed" || hourly?.status === "far";
  const scenarioPrices = latest && observation ? hourlyScenarioPrices(latest, observation) : undefined;
  const dayClose = latest && latest.contract === observation?.contract ? latest.c - latest.adjustment : undefined;
  const dayGap = dayClose !== undefined && scenarioPrices ? scenarioPrices.sign * (scenarioPrices.crosses - dayClose) : undefined;
  const active = today?.alert ? today : undefined;
  const observationColor = observation ? reversalColors[observation.direction] : analysis.text;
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

  if (cast) return <JiaobeiReport cast={cast} onBack={() => setCast(undefined)} />;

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
              <Button variant="outlined" size="small" startIcon={<RefreshIcon />} disabled={state.isRefreshing || quarters.isValidating}
                onClick={() => void Promise.allSettled([retry(), quarters.mutate()])}
                sx={{ textTransform: "none", borderRadius: "6px", borderColor: analysis.border, color: analysis.textMuted }}>
                {t("guayao.refresh")}
              </Button>
            )}
          </Stack>

          <Box sx={{ mb: 4 }}>
            <JiaobeiPanel daily={bars ?? []} master="one" onCast={snapshot => {
              const asOf = Math.min(snapshot.at, snapshot.quotedAt);
              const { latest: basedOn, observation: level } = analyzeTx(txDailyBarsAt(bars ?? [], asOf));
              if (!basedOn || !level) {
                setCast({ master: "one", snapshot });
                return;
              }
              const direction = level.direction === "down" ? "up" : "down";
              const comparison = quarters.data && !quarters.error && asOf < txMonthlyExpiryAt(level.contract)
                ? assessHourlyObservation(basedOn, level, quarters.data, asOf) : undefined;
              const remaining = comparison && "close" in comparison
                ? Math.max(0, direction === "up" ? level.price - snapshot.price : snapshot.price - level.price)
                : undefined;
              setCast({ master: "one", snapshot, reversal: { direction, price: level.price, date: level.date, remaining } });
            }} />
          </Box>

          {(state.phase !== "ready" || state.error || state.isRefreshing || state.freshness === "stale") && (
            <Box sx={{ ...panel, mb: 4, py: 2 }}><MarketDataStatus state={state} retry={retry} /></Box>
          )}

          {showReading && (
            <>
              <Box component="section" aria-labelledby="guayao-forecast" sx={{ ...panel, overflow: "hidden", mb: 4.5 }}>
                <Box sx={{
                  display: "grid", alignItems: "center", gap: { xs: 3, md: 5 }, p: { xs: 3, sm: 5 },
                  gridTemplateColumns: observation ? { md: "minmax(0, 0.9fr) minmax(0, 1.1fr)" } : "minmax(0, 1fr)",
                  background: "linear-gradient(115deg, #213633, #192622 70%, #182424)",
                }}>
                  <Box>
                    <Typography id="guayao-forecast" component="h2" variant="body2" color={analysis.textMuted} fontWeight={750}>{label}</Typography>
                    <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1.5} sx={{ mt: 1.25 }}>
                      <Typography component="p" sx={{ fontSize: { xs: "1.5rem", sm: "2rem" }, fontWeight: 800, lineHeight: 1.2,
                        color: active ? reversalColors[active.direction] : analysis.text, overflowWrap: "anywhere" }}>
                        {active ? t(`guayao.alert.${active.direction}`) : t(!today && observation ? "guayao.observation.continued" : "guayao.watch")}
                      </Typography>
                      {observation && <ReversalLabel direction={observation.direction} watching />}
                    </Stack>
                    {!active && (
                      <Typography variant="body2" sx={{ mt: 1.5, lineHeight: 1.7, maxWidth: "42ch" }} color={analysis.textMuted}>
                        {t(today ? "guayao.watchFar" : observation ? "guayao.observation.continuedDetail" : reading.assessable ? "guayao.watchFlat" : "guayao.watchData")}
                      </Typography>
                    )}
                  </Box>
                  {observation && (
                    <Box sx={{
                      minWidth: 0, bgcolor: analysis.inset, border: `1px solid ${analysis.borderSubtle}`,
                      borderInlineStart: `3px solid ${alpha(observationColor, 0.65)}`,
                      borderRadius: `${primitiveTokens.radius.sm}px`, px: { xs: 2.5, sm: 3 }, py: 2.5,
                    }}>
                      <Typography variant="body2" color={analysis.textMuted} fontWeight={750}>{t("guayao.observation.threshold")}</Typography>
                      <Stack direction="row" gap={1.5} flexWrap="wrap" alignItems="baseline" sx={{ mt: 0.5 }}>
                        <Typography sx={{
                          color: observationColor, fontSize: { xs: "1.6rem", sm: "2rem" }, fontWeight: 800,
                          lineHeight: 1.15, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere",
                        }}>
                          {t("guayao.points", { price: number.format(observation.price) })}
                        </Typography>
                        <Typography component="time" dateTime={formatMarketTime(observation.date)} variant="caption" color={analysis.textMuted}>
                          {t("guayao.observation.setAt", { date: formatMarketTime(observation.date) })}
                        </Typography>
                      </Stack>
                      <Typography variant="body2" sx={{ mt: 1.25, lineHeight: 1.65 }}>
                        {t(`guayao.observation.condition.${observation.direction}`, { days: observationDays })}
                      </Typography>
                      {dayClose !== undefined && dayGap !== undefined && (
                        <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 0.75 }}>
                          {t(dayGap > 0 ? "jiaobei.report.first.dailyGap" : "jiaobei.report.first.dailyReached", {
                            price: number.format(dayClose), points: number.format(dayGap),
                          })}
                        </Typography>
                      )}
                    </Box>
                  )}
                </Box>
                <Box component="section" aria-labelledby="guayao-hourly"
                  sx={{ borderTop: `1px solid ${analysis.dividerSubtle}`, px: { xs: 3, sm: 5 }, py: { xs: 3, sm: 4 } }}>
                  <Stack direction="row" alignItems="center" gap={1.5} sx={{ mb: 1.5 }}>
                    <ScheduleIcon fontSize="small" sx={{ color: analysis.textMuted }} />
                    <Typography id="guayao-hourly" component="h3" fontWeight={800}>
                      {t("guayao.hourly.title")}
                    </Typography>
                  </Stack>
                  {hasHourlyClose ? (
                    <Stack direction="row" alignItems="baseline" flexWrap="wrap" gap={1.5} sx={{ mb: 2 }}>
                      <Typography sx={{ fontSize: "1.25rem", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
                        {t("guayao.points", { price: number.format(hourly.close) })}
                      </Typography>
                      <Typography component="time" dateTime={new Date(hourly.closedAt).toISOString()} variant="caption" color={analysis.textMuted}>
                        {t("guayao.hourly.source", { time: new Intl.DateTimeFormat(i18n.resolvedLanguage, {
                          dateStyle: "short", timeStyle: "short", timeZone: "Asia/Taipei",
                        }).format(hourly.closedAt) })}
                      </Typography>
                      {hourly.remaining > 0 && (
                        <Typography variant="caption" sx={{ ml: { sm: "auto" }, color: analysis.text, bgcolor: analysis.inset,
                          border: `1px solid ${analysis.borderSubtle}`, borderRadius: `${primitiveTokens.radius.pill}px`, px: 1.5, py: 0.5 }}>
                          {t("guayao.hourly.remaining", { points: number.format(hourly.remaining) })}
                        </Typography>
                      )}
                    </Stack>
                  ) : (
                    <Typography variant="body2" color={analysis.textMuted} sx={{ mb: scenarioPrices ? 2 : 0 }}>
                      {t(`guayao.hourly.${hourlyStatus}`)}
                    </Typography>
                  )}
                  {scenarioPrices && observation && (
                    <>
                      <ScenarioCards heading="h4" active={hasHourlyClose ? hourly.status : undefined} activeLabel={t("guayao.hourly.current")}
                        items={[
                          { id: "crossed", title: t("guayao.hourly.crossed"), color: observationColor,
                            detail: t(scenarioPrices.sign === 1 ? "guayao.hourly.crossUp" : "guayao.hourly.crossDown",
                              { price: number.format(scenarioPrices.crosses) }) },
                          { id: "near", title: t("guayao.hourly.near"), color: changedLineColor,
                            detail: scenarioPrices.nearBand ? t("guayao.hourly.nearRange", {
                              low: number.format(scenarioPrices.nearBand[0]), high: number.format(scenarioPrices.nearBand[1]),
                            }) : t("guayao.hourly.noNearBand") },
                          { id: "far", title: t("guayao.hourly.far"), color: "#c0d1dc",
                            detail: t(scenarioPrices.sign === 1 ? "guayao.hourly.farUp" : "guayao.hourly.farDown",
                              { price: number.format(scenarioPrices.far) }) },
                        ]} />
                      <Typography variant="caption" component="p" color={analysis.textMuted} sx={{ mt: 1.5 }}>
                        {t("guayao.hourly.footnote")}
                      </Typography>
                    </>
                  )}
                </Box>
                {earlierAlerts.length > 0 && (
                  <Box component="details" sx={{
                    borderTop: `1px solid ${analysis.dividerSubtle}`,
                    "&[open] summary svg": { transform: "rotate(180deg)" },
                  }}>
                    <Box component="summary" sx={{
                      display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2,
                      px: { xs: 3, sm: 5 }, py: 2, cursor: "pointer", color: analysis.textMuted,
                      "&::-webkit-details-marker": { display: "none" },
                      "&:hover": { bgcolor: analysis.inset },
                      "&:focus-visible": { outline: `2px solid ${primitiveTokens.color.focusDark}`, outlineOffset: "-3px" },
                    }}>
                      <Typography component="span" variant="body2" fontWeight={750}>{t("guayao.observation.pastAlerts")}</Typography>
                      <ExpandMoreIcon fontSize="small" />
                    </Box>
                    <Stack spacing={2} divider={<Box sx={{ borderBottom: `1px solid ${analysis.dividerSubtle}` }} />}
                      sx={{ mx: { xs: 3, sm: 5 }, mb: 3, p: 2.5, bgcolor: analysis.inset, borderRadius: `${primitiveTokens.radius.sm}px` }}>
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
                  </Box>
                )}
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
