# 消息提示

Source: `packages/schema/contracts/action-contracts.ts`

- type: `message`
- group: `feedback`
- displayNameEn: Message
- async: false
- description: 全局消息提示 (Message)

## Params

- `level`: enum; default=info; enum=info | success | warning | error | loading - 消息等级
- `content`: PropValue; required; expression - 消息内容

## Sub-Chains

- none

## Default Template

```json
{
  "type": "message",
  "level": "info",
  "content": ""
}
```

