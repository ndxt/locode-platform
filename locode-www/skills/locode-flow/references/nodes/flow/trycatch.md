# 异常捕获

Source: `packages/schema/contracts/action-contracts.ts`

- type: `tryCatch`
- group: `flow`
- displayNameEn: Try/Catch
- async: false
- description: 包裹动作链，捕获异常走备用分支

## Params

- none

## Sub-Chains

- `body`: 尝试执行的动作
- `catch`: 异常时执行 Context: error:Error.
- `finally`: 始终执行

## Default Template

```json
{
  "type": "tryCatch",
  "body": [],
  "catch": [],
  "finally": []
}
```

