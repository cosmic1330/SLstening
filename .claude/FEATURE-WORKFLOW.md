# Claude Code 多 Agent 開發流程：Notion × GitLab/GitHub × n8n

在專案裡輸入一句：

```
/feature 新增會員登入功能
```

Claude Code 就會：

```mermaid
flowchart TD
    U["/feature 新增會員登入功能"] --> M["主 Agent<br/>分析需求、訂 AC 與介面約定"]
    M --> N1["n8n → Notion：建立主任務"]
    N1 --> P["拆解子任務：Frontend / Backend / Test<br/>分配 AC"]
    P --> C{"使用者確認計畫"}
    C --> N2["n8n → Notion：建立子任務頁"]
    N2 --> G["n8n → GitLab/GitHub：建立 Issue"]
    G --> D["developer (worktree)<br/>branch → 實作與 AC 測試 → commit → push"]
    D --> PR["n8n → 建立 PR/MR"]
    PR --> T["tester：lint / unit / e2e<br/>+ 逐條驗收 AC"]
    T --> J{"測試全過且<br/>AC 全部驗收？"}
    J -- 否, 未達上限 --> F["developer (fix)：同 branch 修正"] --> T
    J -- 否, 達上限 --> B["標記 blocked，不送審"]
    J -- 是 --> W["n8n → CodeReview 服務送審"]
    W & B --> S["n8n → PR 留言 + Notion 同步"]
    S -.-> H["人工審查、合併"]
    H -.-> X["n8n Webhook 自動化<br/>Notion 標記 Done"]
```

## 分工

| 角色 | 負責 | 碰得到什麼 |
|---|---|---|
| 主 Agent（`/feature`、`/feature-change`） | 分析需求、訂驗收條件、拆任務、派工、整合結果 | **只有它**呼叫 n8n |
| `developer` | 建 branch、實作、為每條 AC 寫測試、commit、push | 本機 git 與程式碼 |
| `tester` | 跑 lint / unit / e2e，逐條確認每條 AC 都有真正驗證它且通過的測試 | 本機，唯讀 |
| n8n | Notion、Issue、PR/MR、呼叫 CodeReview 服務 | 所有外部系統的 token |
| 你的 CodeReview 服務 | 程式碼審查，結果回寫到 PR | — |
| 你 | 確認拆解計畫、處理審查意見、合併 PR | — |

設計重點：
- **所有對外操作都經過 n8n**。Notion、GitLab/GitHub、CodeReview 服務的 token 都放在 n8n，不在開發機上；欄位格式也由 n8n 固定。換平台（GitLab ↔ GitHub）只要改 n8n 子流程，Claude 這邊不用動。
- **需求驗收以測試判定**。驗收條件編號為 `AC-1`、`AC-2`…，每條分配給一個子任務；任一條沒有對應且通過的測試，就交回開發 Agent，不送審。
- **平行開發用 git worktree 隔離**，前後端同時寫不會互相覆寫。
- **人工把關點**：建立 Notion/Issue 前先確認計畫；PR 一律不自動合併。

## 檔案

| 檔案 | 用途 |
|---|---|
| `.claude/skills/feature/SKILL.md` | `/feature`：完整編排流程 |
| `.claude/skills/feature-change/SKILL.md` | `/feature-change`：追加、變更需求，或依審查意見修正 |
| `.claude/agents/developer.md` | 開發 Agent |
| `.claude/agents/tester.md` | 測試與驗收 Agent |
| `.claude/n8n-tools.md` | **n8n 要提供的 10 個 MCP 工具規格**（建 n8n 流程時照這份做） |
| `.claude/feature-workflow.json` | base branch、label、測試指令、流程開關 |
| `.claude/settings.json` | 允許 n8n 工具與必要的 git 指令；禁止 force push、推到主分支 |
| `.mcp.json` | 連到 n8n 的 MCP Server Trigger |

## 安裝

### 1. 在 n8n 建 MCP 工具
照 [n8n-tools.md](n8n-tools.md) 建立：

1. 一個流程放 **MCP Server Trigger**，驗證方式選 Bearer。
2. 10 個工具：`notion_create_task`、`notion_update_task`、`notion_get_epic`、`issue_create`、`issue_get`、`issue_update`、`pr_create`、`pr_get`、`pr_update`、`request_code_review`。每個接一個 **Call n8n Workflow Tool**，名稱要完全一致。
3. 啟用流程，記下正式網址（`https://<n8n>/mcp/<path>`，不是 `mcp-test`）。
4. 建議另外做「PR 合併 → Notion 標記 Done」的 Webhook 自動化（規格最後一段）。

### 2. Notion 任務資料表
n8n 的 Notion 子流程要對應到這些欄位（名稱可以不同，在 n8n 裡對應即可）：

| 欄位 | 類型 | 值 |
|---|---|---|
| Name | Title | |
| Type | Select | Epic、Frontend、Backend、Test |
| Status | Status | 對應 `todo`、`in_progress`、`in_review`、`blocked`、`done` |
| Parent | Relation（指向本資料表） | 子任務 → 主任務 |
| Issue | URL | |
| Branch | Text | |
| Pull Request | URL | |
| Test Result | Text | |
| Review | Select | 對應 `requested`、`request_failed`、`approve`、`request_changes` |
| Issue State | Text | |

### 3. GitLab / GitHub label
在 repo 建立 `frontend`、`backend`、`test`、`status::in-review`、`status::changes-requested`（名稱可在 `feature-workflow.json` 的 `repo.labels` 修改）。

### 4. 連接 Claude Code 與 n8n
把 n8n 的 MCP 網址和 token 設成環境變數（token 不要寫進檔案或 git）：
```powershell
[Environment]::SetEnvironmentVariable("N8N_MCP_URL", "https://<n8n>/mcp/<path>", "User")
```
```powershell
[Environment]::SetEnvironmentVariable("N8N_MCP_TOKEN", "<token>", "User")
```
設定後重新開啟 Claude 桌面 App。若你的 n8n 版本的 MCP Server Trigger 只支援 SSE，把 `.mcp.json` 的 `"type": "http"` 改成 `"sse"`。

### 5. 放進專案並填設定
1. 把 `.claude/` 與 `.mcp.json` 複製到專案根目錄。
2. 填 `.claude/feature-workflow.json`：
   - `repo.base_branch`：PR 的目標分支
   - `commands`：專案實際的安裝、lint、測試指令（**不要用 watch 模式的指令**，例如 `vitest` 要用 `vitest run`）
3. 專案的 `CLAUDE.md` 或 `AGENTS.md` 寫清楚前後端目錄、測試指令與慣例。開發與測試 Agent 都會先讀它。

### 6. 第一次啟動
在專案資料夾開一個**新的** Claude Code session，輸入 `/mcp` 確認 `n8n` 已連上並列出 10 個工具，專案層級的 MCP 第一次使用會詢問是否信任，選允許。

## 使用

```
/feature 新增會員登入功能，支援 Email + 密碼，失敗 5 次鎖定 15 分鐘，記住我 30 天
```

需求寫得越具體，驗收條件越準。流程會在建立 Notion / Issue 前停下來讓你確認拆解與 AC 分配。

第一次跑建議把 `workflow.parallel_dev` 設成 `false`，子任務一個一個做，比較容易看清每一步。

### 追加、變更需求或依審查意見修正

```
/feature-change https://www.notion.so/<主任務頁> 登入也要支援 Google 帳號
```
```
/feature-change https://www.notion.so/<主任務頁> 依 PR !17 的審查意見修正
```

不論同一次對話中途、還是隔幾天之後都可以用。流程會：

1. 透過 n8n 讀回主任務、子任務、Issue、PR 的實際狀態（不依賴對話記憶）。
2. 分析影響：AC 新增 / 修改 / 取消、介面約定有沒有變、哪些子任務受影響。
3. **一定會先列給你確認**。
4. 依每個子任務的 PR 狀態處理：

   | PR 狀態 | 處理方式 |
   |---|---|
   | 還沒建立 | 更新 Issue，重新實作 |
   | 開啟中 | 在同一個 branch 上追加或修正 |
   | 已合併 | 不動已合併的程式，另開新 Issue 和 branch |
   | 已關閉 | 問你要重開還是另起 |

5. 受影響的 PR 重新測試，驗收該子任務**全部** AC（確認沒破壞原本已通過的條件），再重新送審。
6. 在 Notion 主任務的「變更紀錄」記下日期、變更內容、影響範圍與結果。

`/feature` 建立的主任務頁固定使用這些段落標題：需求分析、驗收條件、API 約定、子任務對照、變更紀錄、執行結果。手動編輯主任務頁時請不要改這些標題。

## 送審內容

主 Agent 呼叫 n8n 的 `request_code_review` 時傳入以下內容，n8n 再轉給你的 CodeReview 服務（可在 n8n 裡轉換成服務需要的格式）：

```json
{
  "event": "review_requested",
  "source": "claude-code-feature-workflow",
  "round": 1,
  "repo": {
    "pr_iid": 17,
    "pr_url": "https://gitlab.example.com/group/project/-/merge_requests/17",
    "source_branch": "feature/42-login-api",
    "target_branch": "main",
    "head_sha": "3f2a9c1..."
  },
  "issue": {
    "iid": 42,
    "url": "https://gitlab.example.com/group/project/-/issues/42",
    "title": "後端：會員登入 API",
    "type": "Backend",
    "acceptance_criteria": [
      {"id": "AC-1", "criterion": "Email + 密碼正確時回傳 200 與 token"},
      {"id": "AC-2", "criterion": "連續 5 次密碼錯誤後回傳 423，15 分鐘內無法登入"}
    ]
  },
  "api_contract": "主任務「API 約定」全文",
  "test_result": {
    "status": "pass",
    "lint": "pass",
    "unit_test": {"passed": 48, "failed": 0},
    "e2e_test": {"passed": 6, "failed": 0},
    "acceptance": {
      "passed": 2,
      "total": 2,
      "items": [
        {"id": "AC-1", "status": "pass", "tests": ["src/auth/login.test.ts > AC-1 returns token on valid credentials"]},
        {"id": "AC-2", "status": "pass", "tests": ["src/auth/login.test.ts > AC-2 locks account after 5 failed attempts"]}
      ]
    }
  },
  "change_notes": null,
  "notion": {
    "epic_url": "https://www.notion.so/...",
    "task_url": "https://www.notion.so/..."
  }
}
```

- `event`：首次送審為 `review_requested`；`/feature-change` 重新送審為 `review_rerequested`，`round` 遞增，`change_notes` 填入變更內容。
- `head_sha` 是送審當下的 commit，服務可用它確認審查的是正確版本。
- `feature-workflow.json` 的 `review.result_mode`：
  - `async`（預設）：CodeReview 服務自行把結果回寫到 PR，Claude 不等待。之後用 `/feature-change ... 依 PR !17 的審查意見修正` 處理意見。
  - `sync`：n8n 在 `result` 回傳審查結果，Claude 會依 `request_changes` 自動修正並重新送審。格式見 `.claude/n8n-tools.md`。

## 可調整的地方
- **不想每次確認拆解計畫**：`workflow.confirm_plan_before_creating` 設為 `false`（`/feature-change` 仍會確認）。
- **修正輪數**：`workflow.max_fix_rounds`，測試與審查合計。
- **模型**：developer / tester 預設 `sonnet`，可在各 agent 檔的 `model` 欄位調整。
