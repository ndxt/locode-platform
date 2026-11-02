# 返回结果 — Usage

## Status Return

Use `config.resultType: "state"` and omit `returnData` for the platform execution-status response.
This is the ordinary delete exit when no business payload is needed; it does not echo upstream
request/write datasets. It does not report affected rows or prove a target row existed. Verify
business effects independently when required. `none` is not a supported result type.

## Data Return

For `config.resultType: "data"` or `"raw"`, `config.returnData` selects or constructs the return
value. To return a whole existing dataset, preserve its type with a variable reference:

```json
"returnData": { "__type__": "variable", "value": "node_query" }
```

Only return a whole dataset when its complete shape is the intended public response. Never return
the runtime request map or assume an `update` dataset is a status object: it retains the write input.
Use an explicit business-field object template when only selected fields belong in the response.

To construct an object, use a JSON object as `template.value` and put expressions in its fields:

`value` must be the native JSON object, not a string containing JSON text such as
`"value": "{\"objList\":\"=node_query\"}"`; that is a string result, not an object.

```json
"returnData": {
  "__type__": "template",
  "value": {
    "id": "=save_payload.id",
    "status": "=save_payload.status"
  }
}
```

For an array-producing query, preserve the array type when wrapping it in `objList`:

```json
"returnData": {
  "__type__": "template",
  "value": { "objList": "=node_query" }
}
```

`node_query` and `save_payload` are examples; use the actual upstream dataset/node ID and fields.
For a fixed status, write the literal value such as `"status": "approving"`. Nested `=expr` values
are evaluated recursively; see [value expressions](../../value-expressions.md) and
[expression templates](../../expression-templates.md).

Do not put a JavaScript object literal in an expression string:

```json
"returnData": {
  "__type__": "template",
  "value": "={\"id\": save_payload.id, \"status\": save_payload.status}"
}
```

The backend formula evaluator does not construct objects with that syntax and can return `null`.
When `returnData` evaluates to `null`, the data/raw return path reports “找不到正确的数据源。”;
this can mean an invalid expression or a missing dataset/value, not a database connection failure.
Returning a payload assembled before a write does not prove that write persisted. Inspect the
existing write result/readback evidence; changing the return template alone is not save evidence.

A metadata `get` may yield null for an absent row. Returning that dataset directly is a native 604
error, not successful null data. When the caller explicitly needs a normal missing-record result,
use a non-null native object such as
`"returnData": { "item": { "__type__": "variable", "value": "node_query" } }`.
The existing field transformer preserves `item: null`; the caller must use this explicit `.item`
contract. See [response shapes](../../recipes/response-shapes.md). Existing flat success responses
remain flat; do not wrap them without aligning their callers.

## File Return

- For generated file downloads set `config.resultType` to `file`.
- `config.returnData` must be a variable reference to the file-producing node id only, for example
  `{ "__type__": "variable", "value": "node_excel" }`.
- Do not write `node_excel.file`; the edge handle carries the file value, while `returnData` points
  at the backend dataset variable name.
