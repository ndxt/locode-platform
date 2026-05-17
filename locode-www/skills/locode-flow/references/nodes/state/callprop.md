# 调用属性回调

Source: `packages/schema/contracts/action-contracts.ts`

- type: `callProp`
- group: `state`
- displayNameEn: Call Prop
- async: false
- description: 触发组件暴露的属性回调

## Params

- `name`: string; required - 属性名
- `args`: array - 回调参数列表

## Sub-Chains

- none

## Default Template

```json
{
  "type": "callProp",
  "name": ""
}
```

