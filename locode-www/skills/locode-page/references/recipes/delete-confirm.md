# Delete Confirmation Recipe

Use `Popconfirm` for visible row delete controls. It keeps the confirmation attached to the target
button and avoids global modal flicker. Keep the `confirm` action for non-visual flows, custom
workflow actions, or places where no trigger component exists. Replace the sample `gatewayFileId`
with the actual delete API id.

## Visible delete trigger

```json
{
  "id": "confirm-delete-row",
  "component": "Popconfirm",
  "props": {
    "title": "删除确认",
    "description": "{{ '确认删除该记录？' }}",
    "okText": "删除",
    "cancelText": "取消",
    "okButtonProps": { "danger": true },
    "placement": "topRight"
  },
  "events": {
    "onConfirm": [
      { "type": "callMethod", "name": "handleDeleteRow", "params": { "record": "{{ record }}" } }
    ]
  },
  "children": [
    {
      "id": "btn-delete-row",
      "component": "Button",
      "props": { "type": "link", "size": "small", "danger": true },
      "children": "删除"
    }
  ]
}
```

## Single-row delete method

```json
{
  "params": ["record"],
  "body": [
    {
      "type": "callGateway",
      "gatewayFileId": "6c5f8d20a003",
      "method": "DELETE",
      "params": { "userCode": "{{ params.record.userCode }}" },
      "onSuccess": [
        { "type": "message", "level": "success", "content": "删除成功" },
        { "type": "callMethod", "name": "query" }
      ],
      "onError": [
        { "type": "message", "level": "error", "content": "{{ '删除失败: ' + error.message }}" }
      ]
    }
  ]
}
```

## Rules

- Visible delete buttons must use `Popconfirm` or an equivalent visible confirmation wrapper before executing deletion.
- Delete methods invoked from `Popconfirm.events.onConfirm` should not include a second `confirm` action.
- `callGateway` defaults to GET. If the delete/disable/enable API is DELETE and uses URL params,
  set `method: "DELETE"` and send the primary key through `params`; if the real API is POST/PUT/PATCH,
  set that exact method and use the API's expected body or param shape.
- For single-row delete, pass an object keyed by the real metadata primary key, for example `{ userCode: params.record.userCode }`; use `{ id }` only when the primary key is actually `id`.
- For batch delete, switch to `batch-selection.md`; do not copy batch state or toolbar actions from this single-row recipe.
- Always refresh the list after success.
