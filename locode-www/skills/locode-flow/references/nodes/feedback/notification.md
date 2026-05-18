# 通知提醒

Source: `packages/schema/contracts/action-contracts.ts`

- type: `notification`
- group: `feedback`
- displayNameEn: Notification
- async: false
- description: 右侧通知提醒 (Notification)

## Params

- `level`: enum; default=info; enum=info | success | warning | error - 通知等级
- `message`: PropValue; required; expression - 通知标题
- `description`: PropValue; expression - 通知详情

## Sub-Chains

- none

## Default Template

```json
{
  "type": "notification",
  "level": "info",
  "message": ""
}
```

