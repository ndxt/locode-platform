# 抽屉控制

Source: `packages/schema/contracts/action-contracts.ts`

- type: `drawer`
- group: `overlay`
- displayNameEn: Drawer
- async: false
- description: 打开或关闭抽屉 (Drawer)

## Params

- `id`: string; required - 抽屉 ID
- `open`: boolean; required - 是否打开
- `payload`: PropValue; expression - 传递给抽屉的数据

## Sub-Chains

- none

## Default Template

```json
{
  "type": "drawer",
  "id": "",
  "open": true
}
```

