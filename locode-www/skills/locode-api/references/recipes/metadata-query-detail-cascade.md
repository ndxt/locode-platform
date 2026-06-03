# Metadata Query Detail Cascade

Use this only when the detail API must return child objects through metadata relationships.

## Config

```json
{
  "tableId": "<metadataTableId>",
  "queryType": "get",
  "withChildrenDeep": 1,
  "isAppendRequestParams": true
}
```

## Rules

- Use this only after metadata table relationships exist.
- Increase `withChildrenDeep` above `1` only when the requested child depth is known.
- Do not configure `queryParams` for generated cascade detail lookups. Set
  `isAppendRequestParams: true` so backend `get` receives the incoming `__request_params` as the
  primary key map.
- Detail lookup keys are raw primary key `propertyName` values. Use `id` / `userCode`, not
  `id_eq` / `userCode_eq`.
- Keep the public request param aligned with the real metadata primary key, such as `userCode`.
