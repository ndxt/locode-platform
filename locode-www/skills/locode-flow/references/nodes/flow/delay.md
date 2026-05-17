# 延时等待

Source: `packages/schema/contracts/action-contracts.ts`

- type: `delay`
- group: `flow`
- displayNameEn: Delay
- async: false
- description: 等待指定毫秒后继续执行

## Params

- `wait`: number; required; default=1000 - 等待毫秒数

## Sub-Chains

- none

## Default Template

```json
{
  "type": "delay",
  "wait": 1000
}
```

