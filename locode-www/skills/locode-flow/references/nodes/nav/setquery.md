# 修改 URL 参数

Source: `packages/schema/contracts/action-contracts.ts`

- type: `setQuery`
- group: `nav`
- displayNameEn: Set Query
- async: false
- description: 修改 URL 查询参数

## Params

- `query`: object; required; expression - 查询参数键值对

## Sub-Chains

- none

## Default Template

```json
{
  "type": "setQuery",
  "query": {}
}
```

