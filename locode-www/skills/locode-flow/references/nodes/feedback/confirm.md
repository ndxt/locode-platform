# 确认弹窗

Source: `packages/schema/contracts/action-contracts.ts`

- type: `confirm`
- group: `feedback`
- displayNameEn: Confirm
- async: false
- description: 危险操作确认弹窗

## Params

- `confirmType`: enum; default=confirm; enum=confirm | info | success | warning | error - 弹窗类型
- `centered`: boolean - 垂直居中；省略时保持宿主默认位置
- `title`: PropValue; required; expression - 弹窗标题
- `content`: PropValue; expression - 弹窗内容

## Sub-Chains

- `onOk`: 点击确认后执行
- `onCancel`: 点击取消后执行

## Default Template

```json
{
  "type": "confirm",
  "title": "",
  "onOk": [],
  "onCancel": []
}
```
