import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Box, Button, IconButton, Paper, Stack, Typography } from "@mui/material";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import { useTranslation } from "react-i18next";
import {
  CartesianGrid, ComposedChart, Customized, Line, ReferenceArea, ReferenceDot, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import BaseCandlestickRectangle from "../../../components/RechartCustoms/BaseCandlestickRectangle";
import { DealsContext } from "../../../context/DealsContext";
import { normalizeLanguage } from "../../../i18n";
import { detectGaps, GapType, isGapFilled } from "../../../utils/detectGaps";
import { formatMarketTime } from "../../../utils/marketAnalysis";
import { gapRetracement, type ManualHigh } from "./gapRetracement";
import ReboundLines, { levelColors } from "./ReboundLines";

const candleKeys = ["h", "c", "l", "o"] as const;

export default function GapRetracementChart() {
  const bars = useContext(DealsContext);
  const { t, i18n } = useTranslation();
  const price = new Intl.NumberFormat(normalizeLanguage(i18n.resolvedLanguage), { maximumFractionDigits: 4 });
  const plot = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; end: number; pixelsPerBar: number }>();
  const [count, setCount] = useState(72);
  const [cutoff, setCutoff] = useState<number>();
  const [manualHigh, setManualHigh] = useState<ManualHigh>();
  const [direction, setDirection] = useState<GapType>();
  const last = bars.length - 1;
  const cutoffIndex = cutoff === undefined ? -1 : bars.findIndex(bar => bar.t >= cutoff);
  const end = cutoffIndex < 0 ? last : cutoffIndex;
  const history = useMemo(() => bars.slice(0, end + 1), [bars, end]);
  const visible = useMemo(() => history.slice(-count), [history, count]);
  const gaps = useMemo(() => {
    const indexByDate = new Map(bars.map((bar, index) => [bar.t, index]));
    return detectGaps(bars, 0).reverse().map(gap => {
      const index = indexByDate.get(gap.date)!;
      const { fillDate } = isGapFilled(gap, bars.slice(index + 1));
      return { ...gap, startDate: bars[index - 1].t, fillDate };
    });
  }, [bars]);
  const { support, resistance } = useMemo(() => {
    const current = history[end];
    if (!current) return {};
    const candidates = gaps.filter(gap => gap.date <= current.t).flatMap(gap => {
      const result = gapRetracement(gap, history, manualHigh);
      if (result.status !== "broken") return [{ gap, result, invalidated: false }];
      if (result.brokenDate !== current.t) return [];
      const previous = gapRetracement(gap, history.slice(0, -1), manualHigh);
      // Keep the just-invalidated wave on the break candle for replay.
      return previous.status === "ready" ? [{ gap, result: previous, invalidated: true }] : [];
    });
    const support = candidates.filter(item => item.gap.type === GapType.UP)
      .sort((a, b) => (b.result.turnDate ?? 0) - (a.result.turnDate ?? 0))[0];
    const resistance = candidates.filter(item => item.gap.type === GapType.DOWN)
      .sort((a, b) => a.gap.low - b.gap.low)[0];
    return { support, resistance };
  }, [gaps, history, end, manualHigh]);
  const canSwitch = support?.result.status === "ready" && resistance?.result.status === "ready";
  const autoFalls = resistance?.result.status === "ready" && (
    support?.result.status !== "ready" || resistance.result.turnDate >= support.result.turnDate
  );
  const falling = canSwitch && direction !== undefined ? direction === GapType.DOWN : autoFalls;
  const selection = falling ? resistance : support ?? resistance;
  const result = selection?.result;
  const rebound = result?.status === "ready" ? result : undefined;
  const invalidated = selection?.invalidated ?? false;

  function moveTo(index: number) {
    setCutoff(index >= last ? undefined : bars[Math.max(0, index)].t);
  }

  useEffect(() => {
    const node = plot.current;
    if (!node) return;
    let horizontal = 0;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      event.stopPropagation();
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        horizontal += event.deltaX;
        const step = Math.trunc(horizontal / 12);
        if (!step) return;
        horizontal -= step * 12;
        setCutoff(current => {
          const index = current === undefined ? last : bars.findIndex(bar => bar.t >= current);
          return index + step >= last ? undefined : bars[Math.max(0, index + step)].t;
        });
      } else {
        setCount(value => Math.max(20, Math.min(bars.length, value + Math.sign(event.deltaY) * 4)));
      }
    }
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [bars, last]);

  const current = history[end];
  if (!current) return null;
  const first = visible[0].t;
  const highOutsideView = !falling && rebound && rebound.highDate < first;
  const mainLevels = rebound?.levels.slice(1, 4) ?? [];
  const nextLevel = invalidated ? undefined : mainLevels.find(level => level.hitDate === undefined);
  const isHistory = end < last;
  const closeLabel = t(isHistory ? "gapRetracement.pastClose" : "gapRetracement.latestClose");

  return (
    <Stack component="section" aria-label={t("Pages.Detail.charts.gap_rebound.title")}
      onWheel={event => {
        if (event.currentTarget.scrollHeight > event.currentTarget.clientHeight) event.stopPropagation();
      }}
      spacing={1.5} sx={{ width: "100%", height: "100%", minHeight: 0, overflow: "auto",
        px: { xs: 1, sm: 2 }, py: 1.5, fontVariantNumeric: "tabular-nums" }}>
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1.5}>
        {support && <Typography variant="body2" color="#ff9699">
          {t("gapRetracement.support", { range: `${price.format(support.gap.low)}～${price.format(support.gap.high)}` })}
        </Typography>}
        {resistance && <Typography variant="body2" color="#95de64">
          {t("gapRetracement.resistance", {
            range: `${price.format(resistance.gap.low)}～${price.format(resistance.gap.high)}`,
          })}
        </Typography>}
        {invalidated && <Typography role="status" variant="body2" color="#ff9699">
          {t(falling ? "gapRetracement.resistanceFilled" : "gapRetracement.invalidated")}
        </Typography>}
        <Stack direction="row" gap={2} sx={{ ml: "auto" }}>
          <Box>
            <Typography variant="caption" color="text.secondary">{closeLabel}</Typography>
            <Typography fontWeight={700}>{price.format(current.c)}</Typography>
          </Box>
          {rebound && <Box>
            <Typography variant="caption" color="text.secondary">
              {t(falling ? "gapRetracement.pullbackLow" : "gapRetracement.reboundHigh")}
            </Typography>
            <Typography fontWeight={700}>{price.format(rebound.furthestPrice)}</Typography>
          </Box>}
        </Stack>
      </Stack>

      <Box ref={plot}
        sx={{ flex: "1 0 240px", minWidth: 0, bgcolor: "#121d2a", borderRadius: 2,
          cursor: "grab", touchAction: "pan-y", userSelect: "none", "&:active": { cursor: "grabbing" } }}
        onPointerDown={event => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const width = Math.max(100, event.currentTarget.clientWidth - (rebound ? 235 : 90));
          drag.current = { x: event.clientX, end, pixelsPerBar: width / visible.length };
        }}
        onPointerMove={event => {
          if (!drag.current) return;
          const delta = drag.current.x - event.clientX;
          moveTo(drag.current.end + Math.round(delta / drag.current.pixelsPerBar));
        }}
        onLostPointerCapture={() => { drag.current = undefined; }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={visible} margin={{ top: 19, right: rebound ? 162 : 15, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 4" strokeOpacity={0.14} />
            <XAxis dataKey="t" tickFormatter={formatMarketTime} minTickGap={28}
              padding={{ left: 8, right: 25 }} tick={{ fill: "#a5b5c9", fontSize: 11 }} />
            <YAxis width={72} domain={["auto", "auto"]} tickFormatter={price.format}
              tick={{ fill: "#a5b5c9", fontSize: 11 }} />
            <Tooltip labelFormatter={formatMarketTime} formatter={value => price.format(Number(value))}
              contentStyle={{ background: "#101923", borderColor: "#35445a", borderRadius: 8 }}
              itemStyle={{ color: "#e4edf9" }} isAnimationActive={false} />
            {candleKeys.map(key => (
              <Line key={key} dataKey={key} name={t(`gapRetracement.${key}`)}
                stroke="transparent" dot={false} activeDot={false} isAnimationActive={false} />
            ))}
            {gaps.map(gap => {
              if (gap.date > current.t) return null;
              const fillDate = gap.fillDate !== undefined && gap.fillDate <= current.t ? gap.fillDate : undefined;
              const filled = fillDate !== undefined;
              const isSupport = gap.date === support?.gap.date;
              if (!filled && gap.type === GapType.UP && !isSupport) return null;

              const start = Math.max(first, gap.startDate);
              const stop = fillDate ?? current.t;
              if (stop <= start) return null;

              const color = gap.type === GapType.DOWN ? "#52c41a" : "#fa666d";
              const extendDomain = gap.date >= first || isSupport || gap.date === resistance?.gap.date;
              return <ReferenceArea key={gap.date}
                className={`gap-zone gap-zone--${gap.type} gap-zone--${filled ? "filled" : "unfilled"}`}
                x1={start} x2={stop} y1={gap.low} y2={gap.high}
                ifOverflow={extendDomain ? "extendDomain" : "hidden"}
                fill={color} fillOpacity={filled ? 0.05 : 0.16}
                stroke={color} strokeDasharray="4 3" strokeOpacity={filled ? 0.28 : 0.8}
                pointerEvents="none" />;
            })}
            <Customized component={BaseCandlestickRectangle} />
            {rebound && Math.min(rebound.highDate, rebound.lowDate) >= first && (
              <ReferenceLine
                className="rebound-decline"
                segment={[
                  falling ? { x: rebound.lowDate, y: rebound.low } : { x: rebound.highDate, y: rebound.high },
                  falling ? { x: rebound.highDate, y: rebound.high } : { x: rebound.lowDate, y: rebound.low },
                ]}
                stroke="#b7d9ff"
                strokeDasharray="5 4"
                strokeWidth={1.5}
                pointerEvents="none"
              />
            )}
            {rebound && (falling ? rebound.lowDate : rebound.highDate) < first &&
              <ReferenceDot y={falling ? rebound.low : rebound.high} x={first}
              r={0} ifOverflow="extendDomain" />}
            {rebound && rebound.lowDate >= first && <ReferenceDot y={rebound.low} x={rebound.lowDate} r={4} fill="#ff8387" />}
            {selection && rebound && <Customized component={
              <ReboundLines rebound={rebound} formatPrice={price.format} visible={visible}
                invalidated={invalidated} nextRatio={nextLevel?.ratio}
                onHighChange={date => setManualHigh({ gapDate: selection.gap.date, touchDate: rebound.touchDate, date })} />
            } />}
          </ComposedChart>
        </ResponsiveContainer>
      </Box>

      <Stack direction="row" alignItems="center" gap={0.5} flexWrap="wrap">
        <Typography variant="body2" sx={{ mr: "auto", color: isHistory ? "#ffca7b" : "text.secondary" }} aria-live="polite">
          {t(isHistory ? "gapRetracement.asOf" : "gapRetracement.latest", { date: formatMarketTime(current.t) })}
        </Typography>
        <IconButton size="small" aria-label={t("gapRetracement.previous")} disabled={end === 0} onClick={() => moveTo(end - 1)}>
          <ChevronLeft />
        </IconButton>
        <IconButton size="small" aria-label={t("gapRetracement.next")} disabled={!isHistory} onClick={() => moveTo(end + 1)}>
          <ChevronRight />
        </IconButton>
        <Button size="small" disabled={!isHistory} onClick={() => moveTo(last)}>{t("gapRetracement.reset")}</Button>
      </Stack>

      {rebound ? (
        <>
          {(canSwitch || falling) && <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
            {canSwitch ? (
              [GapType.UP, GapType.DOWN].map(type => (
                <Button key={type} size="small" variant={(falling ? GapType.DOWN : GapType.UP) === type ? "contained" : "text"}
                  aria-pressed={(falling ? GapType.DOWN : GapType.UP) === type} onClick={() => setDirection(type)}>
                  {t(type === GapType.DOWN ? "gapRetracement.pullback" : "gapRetracement.rebound")}
                </Button>
              ))
            ) : falling && <Typography variant="body2">{t("gapRetracement.pullback")}</Typography>}
          </Stack>}
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 1 }}>
            {mainLevels.map((level, index) => (
              <Paper key={level.ratio} variant="outlined" sx={{
                bgcolor: "#142030", borderColor: level === nextLevel ? levelColors[index + 1] : undefined,
                px: { xs: 1, sm: 1.75 }, py: 1,
              }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={0.5}>
                  <Typography variant="body2" fontWeight={700} color={levelColors[index + 1]}>
                    {t(`gapRetracement.stage${index + 1}`)} · {level.ratio}
                  </Typography>
                  <Typography variant="caption" color={
                    level.hitDate ? "#6ce2c6" : level === nextLevel ? levelColors[index + 1] : "text.secondary"
                  }>
                    {t(level.hitDate ? "gapRetracement.hit"
                      : level === nextLevel ? "gapRetracement.nextTarget" : "gapRetracement.waiting")}
                  </Typography>
                </Stack>
                <Typography fontSize={{ xs: 16, sm: 21 }} fontWeight={750}>{price.format(level.price)}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {level.hitDate ? formatMarketTime(level.hitDate)
                    : !invalidated && t("gapRetracement.distance", { distance: price.format(
                      falling ? current.c - level.price : level.price - current.c,
                    ) })}
                </Typography>
              </Paper>
            ))}
          </Box>
          <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
            <Typography variant="caption" color="text.secondary">
              {t(falling ? "gapRetracement.pullbackAnchors" : "gapRetracement.anchors", {
                high: price.format(rebound.high), highDate: formatMarketTime(rebound.highDate),
                low: price.format(rebound.low), lowDate: formatMarketTime(rebound.lowDate),
              })}
            </Typography>
            {highOutsideView && (
              <Button size="small" onClick={() => {
                const index = history.findIndex(bar => bar.t === rebound.highDate);
                setCount(history.length - index);
              }}>{t("gapRetracement.showHigh")}</Button>
            )}
            {!invalidated && rebound.manual && (
              <Button size="small" onClick={() => setManualHigh(undefined)}>{t("gapRetracement.restore")}</Button>
            )}
            {!falling && !invalidated && !highOutsideView && !rebound.manual && (
              <Typography variant="caption" color="#80b7ff">{t("gapRetracement.dragHigh")}</Typography>
            )}
          </Stack>
        </>
      ) : (
        <Typography role="status" variant="body2" color="text.secondary">
          {t(result?.status === "untested" && !support ? "gapRetracement.resistanceUntested"
            : `gapRetracement.${result?.status ?? "noGaps"}`)}
        </Typography>
      )}
    </Stack>
  );
}
