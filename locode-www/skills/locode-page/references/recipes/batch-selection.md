# Batch Selection Recipe

Use this when a list page supports batch actions.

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
  "id": "btn-batch-delete",
  "component": "Button",
  "props": {
    "danger": true,
    "disabled": "{{ !state.selectedRowKeys || state.selectedRowKeys.length === 0 }}"
  },
  "events": { "onClick": [{ "type": "callMethod", "name": "handleBatchDelete" }] },
  "children": "批量删除"
}
```

## Rules

- Table dotted events such as `rowSelection.onChange` are valid PageSchema event keys.
- Do not put `rowSelection.onChange` inside `Table.props.rowSelection`; if it stays in props, `selectedRowKeys` state will not update and batch buttons bound to that state remain disabled.
- The event receives `selectedRowKeys`, `selectedRows`, and `info`; read the first two from `event[0]` and `event[1]`.
- Pair this recipe with `delete-confirm.md` or another batch request method.
