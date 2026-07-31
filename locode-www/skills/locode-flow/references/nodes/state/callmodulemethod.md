# 调用模块方法

Source: `packages/schema/contracts/action-contracts.ts`

- type: `callModuleMethod`
- group: `state`
- displayNameEn: Call Module Method
- async: true
- description: 调用嵌套 Model 子页面中定义的方法

## Params

- `moduleNodeId`: string; required - Model 组件节点 id（与 data-shenbi-node-id 一致）
- `name`: string; required - 子页面方法名
- `params`: object; expression - 传入参数

## Sub-Chains

- none

## Default Template

```json
{
  "type": "callModuleMethod",
  "moduleNodeId": "",
  "name": ""
}
```

## Rules

- This action is awaited by the parent action chain. Use it when a parent Modal/Drawer `onOk` must wait for a child form method such as `submitFromDialog` before refreshing or closing.
- `moduleNodeId` must match a same-page mounted `Model.id` / `data-shenbi-node-id`. It is not a child page file id and it is not a method name.
- Do not call Models that may be unmounted: hidden Tab panes, conditional render branches, unopened dialogs, or sibling Models inside another child page. If a child needs to notify the parent, use `emit("saved")` and handle it on the parent `Model.events.onSaved`.
- The child method must reject/throw on validation or save failure; otherwise the parent chain continues to later `query` / `closeModal` actions.

## Sub-Chains

- none

## Default Template

```json
{
  "type": "callModuleMethod",
  "moduleNodeId": "",
  "name": ""
}
```
