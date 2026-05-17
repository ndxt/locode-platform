# 调用模块方法

Source: `packages/schema/contracts/action-contracts.ts`

- type: `callModuleMethod`
- group: `state`
- displayNameEn: Call Module Method
- async: false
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

