# Metadata Query Detail Recipe Index

Use this for single-table detail APIs backed by a metadata `query` node.

## Required Config

- `queryType`: `get`.
- `tableId`: target table context `metadataTableId`.
- `queryParams`: explicit lookup conditions, normally the metadata primary key or business id.
- `withChildrenDeep`: `0` or omitted for plain detail; use a positive number only when cascade
  children are required.

## Scenario Recipes

- `metadata-query-detail-basic.md`: one object by id or business key.
- `metadata-query-detail-cascade.md`: one object plus child data through metadata relationships.

## Generation Rules

- Detail APIs are usually `GET` and read `__request_params`.
- Use metadata `propertyName`, not physical column names.
- Do not append all request params by default; bind only the fields needed for the lookup.
