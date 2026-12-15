# 台指期盤中擲杯 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 兩位大師共用可手動取得的台指期一小時方向判讀。

**Architecture:** Rust 在既有台指期報價邊界校正夜盤日期。卦爻頁使用訂閱報價與期交所日線，由共用判讀函式計算三個週期，再由共同入口保存按下時的結果。

**Tech Stack:** Rust、Tauri、React、TypeScript、MUI、Vitest。

**Spec:** [擲杯設計](../specs/2026-12-11-tx-intraday-jiaobei-design.md)

## Global Constraints

- 15 分鐘、60 分鐘、一日；觀察接下來一小時，遇收盤以本盤剩餘時間為限。
- 至少兩個週期同向且沒有反向週期；其餘為觀望。報價超過兩分鐘時暫停擲杯。

## Review Focus

- 週五夜盤分鐘報價有週末位移，價格與時間序列須一起校正。
- 新的交易時段須等本盤報價，且短週期的起點須在本盤。
- 已結束的盤別不再受理擲杯，近收盤顯示本盤截止時間。
- 未滿 60 分鐘仍可採用一日與 15 分鐘；出現反向週期應觀望。
- 切換大師和接收新報價時，保留已按下的快照。

### Task 1: 校正台指期分鐘報價

**Files:** `src-tauri/src/market_watcher.rs`

- [x] 新增 `wtx_tick_restores_friday_night_timestamps`，斷言週日 15:01 與週一 05:00 位移到週五 15:01、週六 05:00，且報價時間同步校正。
- [x] 執行 `cargo test --locked --manifest-path src-tauri/Cargo.toml wtx_tick_restores_friday_night_timestamps` 並確認失敗。
- [x] 重用既有 WTX 時間校正，在 `parse_tick_response` 校正一分鐘報價的 `refreshed_ts` 和 `timestamps`。
- [x] 執行完整 Rust 測試，`cargo test --locked --manifest-path src-tauri/Cargo.toml`，確認通過。

### Task 2: 判讀與頁面入口

**Files:** `src/pages/Home/Guayao/jiaobei.ts`、`jiaobei.test.ts`、`JiaobeiPanel.tsx`、`index.tsx`、`Guayao.test.tsx`、`src/locales/{zh-tw,en}.json`

- [x] 加入判讀與入口測試。驗證開盤 15 分鐘時判讀上漲、60 分鐘反向時觀望、下跌、價格缺口、舊報價、跨午夜、近收盤截止，以及切換大師後仍保留結果。
- [x] 執行 `pnpm test:frontend src/pages/Home/Guayao/jiaobei.test.ts src/pages/Home/Guayao/Guayao.test.tsx` 並確認新測試失敗。
- [x] 實作 `readJiaobei(tick: TickDealsType | undefined, daily: readonly TxDailyBar[], now: number)`，回傳可用狀態或含方向、價差、報價、取樣與截止時間的快照。盤中從同一盤別的分鐘序列選取比較價格，一日採用完成的日線。
- [x] 實作 `JiaobeiPanel`，從共用行情管線取報價。單一元件掛在大師頁的共同父層，沿用 `useTxDaily`，照既有 i18n 慣例提供中英文。
- [x] 使用已安裝的工具執行完整 Vitest、TypeScript 檢查、`node scripts/lint.mjs` 和 Vite 建置。
- [x] 審查後補上到期契約提早收盤的判讀，先重現 15 分鐘的截止差異，再使用既有到期時間規則。卦爻測試也驗證了夜盤 05:00 截止。
