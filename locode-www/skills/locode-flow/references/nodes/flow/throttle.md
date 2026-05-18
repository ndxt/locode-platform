# 节流

Source: `packages/schema/contracts/action-contracts.ts`

- type: `throttle`
- group: `flow`
- displayNameEn: Throttle
- async: false
- description: 节流：降低高频触发的频率

## Params

- `wait`: number; required; default=300 - 间隔毫秒数

## Sub-Chains

- `body`: 节流执行体

## Default Template

```json
{
  "type": "throttle",
  "wait": 300,
  "body": []
}
```

