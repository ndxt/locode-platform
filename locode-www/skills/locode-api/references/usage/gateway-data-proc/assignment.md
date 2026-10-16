# 数据赋值 — Usage

## Business Assignment Patterns

Use `assignment` for deterministic business mutations on an existing dataset. Do not add a `script`
node just to set a default, assign a derived field, merge extra fields, append an item, delete a
property, or generate the next code with `nextValue(...)`.

`targetData` must be a writable dataset name:

```json
{ "__type__": "leftValue", "value": "save_payload" }
```

Do not target context roots such as `__request_body` or `__request_params` directly. First create a
writable dataset with `define-data`, or assign to a prior node dataset variable.

## assignType Usage

| assignType | Use                                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| `assign`   | Replace the whole target dataset/value                                                               |
| `property` | Set one property named by `property`                                                                 |
| `merge`    | Merge object fields into the target object                                                           |
| `append`   | Append to the collection selected by `targetData`; `property` does not select the append destination |
| `delete`   | Delete the named `property`                                                                          |

Assign one generated code field:

```json
{
  "targetData": { "__type__": "leftValue", "value": "save_payload" },
  "assignType": "property",
  "property": "certNo",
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
date type. Use `${expr}` only when the result should be a string.
