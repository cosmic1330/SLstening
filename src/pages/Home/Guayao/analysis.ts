import type { TxDailyBar } from "./txDaily";

export const forecastWindow = 3;
export const alertProbabilityThreshold = 0.5;
export const holdoutResults = {
  year: 2025,
  byOriginalTrend: {
    down: { cases: 47, reversals: 22, alerts: 26, confirmed: 16 },
    up: { cases: 91, reversals: 28, alerts: 0, confirmed: 0 },
  },
  brier: 0.20793587500695065,
  baselineBrier: 0.23114157816700068,
};

// Fit through 2024. Each pair is [closed observations, confirmed reversals]
// in ascending distance from the reversal level: ≤0.65 ATR, ≤1 ATR, >1 ATR.
const calibration = {
  down: [[144, 79], [37, 20], [78, 16]],
  up: [[249, 97], [54, 15], [134, 18]],
} as const;
const historicalFrequency = (245 + 1) / (696 + 2);
const smoothingWeight = 20;

const trigrams = ["kun", "zhen", "kan", "dui", "gen", "li", "xun", "qian"] as const;
const hexagramNames = "乾 坤 屯 蒙 需 訟 師 比 小畜 履 泰 否 同人 大有 謙 豫 隨 蠱 臨 觀 噬嗑 賁 剝 復 无妄 大畜 頤 大過 坎 離 咸 恆 遯 大壯 晉 明夷 家人 睽 蹇 解 損 益 夬 姤 萃 升 困 井 革 鼎 震 艮 漸 歸妹 豐 旅 巽 兌 渙 節 中孚 小過 既濟 未濟".split(" ");
// King Wen number, with the upper trigram as the row and lower as the column.
// Within each trigram, bit 0 is the bottom line, and a set bit denotes yang.
const kingWen = [
  [2, 24, 7, 19, 15, 36, 46, 11],
  [16, 51, 40, 54, 62, 55, 32, 34],
  [8, 3, 29, 60, 39, 63, 48, 5],
  [45, 17, 47, 58, 31, 49, 28, 43],
  [23, 27, 4, 41, 52, 22, 18, 26],
  [35, 21, 64, 38, 56, 30, 50, 14],
  [20, 42, 59, 61, 53, 37, 57, 9],
  [12, 25, 6, 10, 33, 13, 44, 1],
];

type Direction = keyof typeof calibration;
export type Trigram = typeof trigrams[number];

export interface Forecast {
  direction: Direction;
  alert: boolean;
  price: number;
  probability: number;
  date: number;
  contract: string;
}

interface ReviewedForecast extends Forecast {
  status: "open" | "confirmed" | "expired" | "rolled";
  elapsed: number;
  resultDate?: number;
  resultClose?: number;
}

export interface MarketPhase {
  position: 0 | 1 | 2 | 3 | 4 | 5;
  sessions: number;
  reference: Forecast;
  daysLeft: number;
}

function describeHexagram(mask: number) {
  const upper = mask >> 3;
  const lower = mask & 7;
  const number = kingWen[upper][lower];
  return { number, name: hexagramNames[number - 1], upper: trigrams[upper], lower: trigrams[lower] };
}

export function analyzeTx(bars: readonly TxDailyBar[]) {
  const ranges = bars.map((bar, i) => {
    const previousClose = bars[i - 1]?.c ?? bar.c;
    return Math.max(bar.h - bar.l, Math.abs(bar.h - previousClose), Math.abs(bar.l - previousClose));
  });
  const entries = bars.map((bar, i) => {
    const previous = bars[i - 1];
    if (i < 6) return { bar };

    const drift = previous.c - bars[i - 6].c;
    const recent = bars.slice(i - 5, i);
    const upper = Math.max(...recent.map(day => day.h));
    const lower = Math.min(...recent.map(day => day.l));
    const lines = [
      bar.c > bar.o,
      bar.c > previous.c,
      2 * bar.c > bar.h + bar.l,
      bar.c > bars[i - 3].c,
      2 * bar.c > upper + lower,
      drift > 0,
    ];
    const mask = bar.h === bar.l && upper === lower && bar.c === upper
      ? undefined
      : lines.reduce((value, yang, line) => yang ? value | (1 << line) : value, 0);

    if (i < 14) return { bar, mask };
    const atr = ranges.slice(i - 14, i).reduce((sum, range) => sum + range, 0) / 14;
    if (atr === 0 || Math.abs(drift) < 0.75 * atr) return { bar, mask, atr };

    const upward = drift > 0;
    const direction: Direction = upward ? "up" : "down";
    const recentCloses = [bar.c, previous.c, bars[i - 2].c];
    const level = upward ? Math.min(...recentCloses, bar.c - 0.5 * atr) : Math.max(...recentCloses, bar.c + 0.5 * atr);
    const distance = Math.abs(bar.c - level) / atr;
    const [count, hits] = calibration[direction][distance <= 0.65 ? 0 : distance <= 1 ? 1 : 2];
    const probability = (hits + smoothingWeight * historicalFrequency) / (count + smoothingWeight);
    const contractLevel = level - bar.adjustment;
    const price = upward ? Math.ceil(contractLevel) - 1 : Math.floor(contractLevel) + 1;
    const forecast: Forecast = { direction, price, probability, alert: probability >= alertProbabilityThreshold, date: bar.t, contract: bar.contract };
    return { bar, mask, atr, forecast };
  });

  const lastIndex = entries.length - 1;
  const latest = entries[lastIndex];
  let knownIndex = lastIndex;
  while (knownIndex >= 0 && entries[knownIndex].mask === undefined) knownIndex--;
  const known = entries[knownIndex];
  const mask = known?.mask;
  let previousIndex = knownIndex - 1;
  while (previousIndex >= 0 && entries[previousIndex].mask === undefined) previousIndex--;
  const previous = entries[previousIndex];
  const previousMask = previous?.mask;
  const changes = mask !== undefined && previousMask !== undefined ? mask ^ previousMask : 0;
  const closeChange = latest && bars[lastIndex - 1] ? Math.sign(latest.bar.c - bars[lastIndex - 1].c) : undefined;
  const closePosition = latest ? Math.sign(2 * latest.bar.c - latest.bar.h - latest.bar.l) : undefined;
  const hexagram = mask === undefined ? undefined : {
    ...describeHexagram(mask),
    date: known.bar.t,
    mask,
    changes,
    hasComparison: previousMask !== undefined,
    previous: changes !== 0 && previousMask !== undefined ? {
      ...describeHexagram(previousMask),
      date: previous.bar.t,
      skippedSession: previousIndex < knownIndex - 1,
    } : undefined,
    carried: known !== latest,
  };

  const priorForecasts: ReviewedForecast[] = [];
  for (let i = lastIndex - 1; i >= Math.max(0, lastIndex - forecastWindow); i--) {
    const issued = entries[i].forecast;
    if (!issued) continue;
    const sessions = entries.slice(i + 1);
    const result = sessions.findIndex(({ bar }) => {
      const close = bar.c - bar.adjustment;
      return bar.contract !== issued.contract || (issued.direction === "up" ? close <= issued.price : close >= issued.price);
    });
    if (result < 0) {
      const elapsed = sessions.length;
      priorForecasts.push({ ...issued, status: elapsed === forecastWindow ? "expired" : "open", elapsed });
    } else {
      const { bar } = sessions[result];
      priorForecasts.push({
        ...issued,
        status: bar.contract === issued.contract ? "confirmed" : "rolled",
        elapsed: result + 1,
        resultDate: bar.t,
        resultClose: bar.c - bar.adjustment,
      });
    }
  }
  const today = latest?.forecast;
  let phase: MarketPhase | undefined;
  if (latest && hexagram && !hexagram.carried) {
    const crossed = priorForecasts.find(forecast => forecast.status === "confirmed" && forecast.resultDate === latest.bar.t);
    const open = priorForecasts.find(forecast => forecast.status === "open");
    const openAlert = priorForecasts.find(forecast => forecast.status === "open" && forecast.alert &&
      (!today || forecast.direction === today.direction));
    const previousReference = openAlert ?? open;
    const reference = today?.alert ? today : openAlert ?? today ?? open;
    if (crossed) {
      phase = { position: 5, sessions: crossed.elapsed, reference: crossed, daysLeft: 0 };
    } else if (reference) {
      const trendSign = reference.direction === "up" ? 1 : -1;
      let againstTrend = 0;
      for (let i = lastIndex; i > 0 && bars[i - 1].contract === reference.contract; i--) {
        if (trendSign * (bars[i].c - bars[i - 1].c) >= 0) break;
        againstTrend++;
      }
      if (today || againstTrend > 0) {
        let sameTrend = 0;
        for (let i = lastIndex; i >= 0 && entries[i].bar.contract === reference.contract && entries[i].forecast?.direction === reference.direction; i--) {
          sameTrend++;
        }
        let position: MarketPhase["position"] = 0;
        if (againstTrend > 0) position = againstTrend === 1 ? 3 : 4;
        else if (sameTrend >= 4) position = 2;
        else if (sameTrend >= 2) position = 1;
        phase = {
          position,
          sessions: againstTrend || sameTrend,
          reference,
          daysLeft: reference === today ? forecastWindow : forecastWindow - (previousReference?.elapsed ?? 0),
        };
      }
    }
  }
  const confirmedReversal = phase?.position === 5 ? phase.reference : undefined;
  const observation = today ?? (confirmedReversal ? undefined : phase?.reference);
  const observationDays = !today && observation ? phase?.daysLeft ?? forecastWindow : forecastWindow;
  return {
    latest: latest?.bar,
    today,
    assessable: latest?.atr !== undefined && latest.atr > 0,
    priorAlerts: priorForecasts.filter(forecast => forecast.alert),
    phase,
    confirmedReversal,
    observation,
    observationDays,
    hexagram,
    closeChange,
    closePosition,
  };
}
