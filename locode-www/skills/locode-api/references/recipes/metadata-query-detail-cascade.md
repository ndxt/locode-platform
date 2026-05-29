# Metadata Query Detail Cascade

Use this only when the detail API must return child objects through metadata relationships.

## Config

```json
{
  "tableId": "<metadataTableId>",
  "queryType": "get",
  "withChildrenDeep": 1,
  "queryParams": {
    "userCode": {
      "__type__": "template",
      "value": "${__request_params.userCode}"
    }
  }
}
```

## Rules

- Use this only after metadata table relationships exist.
- Increase `withChildrenDeep` above `1` only when the requested child depth is known.
- Keep lookup params explicit; do not use `isAppendRequestParams` for detail lookups.
- Detail lookup keys are raw primary key `propertyName` values. Use `id` / `userCode`, not
  `id_eq` / `userCode_eq`.
- Keep the key and request path identical, such as `userCode` -> `${__request_params.userCode}`.
