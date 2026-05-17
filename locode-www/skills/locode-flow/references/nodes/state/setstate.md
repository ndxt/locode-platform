# 设置状态

Source: `packages/schema/contracts/action-contracts.ts`

- type: `setState`
- group: `state`
- displayNameEn: Set State
- async: false
- description: 修改页面状态变量的值

## Params

- `key`: string; required - 状态变量名
- `value`: PropValue; required; expression - 新的值（支持表达式）

## Sub-Chains

- none

## Default Template

```json
{
  "type": "setState",
  "key": "",
  "value": ""
}
```

