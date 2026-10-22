# 页面跳转 — Usage

## Applications Runtime Page Jump

For a visible page-to-page jump inside the applications runtime, use an object target. Replace the illustrative `pageId` below with the resolved target id:

```json
{
  "type": "navigate",
  "to": {
    "pageId": "a1b2c3d4e5f6",
    "query": {
      "id": "{{ state.currentId }}"
    }
  }
}
```

- `pageId` / `fileId` must be the target page document's real id.
- `query` / `params` are merged into the URL query.
- Use `replace: true` to replace the current history entry.
- Use `{ "type": "navigate", "back": true }` to go back.

## Optional application workspace

Read [workspace tabs](skill://locode-page/references/workspace-tabs.md) when opening a separate tab,
using record-specific titles or requesting refresh on reuse. Add `to.workspace` with target
`current`/`tab`, reuse `match`/`never`, optional business `key`, `title`, and boolean `refresh`.
Metadata never enters business query/params. Old calls default to current-page navigation; disabled
workspaces fall back to ordinary navigation. `replace` and `back` keep browser-history meanings.
Never combine back with workspace opening options. For notifying an already open list after save,
use [refreshTabs](skill://locode-flow/references/usage/nav/refreshtabs.md), not page remounting.
