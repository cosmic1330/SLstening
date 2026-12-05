import RefreshIcon from "@mui/icons-material/Refresh";
import { Box, Button, Chip, LinearProgress, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "../../../i18n";
import { semanticTokens } from "../../../theme";
import { formatMarketTime } from "../../../utils/marketAnalysis";
import type { Trigram } from "./analysis";
import { analyzeRegime, markets } from "./regime";
import { useRegimeData } from "./regimeData";

const { analysis: colors } = semanticTokens;
const mint = "#aae6d1";
const card = { border: "1px solid #344744", bgcolor: "#192625", borderRadius: "14px", minWidth: 0 };
const tiles = {
  display: "grid", gap: 1.25,
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 130px), 1fr))",
};
const pair = {
  display: "grid", gap: 2.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" },
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box component="section" sx={{ ...card, p: { xs: 2.5, sm: 3 } }}>
      <Typography component="h2" sx={{ fontSize: "1.15rem", fontWeight: 800, mb: 2 }}>{title}</Typography>
      {children}
    </Box>
  );
}

function Measure({ label, children, detail }: { label: string; children: ReactNode; detail?: string }) {
  return (
    <Box sx={{ minWidth: 0, bgcolor: "#13201e", px: 1.75, py: 1.25, borderRadius: "8px" }}>
      <Typography component="div" variant="caption" color={colors.textMuted}>{label}</Typography>
      <Typography component="div" sx={{ fontSize: "1.05rem", fontWeight: 750, fontVariantNumeric: "tabular-nums" }}>
        {children}
      </Typography>
      {detail && <Typography variant="caption" color={colors.textMuted}>{detail}</Typography>}
    </Box>
  );
}

export default function MasterTwo({ artwork }: { artwork: (state?: Trigram, name?: string) => ReactNode }) {
  const { t, i18n } = useTranslation();
  const { sessions, comparisons, quarters, loading, refreshing, error, refresh } = useRegimeData();
  const reading = analyzeRegime(sessions ?? { day: [], night: [] }, comparisons, Date.now(), quarters);
  const { latest, analysis, samples, requiredSamples } = reading;
  const main = analysis?.matches[0];
  const action = error ? "wait" : reading.action;
  const session = latest && t(`regime.${latest.session}`);
  const number = new Intl.NumberFormat(normalizeLanguage(i18n.resolvedLanguage), { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat(normalizeLanguage(i18n.resolvedLanguage), {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Taipei", hourCycle: "h23",
  });
  const fmt = (value?: number) => value === undefined ? "—" : number.format(value);
  const signed = (value: number) => (value > 0 ? "+" : "") + fmt(value);
  const stateLabel = main ? t(`regime.states.${main}.1`) : t(analysis ? "regime.noMatch" : "regime.noData");
  const dataNote = loading ? t("regime.loading") : error ? t("regime.error") :
    !latest ? t("regime.missing") : !analysis ? t("regime.short", { have: samples, need: requiredSamples }) : undefined;
  const score = analysis?.confidence;
  const indicators = analysis?.indicators;
  const levels = analysis?.levels;
  const swing = analysis?.swing;
  const entryWindow = swing && swing.minEntry <= swing.maxEntry ? swing : undefined;
  const reason = swing?.reason === "ready" && swing.week === "mixed" ? "readyMixed" : swing?.reason;

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography component="h1" sx={{ fontSize: { xs: "1.65rem", md: "2.2rem" }, fontWeight: 850, letterSpacing: "-0.03em" }}>
            {t("regime.title")}
          </Typography>
          <Typography variant="body2" color={colors.textMuted}>{t("regime.swing.summary")}</Typography>
        </Box>
        <Button variant="outlined" startIcon={<RefreshIcon />} disabled={refreshing} onClick={refresh}
          sx={{ textTransform: "none", color: mint, borderColor: "#52776a" }}>
          {t("guayao.refresh")}
        </Button>
      </Stack>

      <Box component="section" aria-labelledby="regime-decision" sx={{
        ...card, p: { xs: 2.5, sm: 4 }, borderColor: "#49685f",
        background: "radial-gradient(ellipse at top right, #314c43 0%, #1d302b 48%, #192824 100%)",
      }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={{ xs: 1.5, sm: 4 }}>
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
              <Typography id="regime-decision" component="h2" fontWeight={750}>{t("regime.swing.heading")}</Typography>
              <Chip size="small" label={t("regime.position")} sx={{ color: mint, bgcolor: "#17352f" }} />
            </Stack>
            <Typography component="p" sx={{ color: loading ? colors.textMuted : mint, fontSize: { xs: "2rem", sm: "3rem" },
              fontWeight: 850, lineHeight: 1.2, mt: 1, mb: 1 }}>
              {loading ? "…" : t(`regime.actions.${action}`)}
            </Typography>
            <Typography role="status" variant="body2" sx={{ lineHeight: 1.75 }}>
              {dataNote ?? t(reason ? `regime.swing.reason.${reason}` : "regime.actionNote.wait")}
            </Typography>
            {latest && (
              <Typography component="time" dateTime={new Date(latest.closedAt).toISOString()} variant="caption"
                sx={{ display: "block", mt: 1.25, color: colors.textMuted }}>
                {t("regime.using", { session })} · {date.format(latest.closedAt)}
              </Typography>
            )}
            {error && latest && <Typography variant="caption" color={colors.textMuted}>{t("regime.previous")}</Typography>}
          </Box>
          {artwork(main, main ? t(`regime.states.${main}.0`) : undefined)}
        </Stack>
      </Box>

      {latest && (
        <>
          <Section title={t("regime.swing.levels")}>
            {swing ? (
              <>
                <Box sx={tiles}>
                  <Measure label={t("regime.swing.entry")}
                    detail={t(entryWindow ? "regime.swing.entryDetail" : "regime.swing.noEntryDetail")}>
                    {entryWindow ? `${fmt(entryWindow.minEntry)}–${fmt(entryWindow.maxEntry)}` : t("regime.swing.noEntry")}
                  </Measure>
                  <Measure label={t("regime.swing.invalidation")} detail={t("regime.swing.invalidationDetail")}>
                    {fmt(swing.invalidation)}
                  </Measure>
                  <Measure label={t("regime.swing.target")} detail={t(`regime.swing.${swing.targetSource}`)}>
                    {fmt(swing.target)}
                  </Measure>
                </Box>
                <Typography variant="body2" sx={{ mt: 1.5, lineHeight: 1.7 }}>
                  {t(swing.room > 0 ? "regime.swing.distance" : "regime.swing.expiredTarget",
                    { close: fmt(swing.reference), room: fmt(swing.room), risk: fmt(swing.risk) })}
                </Typography>
                <Typography variant="body2" color={colors.textMuted} sx={{ mt: 0.75, lineHeight: 1.7 }}>
                  {t("regime.swing.exitTime")}{" "}{t("regime.swing.review")}
                </Typography>
                <Box sx={{ ...tiles, borderTop: "1px solid #344744", pt: 1.5, mt: 1.75 }}>
                  <Measure label={t("regime.swing.frames.0")} detail={swing.weekAt
                    ? `TAIFEX · ${date.format(swing.weekAt)}` : t("regime.swing.weeksNote")}>
                    {t(`regime.swing.direction.${swing.week}`)}
                  </Measure>
                  <Measure label={t("regime.swing.frames.1")}
                    detail={t("regime.swing.dayEvidence", { three: signed(swing.change3), five: signed(swing.change5) })}>
                    {t(`regime.swing.direction.${swing.dayTrend}`)}
                  </Measure>
                  <Measure label={t("regime.swing.frames.2")} detail={swing.hourAt
                    ? `Yahoo Finance · ${date.format(swing.hourAt)}` : t("regime.swing.hoursNote")}>
                    {t(`regime.swing.direction.${swing.hour}`)}
                  </Measure>
                </Box>
              </>
            ) : <Typography variant="body2" color={colors.textMuted}>{t("regime.noData")}</Typography>}
          </Section>
          <Box sx={pair}>
            <Section title={t("regime.classification")}>
              <Typography variant="caption" color={colors.textMuted}>{t("regime.main")}</Typography>
              <Typography component="h3" sx={{ fontSize: "1.4rem", fontWeight: 800, color: mint }}>
                {stateLabel}{main && ` · ${t(`regime.states.${main}.0`)}`}
              </Typography>
              <Typography variant="body2" sx={{ mt: 0.75, lineHeight: 1.7 }}>
                {main ? t(`regime.states.${main}.2`) : analysis ? t("regime.noMatchNote") : dataNote}
              </Typography>
              {analysis && analysis.matches.length > 1 && (
                <Stack spacing={0.75} sx={{ mt: 1.5 }}>
                  <Typography variant="caption" color={colors.textMuted}>{t("regime.secondary")}</Typography>
                  {analysis.matches.slice(1).map(key => (
                    <Typography key={key} variant="body2">
                      {t(`regime.states.${key}.0`)} · {t(`regime.states.${key}.2`)}
                    </Typography>
                  ))}
                </Stack>
              )}
              {score !== undefined && analysis?.evidence && (
                <Box sx={{ mt: 2.5 }}>
                  <Typography variant="body2" fontWeight={750}>
                    {t("regime.confidence", { score, label: t(`regime.confidenceScale.${score >= 80 ? 3 : score >= 60 ? 2 : score >= 40 ? 1 : 0}`) })}
                  </Typography>
                  <LinearProgress variant="determinate" value={score} aria-label={t("regime.confidence", { score, label: "" })}
                    sx={{ my: 1, height: 5, borderRadius: 4, bgcolor: "#354e45", "& .MuiLinearProgress-bar": { bgcolor: mint } }} />
                  <Typography variant="caption" color={colors.textMuted} component="p">
                    {Object.values(analysis.evidence).map((value, index) => `${t(`regime.evidence.${index}`)} ${value}/25`).join(" · ")}
                  </Typography>
                  <Typography variant="caption" color={colors.textMuted}>{t("regime.confidenceNote")}</Typography>
                </Box>
              )}
            </Section>

            <Section title={t("regime.phase")}>
              <Typography component="h3" sx={{ fontSize: "1.2rem", fontWeight: 750 }}>
                {analysis?.phase ? t(`regime.phaseNames.${analysis.phase - 1}`) : t("regime.phaseUnknown")}
              </Typography>
              {analysis && (
                <>
                  <Box sx={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 0.75, my: 2 }} aria-hidden="true">
                    {Array.from({ length: 6 }, (_, index) => (
                      <Box key={index} sx={{ height: 5, borderRadius: 4,
                        bgcolor: analysis.phase === index + 1 ? mint : "#374b45" }} />
                    ))}
                  </Box>
                  <Typography variant="body2" sx={{ lineHeight: 1.7 }}>
                    {t("regime.phaseDetail", { streak: analysis.streak, breakouts: analysis.breakouts })}
                  </Typography>
                  {analysis.distance !== undefined && (
                    <Typography variant="body2" color={colors.textMuted} sx={{ mt: 1, lineHeight: 1.7 }}>
                      {t("regime.phaseDetail2", { slope: signed(analysis.indicators.momentumSlope), ratio: fmt(analysis.indicators.volumeRatio),
                        distance: fmt(analysis.distance) })}
                    </Typography>
                  )}
                </>
              )}
            </Section>
          </Box>

          <Section title={t("regime.market")}>
            <Box sx={pair}>
              {([["day", reading.day], ["night", reading.night]] as const).map(([key, bar]) => (
                <Box key={key} sx={{ border: "1px solid", borderColor: key === latest.session ? "#5b8275" : "#324542",
                  borderRadius: "10px", p: 1.75 }}>
                  <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1} sx={{ mb: 1 }}>
                    <Typography component="h3" fontWeight={750} color={key === latest.session ? mint : "inherit"}>
                      {t(`regime.${key}`)}
                    </Typography>
                    {bar && <Typography component="time" dateTime={new Date(bar.closedAt).toISOString()}
                      variant="caption" color={colors.textMuted}>{date.format(bar.closedAt)}</Typography>}
                  </Stack>
                  {bar ? (
                    <>
                      <Box sx={{ ...tiles, gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
                        {[bar.o - bar.adjustment, bar.h - bar.adjustment, bar.l - bar.adjustment, bar.c - bar.adjustment,
                          bar.settlement, bar.volume].map((item, index) => (
                          <Measure key={index} label={t(`regime.detailsKeys.${index}`)}>{fmt(item)}</Measure>
                        ))}
                      </Box>
                      <Stack direction="row" flexWrap="wrap" columnGap={1.5} sx={{ mt: 1 }}>
                        <Typography variant="caption" color={colors.textMuted}>
                          {t("regime.tradeDate", { date: formatMarketTime(bar.t), contract: bar.contract })}
                        </Typography>
                        {bar === latest && reading.change !== undefined && (
                          <Typography variant="caption" color={mint}>
                            {t("regime.closeMove", { change: signed(reading.change) })}
                          </Typography>
                        )}
                      </Stack>
                    </>
                  ) : <Typography variant="body2" color={colors.textMuted}>{t("regime.noSession")}</Typography>}
                </Box>
              ))}
            </Box>
            <Typography variant="caption" component="p" color={colors.textMuted} sx={{ mt: 1.5 }}>
              <Box component="a" href="https://www.taifex.com.tw/cht/3/futDailyMarketReport" target="_blank" rel="noreferrer" sx={{ color: mint }}>
                TAIFEX
              </Box>{" · "}{t("regime.taipei")}
            </Typography>
            <Typography component="h3" fontWeight={750} sx={{ mt: 2.5, mb: 1 }}>{t("regime.marketComparison")}</Typography>
            {reading.move5 !== undefined && (
              <Typography variant="body2" color={colors.textMuted} sx={{ mb: 1 }}>{t("regime.txMove", { move: `${signed(reading.move5 * 100)}%` })}</Typography>
            )}
            <Box sx={tiles}>
              {markets.map(key => {
                const item = reading.comparisons.find(comparison => comparison.market === key);
                return (
                  <Box key={key} sx={{ bgcolor: "#13201e", borderRadius: "8px", p: 1.75 }}>
                    <Typography component="h4" variant="body2" fontWeight={750}>{t(`regime.marketNames.${key}`)}</Typography>
                    {item ? (
                      <>
                        <Typography variant="body2" color={item.divergence ? "#f1cb8c" : mint}>
                          {fmt(item.close)}{item.recentMove !== undefined && ` · ${t("regime.marketMove", { move: `${signed(item.recentMove * 100)}%` })}`}
                        </Typography>
                        <Typography variant="caption" color={colors.textMuted} component="p">
                          {item.volume === undefined ? t("regime.noVolume") : `${t("regime.detailsKeys.5")} ${fmt(item.volume)}`}
                        </Typography>
                        <Typography variant="caption" color={colors.textMuted} component="p">
                          Yahoo Finance · {date.format(item.closedAt)}
                        </Typography>
                        {(item.divergence || !item.comparable) && (
                          <Typography variant="caption" color="#f1cb8c">{t(item.divergence ? "regime.divergence" : "regime.notComparable")}</Typography>
                        )}
                      </>
                    ) : <Typography variant="caption" color={colors.textMuted}>{t("regime.noData")}</Typography>}
                  </Box>
                );
              })}
            </Box>
          </Section>

          <Section title={t("regime.score")}>
            {analysis && indicators ? (
              <>
                <Box sx={tiles}>
                  {Object.values(analysis.scores).map((value, index) => (
                    <Measure key={index} label={t(`regime.scoreKeys.${index}`)}>{signed(value)}</Measure>
                  ))}
                </Box>
                <Typography variant="body2" color={colors.textMuted} sx={{ mt: 1.5 }}>{t("regime.scoreNote")}</Typography>
                <Box component="details" sx={{ mt: 2, "& > summary": { cursor: "pointer", width: "fit-content", color: mint, fontWeight: 700 } }}>
                  <summary>{t("regime.technical")}</summary>
                  <Typography variant="body2" sx={{ mt: 1 }} color={colors.textMuted}>{t("regime.technicalPlain")}</Typography>
                  <Box sx={{ ...tiles, mt: 1.5 }}>
                    {[indicators.ma5, indicators.ma10, indicators.ma20, indicators.ma60].map((value, index) => (
                      <Measure key={index} label={t(`regime.prices.${index}`)}>{fmt(value - latest.adjustment)}</Measure>
                    ))}
                    {[indicators.volume5, indicators.volume20, indicators.volumeRatio].map((value, index) => (
                      <Measure key={index} label={t(`regime.prices.${index + 4}`)}>{fmt(value)}</Measure>
                    ))}
                    <Measure label="RSI (14)">{fmt(indicators.rsi)}</Measure>
                    <Measure label="MACD (12, 26, 9)" detail={`DIF ${fmt(indicators.macd)} · Signal ${fmt(indicators.signal)}`}>{signed(indicators.histogram)}</Measure>
                    <Measure label="ATR (14)" detail={`ATR% ${fmt(indicators.atrPercent)}% · P80 ${fmt(indicators.atr80)}%`}>{fmt(indicators.atr)}</Measure>
                    {analysis.lookbacks.map(({ period, close, change }) => (
                      <Measure key={period} label={t("regime.pastClose", { period })} detail={t("regime.since", { change: signed(change) })}>
                        {fmt(close)}
                      </Measure>
                    ))}
                  </Box>
                </Box>
              </>
            ) : <Typography variant="body2" color={colors.textMuted}>{dataNote}</Typography>}
          </Section>

            <Section title={t("regime.thesis")}>
              <Typography variant="body2" sx={{ mb: 1.25 }}>{t("regime.positionInfo")}</Typography>
              <Stack spacing={1}>
                {[["facts", "factText"], ["assumption", "assumptionText"], ["thesisInvalid", "thesisInvalidText"]].map(([label, body]) => (
                  <Typography key={label} variant="body2" color={colors.textMuted}>
                    <Box component="strong" sx={{ color: colors.text }}>{t(`regime.${label}`)} · </Box>{t(`regime.${body}`)}
                  </Typography>
                ))}
              </Stack>
              <Typography variant="caption" color={colors.textMuted} component="p" sx={{ mt: 1.25 }}>{t("regime.priceFacts")}</Typography>
            </Section>

          <Section title={t("regime.scenarios")}>
            {levels && swing ? (
              <>
                {main && <Typography variant="body2" sx={{ mb: 1.25 }}>{t("regime.continuation", { name: stateLabel })}</Typography>}
                <Box sx={{ ...tiles, gridTemplateColumns: { xs: "minmax(0,1fr)", sm: "repeat(3, minmax(0, 1fr))" } }}>
                  {["up", "down", "steady"].map((key, index) => (
                    <Box key={key} sx={{ p: 1.75, borderRadius: "9px", bgcolor: "#13201e" }}>
                      <Typography component="h3" variant="body2" fontWeight={800} sx={{ color: [mint, "#f1cb8c", "#c0d1dc"][index], mb: 0.5 }}>
                        {t(`regime.nextKeys.${index}`)}
                      </Typography>
                      <Typography variant="body2" color={colors.textMuted} sx={{ lineHeight: 1.7 }}>
                        {t(index === 0 && !entryWindow ? "regime.swing.noWindow" : `regime.swing.${key}`,
                          { price: fmt(swing.invalidation), low: fmt(swing.minEntry), high: fmt(swing.maxEntry) })}
                      </Typography>
                    </Box>
                  ))}
                </Box>
                <Typography component="h3" variant="body2" fontWeight={750} sx={{ mt: 2 }}>{t("regime.counter")}</Typography>
                <Box component="ul" sx={{ pl: 2.75, my: 0.75, color: colors.textMuted }}>
                  <Typography component="li" variant="body2">{t("regime.swing.supportTest", { price: fmt(swing.invalidation) })}</Typography>
                  {[1, 2].map(index => (
                    <Typography key={index} component="li" variant="body2">
                      {main ? t(`regime.tests.${main}.${index}`, { up: fmt(levels.up), ma5: fmt(levels.ma5), ma20: fmt(levels.ma20) }) :
                        t(`regime.counterText.${index}`)}
                    </Typography>
                  ))}
                </Box>
              </>
            ) : <Typography variant="body2" color={colors.textMuted}>{t("regime.noData")}</Typography>}
          </Section>
          <Typography component="p" variant="caption" color={colors.textMuted}>{t("regime.notes")}</Typography>
        </>
      )}
    </Stack>
  );
}
