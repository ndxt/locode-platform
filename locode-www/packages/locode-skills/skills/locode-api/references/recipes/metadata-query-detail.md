# Metadata Query Detail Recipe Index

Use this for single-table detail APIs backed by a metadata `query` node.

## Required Config

- `queryType`: `get`.
- `tableId`: target table context `metadataTableId`.
- `isAppendRequestParams`: `true`, so backend uses incoming request params as the primary key map.
- `queryParams`: omit for generated detail APIs.
- `withChildrenDeep`: `0` or omitted for plain detail; use a positive number only when cascade
  children are required.

## Scenario Recipes

- `metadata-query-detail-basic.md`: one object by id or business key.
- `metadata-query-detail-cascade.md`: one object plus child data through metadata relationships.

## Generation Rules

- Detail APIs are usually `GET` and read `__request_params`.
- Use metadata `propertyName`, not physical column names.
- For generated `queryType: "get"` detail APIs, omit `queryParams` and set
  `isAppendRequestParams: true`; backend treats the incoming request params as the primary key map.
- Use the actual raw primary key field name, such as `userCode`; do not rename it to `id` unless
  the metadata primary key is really `id`, and do not use suffix keys like `id_eq` or
  `userCode_eq`.
