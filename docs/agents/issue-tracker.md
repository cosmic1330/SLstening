# Issue tracker

SLstening 的待辦與規格在 `cosmic1330/SLstening` 的 GitHub Issues。使用 GitHub CLI（`gh`），寫入時以 `-R cosmic1330/SLstening` 指定目標。

- 發布待辦或規格用 `gh issue create --title "..." --body-file <file>`。
- 讀取票單用 `gh issue view <number> --json number,title,body,labels,comments`。列出待辦用 `gh issue list --state open`，按需要加 `--label` 或更改 `--state`。
- 回覆用 `gh issue comment <number> --body-file <file>`。調整標籤用 `gh issue edit <number> --add-label <label>` 或 `--remove-label <label>`，對照 [Triage labels](triage-labels.md)。
- 關閉票單前先留言說明，再執行 `gh issue close <number>`。已關閉票單仍可用 `gh issue comment` 補上說明。
- 父子票單用 `gh issue edit <parent> --add-sub-issue <child>`。若無法使用子議題，在父票單列出子票單，並在子票單開頭加上 `Part of #<parent>`。
- 阻擋關係用 `gh issue edit <child> --add-blocked-by <blocker>`。若無法建立 GitHub 依賴，在子票單開頭加上 `Blocked by: #<number>, #<number>`。所有阻擋票單關閉後才可開始。

## Wayfinding operations

- Map 是一張帶有 `wayfinder:map` 標籤的 issue，包含 Notes、Decisions-so-far 與 Fog。
- 子票單連到 Map，並依類別加上 `wayfinder:research`、`wayfinder:prototype`、`wayfinder:grilling` 或 `wayfinder:task`。
- 依 Map 順序找第一張未關閉、未指派且沒有未結案阻擋項的子票單。開工前用 `gh issue edit <number> --add-assignee @me` 領取。
- 完成後留言記錄結果、關閉票單，再把摘要與票單連結加到 Map 的 Decisions-so-far。

## Pull requests as a triage surface

**PRs as a request surface: no.**
