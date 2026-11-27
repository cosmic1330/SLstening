import { semanticTokens } from "../../theme";

export const compactPriceScale = {
  orientation: "right",
  width: 52,
  tickCount: 4,
  interval: 0,
  axisLine: false,
  tickLine: false,
  tick: { fill: semanticTokens.analysis.textMuted, fontSize: 10 },
  tickFormatter: (price: number) => price.toLocaleString(undefined, { maximumFractionDigits: 2 }),
} as const;
