# Data Shaping With Define Data And Assignment

Use this recipe when an API needs business data shaping: default values, derived fields, save
payload assembly, max-number/next-code generation, copying request/session fields, merging objects,
appending list items, or deleting properties.

Use native `map`, `append`, `define-data` and `assignment` for deterministic data changes. Do not add Script
for loops, library calls or an unsupported expression unless the developer explicitly requests
Script. First explain the concrete native capability gap; complexity alone does not select Script.

## Decision Table

| Need                                                            | Node pattern                                                                        |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Project one main input into a new dataset                       | `map`; field expressions use the current input row                                  |
| Derive or overwrite fields while preserving the existing target | `append`; writes back to that target                                                |
| Assemble a new object from request/session/prior datasets       | `define-data`                                                                       |
| Replace a whole variable/dataset                                | `assignment` with `assignType: "assign"`                                            |
| Set one field in an existing object                             | `assignment` with `assignType: "assign"` and a target such as `save_payload.certNo` |
| Merge several fields into an object                             | `assignment` with `assignType: "merge"`                                             |
| Append an item to a list property                               | `assignment` with `assignType: "append"`                                            |
| Delete an object property                                       | `assignment` with `assignType: "delete"`                                            |
| Compute a max-number next code                                  | `sql-query` or metadata `query` -> `assignment` using `nextValue(...)`              |
| Translate a dictionary/user/unit code                           | metadata reference or `map`/`append` with `dict(catalogCode, value)`                |

Read only the chosen node's contract and linked Usage. `map` can read another root dataset through
`__.` expressions, but does not automatically join inputs; ordinary multi-source payload assembly
uses `define-data`. `append` is field enrichment, distinct from `assignment`'s array `append` mode.
An assignment must target a dataset already produced by another node, never itself or its own id's
properties. It does not publish a dataset under the assignment node id; downstream reads the target.
The current `property` mode does not set the supplied value; use `assign` with a field path instead.

When metadata is not already producing a read-only display property, a `map` or `append` node may
derive one with the binary dictionary function:

```json
{
  "fieldMap": {
    "statusDesc": "dict(\"orderStatus\", status)",
    "ownerName": "dict(\"userCode\", ownerCode)"
  }
}
```

The first argument is a catalog code and the second is the current row code. Do not submit these
derived labels back to metadata `update` nodes. `fieldMap` values are per-row expression strings;
do not wrap them in `template` or prefix them with `=` for these two operators.

## Value Rules

- `targetData` is always a `leftValue` target and must be a writable dataset name, not a context
  root beginning with `__`.
- Use `{ "__type__": "template", "value": "=expr" }` when the assigned value must keep its
  calculated type, such as number, boolean, object, array, or date.
- Use `${expr}` only for string interpolation.
- Use `{ "__type__": "variable", "value": "expr" }` when assigning a whole request body, node
  output, object, or array.
- Use backend expressions/functions only: `if(...)`, `nvl(...)`, `isempty(...)`, `nextValue(...)`.
  Do not use JavaScript ternary, `a || b`, `{{ ... }}`, `request.body`, or `request.query`.

## Max Code / Next Number Pattern

For "get current max number, then generate next number", do not write a script node. Query the max
value with a stable alias, create or reuse the save payload, then assign the generated field:

See `../examples/next-code-assignment.api.json` for a compact full API anchor.

```json
{
  "id": "node_max_code",
  "kind": "sql-query",
  "config": {
    "querySql": "SELECT MAX(cert_no) AS max_code FROM cert_apply",
    "firstRowAsObject": true
  }
}
```

`sql-query` converts `max_code` to `maxCode`, so assignment reads `node_max_code.maxCode`:

```json
{
  "id": "assign_cert_no",
  "kind": "assignment",
  "config": {
    "targetData": { "__type__": "leftValue", "value": "save_payload.certNo" },
    "assignType": "assign",
    "data": {
      "__type__": "template",
      "value": "=if(isempty(node_max_code.maxCode), \"ORD0001\", nextValue(node_max_code.maxCode))"
    }
  }
}
```

Then the save/update node should use:

```json
{ "__type__": "variable", "value": "save_payload" }
```

`nextValue` is type-aware:

```text
nextValue(123)                                      -> 124
nextValue(3.14)                                     -> 4.14
nextValue("000AZZZ")                                -> "000BAAA"
nextValue("ORD0001")                                -> "ORD0002"
formatdate(nextValue(toDate("2026-06-23")), "yyyy-MM-dd") -> "2026-06-24"
```

Pure numeric strings are treated as numbers, so leading zeroes can be lost. Use a non-numeric
prefix, a code format stored in the table, or an explicit formatting strategy when width must be
preserved.

## Common Payload Patterns

Create a save payload from request body plus runtime defaults:

```json
{
  "id": "save_payload",
  "kind": "define-data",
  "config": {
    "jsonValue": {
      "userCode": { "__type__": "template", "value": "=__request_body.userCode" },
      "userName": { "__type__": "template", "value": "=__request_body.userName" },
      "createdBy": { "__type__": "template", "value": "=__session_user.userCode" },
      "createdTime": { "__type__": "template", "value": "=currentTimestamp()" }
    }
  }
}
```

Merge extra fields into an existing payload:

```json
{
  "targetData": { "__type__": "leftValue", "value": "save_payload" },
  "assignType": "merge",
  "data": {
    "updatedBy": { "__type__": "template", "value": "=__session_user.userCode" },
    "updatedTime": { "__type__": "template", "value": "=currentTimestamp()" }
  }
}
```

Assign one property from an upstream query:

```json
{
  "targetData": { "__type__": "leftValue", "value": "save_payload.customerName" },
  "assignType": "assign",
  "data": { "__type__": "template", "value": "=node_customer.customerName" }
}
```

Delete a property before save:

```json
{
  "targetData": { "__type__": "leftValue", "value": "save_payload" },
  "assignType": "delete",
  "property": "temporaryFlag"
}
```

## Graph Shape

`define-data.input` schedules the node after `start` or a required prior node. Keep the shaping
path serial through the nodes that must run after it:

```text
start -> define-data(save_payload) -> sql-query/query -> assignment -> update/sql-run -> end
```

Connect `start.request` to `define-data.input`; `jsonValue` reads context by name rather than
copying edge data. A detached initializer does not execute. Do not fan out from one node to both
`assignment` and `update`. If the update needs the shaped payload, connect through `assignment` and
bind the downstream node to the writable dataset variable such as `save_payload`.
