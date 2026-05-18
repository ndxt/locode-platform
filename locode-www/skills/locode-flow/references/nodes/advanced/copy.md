# 复制到剪贴板

Source: `packages/schema/contracts/action-contracts.ts`

- type: `copy`
- group: `advanced`
- displayNameEn: Copy
- async: false
- description: 复制文本到剪贴板

## Params

- `text`: PropValue; required; expression - 要复制的文本

## Sub-Chains

- none

## Default Template

```json
{
  "type": "copy",
  "text": ""
}
```

