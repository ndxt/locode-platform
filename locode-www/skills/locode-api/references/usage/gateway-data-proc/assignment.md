# 数据赋值 — Usage

## Business Assignment Patterns

Use `assignment` to change a named dataset or a field in an existing dataset: replace a value,
merge fields, append records, delete a property or set a derived value. Prefer `define-data`
when the work is to assemble a new format from several sources. Neither task needs a `script`.

When generating an `assignment`, `targetData` must point to a writable dataset already created
by another node, or a field in that dataset. It is not an output-name setting. For example:

```json
{ "__type__": "leftValue", "value": "save_payload" }
```

Do not target context roots such as `__request_body` or `__request_params` directly. First create a
writable dataset with `define-data`, or assign to a prior node dataset variable.

Never set `targetData` to the current assignment node's own id or a field under that id. Create
new datasets with `define-data`; do not use an assignment to initialize its own dataset. These
are generation rules, not a new backend validation mechanism.

The operation changes `targetData` and does not automatically publish a dataset under its own
id. Downstream nodes continue to read the changed dataset. The input edge establishes execution
order; it does not choose `targetData`. A nested assignment requires its parent dataset to be an
existing JSON object.

## assignType Usage

| assignType | Use                                                                                                       |
| ---------- | --------------------------------------------------------------------------------------------------------- |
| `assign`   | Replace the existing target dataset/value, or change the field selected by its target path                |
| `merge`    | Merge a JSON object into an existing JSON object or each object in a JSON array; paired arrays must align |
| `append`   | Append to the collection selected by `targetData`; `property` does not select the append destination      |
| `delete`   | Delete the named `property`; `property: "."` on a top-level target removes that dataset                   |
| `property` | Currently removes the named property instead of setting it; use `assign` with a field path to set a value |

The advertised `property` mode currently does not use the evaluated `data` value when mutating
the target. Do not generate it for setting a field. This usage guidance does not change that
backend implementation.

Assign one generated code field:

```json
{
  "targetData": { "__type__": "leftValue", "value": "save_payload.certNo" },
  "assignType": "assign",
  "data": {
    "__type__": "template",
    "value": "=if(isempty(node_max_code.maxCode), \"ORD0001\", nextValue(node_max_code.maxCode))"
  }
}
```

Merge audit fields:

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

Use `template` with `=expr` when the assigned value must keep number, boolean, object, array, or
date type; `variable` evaluates its complete value as an expression and also preserves the type.
Use `${expr}` only when the result should be a string. `data` uses the ordinary node-parameter
reader, so a raw string such as `"=some_value"` is not an expression by itself: put it inside
`template`, or use `variable`. In a raw object, wrap each computed field as in the merge example,
or wrap the complete object in `template`.
