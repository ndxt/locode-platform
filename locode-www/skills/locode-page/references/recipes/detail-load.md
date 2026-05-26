# Detail Load Recipe

Use this for a reusable read-only detail page embedded by `Model`.

## Params and state

```json
{
  "params": {
    "id": ""
  },
  "paramsSchema": {
    "id": { "kind": "string", "description": "详情记录ID" }
  },
  "state": {
    "loading": { "type": "boolean", "default": false },
    "detail": { "type": "object", "default": {} }
  }
}
```

## Method

```json
{
  "fetchDetail": {
    "params": [],
    "body": [
      { "type": "setState", "key": "loading", "value": true },
      {
        "type": "callGateway",
        "gatewayFileId": "4d8c2e5f",
        "params": "{{ { id: params.id } }}",
        "onSuccess": [{ "type": "setState", "key": "detail", "value": "{{ response || {} }}" }],
        "onError": [
          {
            "type": "message",
            "level": "error",
            "content": "{{ '加载详情失败: ' + error.message }}"
          }
        ],
        "onFinally": [{ "type": "setState", "key": "loading", "value": false }]
      }
    ]
  }
}
```

## Watcher

```json
[
  {
    "watch": "params.id",
    "immediate": true,
    "handler": [{ "type": "callMethod", "name": "fetchDetail" }]
  }
]
```

## Descriptions body

```json
{
  "id": "detail",
  "component": "Descriptions",
  "props": { "bordered": true, "column": 2, "dataSource": "{{ state.detail }}" },
  "children": [
    {
      "id": "detail-name",
      "component": "Descriptions.Item",
      "props": { "label": "名称", "name": "name" }
    }
  ]
}
```

## Rules

- `params` stores runtime defaults. Put parameter types and descriptions in `paramsSchema`.
- Replace `4d8c2e5f` with the actual detail API id.
- Use `Descriptions.props.dataSource` once and `Descriptions.Item.props.name` for fields.
- Prefer watcher with `immediate: true` when the same detail page can receive different `params.id` values.
