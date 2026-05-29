# Metadata Query Detail Recipe

Use this for single-table detail APIs backed by a metadata `query` node.

## Required Config

- `queryType`: `get`.
- `tableId`: target table context `metadataTableId`.
- `queryParams`: explicit lookup conditions, normally the metadata primary key or business id.
- `withChildrenDeep`: `1` by default; increase only when cascade children are required.

## Minimal Config

```json
{
  "tableId": "<metadataTableId>",
  "queryType": "get",
  "withChildrenDeep": 1,
  "queryParams": {
    "id_eq": {
      "__type__": "template",
      "value": "${__request_params.id}"
    }
  }
}
```

## Generation Rules

- Detail APIs are usually `GET` and read `__request_params`.
- Use metadata `propertyName`, not physical column names.
- Do not append all request params by default; bind only the fields needed for the lookup.
