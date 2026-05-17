# 发射事件

Source: `packages/schema/contracts/action-contracts.ts`

- type: `emit`
- group: `advanced`
- displayNameEn: Emit
- async: false
- description: 向父组件抛出自定义事件

## Params

- `event`: string; required - 事件名
- `payload`: PropValue; expression - 事件数据

## Sub-Chains

- none

## Default Template

```json
{
  "type": "emit",
  "event": ""
}
```

