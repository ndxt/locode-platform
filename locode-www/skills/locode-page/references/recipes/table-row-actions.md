# Table Row Actions Recipe

Use this for a standard operation column. The action column must live in
`Table.props.columns[].render`, not in a separate page area. Runtime injects
`text`, `record`, `item`, and `index` into the render node context.
When fields come from metadata, replace `userCode` with the real primary key `propertyName`; use
`id` only when the primary key is actually named `id`.

## Operation column

```json
{
  "title": "操作",
  "key": "actions",
  "fixed": "right",
  "width": 180,
  "render": {
    "id": "table-row-actions",
    "component": "Space",
    "children": [
      {
        "id": "btn-view-row",
        "component": "Button",
        "props": { "type": "link", "size": "small" },
        "events": {
          "onClick": [
            {
              "type": "callMethod",
              "name": "handleViewDetail",
              "params": { "record": "{{ record }}" }
            }
          ]
        },
        "children": "详情"
      },
      {
        "id": "btn-edit-row",
        "component": "Button",
        "props": { "type": "link", "size": "small" },
        "events": {
          "onClick": [
            {
              "type": "callMethod",
              "name": "handleEditRow",
              "params": { "record": "{{ record }}" }
            }
          ]
        },
        "children": "编辑"
      },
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
            {
              "type": "callMethod",
              "name": "handleDeleteRow",
              "params": { "record": "{{ record }}" }
            }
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
    ]
  }
}
```

## Matching methods

```json
{
  "handleEditRow": {
    "params": ["record"],
    "body": [
      {
        "type": "modal",
        "id": "record-form",
        "open": true,
        "payload": "{{ { userCode: params.record.userCode } }}"
      }
    ]
  },
  "handleViewDetail": {
    "params": ["record"],
    "body": [
      {
        "type": "drawer",
        "id": "record-detail",
        "open": true,
        "payload": "{{ { userCode: params.record.userCode } }}"
      }
    ]
  }
}
```

## Rules

- Always pass the full row as `{ "record": "{{ record }}" }` to page methods.
- Edit/detail methods must pass the real primary key field to the child page or route query, for
  example `{ userCode: params.record.userCode }`.
- Keep row buttons thin; do not embed `callGateway` directly in every button.
- Visible row delete buttons should be wrapped by `Popconfirm`; `handleDeleteRow` should execute the delete request directly after confirmation, without an extra nested `confirm` action.
- Actual row actions need a working renderer and usable placement. A title such as `操作` does not
  by itself require `fixed:"right"` or a particular width.
- Keep the default operation order as `详情`, `编辑`, `删除` unless the user asks for a different workflow. Destructive actions stay last and use `danger: true`.
