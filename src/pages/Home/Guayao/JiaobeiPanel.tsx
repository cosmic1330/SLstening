import { Box, Button, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import useConditionalDeals from "../../../hooks/useConditionalDeals";
import { useMarketSession } from "../../../hooks/useMarketSession";
import useMarketSubscriber from "../../../hooks/useMarketSubscriber";
import { normalizeLanguage } from "../../../i18n";
import useMarketDataStore from "../../../store/MarketData.store";
import { primitiveTokens, semanticTokens } from "../../../theme";
import { FutureIds } from "../../../types";
import { readJiaobei, type JiaobeiSnapshot } from "./jiaobei";
import type { TxDailyBar } from "./txDaily";

const { analysis } = semanticTokens;

export function JiaobeiQuoteSubscription() {
  useMarketSubscriber(FutureIds.WTX);
  useConditionalDeals(FutureIds.WTX, true, true, { fetchHistory: false });
  return null;
}

export function JiaobeiPanel({ daily, master, onCast }: {
  daily: readonly TxDailyBar[];
  master: "one" | "two";
  onCast: (snapshot: JiaobeiSnapshot) => void;
}) {
  const { t, i18n } = useTranslation();
  useMarketSession(FutureIds.WTX);
  const tickDeals = useMarketDataStore(state => state.getTick(FutureIds.WTX));
  const reading = readJiaobei(tickDeals, daily, Date.now());
  const language = normalizeLanguage(i18n.resolvedLanguage);
  const dateTime = new Intl.DateTimeFormat(language, { timeZone: "Asia/Taipei", dateStyle: "short", timeStyle: "short" });

  return (
    <Box component="section" aria-labelledby="guayao-jiaobei" sx={{
      p: { xs: 2.5, sm: 3 }, border: `1px solid ${analysis.borderSubtle}`,
      borderRadius: `${primitiveTokens.radius.sm}px`, bgcolor: analysis.inset,
    }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2} flexWrap="wrap">
        <Box>
          <Typography id="guayao-jiaobei" component="h2" fontWeight={800}>{t("jiaobei.title")}</Typography>
          <Typography variant="body2" color={analysis.textMuted}>
            {t(master === "one" ? "jiaobei.report.first.entry" : "jiaobei.report.entry")}
          </Typography>
        </Box>
        <Button variant="outlined" size="small" disabled={reading.status !== "ready"}
          sx={{ textTransform: "none", color: "#b9e5d9", borderColor: analysis.border }}
          onClick={() => {
            const snapshot = readJiaobei(tickDeals, daily, Date.now());
            if (snapshot.status === "ready") onCast(snapshot);
          }}>
          {t("jiaobei.cast")}
        </Button>
      </Stack>
      <Box aria-live="polite">
        {reading.status === "waiting" ? (
          <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 1.25 }}>{t("jiaobei.status.waiting")}</Typography>
        ) : reading.mode === "replay" && (
          <Typography variant="body2" color={analysis.textMuted} sx={{ mt: 1.25 }}>
            {t("jiaobei.replayReady", { time: dateTime.format(reading.quotedAt) })}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
