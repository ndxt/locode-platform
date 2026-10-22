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

Detail and edit-form pages expect one object:

```json
{
  "id": "",
  "name": ""
}
```

Page consumers usually write this object to `state.detail` or `state.formValues`.

## Save

Save APIs may return the saved object or a wrapper:

```json
{
  "success": true,
  "data": {}
}
```

Form pages usually show success feedback and may let the parent list refresh separately.

## Delete

Delete APIs should return delete metadata:

```json
{
  "success": true,
  "deletedCount": 1,
  "deletedIds": []
}
```

List pages should refresh `query` after success and clear selection after batch delete.
