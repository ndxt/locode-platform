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

## Sub-Chains

- none

## Default Template

```json
{
  "type": "navigate",
  "to": ""
}
```

