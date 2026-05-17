# 调用方法

Source: `packages/schema/contracts/action-contracts.ts`

- type: `callMethod`
- group: `state`
- displayNameEn: Call Method
- async: false
- description: 调用页面中定义的其他方法

## Params

- `name`: string; required - 方法名
- `params`: object; expression - 传入参数

## Sub-Chains

- none

## Default Template

```json
{
  "type": "callMethod",
  "name": ""
}
```

