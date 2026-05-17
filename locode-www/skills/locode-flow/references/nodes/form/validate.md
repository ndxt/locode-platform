# 表单验证

Source: `packages/schema/contracts/action-contracts.ts`

- type: `validate`
- group: `form`
- displayNameEn: Validate
- async: true
- description: 触发表单字段校验

## Params

- `formRef`: string; required - 表单引用名

## Sub-Chains

- `onSuccess`: 校验通过后执行 Context: values:object.
- `onError`: 校验失败后执行 Context: errorInfo:object.

## Default Template

```json
{
  "type": "validate",
  "formRef": ""
}
```

