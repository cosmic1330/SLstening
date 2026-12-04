import { Box, Stack, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "../../../i18n";
import { semanticTokens } from "../../../theme";
import { formatMarketTime } from "../../../utils/marketAnalysis";
import type { MarketPhase } from "./analysis";
import type { TxDailyBar } from "./txDaily";

const { analysis, market } = semanticTokens;
const closeColor = "#80d9c6";
// Forecast.direction describes the original trend, so the reversal runs in the opposite direction.
export const reversalColors = { up: market.loss, down: market.gain };
type OriginalDirection = keyof typeof reversalColors;

function marketPhaseColor(phase?: MarketPhase) {
  return phase && phase.position >= 3 ? reversalColors[phase.reference.direction] : closeColor;
}

export function ReversalLabel({ direction, watching = false }: { direction: OriginalDirection; watching?: boolean }) {
  const { t } = useTranslation();
  const color = reversalColors[direction];
  const label = t(`guayao.reversal.${direction}`);
  return (
    <Typography component="span" variant="caption" sx={{
      alignSelf: "center", display: "inline-block", px: 1.25, py: 0.25, fontWeight: 750, color,
      border: `1px solid ${alpha(color, 0.35)}`, borderRadius: "6px", bgcolor: alpha(color, 0.1),
    }}>
      {watching ? t("guayao.reversalWatch", { direction: label }) : label}
    </Typography>
  );
}

export function MarketPhaseReading({ phase, assessable, latest }: {
  phase?: MarketPhase;
  assessable: boolean;
  latest?: TxDailyBar;
}) {
  const { t, i18n } = useTranslation();
  const levelsId = useId();
  const phaseId = useId();
  const number = new Intl.NumberFormat(normalizeLanguage(i18n.resolvedLanguage));
  const steps = Array.from({ length: 6 }, (_, index) => t(`guayao.phase.steps.${index}`));
  const color = marketPhaseColor(phase);
  const confirmed = phase?.position === 5 ? phase.reference : undefined;
  const levelTile = { bgcolor: analysis.inset, borderRadius: "6px", px: 3, py: 2.5, minWidth: 0 };

  return (
    <Box sx={{
      gridArea: "levels", minWidth: 0, px: { xs: 4, sm: 5 }, py: 4, bgcolor: "#152125",
      borderTop: { xs: `1px solid ${analysis.dividerSubtle}`, md: 0 },
    }}>
      <Box component="section" aria-labelledby={levelsId}>
        <Typography id={levelsId} component="h3" variant="body2" fontWeight={750} sx={{ color: analysis.textMuted, mb: 2 }}>
          {t(confirmed ? "guayao.keyLevels.confirmed" : "guayao.keyLevels.title")}
        </Typography>
        <Box component="dl" sx={{ display: "grid", gridTemplateColumns: confirmed ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: 2, m: 0 }}>
          {latest && (
            <Box sx={levelTile}>
              <Typography component="dt" variant="caption" color={analysis.textMuted}>
                {t(confirmed ? "guayao.keyLevels.confirmedClose" : "guayao.latestClose")}
              </Typography>
              <Box component="dd" sx={{ m: 0 }}>
                <Typography sx={{ my: 0.5, fontSize: { xs: "1rem", sm: "1.25rem" },
                  overflowWrap: "anywhere", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
                  {t("guayao.points", { price: number.format(latest.c - latest.adjustment) })}
                </Typography>
                <Typography component="time" dateTime={formatMarketTime(latest.t)} variant="caption" color={analysis.textMuted}>
                  {formatMarketTime(latest.t)}
                </Typography>
              </Box>
            </Box>
          )}
          {confirmed && (
            <Box sx={levelTile}>
              <Typography component="dt" variant="caption" color={reversalColors[confirmed.direction]} fontWeight={750}>
                {t("guayao.keyLevels.confirmedThreshold", { direction: t(`guayao.reversal.${confirmed.direction}`) })}
              </Typography>
              <Box component="dd" sx={{ m: 0 }}>
                <Typography sx={{ my: 0.5, color: reversalColors[confirmed.direction], fontSize: { xs: "1rem", sm: "1.25rem" },
                  overflowWrap: "anywhere", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
                  {t("guayao.points", { price: number.format(confirmed.price) })}
                </Typography>
                <Typography component="time" dateTime={formatMarketTime(confirmed.date)} variant="caption" color={analysis.textMuted}>
                  {t("guayao.keyLevels.setAt", { date: formatMarketTime(confirmed.date) })}
                </Typography>
              </Box>
            </Box>
          )}
          {!latest && (
            <Box sx={levelTile}>
              <Typography component="dt" variant="caption" color={analysis.textMuted}>{t("guayao.latestClose")}</Typography>
              <Typography component="dd" variant="body2" sx={{ m: 0, mt: 0.5 }}>{t("guayao.keyLevels.pending")}</Typography>
            </Box>
          )}
        </Box>
      </Box>

      <Box component="section" aria-labelledby={phaseId} sx={{ mt: 4, pt: 3, borderTop: `1px solid ${analysis.dividerSubtle}` }}>
        <Typography id={phaseId} component="h3" variant="body2" color={analysis.textMuted} fontWeight={750} sx={{ mb: 2 }}>
          {t("guayao.phase.title")}
        </Typography>
        <Box component="ol" role="list" aria-label={t("guayao.phase.stepsLabel")} sx={{ display: "grid", listStyle: "none",
          gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(3, minmax(0, 1fr))" }, p: 0, m: 0, gap: 1.5 }}>
          {steps.map((step, index) => {
            const active = index === phase?.position;
            return (
              <Box component="li" key={step} aria-current={active ? "step" : undefined} sx={{
                display: "flex", alignItems: "baseline", gap: 1,
                border: `1px solid ${active ? color : analysis.dividerSubtle}`, borderRadius: "6px",
                px: 1.5, py: 1, color: active ? color : analysis.textMuted, bgcolor: active ? alpha(color, 0.1) : analysis.inset,
              }}>
                <Typography component="span" variant="caption" aria-hidden="true" sx={{ fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{index + 1}</Typography>
                <Typography component="span" variant="caption" fontWeight={active ? 750 : 500} sx={{ overflowWrap: "anywhere" }}>{step}</Typography>
              </Box>
            );
          })}
        </Box>
        {phase ? (
          <>
            <Stack direction="row" flexWrap="wrap" gap={2} sx={{ mt: 2.5, mb: 1 }}>
              <Typography component="h4" sx={{ color, fontSize: "1.15rem", fontWeight: 800 }}>
                {t("guayao.phase.current", { line: t(`guayao.phase.lines.${phase.position}`), step: steps[phase.position] })}
              </Typography>
              {phase.position >= 3 && <ReversalLabel direction={phase.reference.direction} watching={!confirmed} />}
            </Stack>
            <Typography variant="body2" sx={{ lineHeight: 1.65 }}>
              {t(`guayao.phase.reason.${phase.position}`, {
                trend: t(`guayao.phase.trend.${phase.reference.direction}`),
                sessions: phase.sessions,
                counter: t(`guayao.phase.counter.${phase.reference.direction}`),
              })}
            </Typography>
          </>
        ) : (
          <Typography variant="body2" sx={{ mt: 2.5, lineHeight: 1.65 }}>{t(assessable ? "guayao.phase.unclear" : "guayao.phase.waiting")}</Typography>
        )}
      </Box>
    </Box>
  );
}
