# 防抖

Source: `packages/schema/contracts/action-contracts.ts`

- type: `debounce`
- group: `flow`
- displayNameEn: Debounce
- async: false
- description: 防抖：延迟并合并高频触发

## Params

- `wait`: number; required; default=300 - 延迟毫秒数

## Sub-Chains

- `body`: 延迟后执行

## Default Template

```json
{
  "type": "debounce",
  "wait": 300,
  "body": []
}
```

