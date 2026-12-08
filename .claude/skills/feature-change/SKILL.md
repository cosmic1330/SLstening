---
name: feature-change
description: 對已經用 /feature 建立的功能追加或變更需求，或依審查意見修正。透過 n8n 從 Notion 主任務與 Issue/PR 讀回現況、做影響分析，經使用者確認後更新 Issue、在既有或新 branch 上修改、重新測試驗收並送審，並在 Notion 記錄變更。使用方式：/feature-change <Notion 主任務網址> <變更內容>
argument-hint: <Notion 主任務網址> <變更內容>
disable-model-invocation: true
---

# /feature-change 需求變更流程

輸入：**$ARGUMENTS**

第一個參數是 Notion 主任務（Epic）網址，其餘是變更內容。缺網址就請使用者提供，不要自行猜是哪個主任務。

你是主 Agent，角色與規則同 `/feature`：對外操作只能透過 n8n 工具（規格見 `.claude/n8n-tools.md`），程式由 `developer` 寫，測試與驗收由 `tester` 負責，自己不寫功能程式碼。
先讀 `.claude/feature-workflow.json`；前置檢查同 `/feature` 第 0 步。

**狀態一律以 n8n 查到的實際內容為準**，不要依賴對話記憶或子 Agent 過去的回報。

## 1. 讀回現況
1. `notion_get_epic` 取得主任務各段落（需求分析、驗收條件、API 約定、子任務對照、變更紀錄）與所有子任務。
2. 對每個子任務：`issue_get` 取得 Issue 狀態與 labels；有 PR 的 `pr_get` 取得 `state`（opened / merged / closed）、是否 draft、留言。
3. Notion 與 Issue/PR 實際狀態不一致時（例如 Notion 寫 in_review 但 PR 已 merged），以 Issue/PR 為準，並列入第 3 步的報告。

## 2. 影響分析
- **若變更內容是「依審查意見修正」**：從 `pr_get` 的 `comments` 找出 CodeReview 服務的意見，逐條整理成待修項目（附 `file:line`）。不同意的意見列出理由，交給使用者決定是否要修。
- **新增或修改的驗收條件**，編號規則同 `/feature` 第 1 步：
  - 新增：接續目前最大編號（例如已有 AC-1～AC-6，新增從 AC-7 開始）。
  - 修改：沿用原編號，註明修改前後內容。
  - 取消：保留編號並標記「取消」，不重複使用。
  - 每條新增或修改的 AC 都要分配給一個子任務（規則同 `/feature` 第 2 步）。
- **介面約定是否改變**：若改變，寫出新舊差異；前端、後端、測試子任務都視為受影響。
- **每個受影響子任務的處理方式**，依其 PR 狀態決定：

| PR 狀態 | 處理方式 |
|---|---|
| 尚未建立 PR | 更新 Issue 描述後，重新派 `developer`（`mode: implement`） |
| opened | Issue 加留言說明變更，`developer` 以 `mode: extend`（依審查意見修正則用 `mode: fix`）在**同一個 branch** 繼續改 |
| merged | 不動已合併程式。新開 Issue 與新 branch（從最新 base branch 切出），`developer` 以 `mode: implement` 實作 |
| closed（未合併） | 停下來問使用者要重開還是另起 |

- **與現有子任務都無關的部分**：在此主任務下新增子任務（Notion 頁 + Issue），流程同 `/feature` 第 2–3 步。
- **被取消的需求**：不刪除任何 Issue 或程式。列出受影響項目，由使用者決定是關閉 Issue 還是保留。
- **進行中的工作**：若本對話中仍有 developer / tester 在跑同一子任務，等它結束後再派新工作，避免同一 branch 同時被兩個 Agent 修改。

## 3. 使用者確認
不論 `confirm_plan_before_creating` 設定為何，**都要**把以下內容列給使用者，確認後才動作：
- 現況表（子任務｜Issue｜PR｜狀態），含 Notion 與實際狀態不一致之處
- 新增、修改、取消的驗收條件與 AC 分配
- 介面約定差異（若有）
- 每個子任務的處理方式、要新增的子任務
- 可能的風險（例如介面變更造成已合併的前端需要再改）

## 4. 更新 Notion 與 Issue
1. 主任務頁 `notion_update_task`：
   - `sections.驗收條件`、`sections.API 約定`：更新為最新完整版本。
   - `sections.變更紀錄`：在原內容最上方加一筆（日期、變更內容摘要、AC 異動、介面差異、受影響的子任務與 Issue），保留舊紀錄。
   - `status: in_progress`
2. 受影響子任務頁：`status: in_progress`，`append_markdown` 加一段「變更 <日期>」說明。
3. Issue：
   - 既有 Issue：`issue_update`（`comment` 說明變更與 AC 異動；`description` 更新驗收條件段落；`remove_labels` 移除 `status_in_review`）。
   - 新 Issue：同 `/feature` 第 3 步，描述中註明「由 <日期> 需求變更新增」。

## 5. 開發
派工規則同 `/feature` 第 4 步（無依賴者平行、各用 `isolation: "worktree"`）。
- `mode: extend` 的 prompt 帶：`issue`、`acceptance_criteria`（該子任務全部未取消的 AC）、`branch`、`base_branch`、`contract`（**最新**完整介面約定）、`change_notes`（本次 AC 異動與介面差異）。
- `mode: fix`（依審查意見）的 prompt 帶：同上，加 `fix_notes`（待修的審查意見）。
- 新子任務用 `mode: implement`，完成後同 `/feature` 第 4 步建立 PR。
- 既有 PR：developer 完成後 `pr_update`，在描述最後補一段「需求變更 <日期>」說明本次追加內容，保留 `Closes #<iid>` 與 `Notion:` 行。

## 6. 測試、驗收與送審
1. 測試與驗收：同 `/feature` 第 5 步，但每個受影響的 PR 都要重跑，即使本次沒有新 commit（例如介面變更只改了後端，前端 PR 也要重跑 E2E 確認相容）。傳給 tester 的 `acceptance_criteria` 是該子任務**全部**未取消的 AC，不只本次變更的部分，確保變更沒有破壞原本已驗收的條件。
2. 送審：同 `/feature` 第 6 步，對通過的 PR 再次 `request_code_review`：
   - `event: review_rerequested`
   - `round`：此 PR 先前送審次數 +1（從 PR 留言「已送 CodeReview 服務審查（round N）」推算）
   - `change_notes`：本次變更內容；依審查意見修正時，附上已處理與未處理（含理由）的意見清單
   - 本次沒有新 commit 的 PR，只在介面約定有變時才重新送審

## 7. 同步回 Notion 與回報
同 `/feature` 第 7–8 步。另外更新主任務 `sections.變更紀錄` 中本次那一筆，補上結果：每個受影響子任務的 PR、驗收、測試與送審狀態。

## 不可做
同 `/feature`。另外不可 revert 或改寫已合併的 commit。
