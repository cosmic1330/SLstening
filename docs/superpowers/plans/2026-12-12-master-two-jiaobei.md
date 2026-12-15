# 大師二號擲杯報告 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** 大師二號擲杯後，進入解釋盤中位置、偏向與波段等待原因的專屬報告。

**Architecture:** 擲杯沿用台指期報價，由 `readJiaobei` 再提供同盤近一小時的取樣區間。大師二號在擲杯時固定所選多空、行情與既有波段原因，播放動畫後呈現獨立報告。

**Tech Stack:** React、TypeScript、MUI、Vitest。

**Spec:** [台指期擲杯報告](../specs/2026-12-11-jiaobei-report-design.md)，本次範圍為大師二號。

## Global Constraints

- 一小時盤中觀察使用 15 分鐘、60 分鐘和一日。波段背景仍使用既有 3～5 個交易日的規則。
- 區間取同一盤最近一小時的分鐘價，盤中價差以同源行情計算。官方波段價位單獨顯示其評估基準。
- 既有等待及進場門檻照原先規則判讀。

## Review Focus

- 開盤只有少量或沒有可用的分鐘取樣時，報告提示缺資料。
- 動畫期間行情更新，仍使用按下時的價格、區間與多空方向。
- 價格已超過區間邊界時，顯示已越過的距離。
- 看多、看空對同一盤中動向的支持度不同。
- 直接顯示報告符合減少動態效果偏好，返回仍是同一位大師。

### Task 1: 大師二號的動畫和報告

**Files:** `src/pages/Home/Guayao/{jiaobei.ts,jiaobei.test.ts,JiaobeiPanel.tsx,MasterTwo.tsx,MasterTwoJiaobei.tsx,index.tsx,Guayao.test.tsx}`、`src/locales/{zh-tw,en}.json`。

- [x] 加入行情區間與大師二號入口測試，驗證同盤取樣、擲出的報價固定、三情境、返回和減少動態效果。
- [x] 執行測試，確認新需求先失敗。
- [x] 在 `JiaobeiSnapshot` 提供報價時間、盤別與近一小時區間，讓 `JiaobeiPanel` 在大師二號交回快照。
- [x] 在 `MasterTwo` 固定原本的波段原因與基準，`MasterTwoJiaobei` 管理動畫和完整報告的切換。
- [x] 在原本的波段決策卡旁標出評估價相對於觀察區、目標或失效價的位置，並驗證失效時在決策卡直接顯示兩個價位。
- [x] 卦爻 73 項與完整前端 532 項測試通過。型別檢查、程式碼檢查及前端建置通過。
