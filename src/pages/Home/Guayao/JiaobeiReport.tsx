import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { Box, Button, Stack, Typography, useMediaQuery } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "../../../i18n";
import { semanticTokens } from "../../../theme";
import { formatMarketTime } from "../../../utils/marketAnalysis";
import { jiaobeiPeriods, type JiaobeiSnapshot } from "./jiaobei";
import type { analyzeRegime, SwingSide } from "./regime";
import { ScenarioCards } from "./ScenarioCards";

const { analysis } = semanticTokens;
const upTone = "#ff9c90";
const downTone = "#84e2ad";
const panel = { p: { xs: 2.5, sm: 3.5 }, border: `1px solid ${analysis.borderSubtle}`, borderRadius: "12px", bgcolor: analysis.panel };
const castDuration = 930;

export type MasterTwoCast = {
  master: "two";
  snapshot: JiaobeiSnapshot;
  side: SwingSide;
  background: {
    action: ReturnType<typeof analyzeRegime>["action"] | undefined;
    note: string;
    levels?: {
      reference: number;
      basis: "hour" | "session";
      entry: { low: number; high: number } | undefined;
      invalidation: number;
      target: number;
    };
  };
};

export type MasterOneCast = {
  master: "one";
  snapshot: JiaobeiSnapshot;
  reversal?: { direction: "up" | "down"; price: number; date: number; remaining?: number };
};

export function JiaobeiReport({ cast, onBack }: { cast: MasterOneCast | MasterTwoCast; onBack: () => void }) {
  const { t, i18n } = useTranslation();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [finished, setFinished] = useState(false);
  const animating = !finished && !reducedMotion;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!animating) {
      heading.current?.focus();
      return;
    }
    const fallback = window.setTimeout(() => setFinished(true), castDuration + 150);
    return () => window.clearTimeout(fallback);
  }, [animating]);

  const { snapshot, master } = cast;
  const background = master === "two" ? cast.background : undefined;
  const reversal = master === "one" ? cast.reversal : undefined;
  const language = normalizeLanguage(i18n.resolvedLanguage);
  const number = new Intl.NumberFormat(language);
  const taipeiTime = (value: number) => new Intl.DateTimeFormat(language, {
    timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(value);
  const replayTime = new Intl.DateTimeFormat(language, { timeZone: "Asia/Taipei", dateStyle: "short", timeStyle: "short" });
  const points = (value: number) => t("guayao.points", { price: number.format(value) });
  const { price, range, direction } = snapshot;
  const location = range && (price > range.high ? "above" : price < range.low ? "below" : "inside");
  const changes = Object.values(snapshot.changes);
  const mixed = changes.some(value => value !== undefined && value > 0) && changes.some(value => value !== undefined && value < 0);
  const motion = direction !== "wait" ? direction : mixed ? "mixed" : "weak";
  const action = background?.action;
  const actionLabel = action === "hold" ? "regime.swing.short.actions.hold" : action ? `regime.actions.${action}` : "regime.loading";
  const selection = master === "two" ? t(`jiaobei.report.side.${cast.side}`) : undefined;
  const observed = snapshot.mode === "live"
    ? t("jiaobei.observed", { at: taipeiTime(snapshot.at), until: taipeiTime(snapshot.until) })
    : t("jiaobei.replay", { time: replayTime.format(snapshot.quotedAt) });
  const headline = master === "two" ? t(`jiaobei.report.headline.${cast.side}.${direction}`) :
    reversal?.remaining === 0 ? t(`jiaobei.report.first.reached.${reversal.direction}`) :
      t(`jiaobei.report.first.headline.${direction}`);

  if (animating) {
    return (
      <Stack sx={{
        ...panel, justifyContent: "center", alignItems: "center", minHeight: { xs: 285, sm: 350 },
        bgcolor: "#1d2526", background: "radial-gradient(ellipse at 50% 70%, #37403b, #1d2526 65%)",
      }}>
        <Box role="img" aria-label={t("jiaobei.report.animationLabel")} onAnimationEnd={() => setFinished(true)} sx={{
          perspective: "600px", display: "flex", alignItems: "center", justifyContent: "center", gap: { xs: 3, sm: 5 }, height: 145,
          "@keyframes jiaobei-toss": {
            "0%": { transform: "translateY(30px) rotateZ(0deg) rotateX(0deg)", opacity: 0.65 },
            "36%": { transform: "translateY(-46px) rotateZ(var(--spin)) rotateX(300deg)", opacity: 1 },
            "75%": { transform: "translateY(28px) rotateZ(var(--rest)) rotateX(710deg)" },
            "86%": { transform: "translateY(18px) rotateZ(var(--rest)) rotateX(725deg)" },
            "100%": { transform: "translateY(26px) rotateZ(var(--rest)) rotateX(720deg)" },
          },
        }}>
          {([[-95, -24], [105, 152]] as const).map(([spin, rest]) => (
            <Box key={spin} sx={{
              "--spin": `${spin}deg`, "--rest": `${rest}deg`, width: { xs: 72, sm: 94 }, height: { xs: 37, sm: 49 },
              borderRadius: "0 0 55% 55% / 0 0 100% 100%", border: "1px solid #f1ad87",
              background: spin < 0 ? "linear-gradient(170deg,#e68058,#a83527 78%)" : "linear-gradient(15deg,#963427,#d36c48 80%)",
              boxShadow: "inset 0 3px 5px #ffe4bd50, 0 6px 9px #080e0b7a",
              animation: `jiaobei-toss ${castDuration}ms cubic-bezier(.3,.08,.42,1) both`,
            }} />
          ))}
        </Box>
        <Typography role="status" variant="body2" color={analysis.textMuted}>{t("jiaobei.report.casting")}</Typography>
      </Stack>
    );
  }

  return (
    <Stack component="article" aria-labelledby="jiaobei-report-title" spacing={2.5}>
      <Button onClick={onBack} startIcon={<ArrowBackIcon />} sx={{ alignSelf: "flex-start", color: analysis.text, textTransform: "none" }}>
        {t(master === "one" ? "jiaobei.report.first.back" : "jiaobei.report.back")}
      </Button>
      <Box component="header" sx={{ ...panel, borderColor: "#49685f", background: "linear-gradient(130deg,#293e36,#1a2725 75%)" }}>
        <Typography ref={heading} id="jiaobei-report-title" component="h1" tabIndex={-1}
          sx={{ fontSize: { xs: "1.55rem", sm: "2rem" }, fontWeight: 850 }}>
          {t(master === "one" ? "jiaobei.report.first.title" : "jiaobei.report.title")}
        </Typography>
        <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 0.75 }}>
          {selection ? `${selection} · ${observed}` : observed}
        </Typography>
        <Typography component="p" sx={{ mt: 2, fontSize: { xs: "1.2rem", sm: "1.55rem" }, fontWeight: 800,
          color: direction === "up" ? upTone : direction === "down" ? downTone : analysis.text }}>
          {headline}
        </Typography>
        <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 0.75 }}>{t(`jiaobei.report.momentum.${motion}`)}</Typography>
      </Box>

      <Box component="section" aria-labelledby="jiaobei-report-market" sx={panel}>
        <Typography id="jiaobei-report-market" component="h2" fontWeight={800}>{t("jiaobei.report.locationTitle")}</Typography>
        <Stack direction="row" gap={1.5} alignItems="baseline" flexWrap="wrap" sx={{ mt: 1 }}>
          <Typography sx={{ fontWeight: 850, fontSize: "1.45rem", fontVariantNumeric: "tabular-nums" }}>{points(price)}</Typography>
          <Typography variant="body2" color={analysis.textMuted}>
            {t("jiaobei.report.quote", { session: t(`regime.${snapshot.session}`), time: taipeiTime(snapshot.quotedAt) })}
          </Typography>
        </Stack>
        {range && location ? (
          <>
            <Typography variant="body2" sx={{ mt: 1 }}>
              {t("jiaobei.report.range", { low: number.format(range.low), high: number.format(range.high) })}
            </Typography>
            <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 0.5 }}>
              {t(`jiaobei.report.location.${location}`, {
                toLow: number.format(Math.abs(price - range.low)), toHigh: number.format(Math.abs(price - range.high)),
              })}
            </Typography>
          </>
        ) : <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 1 }}>{t("jiaobei.report.noRange")}</Typography>}
      </Box>

      <Box component="section" aria-labelledby="jiaobei-report-outlook" sx={panel}>
        <Typography id="jiaobei-report-outlook" component="h2" fontWeight={800}>
          {t(snapshot.mode === "live" ? "jiaobei.report.outlookTitle" : "jiaobei.report.replayOutlookTitle")}
        </Typography>
        <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 0.75, mb: range ? 2 : 0 }}>
          {t(range ? "jiaobei.report.outlookHelp" : "jiaobei.report.outlookUnavailable")}
        </Typography>
        {range && (
          <ScenarioCards items={([
            ["up", upTone], ["inside", analysis.text], ["down", downTone],
          ] as const).map(([id, color]) => ({
            id, color, title: t(`jiaobei.report.scenario.${id}.title`),
            detail: t(`jiaobei.report.scenario.${id}.detail`, {
              low: number.format(range.low), high: number.format(range.high),
              effect: id === "inside" ? "" : master === "two" ? t(`jiaobei.report.effect.${cast.side}.${id}`) :
                reversal?.direction === id && reversal.remaining !== undefined
                  ? t("jiaobei.report.first.watchNext", { price: number.format(reversal.price) })
                  : t(`jiaobei.report.first.effect.${id}`),
            }),
          }))} />
        )}
      </Box>

      <Box component="section" aria-labelledby="jiaobei-report-evidence" sx={panel}>
        <Typography id="jiaobei-report-evidence" component="h2" fontWeight={800}>{t("jiaobei.report.evidenceTitle")}</Typography>
        <Box component="dl" sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" }, mb: 0 }}>
          {jiaobeiPeriods.map(period => {
            const delta = snapshot.changes[period];
            const trend = delta === undefined ? "missing" : delta > 0 ? "up" : delta < 0 ? "down" : "flat";
            return (
              <Box key={period} sx={{ bgcolor: analysis.inset, p: 1.5, borderRadius: "8px" }}>
                <Typography component="dt" variant="body2" fontWeight={750}>{t(`jiaobei.period.${period}`)}</Typography>
                <Typography component="dd" variant="body2" color={analysis.textMuted} sx={{ m: 0.5, ml: 0 }}>
                  {t(`jiaobei.report.evidence.${trend}`, { change: delta === undefined ? "" : number.format(Math.abs(delta)) })}
                </Typography>
              </Box>
            );
          })}
        </Box>
        <Typography variant="caption" component="p" color={analysis.textMuted} sx={{ mt: 1 }}>{t("jiaobei.report.dailyBasis")}</Typography>
      </Box>

      {master === "one" ? (
        <Box component="section" aria-labelledby="jiaobei-report-reversal" sx={panel}>
          <Typography id="jiaobei-report-reversal" component="h2" fontWeight={800}>{t("jiaobei.report.first.reversalTitle")}</Typography>
          {reversal ? (
            <>
              <Typography variant="body2" sx={{ mt: 1, fontWeight: 750 }}>
                {t(`jiaobei.report.first.level.${reversal.direction}`, {
                  price: number.format(reversal.price), date: formatMarketTime(reversal.date),
                })}
              </Typography>
              <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 0.75 }}>
                {reversal.remaining === undefined ? t("jiaobei.report.first.unaligned") :
                  reversal.remaining === 0 ? t("jiaobei.report.first.reachedNote") :
                    t("jiaobei.report.first.remaining", { points: number.format(reversal.remaining) })}
              </Typography>
              <Typography variant="caption" component="p" color={analysis.textMuted} sx={{ mt: 0.75 }}>
                {t("jiaobei.report.first.closeConfirms")}
              </Typography>
            </>
          ) : <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 1 }}>{t("jiaobei.report.first.noLevel")}</Typography>}
        </Box>
      ) : background && (
      <Box component="section" aria-labelledby="jiaobei-report-swing" sx={panel}>
        <Typography id="jiaobei-report-swing" component="h2" fontWeight={800}>{t("jiaobei.report.swingTitle")}</Typography>
        {snapshot.mode === "replay" && (
          <Typography variant="caption" color={analysis.textMuted}>{t("jiaobei.report.replaySwingBasis")}</Typography>
        )}
        <Typography variant="body2" sx={{ mt: 1 }}>{t(actionLabel)} · {background.note}</Typography>
        {background.levels && (
          <>
            <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 0.75 }}>
              {t(`jiaobei.report.basis.${background.levels.basis}`, { price: number.format(background.levels.reference) })}
            </Typography>
            <Typography variant="body2" sx={{ mt: 1 }}>
              {background.levels.entry
                ? t("jiaobei.report.swingRange", { low: number.format(background.levels.entry.low), high: number.format(background.levels.entry.high) })
                : t("jiaobei.report.noSwingRange")}
            </Typography>
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              {t(`jiaobei.report.swingLevels.${cast.side}`, { invalidation: number.format(background.levels.invalidation), target: number.format(background.levels.target) })}
            </Typography>
          </>
        )}
      </Box>
      )}
    </Stack>
  );
}
