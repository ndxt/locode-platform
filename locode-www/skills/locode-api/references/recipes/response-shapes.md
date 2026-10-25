# API Response Shapes Recipe

Use this to keep Gateway API outputs aligned with generated PageSchema methods.

When assembling these objects in `end.returnData`, use a native object as `template.value`;
see [End usage](../usage/gateway-endpoints/end.md) for structured fields and the `objList` example.

## List query

List pages expect:

```json
{
  "objList": [],
  "pageDesc": {
    "pageNo": 1,
    "pageSize": 20,
    "totalRows": 0
  }
}
```

Page consumers usually write:

- `state.tableData` from `response.objList`.
- `state.pagination` from `response.pageDesc`.
- `pageDesc` uses `pageNo`, `pageSize`, and `totalRows`; do not use `current` or `total`.

## Detail query

The default detail and edit-form success result is one existing record object:

```json
{
  "id": "",
  "name": ""
}
```

Page consumers usually write this object to `state.detail` or `state.formValues`.

Metadata `get` returns null when no row matches. A direct null passed to `end(data/raw)` produces
native error 604; it is not successful null data. Keep the existing flat success contract and do
not declare its business result nullable. For `resultType: "data"`, the HTTP response schema
describes the platform `{ code, message, data }` envelope with that object under `data`;
`callGateway` callbacks receive the business result. See [API metadata](../api-contract-metadata.md).

If the business explicitly needs a normal missing-record result, keep the same three nodes and
give `end.returnData` a native object containing a typed variable:

```json
{
  "resultType": "data",
  "returnData": { "item": { "__type__": "variable", "value": "node_query" } }
}
```

This explicit contract returns `{ "item": record }` or `{ "item": null }`. Declare `item` as
object-or-null inside the HTTP envelope's `data` schema, and have that API's caller read
`response.item` and handle absence. Do not apply this wrapper to a caller expecting a flat record.
Use the bare object shown here so its typed variable retains a null member; this does not enable
a root null return or add a query, branch, validation or authentication node.

## Save

Save APIs may return a deliberately selected saved object or a wrapper:

```json
{
  "success": true,
  "data": {}
}
```

Form pages usually show success feedback and may let the parent list refresh separately.
The metadata `update` dataset is its input object/array, possibly with generated values filled in.
It is not a fresh database read or a status object. Select the actual business fields explicitly;
do not echo an entire request or runtime dataset. A returned object alone does not prove persistence.

## Delete

Ordinary delete APIs should use the platform status response. Keep `start → update → end`, set
`end.resultType: "state"`, and omit `returnData`; no response-shaping node is needed. This reports
execution status without returning the update input or runtime request context.

When a caller explicitly needs business fields, use `resultType: "data"` with an explicit object
template, for example:

```json
{
  "__type__": "template",
  "value": { "requestedId": "=node_update.userCode" }
}
```

Use the real business key and dataset. This reports the requested identity, not proof of an affected
row. Never return `__request_params` or the entire `update` dataset: request context can contain
platform-injected fields. Do not fabricate `deletedCount` or `deletedIds`; they require actual,
independent result evidence. Platform status and HTTP success do not prove how many rows changed.

List pages should refresh `query` after success and clear selection after batch delete; acceptance
tests should independently read back the target row when deletion must be proven.
