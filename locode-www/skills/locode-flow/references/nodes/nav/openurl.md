# 打开外部链接

Source: `packages/schema/contracts/action-contracts.ts`

- type: `openUrl`
- group: `nav`
- displayNameEn: Open URL
- async: false
- description: 在新窗口或当前窗口打开外部 URL

## Params

- `url`: PropValue; required; expression - URL 地址
- `newTab`: boolean; default=true - 是否在新标签页打开

## Sub-Chains

- none

## Default Template

```json
{
  "type": "openUrl",
  "url": "",
  "newTab": true
}
```

