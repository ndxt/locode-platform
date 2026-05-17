# 条件分支

Source: `packages/schema/contracts/action-contracts.ts`

- type: `condition`
- group: `flow`
- displayNameEn: Condition
- async: false
- description: 条件分支控制 If/Else

## Params

- `if`: PropValue; required; expression - 条件表达式

## Sub-Chains

- `then`: 条件为真时执行
- `else`: 条件为假时执行

## Default Template

```json
{
  "type": "condition",
  "if": "",
  "then": [],
  "else": []
}
```

