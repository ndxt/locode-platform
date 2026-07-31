# Batch Selection Recipe

Use this only when the user explicitly asks for batch, bulk, or multi-select actions. Ordinary CRUD
should not generate row selection state, `rowSelection`, `selectedRowKeys`, `selectedRows`, or batch
toolbar buttons.

## State

```json
{
  "selectedRowKeys": { "type": "array", "default": [] },
  "selectedRows": { "type": "array", "default": [] }
}
```

## Table props and event

Place the first object under `Table.props`, and place the second object under `Table.events`.

```json
{
  "rowSelection": {
    "selectedRowKeys": "{{ state.selectedRowKeys }}"
  }
}
```

```json
{
  "rowSelection.onChange": [
    { "type": "setState", "key": "selectedRowKeys", "value": "{{ event[0] }}" },
    { "type": "setState", "key": "selectedRows", "value": "{{ event[1] }}" }
  ]
}
```

## Batch action button

```json
{
  "id": "confirm-batch-delete",
  "component": "Popconfirm",
  "props": {
    "title": "批量删除确认",
    "description": "{{ '确认删除已选择的 ' + (state.selectedRowKeys || []).length + ' 条记录？' }}",
    "okText": "删除",
    "cancelText": "取消",
    "okButtonProps": { "danger": true },
    "placement": "topRight",
    "disabled": "{{ !state.selectedRowKeys || state.selectedRowKeys.length === 0 }}"
  },
  "events": { "onConfirm": [{ "type": "callMethod", "name": "handleBatchDelete" }] },
  "children": [
    {
      "id": "btn-batch-delete",
      "component": "Button",
      "props": {
        "danger": true,
        "disabled": "{{ !state.selectedRowKeys || state.selectedRowKeys.length === 0 }}"
      },
      "children": "批量删除"
    }
  ]
}
```

## Rules

- Table dotted events such as `rowSelection.onChange` are valid PageSchema event keys.
- Do not put `rowSelection.onChange` inside `Table.props.rowSelection`; if it stays in props, `selectedRowKeys` state will not update and batch buttons bound to that state remain disabled.
- The event receives `selectedRowKeys`, `selectedRows`, and `info`; read the first two from `event[0]` and `event[1]`.
- Visible batch delete uses `Popconfirm.events.onConfirm`; the batch delete method should execute the request directly and should not add a second `confirm`.
- Pair this recipe with `delete-confirm.md` or another batch request method only after confirming the batch API contract. Metadata delete batch payloads should use primary-key object rows such as `[{ userCode }]` unless the API explicitly accepts `{ ids }`.
