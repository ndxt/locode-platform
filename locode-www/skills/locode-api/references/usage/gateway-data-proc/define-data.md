# 定义数据 — Usage

## Business Data Shaping

Use `define-data` to create a writable intermediate dataset before saving or calling another node.
This is preferred over `script` when the API only needs to copy request fields, add defaults, or
prepare a save payload.

Common pattern:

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

Downstream nodes should read the dataset with:

```json
{ "__type__": "variable", "value": "save_payload" }
```

For later field changes, connect through an `assignment` node and target the same writable dataset
with `leftValue`.
