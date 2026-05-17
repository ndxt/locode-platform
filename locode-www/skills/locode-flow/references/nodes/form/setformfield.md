# 设置表单字段

Source: `packages/schema/contracts/action-contracts.ts`

- type: `setFormField`
- group: `form`
- displayNameEn: Set Form Field
- async: false
- description: 设置表单指定字段的值

## Params

- `formRef`: string; required - 表单引用名
- `field`: string; required - 字段名
- `value`: PropValue; required; expression - 新值

## Sub-Chains

- none

## Default Template

```json
{
  "type": "setFormField",
  "formRef": "",
  "field": "",
  "value": ""
}
```

