# API Recipes

Read this index after `api-gateway-schema.md` and `api-patterns.md` when a page
must call Gateway API documents.

- `page-callgateway-map.md`: map page methods to query, detail, save, and delete API ids.
- `crud-api-set.md`: generate or review a consistent CRUD API set for list/form/detail pages.
- `response-shapes.md`: expected list, detail, save, and delete API response shapes for page consumers.
- `metadata-query-base.md`: metadata query filter key suffixes, pretreat labels, grouping, and sorting.
- `metadata-query-list.md`: shared list query pagination and node-level required fields.
- `metadata-query-list-basic.md`: no-filter or exact-filter list query.
- `metadata-query-list-like.md`: fuzzy list query with `(like)propertyName_lk`.
- `metadata-query-list-range.md`: date or number range list query.
- `metadata-query-list-group.md`: grouped `or` filters inside list query.
- `metadata-query-list-sort.md`: list query sorting with independent `sort/order`; default to
  request-with-fallback templates unless fixed sorting is explicitly requested.
- `metadata-query-detail.md`: detail query scenario index.
- `metadata-query-detail-basic.md`: detail query by id or business key.
- `metadata-query-detail-cascade.md`: detail query with child objects.

For complex Gateway nodes, prefer this pattern: one base recipe for shared rules, then small
scenario recipes for each operation shape. Apply it next to `update`, `sql-query`, `http`, workflow,
Excel, and file nodes before adding large mixed examples.

The existing `references/examples/query.api.json`, `get.api.json`, `save.api.json`,
and `delete.api.json` files are already small enough to read directly when writing
that API type.
