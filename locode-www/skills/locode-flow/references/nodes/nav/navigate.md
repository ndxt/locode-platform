# 页面跳转

Source: `packages/schema/contracts/action-contracts.ts`

- type: `navigate`
- group: `nav`
- displayNameEn: Navigate
- async: false
- description: 页面路由跳转

Before generating with this contract, read [Usage rules](skill://locode-flow/references/usage/nav/navigate.md).

## Params

- `to`: PropValue; expression - 跳转目标；对象可附加 workspace: {target: current/tab, reuse: match/never, key?, title?, refresh?}，不进入业务参数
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
