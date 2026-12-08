# n8n MCP 工具規格

`/feature` 與 `/feature-change` 透過 n8n 的 **MCP Server Trigger** 呼叫以下 10 個工具。
Claude 只負責改程式（本機 git）和跑測試；Notion、Issue、PR/MR、送審全部由 n8n 執行。

在 n8n 建一個流程：

```
MCP Server Trigger ──┬── Call n8n Workflow Tool: notion_create_task
（驗證：Bearer）      ├── Call n8n Workflow Tool: notion_update_task
                     ├── …（共 10 個，每個指向一個子流程）
                     └── Call n8n Workflow Tool: request_code_review
```

- 每個工具接一個 **Call n8n Workflow Tool** 節點，**工具名稱必須與下表完全一致**，描述可直接用「用途」欄。
- 子流程用 **When Executed by Another Workflow** 觸發，定義下方的輸入欄位，最後一個節點輸出下方的 JSON。
- 失敗時回傳 `{"ok": false, "error": "<原因>"}`，不要讓流程直接拋錯，Claude 才能判斷並回報。
- 同一套工具可以接 GitLab 或 GitHub：Issue / PR 相關子流程換成對應平台的節點即可，Claude 這邊不用改。

## 共用值

**任務狀態 `status`**（n8n 對應到 Notion Status 欄位的選項名稱）

| 值 | 意義 |
|---|---|
| `todo` | 尚未開始 |
| `in_progress` | 進行中 |
| `in_review` | 已送審，等審查與人工合併 |
| `blocked` | 卡住，需人工處理 |
| `done` | 完成 |

**送審狀態 `review`**：`requested`（已送審）、`request_failed`（送審失敗）、`approve`、`request_changes`

**PR 狀態 `state`**：`opened`、`merged`、`closed`（GitHub 的 open 請轉成 `opened`）

---

## Notion

### 1. `notion_create_task`
用途：在任務資料表建立主任務（Epic）或子任務頁。

輸入
```json
{
  "title": "新增會員登入功能",
  "type": "Epic | Frontend | Backend | Test",
  "parent_page_id": "子任務才填，主任務的 page_id",
  "body_markdown": "頁面內文（Markdown）"
}
```
輸出 `{"ok": true, "page_id": "...", "url": "https://www.notion.so/..."}`
新頁面 `Status` 一律為 `todo`。

### 2. `notion_update_task`
用途：更新任務頁的欄位或內文。只更新有給的欄位。

輸入
```json
{
  "page_id": "...",
  "status": "in_progress",
  "issue_url": "...",
  "branch": "feature/42-login-api",
  "pr_url": "...",
  "test_result": "✅ 驗收 4/4｜unit 48/48",
  "review": "requested",
  "issue_state": "opened, labels: backend, status::in-review",
  "sections": {"執行結果": "Markdown，整段取代該標題底下的內容"},
  "append_markdown": "附加到頁面最後的 Markdown"
}
```
輸出 `{"ok": true}`

`sections` 的 key 是主任務頁的二級標題（`## 驗收條件` 等），n8n 找到該標題後，取代到下一個二級標題之前的內容。

### 3. `notion_get_epic`
用途：讀回主任務與所有子任務，供 `/feature-change` 接續。

輸入 `{"epic": "主任務網址或 page_id"}`

輸出
```json
{
  "ok": true,
  "epic": {
    "page_id": "...", "url": "...", "title": "...", "status": "in_review",
    "sections": {"需求分析": "...", "驗收條件": "...", "API 約定": "...", "子任務對照": "...", "變更紀錄": "...", "執行結果": "..."}
  },
  "tasks": [
    {"page_id": "...", "url": "...", "title": "...", "type": "Backend", "status": "in_review",
     "issue_url": "...", "branch": "...", "pr_url": "...", "test_result": "...", "review": "requested"}
  ]
}
```

---

## Issue

### 4. `issue_create`
輸入 `{"title": "...", "description": "Markdown", "labels": ["backend"]}`
輸出 `{"ok": true, "iid": 42, "url": "..."}`

### 5. `issue_get`
輸入 `{"iid": 42}`
輸出
```json
{"ok": true, "iid": 42, "url": "...", "title": "...", "description": "...", "state": "opened",
 "labels": ["backend"], "comments": [{"author": "...", "body": "...", "created_at": "..."}]}
```

### 6. `issue_update`
輸入（只處理有給的欄位）
```json
{"iid": 42, "add_labels": ["status::in-review"], "remove_labels": [], "description": "取代整段描述", "comment": "新增一則留言"}
```
輸出 `{"ok": true}`

---

## PR / MR

### 7. `pr_create`
輸入
```json
{"source_branch": "feature/42-login-api", "target_branch": "main", "title": "...",
 "description": "Markdown，含 Closes #42", "labels": ["backend"], "draft": true}
```
輸出 `{"ok": true, "iid": 17, "url": "..."}`

### 8. `pr_get`
輸入 `{"iid": 17}`
輸出
```json
{"ok": true, "iid": 17, "url": "...", "state": "opened", "draft": false,
 "source_branch": "...", "target_branch": "...", "head_sha": "3f2a9c1...",
 "comments": [{"author": "...", "body": "...", "created_at": "...", "file": "src/a.ts", "line": 34}]}
```
`comments` 要包含一般留言與程式碼行內留言（行內留言帶 `file`、`line`）。

### 9. `pr_update`
輸入（只處理有給的欄位）
```json
{"iid": 17, "description": "取代整段描述", "draft": false, "comment": "新增一則留言"}
```
輸出 `{"ok": true}`

---

## 送審

### 10. `request_code_review`
用途：通知你的 CodeReview 服務審查一個 PR。由 n8n 呼叫 CodeReview 服務（服務網址與 token 放在 n8n Credentials）。

輸入：即送審內容，格式見 README「送審內容」。

輸出
```json
{"ok": true, "http_status": 200, "result": null}
```
- `ok`：CodeReview 服務回 2xx 為 true。重試（建議 3 次，針對連線失敗、408、429、5xx）在 n8n 裡做。
- `result`：只有同步模式（`sync`）才需要，填 CodeReview 服務回傳的審查結果：
  ```json
  {"verdict": "approve | request_changes",
   "findings": [{"severity": "blocker", "file": "src/auth/login.ts", "line": 34, "issue": "...", "suggestion": "..."}]}
  ```

---

## 建議另外加的自動化（不經過 Claude）

GitLab / GitHub Webhook → n8n：PR 合併時，依 PR 描述中的 Notion 網址，把子任務 `Status` 改為 `done`；所有子任務都 done 時，把主任務改為 `done`。Claude 的流程在送審後就結束，看不到之後的人工合併，這一步需要由 n8n 補上。
