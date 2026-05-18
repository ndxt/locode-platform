# 重置表单

Source: `packages/schema/contracts/action-contracts.ts`

- type: `resetForm`
- group: `form`
- displayNameEn: Reset Form
- async: false
- description: 重置表单内容

## Params

- `formRef`: string; required - 表单引用名
- `fields`: array - 仅重置指定字段（留空重置全部）

## Sub-Chains

- none

## Default Template

```json
{
  "type": "resetForm",
  "formRef": ""
}
```

