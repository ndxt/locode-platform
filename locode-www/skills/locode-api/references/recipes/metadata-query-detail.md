# Metadata Query Detail Recipe Index

Use this for single-table detail APIs backed by a metadata `query` node.

## Required Config

- `queryType`: `get`.
- `tableId`: target table context `metadataTableId`.
- `queryParams`: explicit primary key map, normally the metadata primary key `propertyName`.
- `withChildrenDeep`: `0` or omitted for plain detail; use a positive number only when cascade
  children are required.

## Scenario Recipes

- `metadata-query-detail-basic.md`: one object by id or business key.
- `metadata-query-detail-cascade.md`: one object plus child data through metadata relationships.

## Generation Rules

- Detail APIs are usually `GET` and read `__request_params`.
- Use metadata `propertyName`, not physical column names.
- For `queryType: "get"`, backend treats `queryParams` as the primary key map, not a list filter.
  Use the actual raw primary key field name, such as `userCode`; do not rename it to `id` unless
  the metadata primary key is really `id`, and do not use suffix keys like `id_eq` or
  `userCode_eq`.
- Keep `queryParams` key and request expression path the same field:
  `queryParams.userCode` -> `${__request_params.userCode}`. Do not bind
  `queryParams.userCode` to `${__request_params.id}`.
- Do not append all request params by default; bind only the fields needed for the lookup.
