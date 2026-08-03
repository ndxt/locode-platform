# 页面跳转

Source: `packages/schema/contracts/action-contracts.ts`

- type: `navigate`
- group: `nav`
- displayNameEn: Navigate
- async: false
- description: 页面路由跳转

## Params

- `to`: PropValue; expression - 跳转目标
- `replace`: boolean; default=false - 替换当前历史
- `back`: boolean; default=false - 返回上一页
- `result`: PropValue; expression - 返回结果，仅 back 时传给上一个移动端缓存页

## Sub-Chains

- none

## Default Template

```json
{
  "type": "navigate",
  "to": ""
}
```

## Applications Runtime Page Jump

For a visible page-to-page jump inside the applications runtime, use an object target:

```json
{
  "type": "navigate",
  "to": {
    "pageId": "target8id",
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
