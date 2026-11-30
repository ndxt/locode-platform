# Metadata Query Detail Basic

Use this for a single-object detail GET whose URL parameter names match the metadata primary key.
Other sources keep explicit key mappings as described in [the base contract](metadata-query-base.md#backend-boundary).

## Config

```json
{
  "tableId": "<metadataTableId>",
  "queryType": "get",
  "withChildrenDeep": 0,
  "isAppendRequestParams": true
}
```

## Rules

- Use `queryType: "get"`.
- Use the actual raw metadata primary key `propertyName` as the public request param, for example
  `userCode`.
- Do not add filter suffixes or pretreat labels in detail lookups. Use `id`, not `id_eq`; use
  `userCode`, not `userCode_eq`.
- For this standard GET binding, omit duplicate `queryParams` and set `isAppendRequestParams: true`
  so backend `get` receives the incoming `__request_params` as the primary key map.
