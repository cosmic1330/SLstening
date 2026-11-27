import { alpha, Box, Stack, Typography } from "@mui/material";
import { type ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "../../i18n";
import { stockBoxTokens } from "./constants";

interface StockCardHeaderProps {
  id: string;
  type: string;
  name: string;
  lastPrice: number | null;
  percent: number | null;
  priceUnit: string;
  actions: ReactNode;
}

export default function StockCardHeader({ id, type, name, lastPrice, percent, priceUnit, actions }: StockCardHeaderProps) {
  const { i18n } = useTranslation();
  const locale = normalizeLanguage(i18n.resolvedLanguage);
  const format = useMemo(() => ({
    price: new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }),
    change: new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" }),
  }), [locale]);
  const priceColor = (percent ?? 0) > 0 ? stockBoxTokens.up : (percent ?? 0) < 0 ? stockBoxTokens.down : stockBoxTokens.neutral;

  return (
    <Stack component="header" spacing={2} sx={{ flexShrink: 0, mb: 3 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
        <Box sx={{ minWidth: 0 }}>
          <Typography component="h2" noWrap title={name} sx={{ color: stockBoxTokens.text, fontSize: "1.0625rem", fontWeight: 750, lineHeight: 1.3 }}>
            {name}
          </Typography>
          <Typography component="p" noWrap sx={{ color: stockBoxTokens.textMuted, fontSize: "0.75rem", fontVariantNumeric: "tabular-nums" }}>
            {id} · {type}
          </Typography>
        </Box>
        <Box sx={{ flexShrink: 0, pointerEvents: "auto" }}>{actions}</Box>
      </Stack>
      <Stack direction="row" alignItems="baseline" flexWrap="wrap" columnGap={2.5} rowGap={1}>
        <Typography sx={{ color: stockBoxTokens.text, fontSize: "1.875rem", fontWeight: 700, letterSpacing: "-0.025em", fontVariantNumeric: "tabular-nums", lineHeight: 1.05 }}>
          {lastPrice === null ? "—" : format.price.format(lastPrice)}
          {lastPrice !== null && <Box component="span" sx={{ ml: 1, color: stockBoxTokens.textMuted, fontSize: "0.75rem" }}>{priceUnit}</Box>}
        </Typography>
        {percent !== null && (
          <Typography component="span" sx={{ color: priceColor, bgcolor: alpha(priceColor, 0.12), px: 1.5, py: 0.75, borderRadius: "6px", fontSize: "0.8125rem", lineHeight: 1.15, fontWeight: 750, fontVariantNumeric: "tabular-nums" }}>
            {format.change.format(percent / 100)}
          </Typography>
        )}
      </Stack>
    </Stack>
  );
}
