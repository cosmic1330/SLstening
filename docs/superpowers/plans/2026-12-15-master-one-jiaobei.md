# 大師一號擲杯報告 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans.

**Goal:** 大師一號擲杯後播放兩枚筊杯動畫，進入專屬的短線轉折報告。

**Architecture:** 共用大師二號的報告、行情位置和動畫。大師一號在擲杯時以當時可用資料運算既有轉折門檻，僅在行情基準相符時比較點數。

**Tech Stack:** React、TypeScript、MUI、Vitest。

**Spec:** [台指期擲杯報告](../specs/2026-12-11-jiaobei-report-design.md)

## Global Constraints

- 支援盤中與休市回看，保留擲杯時的報價。
- 盤中越過觀察價位後，日線轉折仍以日盤收盤確認。

## Review Focus

- 切換報告呈現時保留原報價。
- 報價和期交所合約基準對不上時，省略價差。
- 休市回看使用原始時間，兩位大師皆可返回重擲。

### Task 1：共用流程及轉折判讀

- [x] 跑過大師一號動畫、轉折價位、行情不符及休市回看測試，確認新需求先失敗。
- [x] 用 `JiaobeiReport` 共用動畫、行情位置、三個情境與三週期依據，使用 `master` 欄位選擇專屬推論。
- [x] 在大師一號的擲杯事件以報價時間取得日線，重用 `assessHourlyObservation` 檢查基準，再提供實際價差。
- [x] 在原觀察門檻旁加入同契約日盤收盤點差。
- [x] 卦爻 76 項、完整前端 535 項、型別檢查、程式碼檢查與前端建置通過。
