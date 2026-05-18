# 批量执行

Source: `packages/schema/contracts/action-contracts.ts`

- type: `batch`
- group: `flow`
- displayNameEn: Batch
- async: false
- description: 顺序执行多个子动作

## Params

- none

## Sub-Chains

- `actions`: 子动作列表

## Default Template

```json
{
  "type": "batch",
  "actions": []
}
```

