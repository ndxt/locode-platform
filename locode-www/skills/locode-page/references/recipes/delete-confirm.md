# Delete Confirmation Recipe

Use `Popconfirm` for visible row and toolbar delete controls. It keeps the confirmation attached to
the target button and avoids global modal flicker. Keep the `confirm` action for non-visual flows,
custom workflow actions, or places where no trigger component exists. Replace the sample
`gatewayFileId` with the actual delete API id.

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
      "gatewayFileId": "6c5f8d20",
      "method": "POST",
      "data": "{{ { id: params.record.id } }}",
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

## Batch delete method

```json
{
  "params": [],
  "body": [
    {
      "type": "condition",
      "if": "{{ !state.selectedRowKeys || state.selectedRowKeys.length === 0 }}",
      "then": [{ "type": "message", "level": "warning", "content": "请先选择记录" }],
      "else": [
        {
          "type": "callGateway",
          "gatewayFileId": "6c5f8d20",
          "method": "POST",
          "data": "{{ { ids: state.selectedRowKeys } }}",
          "onSuccess": [
            { "type": "message", "level": "success", "content": "删除成功" },
            { "type": "setState", "key": "selectedRowKeys", "value": [] },
            { "type": "setState", "key": "selectedRows", "value": [] },
            { "type": "callMethod", "name": "query" }
          ]
        }
      ]
    }
  ]
}
```

## Rules

- Visible delete buttons must use `Popconfirm` or an equivalent visible confirmation wrapper before executing deletion.
- Delete methods invoked from `Popconfirm.events.onConfirm` should not include a second `confirm` action.
- `callGateway` defaults to GET. If the delete/disable/enable API is POST and uses `data`, set `method: "POST"`; if the real API is DELETE/PUT/PATCH, set that exact method.
- For single-row delete, pass `{ id }`; for batch delete, pass `{ ids }`.
- Always refresh the list after success.
- Clear selection after successful batch delete.
