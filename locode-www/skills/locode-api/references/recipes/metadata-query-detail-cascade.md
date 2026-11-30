# Metadata Query Detail Cascade

Use this for a standard detail GET with matching URL primary key names that must return child
objects through metadata relationships. Cascade behavior can also use explicit body or prior dataset
key mappings; see [the base contract](metadata-query-base.md#backend-boundary).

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
- For this standard GET binding, omit duplicate `queryParams` and set
  `isAppendRequestParams: true` so backend `get` receives the incoming `__request_params` as the
  primary key map.
- Detail lookup keys are raw primary key `propertyName` values. Use `id` / `userCode`, not
  `id_eq` / `userCode_eq`.
- Keep the public request param aligned with the real metadata primary key, such as `userCode`.
