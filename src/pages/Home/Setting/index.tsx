import ChartIcon from "@mui/icons-material/BarChart";
import BugReportIcon from "@mui/icons-material/BugReport";
import DownloadIcon from "@mui/icons-material/CloudDownload";
import BackupIcon from "@mui/icons-material/CloudUpload";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LogoutIcon from "@mui/icons-material/Logout";
import PersonIcon from "@mui/icons-material/PersonOutline";
import SettingsIcon from "@mui/icons-material/Settings";
import TuneIcon from "@mui/icons-material/Tune";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  styled,
  Switch,
  Tab,
  Tabs,
  ThemeProvider,
  Typography,
} from "@mui/material";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useUser } from "../../../context/UserContext";
import useDownloadStocks from "../../../hooks/useDownloadStocks";
import useDebugStore from "../../../store/debug.store";
import useUIStore from "../../../store/UI.store";
import useStocksStore from "../../../store/Stock.store";
import { CLOUD_BACKUP_MAX_BYTES, cloudBackupPayloadBytes } from "../../../account/cloudBackup";
import { getAutoUpdateEnabled, openNativeLogDirectory, setAutoUpdateEnabled } from "../../../account/native";
import { analysisTheme, semanticTokens } from "../../../theme";
import IndicatorSettingsSection from "./IndicatorSettingsSection";
import pkg from "../../../../package.json";

const VERSION = pkg.version || "0.1.0";

const palette = semanticTokens.analysis;

const settingTabs = ["general", "market", "backup", "account"] as const;

type MarketVisibilityKey =
  | "cnn"
  | "mm"
  | "nasdaq"
  | "sox"
  | "twse"
  | "otc"
  | "wtx"
  | "margin";

type MarketVisibility = Record<MarketVisibilityKey, boolean>;

const MARKET_VISIBILITY_KEYS: readonly MarketVisibilityKey[] = [
  "cnn",
  "mm",
  "nasdaq",
  "sox",
  "twse",
  "otc",
  "wtx",
  "margin",
];

const DEFAULT_MARKET_VISIBILITY: MarketVisibility = {
  cnn: true,
  mm: true,
  nasdaq: true,
  sox: true,
  twse: true,
  otc: true,
  wtx: true,
  margin: true,
};

const readMarketVisibility = (): MarketVisibility => {
  const saved = localStorage.getItem("slitenting-market-info-visibility");
  if (!saved) return { ...DEFAULT_MARKET_VISIBILITY };

  try {
    const parsed: unknown = JSON.parse(saved);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...DEFAULT_MARKET_VISIBILITY };
    }

    const record = parsed as Record<string, unknown>;
    return MARKET_VISIBILITY_KEYS.reduce<MarketVisibility>((next, key) => {
      next[key] = typeof record[key] === "boolean" ? record[key] : true;
      return next;
    }, { ...DEFAULT_MARKET_VISIBILITY });
  } catch {
    return { ...DEFAULT_MARKET_VISIBILITY };
  }
};

const PageContainer = styled(Box)({
  position: "relative",
  width: "100%",
  height: "100%",
  overflowX: "hidden",
  overflowY: "auto",
  backgroundColor: palette.canvas,
  color: palette.text,
  colorScheme: "dark",
  "@media (prefers-reduced-motion: reduce)": {
    scrollBehavior: "auto",
  },
});

const SectionCard = styled("section")({
  backgroundColor: palette.panel,
  border: `1px solid ${palette.border}`,
  borderRadius: 16,
  overflow: "hidden",
});

const SettingRow = styled(Box)({
  display: "flex",
  alignItems: "center",
  gap: 12,
  minWidth: 0,
  minHeight: 72,
  padding: "12px 0",
  "&:not(:first-child)": { borderTop: `1px solid ${palette.border}` },
  "&:is(label)": { cursor: "pointer" },
});

const SectionBody = styled(Stack)(({ theme }) => ({
  padding: theme.spacing(0, 4, 2),
  [theme.breakpoints.down("sm")]: { padding: theme.spacing(0, 3, 2) },
}));

const FocusableButton = styled(Button)({
  minHeight: 44,
  borderRadius: 10,
  border: `1px solid ${palette.border}`,
  boxShadow: "none",
  color: palette.text,
  fontWeight: 750,
  lineHeight: 1.15,
  textTransform: "none",
  transition: "background-color 150ms ease",
  "&:hover": {
    backgroundColor: palette.surfaceSubtle,
  },
  '&[aria-pressed="true"]': {
    backgroundColor: palette.focusTint,
    borderColor: palette.focusBorder,
    color: palette.focus,
  },
  '&.Mui-disabled[aria-busy="true"]': {
    color: palette.textMuted,
  },
  "&:focus-visible": {
    outline: `3px solid ${palette.focus}`,
    outlineOffset: 3,
  },
  "@media (prefers-reduced-motion: reduce)": {
    transition: "none",
  },
});

const DisclosureSummary = styled(Button)({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  width: "100%",
  minHeight: 68,
  padding: "12px 16px",
  borderRadius: 0,
  color: palette.text,
  textAlign: "left",
  textTransform: "none",
  "&:focus-visible": {
    outline: `3px solid ${palette.focus}`,
    outlineOffset: -4,
  },
});

const SectionIcon = styled(Box)({
  display: "grid",
  placeItems: "center",
  flex: "0 0 auto",
  width: 36,
  height: 36,
  borderRadius: 8,
  color: palette.focus,
  backgroundColor: palette.focusTint,
});

const SwitchStyles = {
  flexShrink: 0,
  "& .MuiSwitch-switchBase.Mui-checked": {
    color: palette.focus,
  },
  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
    backgroundColor: palette.focus,
    opacity: 0.42,
  },
  "& .MuiSwitch-track": {
    backgroundColor: "rgba(255, 255, 255, 0.25)",
    opacity: 1,
  },
  "& .MuiSwitch-switchBase.Mui-focusVisible": {
    outline: `3px solid ${palette.focus}`,
    outlineOffset: 2,
  },
};

const marketVisibilityGroups: Array<{
  labelKey: "indices" | "signals";
  items: Array<{ key: MarketVisibilityKey; labelKey: string }>;
}> = [{
  labelKey: "indices",
  items: [
    { key: "twse", labelKey: "twse" },
    { key: "otc", labelKey: "otc" },
    { key: "wtx", labelKey: "wtx" },
    { key: "nasdaq", labelKey: "nasdaq" },
    { key: "sox", labelKey: "sox" },
  ],
}, {
  labelKey: "signals",
  items: [
    { key: "cnn", labelKey: "cnn" },
    { key: "mm", labelKey: "mm" },
    { key: "margin", labelKey: "margin" },
  ],
}];

function SettingRowText({
  title,
  hint,
}: {
  title: string;
  hint?: string;
}) {
  return (
    <Box component="span" sx={{ display: "block", minWidth: 0, flex: 1 }}>
      <Typography
        component="span"
        sx={{
          display: "block",
          color: palette.text,
          fontSize: "0.96rem",
          fontWeight: 750,
          lineHeight: 1.2,
          overflowWrap: "anywhere",
        }}
      >
        {title}
      </Typography>
      {hint ? (
        <Typography
          component="span"
          sx={{
            display: "block",
            mt: 1,
            color: palette.textMuted,
            fontSize: "0.8125rem",
            lineHeight: 1.5,
            overflowWrap: "anywhere",
          }}
        >
          {hint}
        </Typography>
      ) : null}
    </Box>
  );
}

function SectionHeading({
  icon,
  title,
  hint,
  headingId,
}: {
  icon: React.ReactNode;
  title: string;
  hint?: string;
  headingId: string;
}) {
  return (
    <Stack direction="row" spacing={3} alignItems="center" sx={{ px: { xs: 3, sm: 4 }, pt: 4, pb: 2 }}>
      <SectionIcon aria-hidden="true">
        {icon}
      </SectionIcon>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          id={headingId}
          component="h2"
          sx={{ fontSize: { xs: "1.05rem", sm: "1.12rem" }, fontWeight: 750, lineHeight: 1.15 }}
        >
          {title}
        </Typography>
        {hint ? (
          <Typography component="p" sx={{ mt: 0.35, color: palette.textMuted, fontSize: "0.76rem", fontWeight: 650, lineHeight: 1.35 }}>
            {hint}
          </Typography>
        ) : null}
      </Box>
    </Stack>
  );
}

function DisclosureCard({
  id,
  title,
  hint,
  icon,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  icon: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const summaryId = `${id}-summary`;
  const contentId = `${id}-content`;

  return (
    <SectionCard aria-labelledby={summaryId}>
      <DisclosureSummary
        id={summaryId}
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={open ? contentId : undefined}
        aria-label={title}
      >
        <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
          <SectionIcon aria-hidden="true">
            {icon}
          </SectionIcon>
          <Box sx={{ minWidth: 0 }}>
            <Typography component="span" sx={{ display: "block", fontWeight: 750, lineHeight: 1.15, overflowWrap: "anywhere" }}>
              {title}
            </Typography>
            <Typography component="span" sx={{ display: "block", mt: 1, color: palette.textMuted, fontSize: "0.8125rem", lineHeight: 1.4 }}>
              {hint}
            </Typography>
          </Box>
        </Stack>
        <ExpandMoreIcon
          aria-hidden="true"
          sx={{
            flexShrink: 0,
            ml: 1,
            fontSize: 28,
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 200ms ease",
            "@media (prefers-reduced-motion: reduce)": { transition: "none" },
          }}
        />
      </DisclosureSummary>
      {open ? (
        <Box
          id={contentId}
          role="region"
          aria-labelledby={summaryId}
          sx={{ px: { xs: 3, sm: 4 }, pb: 4 }}
        >
          {children}
        </Box>
      ) : null}
    </SectionCard>
  );
}

function Setting() {
  const { t, i18n } = useTranslation();
  const { session, signOut, isSigningOut, signOutError } = useUser();
  const { handleDownloadMenu, disable, failed: catalogFailed } = useDownloadStocks();
  const stockBoxChartType = useUIStore((state) => state.stockBoxChartType);
  const setStockBoxChartType = useUIStore((state) => state.setStockBoxChartType);
  const cloudBackupEnabled = useStocksStore((state) => state.cloudBackupEnabled);
  const cloudBackupLastSuccessAt = useStocksStore((state) => state.cloudBackupLastSuccessAt);
  const stocks = useStocksStore((state) => state.stocks);
  const categories = useStocksStore((state) => state.categories);
  const accountHydrated = useStocksStore((state) => state.hydrated);
  const setCloudBackupEnabled = useStocksStore((state) => state.setCloudBackupEnabled);
  const restoreCloudBackup = useStocksStore((state) => state.restoreCloudBackup);

  const [activeTab, setActiveTab] = useState<(typeof settingTabs)[number]>("general");
  const [alwaysOnTop, setAlwaysOnTop] = useState(
    localStorage.getItem("slitenting-alwaysOnTop") === "true",
  );
  const [autoUpdateEnabled, setAutoUpdateEnabledState] = useState(true);
  const [autoUpdateLoaded, setAutoUpdateLoaded] = useState(false);
  // Keep debug subscriptions narrow; the fallback keeps lightweight test doubles
  // that return the store object compatible with this page.
  const debugModeValue = useDebugStore((state) => state.isVisible) as unknown;
  const toggleVisibilityValue = useDebugStore((state) => state.toggleVisibility) as unknown;
  const debugMode = typeof debugModeValue === "boolean"
    ? debugModeValue
    : Boolean((debugModeValue as { isVisible?: unknown } | null)?.isVisible);
  const toggleVisibility = useCallback(() => {
    if (typeof toggleVisibilityValue === "function") {
      (toggleVisibilityValue as () => void)();
      return;
    }
    (debugModeValue as { toggleVisibility?: () => void } | null)?.toggleVisibility?.();
  }, [debugModeValue, toggleVisibilityValue]);
  const [marketVisibility, setMarketVisibility] = useState<MarketVisibility>(readMarketVisibility);
  const [dataOpen, setDataOpen] = useState(false);
  const [accountDetailsOpen, setAccountDetailsOpen] = useState(false);
  const [logOpenError, setLogOpenError] = useState(false);
  const [indicatorOpen, setIndicatorOpen] = useState(false);
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState<"idle" | "loading" | "restored" | "not_found" | "error">("idle");
  const restoreRequestInFlight = useRef(false);
  const restoreRequestGeneration = useRef(0);
  const accountEmail = session?.user?.email?.trim() || t("settings.accountUnknown");
  const accountUserId = session?.user?.id?.trim() || t("settings.accountUnknown");

  const handleSignOut = useCallback(() => {
    void signOut().catch(() => undefined);
  }, [signOut]);

  const handleAlwaysOnTopChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const checked = event.target.checked;
      setAlwaysOnTop(checked);
      localStorage.setItem("slitenting-alwaysOnTop", checked.toString());
      void getCurrentWindow().setAlwaysOnTop(checked);
    },
    [],
  );

  useEffect(() => {
    let active = true;
    void getAutoUpdateEnabled().then((enabled) => {
      if (!active) return;
      setAutoUpdateEnabledState(enabled);
      setAutoUpdateLoaded(true);
    }).catch(() => {
      if (active) setAutoUpdateLoaded(true);
    });
    return () => { active = false; };
  }, []);

  const handleAutoUpdateChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const enabled = event.target.checked;
    setAutoUpdateEnabledState(enabled);
    void setAutoUpdateEnabled(enabled).catch(() => setAutoUpdateEnabledState(!enabled));
  }, []);

  const handleMarketVisibilityChange = useCallback(
    (key: MarketVisibilityKey, checked: boolean) => {
      setMarketVisibility((previous) => {
        const next: MarketVisibility = { ...previous, [key]: checked };
        localStorage.setItem("slitenting-market-info-visibility", JSON.stringify(next));
        return next;
      });
    },
    [],
  );

  const handleAllMarketVisibility = useCallback((visible: boolean) => {
    const next = MARKET_VISIBILITY_KEYS.reduce<MarketVisibility>((settings, key) => {
      settings[key] = visible;
      return settings;
    }, { ...DEFAULT_MARKET_VISIBILITY });
    localStorage.setItem("slitenting-market-info-visibility", JSON.stringify(next));
    setMarketVisibility(next);
  }, []);

  const handleCloudBackupChange = useCallback((checked: boolean) => {
    void setCloudBackupEnabled(checked).catch(() => undefined);
  }, [setCloudBackupEnabled]);

  const handleRestoreDialogOpen = useCallback(() => {
    setRestoreStatus("idle");
    setRestoreDialogOpen(true);
  }, []);

  const handleRestoreDialogClose = useCallback(() => {
    if (restoreStatus !== "loading") setRestoreDialogOpen(false);
  }, [restoreStatus]);

  const handleRestoreConfirm = useCallback(() => {
    if (restoreStatus === "loading" || restoreRequestInFlight.current) return;
    restoreRequestInFlight.current = true;
    const requestGeneration = restoreRequestGeneration.current + 1;
    restoreRequestGeneration.current = requestGeneration;
    setRestoreStatus("loading");
    void restoreCloudBackup()
      .then((result) => {
        if (restoreRequestGeneration.current === requestGeneration) setRestoreStatus(result);
      })
      .catch(() => {
        if (restoreRequestGeneration.current === requestGeneration) setRestoreStatus("error");
      })
      .finally(() => {
        if (restoreRequestGeneration.current !== requestGeneration) return;
        restoreRequestInFlight.current = false;
        setRestoreDialogOpen(false);
      });
  }, [restoreCloudBackup, restoreStatus]);

  const backupBytes = useMemo(
    () => cloudBackupPayloadBytes({ stocks, categories }),
    [stocks, categories],
  );
  const backupOverLimit = backupBytes > CLOUD_BACKUP_MAX_BYTES;

  const lastBackupLabel = cloudBackupLastSuccessAt
    ? new Intl.DateTimeFormat(i18n.resolvedLanguage?.startsWith("zh") ? "zh-TW" : "en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(cloudBackupLastSuccessAt))
    : t("settings.cloudBackupNever");

  const activeLanguage = i18n.resolvedLanguage?.toLowerCase().startsWith("zh") ? "zh-TW" : "en";
  const visibleMarketCount = Object.values(marketVisibility).filter(Boolean).length;

  const page = (
    <PageContainer>
      <Container
        maxWidth="md"
        disableGutters
        sx={{ px: { xs: 3, sm: 5, lg: 7 }, pt: { xs: 4, sm: 5, lg: 6 }, pb: 7 }}
      >
        <Typography component="h1" sx={{ mb: 4, fontSize: { xs: "1.5rem", sm: "1.9rem" }, fontWeight: 750, letterSpacing: "-0.025em", lineHeight: 1.2 }}>
          {t("settings.title")}
        </Typography>

        <Tabs
          value={activeTab}
          onChange={(_, tab: (typeof settingTabs)[number]) => setActiveTab(tab)}
          variant="fullWidth"
          aria-label={t("settings.title")}
          sx={{
            mb: 4,
            p: 1,
            borderRadius: 3,
            border: `1px solid ${palette.border}`,
            bgcolor: palette.panelMuted,
            "& .MuiTabs-list": { gap: 0.5 },
            "& .MuiTabs-indicator": { display: "none" },
            "& .MuiTab-root": {
              minWidth: 0,
              minHeight: 44,
              px: { xs: 0.5, sm: 2 },
              py: 1,
              borderRadius: 2,
              border: "1px solid transparent",
              color: palette.textMuted,
              fontSize: { xs: "0.78rem", sm: "0.88rem" },
              fontWeight: 700,
              textTransform: "none",
              lineHeight: 1.2,
              overflowWrap: "anywhere",
              "&:hover": { backgroundColor: palette.surfaceSubtle, color: palette.text },
              "&.Mui-selected": {
                backgroundColor: palette.focusTint,
                borderColor: palette.focusBorder,
                color: palette.focus,
              },
              "&.Mui-focusVisible": {
                outline: `2px solid ${palette.focus}`,
                outlineOffset: -3,
              },
            },
          }}
        >
          {settingTabs.map((tab) => (
            <Tab key={tab} value={tab} id={`settings-tab-${tab}`} aria-controls={`settings-panel-${tab}`} label={t(`settings.tabs.${tab}`)} wrapped />
          ))}
        </Tabs>

        <Box role="tabpanel" id="settings-panel-general" aria-labelledby="settings-tab-general" hidden={activeTab !== "general"}>
          {activeTab === "general" ? (
            <SectionCard aria-labelledby="settings-application-heading">
              <SectionHeading
                headingId="settings-application-heading"
                icon={<SettingsIcon fontSize="small" />}
                title={t("settings.application")}
              />
              <SectionBody>
                <SettingRow sx={{ flexWrap: "wrap" }}>
                  <SettingRowText title={t("settings.languageLabel")} />
                  <Stack direction="row" gap={1} flexWrap="wrap" role="group" aria-label={t("settings.languageLabel")}>
                    {(["en", "zh-TW"] as const).map((language) => (
                      <FocusableButton key={language} type="button" lang={language} onClick={() => void i18n.changeLanguage(language)} aria-pressed={activeLanguage === language}>
                        {t(`language.${language}`, { lng: language })}
                      </FocusableButton>
                    ))}
                  </Stack>
                </SettingRow>

                <SettingRow as="label">
                  <SettingRowText title={t("settings.alwaysOnTop")} hint={t("settings.alwaysOnTopHint")} />
                  <Switch
                    checked={alwaysOnTop}
                    onChange={handleAlwaysOnTopChange}
                    slotProps={{ input: { "aria-label": t("settings.alwaysOnTop") } }}
                    sx={SwitchStyles}
                  />
                </SettingRow>

                <SettingRow as="label">
                  <SettingRowText title={t("settings.autoUpdate")} hint={t("settings.autoUpdateHint")} />
                  <Switch
                    checked={autoUpdateEnabled}
                    disabled={!autoUpdateLoaded}
                    onChange={handleAutoUpdateChange}
                    slotProps={{ input: { "aria-label": t("settings.autoUpdate") } }}
                    sx={SwitchStyles}
                  />
                </SettingRow>
              </SectionBody>
            </SectionCard>
          ) : null}
        </Box>

        <Box role="tabpanel" id="settings-panel-market" aria-labelledby="settings-tab-market" hidden={activeTab !== "market"}>
          {activeTab === "market" ? (
            <Stack spacing={3}>
              <SectionCard aria-labelledby="settings-charts-heading">
                <SectionHeading
                  headingId="settings-charts-heading"
                  icon={<ChartIcon fontSize="small" />}
                  title={t("settings.cardChart")}
                  hint={t("settings.cardChartHint")}
                />
                <SectionBody>
                  <Stack direction="row" gap={1} flexWrap="wrap" role="group" aria-labelledby="settings-charts-heading" sx={{ pb: 2 }}>
                    <FocusableButton type="button" onClick={() => setStockBoxChartType("tick")} aria-pressed={stockBoxChartType === "tick"}>
                      {t("settings.live")}
                    </FocusableButton>
                    <FocusableButton type="button" onClick={() => setStockBoxChartType("mak")} aria-pressed={stockBoxChartType === "mak"}>
                      {t("settings.candle")}
                    </FocusableButton>
                  </Stack>
                </SectionBody>
              </SectionCard>

              <SectionCard aria-labelledby="settings-market-heading">
                <SectionHeading
                  headingId="settings-market-heading"
                  icon={<SettingsIcon fontSize="small" />}
                  title={t("settings.marketInfo")}
                  hint={t("settings.marketInfoSectionHint")}
                />
                <Stack spacing={2.5} sx={{ px: { xs: 3, sm: 4 }, pb: 4 }}>
                  <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={2}>
                    <Typography sx={{ color: palette.textMuted, fontSize: "0.76rem", fontWeight: 750 }}>
                      {t("settings.marketVisibleCount", { visible: visibleMarketCount, total: MARKET_VISIBILITY_KEYS.length })}
                    </Typography>
                    <Stack direction="row" spacing={0.75}>
                      <FocusableButton
                        type="button"
                        onClick={() => handleAllMarketVisibility(true)}
                        disabled={visibleMarketCount === MARKET_VISIBILITY_KEYS.length}
                        sx={{ minHeight: 32, px: 1.1, py: 0.25, fontSize: "0.75rem" }}
                      >
                        {t("settings.showAllMarkets")}
                      </FocusableButton>
                      <FocusableButton
                        type="button"
                        onClick={() => handleAllMarketVisibility(false)}
                        disabled={visibleMarketCount === 0}
                        sx={{ minHeight: 32, px: 1.1, py: 0.25, fontSize: "0.75rem" }}
                      >
                        {t("settings.hideAllMarkets")}
                      </FocusableButton>
                    </Stack>
                  </Stack>

                  {marketVisibilityGroups.map((group) => (
                    <Box key={group.labelKey}>
                      <Typography component="h3" sx={{ mb: 0.65, color: palette.text, fontSize: "0.78rem", fontWeight: 850 }}>
                        {t(`settings.marketGroups.${group.labelKey}`)}
                      </Typography>
                      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 9rem), 1fr))", gap: 2 }}>
                        {group.items.map(({ key, labelKey }) => {
                          const label = t(`settings.marketLabels.${labelKey}`);
                          const checked = marketVisibility[key];
                          return (
                            <Box
                              component="label"
                              key={key}
                              sx={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 0.5,
                                minWidth: 0,
                                minHeight: 48,
                                pl: 2,
                                pr: 1,
                                py: 1,
                                border: "1px solid",
                                borderColor: checked ? palette.focusBorder : palette.border,
                                borderRadius: "8px",
                                backgroundColor: checked ? palette.focusTint : palette.panelMuted,
                                cursor: "pointer",
                              }}
                            >
                              <Typography component="span" sx={{ minWidth: 0, color: palette.text, fontSize: "0.75rem", fontWeight: 750, lineHeight: 1.25, overflowWrap: "anywhere" }}>
                                {label}
                              </Typography>
                              <Switch
                                size="small"
                                checked={checked}
                                onChange={(event) => handleMarketVisibilityChange(key, event.target.checked)}
                                slotProps={{ input: { "aria-label": label } }}
                                sx={SwitchStyles}
                              />
                            </Box>
                          );
                        })}
                      </Box>
                    </Box>
                  ))}
                </Stack>
              </SectionCard>

              <DisclosureCard
                id="technical-indicators"
                title={t("settings.indicators")}
                hint={t("settings.indicatorSectionHint")}
                icon={<TuneIcon fontSize="small" />}
                open={indicatorOpen}
                onToggle={() => setIndicatorOpen((current) => !current)}
              >
                <IndicatorSettingsSection />
              </DisclosureCard>
            </Stack>
          ) : null}
        </Box>

        <Box role="tabpanel" id="settings-panel-backup" aria-labelledby="settings-tab-backup" hidden={activeTab !== "backup"}>
          {activeTab === "backup" ? (
            <Stack spacing={3}>
              <SectionCard aria-labelledby="settings-backup-heading">
                <SectionHeading
                  headingId="settings-backup-heading"
                  icon={<BackupIcon fontSize="small" />}
                  title={t("settings.cloudBackup")}
                />
                <SectionBody>
                  <SettingRow as="label">
                    <SettingRowText
                      title={t("settings.automaticCloudUpload")}
                      hint={t(cloudBackupEnabled ? "settings.cloudBackupEnabledHint" : "settings.cloudBackupDisabledHint", { lastBackup: lastBackupLabel })}
                    />
                    <Switch
                      checked={cloudBackupEnabled}
                      disabled={!accountHydrated || (backupOverLimit && !cloudBackupEnabled)}
                      onChange={(event) => handleCloudBackupChange(event.target.checked)}
                      slotProps={{ input: { "aria-label": t("settings.automaticCloudUpload") } }}
                      sx={SwitchStyles}
                    />
                  </SettingRow>
                  <SettingRow sx={{ alignItems: { xs: "stretch", sm: "center" }, flexDirection: { xs: "column", sm: "row" } }}>
                    <SettingRowText title={t("settings.restoreCloudBackup")} hint={t("settings.restoreCloudBackupHint")} />
                    <FocusableButton
                      type="button"
                      onClick={handleRestoreDialogOpen}
                      disabled={!accountHydrated || restoreStatus === "loading"}
                      aria-busy={restoreStatus === "loading"}
                      startIcon={restoreStatus === "loading" ? <CircularProgress size={16} color="inherit" aria-hidden="true" /> : <DownloadIcon fontSize="small" aria-hidden="true" />}
                    >
                      {restoreStatus === "loading" ? t("settings.restoringCloudBackup") : t("settings.restoreCloudBackup")}
                    </FocusableButton>
                  </SettingRow>
                  {restoreStatus === "restored" ? <Alert severity="success" role="status">{t("settings.restoreCloudBackupSuccess")}</Alert> : null}
                  {restoreStatus === "not_found" ? <Alert severity="info" role="status">{t("settings.restoreCloudBackupNotFound")}</Alert> : null}
                  {restoreStatus === "error" ? <Alert severity="error" role="alert">{t("settings.restoreCloudBackupFailed")}</Alert> : null}
                  {backupOverLimit ? (
                    <Alert severity="warning" role="alert">
                      {t("settings.cloudBackupSizeLimit", { bytes: backupBytes, limit: CLOUD_BACKUP_MAX_BYTES })}
                    </Alert>
                  ) : null}
                </SectionBody>
              </SectionCard>

              <SectionCard aria-labelledby="settings-stock-data-heading">
                <SectionHeading
                  headingId="settings-stock-data-heading"
                  icon={<DownloadIcon fontSize="small" />}
                  title={t("settings.stockData")}
                />
                <SectionBody>
                  <SettingRow sx={{ alignItems: { xs: "stretch", sm: "center" }, flexDirection: { xs: "column", sm: "row" } }}>
                    <SettingRowText title={t("settings.updateStocks")} hint={t("settings.updateStocksHint")} />
                    <FocusableButton
                      type="button"
                      onClick={() => void handleDownloadMenu()}
                      disabled={disable}
                      aria-busy={disable}
                      startIcon={disable ? <CircularProgress size={16} color="inherit" aria-hidden="true" /> : <DownloadIcon fontSize="small" aria-hidden="true" />}
                    >
                      {disable ? t("settings.updating") : t("settings.update")}
                    </FocusableButton>
                  </SettingRow>
                  {catalogFailed && <Alert severity="error">{t("watchlist.catalogUpdateFailed")}</Alert>}
                </SectionBody>
              </SectionCard>

              <DisclosureCard
                id="data-diagnostics"
                title={t("settings.dataDiagnostics")}
                hint={t("settings.dataSectionHint")}
                icon={<BugReportIcon fontSize="small" />}
                open={dataOpen}
                onToggle={() => setDataOpen((current) => !current)}
              >
                <SettingRow as="label">
                  <SettingRowText title={t("settings.developer")} hint={t("settings.developerHint")} />
                  <Switch
                    checked={debugMode}
                    onChange={toggleVisibility}
                    slotProps={{ input: { "aria-label": t("settings.developer") } }}
                    sx={SwitchStyles}
                  />
                </SettingRow>
                <SettingRow sx={{ alignItems: { xs: "stretch", sm: "center" }, flexDirection: { xs: "column", sm: "row" } }}>
                  <SettingRowText title={t("settings.openLogFolder")} hint={t("settings.openLogFolderHint")} />
                  <FocusableButton type="button" onClick={() => void openNativeLogDirectory().then(() => setLogOpenError(false)).catch(() => setLogOpenError(true))}>
                    {t("settings.openLogFolder")}
                  </FocusableButton>
                </SettingRow>
                {logOpenError ? <Alert severity="error">{t("settings.openLogFolderFailed")}</Alert> : null}
              </DisclosureCard>
            </Stack>
          ) : null}
        </Box>

        <Box role="tabpanel" id="settings-panel-account" aria-labelledby="settings-tab-account" hidden={activeTab !== "account"}>
          {activeTab === "account" ? (
            <Stack spacing={3}>
              <SectionCard aria-labelledby="settings-account-heading">
                <SectionHeading
                  headingId="settings-account-heading"
                  icon={<PersonIcon fontSize="small" />}
                  title={t("settings.account")}
                />
                <SectionBody>
                  <SettingRow sx={{ alignItems: { xs: "stretch", sm: "center" }, flexDirection: { xs: "column", sm: "row" } }}>
                    <SettingRowText title={t("settings.accountEmail")} hint={accountEmail} />
                    <FocusableButton
                      type="button"
                      onClick={handleSignOut}
                      disabled={isSigningOut}
                      aria-busy={isSigningOut}
                      startIcon={isSigningOut ? <CircularProgress size={16} color="inherit" aria-hidden="true" /> : <LogoutIcon fontSize="small" aria-hidden="true" />}
                      sx={{ color: "error.light", borderColor: "error.dark" }}
                    >
                      {isSigningOut ? t("settings.signingOut") : t("settings.logout")}
                    </FocusableButton>
                  </SettingRow>
                  {signOutError ? (
                    <Alert severity="error" role="alert">
                      {t("settings.signOutError", { error: signOutError })}
                    </Alert>
                  ) : null}
                </SectionBody>
              </SectionCard>

              <DisclosureCard
                id="account-details"
                title={t("settings.accountDetails")}
                hint={t("settings.accountDetailsHint")}
                icon={<PersonIcon fontSize="small" />}
                open={accountDetailsOpen}
                onToggle={() => setAccountDetailsOpen((current) => !current)}
              >
                <SettingRowText title={t("settings.accountUserId")} hint={accountUserId} />
              </DisclosureCard>
            </Stack>
          ) : null}
        </Box>

        <Dialog
          open={restoreDialogOpen}
          onClose={handleRestoreDialogClose}
          fullWidth
          maxWidth="xs"
          aria-labelledby="restore-cloud-backup-title"
          aria-describedby="restore-cloud-backup-description"
        >
          <DialogTitle id="restore-cloud-backup-title">{t("settings.restoreCloudBackupConfirmTitle")}</DialogTitle>
          <DialogContent dividers>
            <Typography id="restore-cloud-backup-description">{t("settings.restoreCloudBackupConfirmMessage")}</Typography>
          </DialogContent>
          <DialogActions sx={{ p: 2, gap: 1, flexWrap: "wrap" }}>
            <Button onClick={handleRestoreDialogClose} disabled={restoreStatus === "loading"}>{t("settings.cancel")}</Button>
            <Button variant="contained" onClick={handleRestoreConfirm} disabled={restoreStatus === "loading"} aria-busy={restoreStatus === "loading"}>
              {restoreStatus === "loading" ? t("settings.restoringCloudBackup") : t("settings.confirmRestoreCloudBackup")}
            </Button>
          </DialogActions>
        </Dialog>

        <Typography component="p" variant="caption" color="text.secondary" sx={{ mt: 4, textAlign: "right" }}>
          {t("settings.version", { version: VERSION })}
        </Typography>
      </Container>
    </PageContainer>
  );
  return <ThemeProvider theme={analysisTheme}>{page}</ThemeProvider>;
}

export default Setting;
