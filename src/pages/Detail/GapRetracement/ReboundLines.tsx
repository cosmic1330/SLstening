import { useTranslation } from "react-i18next";
import type { TaType } from "../../../types";
import { GapType } from "../../../utils/detectGaps";
import type { Rebound } from "./gapRetracement";

export const levelColors = ["#9aafc5", "#55ddbd", "#80b7ff", "#c1a4ff", "#9aafc5"];

interface LineProps {
  rebound: Rebound;
  formatPrice: (value: number) => string;
  visible: TaType;
  invalidated: boolean;
  nextRatio?: number;
  onHighChange: (date: number) => void;
  // Recharts supplies the plot bounds and scales through Customized.
  offset?: { left: number; top: number; width: number; height: number };
  xAxisMap?: { 0: { scale: (date: number) => number | undefined } };
  yAxisMap?: { 0: { scale: (price: number) => number } };
}

export default function ReboundLines({
  rebound, formatPrice, visible, invalidated, nextRatio, onHighChange, offset, xAxisMap, yAxisMap,
}: LineProps) {
  const { t } = useTranslation();
  if (!offset || !xAxisMap || !yAxisMap) return null;
  const x = xAxisMap[0].scale;
  const y = yAxisMap[0].scale;
  const highX = x(rebound.highDate);
  const highY = y(rebound.high);
  const falling = rebound.direction === GapType.DOWN;
  const eligible = visible.filter(bar => bar.t < rebound.lowDate && bar.h > rebound.low);
  const start = x(rebound.turnDate) ?? offset.left;
  const right = offset.left + offset.width;
  const bottom = offset.top + offset.height;
  const spacing = 23;
  let previous = bottom + spacing - 8;

  return (
    <g pointerEvents="none">
      {(falling ? [...rebound.levels].reverse() : rebound.levels).map((level, row) => {
        const index = falling ? rebound.levels.length - 1 - row : row;
        const color = levelColors[index];
        const main = index > 0 && index < 4;
        const next = nextRatio === level.ratio;
        const lineY = y(level.price);
        // Spread crowded labels while keeping each line at its actual price.
        const minY = offset.top + 8 + (4 - row) * spacing;
        const labelY = Math.max(minY, Math.min(lineY, previous - spacing));
        previous = labelY;
        const hit = level.hitDate === undefined ? undefined : x(level.hitDate);
        return (
          <g key={level.ratio} data-ratio={level.ratio} opacity={invalidated ? 0.55 : 1}>
            <line x1={start} x2={right} y1={lineY} y2={lineY}
              stroke={color} strokeWidth={next ? 2.5 : main ? 1.6 : 1}
              strokeDasharray={main && !invalidated ? undefined : "5 4"} />
            {hit !== undefined && <circle cx={hit} cy={lineY} r={4} fill={color} stroke="#101923" strokeWidth={1.5} />}
            <path d={`M${right} ${lineY} l12 ${labelY - lineY} h5`} fill="none" stroke={color} />
            <text x={right + 22} y={labelY} dy=".35em" fill={color} fontSize={12}>{level.ratio}</text>
            <text x={right + 150} y={labelY} dy=".35em" fill={main ? "#f1f6fc" : color}
              fontSize={main ? 14 : 12} fontWeight={main ? 700 : 500} textAnchor="end">
              {formatPrice(level.price)}
            </text>
          </g>
        );
      })}
      {highX !== undefined && (invalidated || falling) && (
        <circle cx={highX} cy={highY} r={5} fill="#67b2f9" opacity={0.55} />
      )}
      {highX !== undefined && !invalidated && !falling && (
        <g aria-label={t("gapRetracement.dragHigh")} tabIndex={0}
          aria-keyshortcuts="ArrowLeft ArrowRight"
          style={{ cursor: "ew-resize", touchAction: "none", pointerEvents: "all" }}
          onPointerDown={event => {
            if (event.button !== 0) return;
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const left = event.currentTarget.ownerSVGElement!.getBoundingClientRect().left;
            const pointer = event.clientX - left;
            const nearest = eligible.reduce((best, bar) =>
              Math.abs(x(bar.t)! - pointer) < Math.abs(x(best.t)! - pointer) ? bar : best);
            if (nearest.t !== rebound.highDate) onHighChange(nearest.t);
          }}
          onKeyDown={event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            event.stopPropagation();
            const index = eligible.findIndex(bar => bar.t === rebound.highDate);
            const next = eligible[index + (event.key === "ArrowLeft" ? -1 : 1)];
            if (next) onHighChange(next.t);
          }}
        >
          <title>{t("gapRetracement.dragHigh")}</title>
          <circle cx={highX} cy={highY} r={17} fill="#67b2f9" fillOpacity={0.18} />
          <circle cx={highX} cy={highY} r={5} fill="#67b2f9" stroke="#e1f2ff" strokeWidth={1.5} />
        </g>
      )}
    </g>
  );
}
