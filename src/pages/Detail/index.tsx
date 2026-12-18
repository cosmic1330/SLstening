import { dateFormat } from "@ch20026103/anysis";
import { Mode } from "@ch20026103/anysis/dist/esm/stockSkills/utils/dateFormat";
import { Box, Button, CircularProgress, Dialog, DialogContent, DialogTitle, styled, ThemeProvider } from "@mui/material";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion, useReducedMotion, Variants } from "framer-motion";
import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import useSWR from "swr";
import type { HistoryPoint } from "../../../src-tauri/bindings/HistoryPoint";
import { marketApi } from "../../api/marketApi";
import { DealsContext } from "../../context/DealsContext";
import { FutureIds, UrlTaPerdOptions } from "../../types";
import formatDateTime from "../../utils/formatDateTime";
import { analysisTheme, semanticTokens } from "../../theme";
import MarketDataStatus from "../../components/MarketDataStatus";
import { deriveMarketResourceState } from "../../utils/marketResourceState";
import { useFreshnessNow, useMarketSession } from "../../hooks/useMarketSession";
import { HISTORY_REFRESH_INTERVAL_MS } from "../../hooks/useConditionalDeals";
import useStocksStore from "../../store/Stock.store";
import DetailQuoteHeader from "./DetailQuoteHeader";
import GlassBar from "./GlassBar";
import { CHART_CONFIG, getChartTitle } from "./constants/chartConfig";
import { carouselOwnsEvent, cycleDetailPeriod, shouldHandleDetailShortcut } from "./interaction";
import { shouldShowDetailFreshness } from "./detailFreshness";
import { detailPeriodLabel, detailPeriodsForSymbol, isDetailIntradayPeriod, type DetailPeriod } from "./detailPeriods";
const DocModal = React.lazy(() => import("../../components/DocModal"));

function DocModalLoading({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();

  return (
    <Dialog
      open
      onClose={onClose}
      aria-labelledby="documentation-loading-title"
      PaperProps={{
        sx: {
          bgcolor: "background.paper",
          backgroundImage: "none",
          backdropFilter: "blur(20px)",
          border: "1px solid rgba(255, 255, 255, 0.1)",
          width: "min(100% - 32px, 420px)",
        },
      }}
    >
      <DialogTitle id="documentation-loading-title">{t("Pages.Detail.documentation.loading")}</DialogTitle>
      <DialogContent sx={{ display: "flex", alignItems: "center", gap: 1.5, pb: 3 }}>
        <CircularProgress size={22} aria-hidden="true" />
        <Box sx={{ minWidth: 0, flex: 1 }} role="status" aria-live="polite">
          {t("Pages.Detail.documentation.loading")}
        </Box>
        <Button onClick={onClose} variant="text">{t("Pages.Detail.documentation.cancel")}</Button>
      </DialogContent>
    </Dialog>
  );
}
const PageContainer = styled(Box)`
  width: 100%;
  height: 100dvh;
  overflow: hidden;
  position: relative;
  display: flex;
  flex-direction: column;
  background-color: ${semanticTokens.analysis.canvas};
  color: ${semanticTokens.analysis.text};
  color-scheme: dark;
`;

const ChartViewport = styled(Box)`
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  &:focus-visible {
    outline: 2px solid ${semanticTokens.analysis.focus};
    outline-offset: -2px;
  }
`;

const FullscreenVerticalCarousel: React.FC = () => {
  const [current, setCurrent] = useState(0);
  const reduceMotion = useReducedMotion();
  const [scrolling, setScrolling] = useState(false);
  const [preferredPeriod, setPreferredPeriod] = useState(() => localStorage.getItem("detail:perd:type"));
  const { id: routeId } = useParams();
  const id = routeId === decodeURIComponent(FutureIds.WTX) ? FutureIds.WTX : routeId;
  const periods = detailPeriodsForSymbol(id);
  const perd = periods.find(period => period === preferredPeriod) ?? UrlTaPerdOptions.Hour;
  const intraday = isDetailIntradayPeriod(perd);
  const catalogName = useStocksStore((state) =>
    state.stocks.find((stock) => stock.id === id)?.name ??
    state.menu.find((stock) => stock.id === id)?.name,
  );
  const marketSession = useMarketSession(id ?? "");
  const [historySuccess, setHistorySuccess] = useState<{ key: string; updatedAt: number } | null>(null);
  // Shared zoom and pan state
  const [visibleCount, setVisibleCount] = useState(120);
  const [rightOffset, setRightOffset] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);

  // Documentation modal state
  const [isDocOpen, setIsDocOpen] = useState(false);

  const docMap = useMemo(() => {
    const map: Record<string, { title: string; content: string }> = {};
    CHART_CONFIG.forEach((cfg) => {
      map[cfg.id] = { title: cfg.title, content: cfg.docContent };
    });
    return map;
  }, []);

  const handleSetPerd = useCallback((newPerd: DetailPeriod) => {
    localStorage.setItem("detail:perd:type", newPerd);
    setPreferredPeriod(newPerd);
  }, []);

  const slides = useMemo(
    () =>
      CHART_CONFIG.map((cfg) => ({
        id: cfg.id,
        content: cfg.component({
          symbol: id,
          perd,
          visibleCount,
          setVisibleCount,
          rightOffset,
          setRightOffset,
        }),
      })),
    [id, perd, visibleCount, rightOffset],
  );

  const goToSlide = useCallback((index: number) => {
    if (index >= 0 && index < slides.length) {
      setCurrent(index);
    } else if (index < 0) {
      setCurrent(slides.length - 1);
    } else if (index >= slides.length) {
      setCurrent(0);
    }
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (scrolling || isDocOpen || !carouselOwnsEvent(e)) return;
      e.preventDefault();
      setScrolling(true);

      if (e.deltaY > 0) {
        goToSlide(current + 1);
      } else if (e.deltaY < 0) {
        goToSlide(current - 1);
      }

      setTimeout(() => setScrolling(false), 800);
    },
    [current, scrolling, goToSlide, isDocOpen],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (scrolling || isDocOpen || !shouldHandleDetailShortcut(event)) return;

      event.preventDefault();

      if (event.key === "ArrowUp") {
        goToSlide(current - 1);
      } else if (event.key === "ArrowDown") {
        goToSlide(current + 1);
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        handleSetPerd(cycleDetailPeriod(perd, event.key, id));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [current, scrolling, goToSlide, perd, id, handleSetPerd, isDocOpen]);

  const slideVariants: Variants = {
    initial: (direction: number) => ({
      y: direction > 0 ? "100%" : "-100%",
      opacity: 0,
    }),
    animate: {
      y: 0,
      opacity: 1,
      transition: { duration: 0.3, ease: "easeInOut" },
    },
    exit: (direction: number) => ({
      y: direction > 0 ? "-100%" : "100%",
      opacity: 0,
      transition: { duration: 0.3, ease: "easeInOut" },
    }),
  };

  const direction = (next: number) => next - current;

  // data
  const navigate = useNavigate();

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    const setup = async () => {
      unlisten = await listen("detail", (event: any) => {
        const { url } = event.payload;
        navigate(url);
      });
    };
    setup();
    return () => {
      if (unlisten) unlisten();
    };
  }, [navigate]);

  const historyKey = id && perd ? `market/history/${id}/${perd}` : null;
  const { data: historyData, error, isLoading, isValidating, mutate } = useSWR(
    historyKey,
    async () => {
      return await marketApi.getHistoryData(id as string, perd);
    },
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
      refreshInterval: perd === UrlTaPerdOptions.FifteenMinute && marketSession === "open" ? HISTORY_REFRESH_INTERVAL_MS : 0,
      onSuccess: () => {
        if (historyKey) setHistorySuccess({ key: historyKey, updatedAt: Date.now() });
      },
    },
  );

  const historyUpdatedAt = historySuccess?.key === historyKey ? historySuccess.updatedAt : undefined;
  const historyBars = useMemo(() => {
    const bars: HistoryPoint[] = historyData?.data ?? [];
    if (perd !== UrlTaPerdOptions.FifteenMinute) return bars;

    const cutoff = (historyUpdatedAt ?? Date.now()) / 1000;
    return bars.filter(bar => bar.t <= cutoff);
  }, [historyData, historyUpdatedAt, perd]);
  const deals = useMemo(() => historyBars.map(bar => ({
    ...bar,
    t: intraday ? formatDateTime(bar.t * 1000) : dateFormat(bar.t * 1000, Mode.TimeStampToNumber) as number,
  })), [historyBars, intraday]);
  const now = useFreshnessNow(historyUpdatedAt, HISTORY_REFRESH_INTERVAL_MS, marketSession);
  const historyState = useMemo(() => deriveMarketResourceState({ enabled: Boolean(id && perd), hasData: deals.length > 0, resolved: historyData !== undefined, isLoading, isValidating, error, updatedAt: historyUpdatedAt, marketSession, staleAfterMs: HISTORY_REFRESH_INTERVAL_MS, now }), [id, perd, deals.length, historyData, isLoading, isValidating, error, historyUpdatedAt, marketSession, now]);
  const { t } = useTranslation();
  const latestIndex = historyBars.length - 1;
  const latest = deals[latestIndex];
  const periodLabel = t(`Pages.Detail.summary.${detailPeriodLabel[perd]}`);
  const chartSummary = t("a11y.chartSummary", {
    title: getChartTitle(CHART_CONFIG[current], t),
    period: periodLabel,
    count: deals.length,
    latest: latest
      ? t("Pages.Detail.summary.latest", { open: latest.o, high: latest.h, low: latest.l, close: latest.c })
      : t("Pages.Detail.summary.noLatest"),
  });

  return (
    <ThemeProvider theme={analysisTheme}>
      <PageContainer>
        <DetailQuoteHeader
          symbol={routeId ?? ""}
          name={catalogName || historyData?.name}
          latest={historyBars[latestIndex]}
          previousClose={historyBars[latestIndex - 1]?.c}
          intraday={intraday}
          source={perd === UrlTaPerdOptions.FifteenMinute ? t("Pages.Detail.quote.yahooTaiwanSource") : undefined}
        />
        <GlassBar
          perd={perd}
          periods={periods}
          setPerd={handleSetPerd}
          current={current}
          goToSlide={goToSlide}
          onOpenDoc={() => setIsDocOpen(true)}
          currentId={slides[current].id}
        />
        {shouldShowDetailFreshness(slides[current].id, historyState.phase) && (
          <MarketDataStatus state={historyState} retry={mutate} compact />
        )}
        <DealsContext.Provider value={deals}>
          <ChartViewport ref={viewportRef} tabIndex={0} aria-label={t("Pages.Detail.quote.chart")} aria-describedby="detail-chart-summary" onWheel={handleWheel}>
            <Box id="detail-chart-summary" aria-live="polite" aria-atomic="true" sx={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" }}>
              {chartSummary}
            </Box>
            {historyState.phase !== "ready" ? <Box sx={{ position: "absolute", inset: 0, zIndex: 2, display: "grid", placeItems: "center", px: 2 }}><MarketDataStatus state={historyState} retry={mutate} /></Box> : null}
            <AnimatePresence custom={direction(current)} mode="wait">
              <motion.div
                key={slides[current].id}
                custom={direction(current)}
                variants={reduceMotion ? undefined : slideVariants}
                initial={reduceMotion ? false : "initial"}
                animate="animate"
                exit="exit"
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Suspense fallback={<Box role="status">{t("app.loading")}</Box>}>
                  {slides[current].content}
                </Suspense>
              </motion.div>
            </AnimatePresence>
          </ChartViewport>

          {isDocOpen ? (
            <Suspense fallback={<DocModalLoading onClose={() => setIsDocOpen(false)} />}>
              <DocModal
                open
                onClose={() => setIsDocOpen(false)}
                title={getChartTitle(CHART_CONFIG[current], t)}
                markdown={docMap[slides[current].id as keyof typeof docMap]?.content || ""}
              />
            </Suspense>
          ) : null}
        </DealsContext.Provider>
      </PageContainer>
    </ThemeProvider>
  );
};

export default FullscreenVerticalCarousel;
