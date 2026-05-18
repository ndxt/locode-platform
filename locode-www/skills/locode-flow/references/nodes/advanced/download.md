# 下载文件

Source: `packages/schema/contracts/action-contracts.ts`

- type: `download`
- group: `advanced`
- displayNameEn: Download
- async: false
- description: 下载文件或导出数据

## Params

- `url`: PropValue; required; expression - 文件地址
- `filename`: PropValue; expression - 保存文件名

## Sub-Chains

- none

## Default Template

```json
{
  "type": "download",
  "url": ""
}
```

