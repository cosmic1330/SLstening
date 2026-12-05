import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import zh from "../../../locales/zh-tw.json";
import { formatMarketTime } from "../../../utils/marketAnalysis";
import { alertProbabilityThreshold, analyzeTx, forecastWindow, holdoutResults, type Forecast } from "./analysis";
import { fetchTxDaily, type TxDailyBar } from "./txDaily";

function reversalDetails(forecast: Forecast) {
  const bearish = forecast.direction === "up";
  return {
    original_trend: bearish ? "rising" : "falling",
    reversal_direction: bearish ? "bearish" : "bullish",
    reversal_label: zh.guayao.reversal[forecast.direction],
    set_at: formatMarketTime(forecast.date),
    contract: forecast.contract,
    target_close: forecast.price,
    close_condition: bearish ? "at_or_below" : "at_or_above",
    estimated_probability: forecast.probability,
    alert_issued: forecast.alert,
  };
}

function guayaoSnapshot(bars: readonly TxDailyBar[], fetchedAt: number) {
  const { latest, assessable, hexagram, phase, observation, observationDays, confirmedReversal, priorAlerts } = analyzeTx(bars);
  const latestClose = latest ? latest.c - latest.adjustment : null;
  const observedAt = latest ? formatMarketTime(latest.t) : null;
  return {
    instrument: "TX",
    contract: latest?.contract ?? null,
    source: "TAIFEX TX front-month regular-session daily data",
    interval: "1d",
    timezone: "Asia/Taipei",
    price_unit: "index_points",
    state: assessable && hexagram ? "available" : "insufficient_data",
    observed_at: observedAt,
    fetched_at: fetchedAt,
    latest_close: latestClose,
    forecast_window_trading_days: forecastWindow,
    alert_probability_threshold: alertProbabilityThreshold,
    hexagram: hexagram ? {
      number: hexagram.number,
      name: hexagram.name,
      upper_trigram: hexagram.upper,
      lower_trigram: hexagram.lower,
      date: formatMarketTime(hexagram.date),
      carried: hexagram.carried,
      yang_lines: zh.guayao.phase.lines.flatMap((_, index) => hexagram.mask & (1 << index) ? [index + 1] : []),
      changed_lines: zh.guayao.phase.lines.flatMap((_, index) => hexagram.changes & (1 << index) ? [index + 1] : []),
      previous: hexagram.previous ? {
        number: hexagram.previous.number,
        name: hexagram.previous.name,
        date: formatMarketTime(hexagram.previous.date),
      } : null,
    } : null,
    market_phase: phase ? { position: phase.position + 1, label: zh.guayao.phase.steps[phase.position], sessions: phase.sessions } : null,
    observation: observation ? { ...reversalDetails(observation), trading_days_left: observationDays } : null,
    confirmed_reversal: confirmedReversal ? {
      ...reversalDetails(confirmedReversal), confirmed_at: observedAt, confirmed_close: latestClose,
      trading_days_elapsed: phase?.sessions ?? null,
    } : null,
    recent_alerts: priorAlerts.map(alert => ({
      ...reversalDetails(alert),
      status: alert.status,
      trading_days_elapsed: alert.elapsed,
      outcome_at: alert.resultDate ? formatMarketTime(alert.resultDate) : null,
      outcome_close: alert.resultClose ?? null,
    })),
    historical_validation: {
      year: holdoutResults.year,
      bullish: holdoutResults.byOriginalTrend.down,
      bearish: holdoutResults.byOriginalTrend.up,
    },
  };
}

export async function listenForGuayaoRequests() {
  const window = getCurrentWebviewWindow();
  if (window.label !== "main") return;

  return window.listen<number>("agent-guayao-request", async ({ payload: requestId }) => {
    const result = await fetchTxDaily()
      .then(bars => guayaoSnapshot(bars, Date.now()))
      .catch(() => null);
    await invoke("agent_complete_guayao", { requestId, result }).catch(() => undefined);
  });
}
