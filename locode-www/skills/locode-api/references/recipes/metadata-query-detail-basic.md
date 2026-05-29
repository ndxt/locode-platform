# Metadata Query Detail Basic

Use this for a single-object detail API.

## Config

```json
{
  "tableId": "<metadataTableId>",
  "queryType": "get",
  "withChildrenDeep": 0,
  "queryParams": {
    "id_eq": {
      "__type__": "template",
      "value": "${__request_params.id}"
    }
  }
}
```

## Rules

- Use `queryType: "get"`.
- Use metadata `propertyName`, usually `id_eq` or another business key with `_eq`.
- Do not append all request params by default.
