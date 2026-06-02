# Dialog Model Form Recipe

Use this when a list page opens a reusable add/edit form page in a Modal.

## Open methods

```json
{
  "handleOpenForm": {
    "params": [],
    "body": [{ "type": "modal", "id": "record-form", "open": true, "payload": {} }]
  },
  "handleEditRow": {
    "params": ["record"],
    "body": [
      {
        "type": "modal",
        "id": "record-form",
        "open": true,
        "payload": "{{ { id: params.record.id, record: params.record } }}"
      }
    ]
  }
}
```

## Add button

```json
{
  "id": "btn-add",
  "component": "Button",
  "props": { "type": "primary" },
  "events": { "onClick": [{ "type": "callMethod", "name": "handleOpenForm" }] },
  "children": "新增"
}
```

## Dialog

```json
{
  "id": "record-form",
  "component": "Modal",
  "props": {
    "title": "{{ dialogPayload?.id ? '编辑' : '新增' }}",
    "open": false,
    "width": 640,
    "okText": "保存",
    "cancelText": "取消",
    "destroyOnHidden": true
  },
  "events": {
    "onOk": [
      {
        "type": "callModuleMethod",
        "moduleNodeId": "model-record-form",
        "name": "submitFromDialog"
      },
      { "type": "callMethod", "name": "query" },
      { "type": "modal", "id": "record-form", "open": false }
    ]
  },
  "children": [
    {
      "id": "model-record-form",
      "component": "Model",
      "props": {
        "fileId": "5b7d2f10",
        "params": "{{ dialogPayload || {} }}"
      }
    }
  ]
}
```

## Rules

- Put this node in top-level `dialogs`, not inside `body`.
- Replace `Model.props.fileId` with the actual child form page id.
- Pass `dialogPayload` into `Model.props.params`; the child page reads it as `params.id`.
- In `page.dialogs`, keep `props.open` as `false` or omit runtime state binding; `ShenbiPage` injects the real `open` value.
- Do not invent modal visibility state names. The modal action uses runtime key `__dialog_${id}` internally.
- Keep save/cancel controls in the Modal footer by default. Do not set `footer: null` unless the user explicitly asks for custom in-form actions.
- `Modal.events.onOk` should call the nested form page with `callModuleMethod`; the target `moduleNodeId` must match the nested `Model.id`.
- After `callModuleMethod`, run `query`, then close the Modal. Do not add a `delay`.
- The child form page should expose `submitFromDialog` and throw on validation/save failure so parent `onOk` does not refresh or close.
- Use `Model.events.onXxx` only for notification-style child `emit("xxx")` events; these events are not awaited.
