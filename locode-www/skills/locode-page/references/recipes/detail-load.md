# Detail Load Recipe

Use this for a reusable read-only detail page embedded by `Model` or opened by route navigation.
Replace `userCode` with the real metadata primary key `propertyName`; use `id` only when the
primary key is actually named `id`.

## Params and state

```json
{
  "params": {
    "userCode": ""
  },
  "paramsSchema": {
    "userCode": { "kind": "string", "description": "详情用户编码" }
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
        "gatewayFileId": "4d8c2e5fa004",
        "params": "{{ { userCode: params.userCode } }}",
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
    "watch": "params.userCode",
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
- Metadata-backed detail params use the real primary key `propertyName`, for example `userCode`; do not rename it to `id` unless the metadata primary key is actually `id`.
- In route-jump detail pages, the source list row action must pass the same primary key through both `navigate.to.query.userCode` and `navigate.to.params.userCode`; this page then reads `params.userCode` for `fetchDetail`.
- Replace `4d8c2e5fa004` with the actual detail API id.
- Use `Descriptions.props.dataSource` once and `Descriptions.Item.props.name` for fields.
- Prefer watcher with `immediate: true` when the same detail page can receive different primary key param values.
