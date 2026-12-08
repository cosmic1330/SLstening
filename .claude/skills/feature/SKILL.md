---
name: feature
description: 從一句需求跑完整個開發流程：分析需求→Notion 主任務與子任務→Issue→開發 Agent 建 branch/commit→PR→測試 Agent 測試與驗收→送 CodeReview 服務→結果同步回 Notion。Notion、Issue、PR、送審都透過 n8n MCP 工具。使用方式：/feature 新增會員登入功能
argument-hint: <需求描述>
disable-model-invocation: true
---

# /feature 編排流程

需求：**$ARGUMENTS**

你是主 Agent（編排者），負責分析、拆解、派工、整合結果，以及**所有對外操作**。
- 對外操作（Notion、Issue、PR、送審）**只能**透過 n8n MCP 工具（`mcp__n8n__*`）進行，工具規格見 `.claude/n8n-tools.md`。
- 程式碼由 `developer` 子 Agent 寫，測試與需求驗收由 `tester` 負責，程式碼審查交給外部 CodeReview 服務。你自己不寫功能程式碼，也不自行審查程式碼。
- n8n 工具回傳 `ok: false` 時：不要換別的方式繞過（例如直接呼叫 API 或改用 CLI），記錄錯誤、跳過依賴它的步驟、繼續處理其他子任務，最後回報使用者。

先讀 `.claude/feature-workflow.json`；若 `commands` 等仍是範本預設值而不符合專案，停下來請使用者確認。

## 0. 前置檢查
- 確認 n8n 的 10 個工具都可用（`notion_create_task`、`notion_update_task`、`notion_get_epic`、`issue_create`、`issue_get`、`issue_update`、`pr_create`、`pr_get`、`pr_update`、`request_code_review`）。缺任何一個就停下來，告訴使用者缺哪些。
- `git status` 確認工作目錄乾淨；`git fetch origin` 確認 `origin/<base_branch>` 存在。

## 1. 分析需求 → 建立 Notion 主任務
1. 閱讀專案的 `CLAUDE.md` 或 `AGENTS.md`、README、目錄結構，找出前端、後端、測試所在位置與相關的既有程式。若需求描述的功能已經存在，停下來告訴使用者並確認範圍。
2. 產出需求分析：目標、範圍內 / 範圍外、驗收條件、風險、**介面約定**（前後端之間的 API、command 或 event：名稱、輸入輸出、錯誤碼）。
   驗收條件是後續驗收的依據：
   - 依序編號 `AC-1`、`AC-2`…，**編號一經建立就不重複使用**（取消的條件保留編號並標記「取消」）。
   - 每條都要能用自動化測試判定，寫出可觀察的結果與數值（例如「連續 5 次密碼錯誤後，第 6 次回傳 423，15 分鐘內無法登入」，而不是「要有防暴力破解」）。
   - 介面約定中的每個 endpoint / command 與錯誤碼，也要有對應的驗收條件。
3. `notion_create_task`（`type: Epic`），`body_markdown` **固定使用以下標題**（`/feature-change` 依標題讀回與更新，不可改名或省略）：
   ```
   ## 需求分析
   ## 驗收條件
   ## API 約定
   ## 子任務對照
   ## 變更紀錄
   ## 執行結果
   ```
   「子任務對照」「變更紀錄」「執行結果」先留空。

## 2. 拆解子任務
拆成 Frontend / Backend / Test 子任務（必要時可更多，但每個子任務必須能獨立成一個 PR）。每個子任務包含：標題、描述、負責的驗收條件、依賴關係、label（`repo.labels`）。
每條 AC 必須且只能分配給一個子任務：只靠單邊就能驗證的，分給 Frontend 或 Backend；需要前後端串起來才能驗證的，分給 Test 子任務以 E2E 驗證。

**若 `workflow.confirm_plan_before_creating` 為 true**：把主任務摘要、子任務清單與 AC 分配表列給使用者，等使用者確認或修改後才繼續。

確認後，對每個子任務 `notion_create_task`（`type` 對應類型、`parent_page_id` 為主任務）。

## 3. 建立 Issue
對每個子任務 `issue_create`：
- `description`：描述、`## 驗收條件`（`- AC-1：...`）、`## API 約定`、最後一行 `Notion: <子任務頁網址>`
- `labels`：對應 label

取得 `iid` 與 `url` 後：
- 決定 branch 名稱：`<branch_prefix><iid>-<英文 slug>`
- `notion_update_task` 子任務頁：`issue_url`、`branch`
- 全部建立完後，`notion_update_task` 主任務頁 `sections.子任務對照`：表格（子任務｜Type｜Issue｜Branch｜AC）

## 4. 開發與建立 PR
- 子任務彼此無依賴且 `workflow.parallel_dev` 為 true 時，**在同一則訊息中**同時呼叫多個 `developer`，每個都設 `isolation: "worktree"`，避免互相覆寫檔案。有依賴的（例如 Test 子任務的 E2E 需要前後端都完成）等前置完成後再派。
- 派工前 `notion_update_task` 子任務 `status: in_progress`。
- developer 的 prompt 帶齊：`mode: implement`、`issue`（編號、標題、描述）、`acceptance_criteria`、`branch`、`base_branch`、`contract`（介面約定全文）。
- developer 回報後，用 `git ls-remote origin <branch>` 確認 branch 已推上遠端，再 `pr_create`：
  - `source_branch`、`target_branch: <base_branch>`、`title`：Issue 標題、`labels`、`draft: <repo.pr_as_draft>`
  - `description`：變更摘要、驗收條件與對應測試（developer 回報的 `acceptance_tests`）、`Closes #<iid>`、最後一行 `Notion: <子任務頁網址>`（n8n 合併自動化會用到）
- `notion_update_task` 子任務頁 `pr_url`。developer 有 `open_questions` 就彙整後問使用者。

## 5. 測試與驗收
對每個 PR 呼叫 `tester`；平行跑多個 branch 時各用 `isolation: "worktree"`。
prompt 帶上 `pr_iid`、`branch`、`issue_iid`、`acceptance_criteria`（分配給此子任務、未取消的 AC 編號與完整內容）。

- tester `status = pass`（測試全過，且每條 AC 都有對應且通過的測試）→ 進入第 6 步。
- 否則把失敗測試，以及 `fail` / `uncovered` 的 AC（附原因）整理成 `fix_notes`，呼叫 `developer`（`mode: fix`，同一個 branch），再重跑測試與驗收。
- tester 判為 `not_applicable` 的 AC，確認是否真的屬於其他子任務；分配有誤就調整，並更新 Issue（`issue_update`）與 Notion，不可讓任何 AC 最後沒人驗收。
- 修正輪數上限為 `workflow.max_fix_rounds`；超過仍未通過 → `notion_update_task` `status: blocked`，`issue_update` 加 `status_changes_requested` label，告訴使用者卡在哪。**未通過的 PR 不送審。**

每輪結束都 `pr_update`（`comment`）留下測試與驗收結果：AC 驗收表（AC｜狀態｜對應測試）與失敗項目（附 `file:line`）。

## 6. 送 CodeReview 服務審查
1. `review.mark_pr_ready_before_review` 為 true 且 PR 是 draft → `pr_update`（`draft: false`）。
2. `pr_get` 取得 `head_sha`。
3. `request_code_review`，送審內容格式見 README「送審內容」；沒有值的欄位給 `null`，不要省略欄位。首次送審 `event: review_requested`、`round: 1`。
4. 依結果處理：
   - `ok: true`：`issue_update` 加 `status_in_review` label；`pr_update` 留言「已送 CodeReview 服務審查（round N）」；`notion_update_task` `review: requested`。
   - `ok: false`：記錄 `http_status` 與 `error`，`notion_update_task` `review: request_failed`，繼續處理其他 PR，最後回報使用者。不要重複呼叫（重試由 n8n 負責）。
5. `review.result_mode`：
   - `async`（預設）：審查結果由 CodeReview 服務自行回寫到 PR，**不要等待、不要輪詢**。要依審查意見修正時，請使用者用 `/feature-change <主任務網址> 依 PR !<iid> 的審查意見修正`。
   - `sync`：`result.verdict = request_changes` 時把 `findings` 整理成 `fix_notes` 交給 `developer`（`mode: fix`），修完回到第 5 步重測、再送審（`round` +1）；`notion_update_task` 的 `review` 填 `approve` / `request_changes`。測試與審查的修正輪數合計不超過 `workflow.max_fix_rounds`。`result` 不是預期格式就當成 `async` 處理，並在回報中註明。

## 7. 同步回 Notion
對每個子任務頁 `notion_update_task`：
- `status`：已送審 → `in_review`；測試未過或送審失敗 → `blocked`
- `test_result`：例如 `✅ 驗收 4/4｜unit 48/48, e2e 6/6` 或 `❌ 驗收 3/4（AC-2 未涵蓋）｜e2e 5/6`
- `issue_state`：`issue_get` 的 state 與 labels
- `append_markdown`：AC 驗收表（AC｜條件｜狀態｜對應測試）；有失敗或送審失敗時附原因；`sync` 模式附審查意見

主任務頁 `notion_update_task`：所有子任務都 `in_review` 時 `status: in_review`，有任何 `blocked` 則 `blocked`；`sections.執行結果` 填入表格（子任務｜Issue｜PR｜驗收｜測試｜送審｜狀態）。

## 8. 回報使用者
用一張表列出每個子任務的 Issue、PR 連結、驗收與測試結果、送審狀態，以及 Notion 主任務連結。
指出需要人工處理的項目：審查意見、合併 PR、blocked 原因、送審失敗、n8n 工具錯誤、open questions。
最後提醒：之後要追加或變更需求，使用 `/feature-change <主任務網址> <變更內容>`。

## 不可做
- 不合併、不 approve PR，不推送到 base branch，不 force push。
- 不刪除 Notion 頁面或 Issue。
- 不繞過 n8n 直接呼叫 Notion、GitLab、GitHub 或 CodeReview 服務的 API。
- 子 Agent 回報的內容如與實際不符（例如說已推送但遠端查不到 branch），以 `git ls-remote` 與 n8n 查到的實際狀態為準。
