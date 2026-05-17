# 弹窗控制

Source: `packages/schema/contracts/action-contracts.ts`

- type: `modal`
- group: `overlay`
- displayNameEn: Modal
- async: false
- description: 打开或关闭弹窗 (Modal)

## Params

- `id`: string; required - 弹窗 ID
- `open`: boolean; required - 是否打开
- `payload`: PropValue; expression - 传递给弹窗的数据

## Sub-Chains

- none

## Default Template

```json
{
  "type": "modal",
  "id": "",
  "open": true
}
```

