import {
  Box,
  Button,
  CircularProgress,
  Container,
  Menu,
  Slider,
  Typography,
} from "@mui/material";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Customized,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import BaseCandlestickRectangle from "../../../components/RechartCustoms/BaseCandlestickRectangle";
import { DEFAULT_INDICATOR_SETTINGS } from "../../../account/snapshot";
import { supertrendBandThreshold } from "../../../cls_tools/supertrend";
import { DealsContext } from "../../../context/DealsContext";
import useIndicatorSettings from "../../../hooks/useIndicatorSettings";
import { UrlTaPerdOptions } from "../../../types";
import { calculateIndicators } from "../../../utils/indicatorUtils";
import ChartTooltip from "../Tooltip/ChartTooltip";
import useToolbarSettings from "../GlassBar/useToolbarSettings";
import { isDetailIntradayPeriod } from "../detailPeriods";
import { detailIndicatorScope } from "../indicatorFocus";

const supertrendColor = "#589bf3";
const bandThresholdColor = "#ffc27a";

const BuyArrow = (props: any) => {
  const { cx, cy } = props;
  if (!cx || !cy) return null;
  return (
    <g>
      <path
        d={`M${cx},${cy + 5} L${cx - 5},${cy + 13} L${cx + 5},${cy + 13} Z`}
        fill="#f44336"
        stroke="#c62828"
      />
      <text
        x={cx}
        y={cy + 24}
        textAnchor="middle"
        fill="#f44336"
        fontSize="10px"
      >
        進場
      </text>
    </g>
  );
};

const ExitArrow = (props: any) => {
  const { cx, cy } = props;
  if (!cx || !cy) return null;
  return (
    <g>
      <path
        d={`M${cx},${cy - 5} L${cx - 5},${cy - 13} L${cx + 5},${cy - 13} Z`}
        fill="#4caf50"
        stroke="#2e7d32"
      />
      <text
        x={cx}
        y={cy - 16}
        textAnchor="middle"
        fill="#4caf50"
        fontSize="10px"
      >
        出場
      </text>
    </g>
  );
};

export default function ATR({
  symbol,
  perd,
  visibleCount,
  setVisibleCount,
  rightOffset,
  setRightOffset,
}: {
  symbol?: string;
  perd?: UrlTaPerdOptions;
  visibleCount: number;
  setVisibleCount: React.Dispatch<React.SetStateAction<number>>;
  rightOffset: number;
  setRightOffset: React.Dispatch<React.SetStateAction<number>>;
}) {
  const { t } = useTranslation();
  const { settings, updateSetting, resetSettings } = useIndicatorSettings();
  const atrLengthKey = isDetailIntradayPeriod(perd) ? "atrLenIntraday" : "atrLen";
  const atrLength = settings[atrLengthKey];
  const atrLengthLabel = t(`settings.indicator.${atrLengthKey}`);
  const atrMultiplier = perd === UrlTaPerdOptions.Hour ? settings.atrMultHourly : settings.atrMult;
  const deals = useContext(DealsContext);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  useToolbarSettings(setAnchorEl);
  const handleCloseSettings = () => {
    setAnchorEl(null);
  };

  // Zoom & Pan Control
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);
  const lastX = useRef(0);

  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const delta = Math.sign(e.deltaY);
      const step = 4;
      setVisibleCount((prev) => {
        const next = prev + delta * step;
        const minBars = 30;
        const maxBars = deals.length > 0 ? deals.length : 1000;
        if (next < minBars) return minBars;
        if (next > maxBars) return maxBars;
        return next;
      });
    };

    const handleMouseDown = (e: MouseEvent) => {
      isDragging.current = true;
      lastX.current = e.clientX;
      e.preventDefault();
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging.current) return;
      e.preventDefault();
      const deltaX = e.clientX - lastX.current;
      const sensitivity = visibleCount / (container.clientWidth || 500);
      const barDelta = Math.round(deltaX * sensitivity * 1.5);
      if (barDelta === 0) return;
      setRightOffset((prev) => {
        let next = prev + barDelta;
        if (next < 0) next = 0;
        const maxOffset = Math.max(0, deals.length - visibleCount);
        if (next > maxOffset) next = maxOffset;
        return next;
      });
      lastX.current = e.clientX;
    };

    const handleMouseUp = () => {
      isDragging.current = false;
    };

    container.addEventListener("wheel", handleWheel, { passive: false });
    container.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);

    return () => {
      container.removeEventListener("wheel", handleWheel);
      container.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [deals.length, visibleCount]);

  const allPoints = useMemo(() => {
    if (!deals || deals.length === 0) return [];
    const basePoints = calculateIndicators(deals, {
      ...settings,
      atrLen: atrLength,
      atrMult: atrMultiplier,
    });

    return basePoints.map((d, i) => {
      const prev = basePoints[i - 1];
      const isLowerBand = d.supertrendIsUp;
      const previousBand = isLowerBand ? prev?.supertrendLowerBand : prev?.supertrendUpperBand;
      const supertrendThreshold =
        d.supertrend != null && prev?.atr != null && previousBand != null &&
        (isLowerBand ? prev.c >= previousBand : prev.c <= previousBand)
          ? supertrendBandThreshold(
            isLowerBand ? d.l : d.h,
            { c: prev.c, atr: prev.atr, band: previousBand },
            atrLength,
            atrMultiplier,
            i,
            isLowerBand ? "lower" : "upper",
          )
          : undefined;
      const macdSignal = d.dif !== null && d.osc !== null ? d.dif - d.osc : null;
      const positiveOsc = d.osc !== null && d.osc > 0 ? d.osc : 0;
      const negativeOsc = d.osc !== null && d.osc < 0 ? d.osc : 0;
      let buySignal = null;
      let exitSignal = null;

      if (prev?.supertrend && d.supertrend) {
        // 進場：價格站上 Supertrend (原本在線下，現在在線上)
        if (prev.c < prev.supertrend && d.c > d.supertrend) {
          buySignal = d.supertrend;
        }
        // 出場：價格跌破 Supertrend (原本在線上，現在在線下)
        if (prev.c > prev.supertrend && d.c < d.supertrend) {
          exitSignal = d.supertrend;
        }
      }

      return {
        ...d,
        supertrendThreshold,
        buySignal,
        exitSignal,
        macdSignal,
        positiveOsc,
        negativeOsc,
      };
    });
  }, [deals, settings, atrLength, atrMultiplier]);

  const chartData = useMemo(() => {
    return allPoints.slice(
      -(visibleCount + rightOffset),
      rightOffset === 0 ? undefined : -rightOffset,
    );
  }, [allPoints, visibleCount, rightOffset]);
  const latestVisibleBar = chartData[chartData.length - 1];
  const bandThreshold = latestVisibleBar?.supertrendThreshold;
  const focusSupertrend =
    detailIndicatorScope(symbol, perd, latestVisibleBar?.t) === "hourlyNight" &&
    atrLength === DEFAULT_INDICATOR_SETTINGS.atrLenIntraday &&
    settings.atrMultHourly === DEFAULT_INDICATOR_SETTINGS.atrMultHourly &&
    latestVisibleBar?.supertrend != null;

  const yDomain = useMemo(() => {
    if (chartData.length === 0) return ["auto", "auto"];
    let min = Infinity;
    let max = -Infinity;
    chartData.forEach((d) => {
      if (d.h != null && d.h > max) max = d.h;
      if (d.l != null && d.l < min) min = d.l;
      if (d.supertrend != null && d.supertrend > max) max = d.supertrend;
      if (d.supertrend != null && d.supertrend < min) min = d.supertrend;
      if (d.ma20 != null && d.ma20 > max) max = d.ma20;
      if (d.ma20 != null && d.ma20 < min) min = d.ma20;
    });

    if (min === Infinity || max === -Infinity) return ["auto", "auto"];
    if (bandThreshold !== undefined) {
      min = Math.min(min, bandThreshold);
      max = Math.max(max, bandThreshold);
    }
    const padding = Math.max((max - min) * 0.05, Math.abs(max) * 0.005);
    return [min - padding, max + padding];
  }, [chartData, bandThreshold]);

  if (chartData.length === 0) {
    return (
      <Box
        height="100%"
        display="flex"
        alignItems="center"
        justifyContent="center"
      >
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Container
      component="main"
      maxWidth={false}
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        pt: 1,
        px: 2,
        pb: 1,
      }}
    >
      <Menu
          anchorEl={anchorEl}
          open={Boolean(anchorEl)}
          onClose={handleCloseSettings}
          PaperProps={{
            sx: { p: 2, width: 250, bgcolor: "background.paper" },
          }}
        >
          <Typography variant="subtitle2" gutterBottom>
            Supertrend 參數
          </Typography>
          <Box sx={{ mt: 2 }}>
            <Typography variant="caption" color="text.secondary">
              {atrLengthLabel} · {atrLength}
            </Typography>
            <Slider
              aria-label={atrLengthLabel}
              value={atrLength}
              min={5}
              max={100}
              step={1}
              onChange={(_, v) => updateSetting(atrLengthKey, v as number)}
              size="small"
            />
          </Box>
          <Box sx={{ mt: 2, display: "flex", justifyContent: "flex-end" }}>
            <Button
              size="small"
              onClick={resetSettings}
              sx={{ color: "primary.main", fontWeight: "bold" }}
            >
              全部回復預設
            </Button>
          </Box>
      </Menu>

      <Box
        ref={chartContainerRef}
        sx={{ position: "relative", flexGrow: 1, minHeight: 0, width: "100%" }}
      >
        <ResponsiveContainer width="100%" height="70%">
          <ComposedChart
            data={chartData}
            syncId="atrSync"
            margin={{ top: 20, right: focusSupertrend ? 10 : 0, left: 0, bottom: 16 }}
          >
            <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
            <XAxis dataKey="t" hide />
            <YAxis
              width={48}
              domain={yDomain}
              allowDataOverflow={false}
              stroke="#888"
              fontSize={10}
              tickFormatter={(value: number) =>
                value.toLocaleString("zh-TW", {
                  minimumFractionDigits: 0,
                  maximumFractionDigits:
                    Math.abs(value) >= 100 ? 1 : Math.abs(value) >= 10 ? 2 : 3,
                })
              }
            />
            <Tooltip
              content={
                <ChartTooltip
                  hideKeys={["buySignal", "exitSignal", "direction"]}
                  supertrendThresholdColor={bandThresholdColor}
                />
              }
              offset={50}
            />

            {/* Ghost lines for Tooltip */}
            <Line
              dataKey="h"
              stroke="none"
              dot={false}
              activeDot={false}
              name="高"
            />
            <Line
              dataKey="c"
              stroke="none"
              dot={false}
              activeDot={false}
              name="收"
            />
            <Line
              dataKey="l"
              stroke="none"
              dot={false}
              activeDot={false}
              name="低"
            />
            <Line
              dataKey="o"
              stroke="none"
              dot={false}
              activeDot={false}
              name="開"
            />


            <Line
              dataKey="ma20"
              stroke="rgba(241, 175, 32, 0.35)"
              strokeWidth={1}
              strokeDasharray="4 3"
              dot={false}
              activeDot={false}
              name={`MA${settings.ma20}`}
            />
            <Customized component={BaseCandlestickRectangle} />

            <Line
              dataKey="supertrend"
              stroke={supertrendColor}
              strokeWidth={3}
              isAnimationActive={!focusSupertrend}
              dot={false}
              activeDot={false}
              name="SuperTrend"
            />

            {bandThreshold !== undefined && (
              <ReferenceLine
                className="atr-band-threshold"
                isFront
                segment={[
                  { x: chartData[Math.max(0, chartData.length - 9)].t, y: bandThreshold },
                  { x: latestVisibleBar.t, y: bandThreshold },
                ]}
                stroke={bandThresholdColor}
                strokeDasharray="5 4"
                pointerEvents="none"
              />
            )}
            <Scatter
              dataKey="buySignal"
              shape={<BuyArrow />}
              legendType="none"
            />
            <Scatter
              dataKey="exitSignal"
              shape={<ExitArrow />}
              legendType="none"
            />
          </ComposedChart>
        </ResponsiveContainer>

        <ResponsiveContainer width="100%" height="30%">
          <ComposedChart
            data={chartData}
            syncId="atrSync"
            margin={{ top: 5, right: focusSupertrend ? 10 : 0, left: 0, bottom: 5 }}
          >
            <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
            <XAxis dataKey="t" hide />
            <YAxis
              width={48}
              domain={([dataMin, dataMax]) => {
                const absMax = Math.max(Math.abs(dataMin), Math.abs(dataMax));
                return absMax === 0 ? [-1, 1] : [-absMax, absMax];
              }}
              stroke="#888"
              fontSize={10}
            />
            <Tooltip content={<ChartTooltip />} offset={50} />
            <ReferenceLine y={0} stroke="#666" opacity={0.5} />
            <Bar
              dataKey="positiveOsc"
              fill="#f44336"
              barSize={3}
              name="OSC +"
            />
            <Bar
              dataKey="negativeOsc"
              fill="#4caf50"
              barSize={3}
              name="OSC -"
            />
            <Line
              dataKey="dif"
              stroke="#2196f3"
              strokeWidth={1.6}
              dot={false}
              activeDot={false}
              name="DIF"
            />
            <Line
              dataKey="macdSignal"
              stroke="#ff9800"
              strokeWidth={1.6}
              dot={false}
              activeDot={false}
              name="MACD"
            />
          </ComposedChart>
        </ResponsiveContainer>
      </Box>
    </Container>
  );
}
