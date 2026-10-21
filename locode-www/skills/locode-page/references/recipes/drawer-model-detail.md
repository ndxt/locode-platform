# Drawer Model Detail Recipe

Use this when a list page opens a reusable detail page in a Drawer.
For route-jump detail, use `navigate` instead of this recipe.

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
        "payload": "{{ { userCode: params.record.userCode } }}"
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
    "mask": { "closable": false },
    "keyboard": false,
    "closable": true,
    "size": 640,
    "destroyOnHidden": true
  },
  "children": [
    {
      "id": "model-record-detail",
      "component": "Model",
      "props": {
        "fileId": "c3a9e460a006",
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
  Use the real primary key param, for example `userCode`; use `id` only when the metadata primary
  key is actually `id`.
- In `page.dialogs`, keep `props.open` as `false` or omit runtime state binding; `ShenbiPage` injects the real `open` value.
- Drawer action uses runtime key `__drawer_${id}` internally.
- Disable backdrop/Esc dismissal as shown; the top-right X or an explicit close control closes the Drawer. Use the same default for form Drawers unless the user explicitly requests otherwise.
