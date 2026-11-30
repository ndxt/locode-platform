# Metadata Query Detail Recipe Index

Use this for a standard single-table detail GET whose URL parameter names match the metadata
primary key. For body, prior dataset, renamed or derived key mappings, use the general
[metadata query contract](metadata-query-base.md#backend-boundary).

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

- This recipe uses `GET` and reads `__request_params`.
- Use metadata `propertyName`, not physical column names.
- For this standard GET binding, omit duplicate `queryParams` and set
  `isAppendRequestParams: true`; backend treats the incoming request params as the primary key map.
- Use the actual raw primary key field name, such as `userCode`; do not rename it to `id` unless
  the metadata primary key is really `id`, and do not use suffix keys like `id_eq` or
  `userCode_eq`.
