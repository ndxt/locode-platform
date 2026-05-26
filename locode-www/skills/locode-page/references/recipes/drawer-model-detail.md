# Drawer Model Detail Recipe

Use this when a list page opens a reusable detail page in a Drawer.

## Open method

```json
{
  "handleViewDetail": {
    "params": ["record"],
    "body": [
      {
        "type": "drawer",
        "id": "record-detail",
        "open": true,
        "payload": "{{ { id: params.record.id, record: params.record } }}"
      }
    ]
  }
}
```

## Dialog

```json
{
  "id": "record-detail",
  "component": "Drawer",
  "props": {
    "title": "详情",
    "open": false,
    "width": 640,
    "destroyOnClose": true
  },
  "children": [
    {
      "id": "model-record-detail",
      "component": "Model",
      "props": {
        "fileId": "c3a9e460",
        "params": "{{ dialogPayload || {} }}"
      }
    }
  ]
}
```

## Rules

- Put this node in top-level `dialogs`.
- Replace `Model.props.fileId` with the actual detail page id.
- The data path is `drawer action payload -> dialogPayload -> Model.props.params -> child params`.
- In `page.dialogs`, keep `props.open` as `false` or omit runtime state binding; `ShenbiPage` injects the real `open` value.
- Drawer action uses runtime key `__drawer_${id}` internally.
