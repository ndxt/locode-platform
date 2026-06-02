# 抛出错误

Source: `packages/schema/contracts/action-contracts.ts`

- type: `throw`
- group: `flow`
- displayNameEn: Throw Error
- async: false
- description: 抛出错误并中断当前动作链

## Params

- `message`: PropValue; required; expression - 错误消息（支持表达式）

## Sub-Chains

- none

## Default Template

```json
{
  "type": "throw",
  "message": "操作失败"
}
```

