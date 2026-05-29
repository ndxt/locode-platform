# Metadata Query Detail Basic

Use this for a single-object detail API.

## Config

```json
{
  "tableId": "<metadataTableId>",
  "queryType": "get",
  "withChildrenDeep": 0,
  "queryParams": {
    "userCode": {
      "__type__": "template",
      "value": "${__request_params.userCode}"
    }
  }
}
```

## Rules

- Use `queryType: "get"`.
- Use the actual raw metadata primary key `propertyName`, for example `userCode`.
- Do not add filter suffixes or pretreat labels in detail lookups. Use `id`, not `id_eq`; use
  `userCode`, not `userCode_eq`.
- Keep the key and request path identical: `queryParams.userCode` should read
  `${__request_params.userCode}`. Do not read `${__request_params.id}` unless the key is also `id`
  and the metadata primary key is really `id`.
- Do not append all request params by default.
