import { Box, Stack, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "../../i18n";
import { semanticTokens } from "../../theme";

interface DetailQuoteHeaderProps {
  symbol: string;
  name?: string | null;
  latest?: { t: number; c: number };
  previousClose?: number;
  intraday: boolean;
  source?: string;
}

export default function DetailQuoteHeader({ symbol, name, latest, previousClose, intraday, source }: DetailQuoteHeaderProps) {
  const { t, i18n } = useTranslation();
  const locale = normalizeLanguage(i18n.resolvedLanguage);
  const change = latest && previousClose && previousClose > 0 ? (latest.c - previousClose) / previousClose : null;
  const changeColor = change === null || change === 0 ? semanticTokens.analysis.textMuted
    : change > 0 ? semanticTokens.market.gain : semanticTokens.market.loss;
  // Use Taiwan time for daily/weekly bar dates so they do not roll back a day
  // on devices in a western time zone.
  const observation = latest ? new Date(latest.t * 1000) : null;

  return (
    <Box component="header" sx={{
      flexShrink: 0, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between",
      columnGap: 5, rowGap: 2, px: { xs: 3, sm: 5 }, py: { xs: 2.5, sm: 3 }, bgcolor: semanticTokens.analysis.panel,
    }}>
      <Box sx={{ flex: "1 1 10rem", minWidth: 0 }}>
        <Typography component="h1" noWrap title={name || symbol} sx={{ fontSize: { xs: "1.125rem", sm: "1.375rem" }, lineHeight: 1.2, fontWeight: 750 }}>
          {name || symbol}
        </Typography>
        {name && name !== symbol && (
          <Typography component="p" sx={{ mt: 0.5, color: "text.secondary", fontSize: "0.75rem", fontVariantNumeric: "tabular-nums" }}>
            {symbol}
          </Typography>
        )}
      </Box>
      <Stack spacing={0.5} sx={{ minWidth: 0, textAlign: { sm: "right" } }}>
        <Stack direction="row" gap={2} flexWrap="wrap" alignItems="baseline" sx={{ justifyContent: { sm: "flex-end" } }}>
          <Typography sx={{ fontSize: { xs: "1.375rem", sm: "1.625rem" }, fontWeight: 750, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>
            {latest ? new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(latest.c) : "—"}
          </Typography>
          {change !== null && (
            <Typography
              title={t("Pages.Detail.quote.previousBar")}
              sx={{ color: changeColor, fontSize: "0.875rem", fontWeight: 750, fontVariantNumeric: "tabular-nums" }}
            >
              {new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" }).format(change)}
            </Typography>
          )}
        </Stack>
        <Typography component="p" sx={{ color: "text.secondary", fontSize: "0.75rem", fontVariantNumeric: "tabular-nums" }}>
          {t("Pages.Detail.quote.close")}
          {observation && (
            <>
              {" · "}
              <time dateTime={observation.toISOString()}>
                {new Intl.DateTimeFormat(locale, { timeZone: "Asia/Taipei", year: "numeric", month: "short", day: "numeric", ...(intraday ? { hour: "2-digit", minute: "2-digit" } : {}) }).format(observation)}
              </time>
            </>
          )}
          {source && <>{" · "}<span>{source}</span></>}
        </Typography>
      </Stack>
    </Box>
  );
}
