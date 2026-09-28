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

- `pageId` / `fileId` must be the target page document's real 12-character id.
- `query` / `params` are merged into the URL query.
- Use `replace: true` to replace the current history entry.
- Use `{ "type": "navigate", "back": true }` to go back.
