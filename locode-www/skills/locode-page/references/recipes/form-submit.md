# Form Submit Recipe

Use this for a reusable add/edit form page embedded by `Model`.

## Params and state

```json
{
  "params": {
    "id": ""
  },
  "paramsSchema": {
    "id": { "kind": "string", "description": "编辑时传入的记录ID" }
  },
  "state": {
    "loading": { "type": "boolean", "default": false },
    "submitting": { "type": "boolean", "default": false },
    "isEdit": { "type": "boolean", "default": false },
    "recordId": { "type": "string", "default": "" },
    "formValues": { "type": "object", "default": {} }
  }
}
```

## Methods

```json
{
  "loadDetail": {
    "params": [],
    "body": [
      {
        "type": "condition",
        "if": "{{ !!params.id }}",
        "then": [
          { "type": "setState", "key": "loading", "value": true },
          {
            "type": "callGateway",
            "gatewayFileId": "4d8c2e5f",
            "params": "{{ { id: params.id } }}",
            "onSuccess": [
              { "type": "setState", "key": "formValues", "value": "{{ response || {} }}" },
              { "type": "setState", "key": "recordId", "value": "{{ params.id }}" },
              { "type": "setState", "key": "isEdit", "value": true }
            ],
            "onFinally": [{ "type": "setState", "key": "loading", "value": false }]
          }
        ]
      }
    ]
  },
  "handleSubmit": {
    "params": ["values"],
    "body": [
      { "type": "setState", "key": "submitting", "value": true },
      {
        "type": "callGateway",
        "gatewayFileId": "e7a30b91",
        "data": "{{ Object.assign({}, params.values, state.isEdit ? { id: state.recordId || params.id } : {}) }}",
        "onSuccess": [
          {
            "type": "message",
            "level": "success",
            "content": "{{ state.isEdit ? '更新成功' : '提交成功' }}"
          }
        ],
        "onError": [
          { "type": "message", "level": "error", "content": "{{ '提交失败: ' + error.message }}" }
        ],
        "onFinally": [{ "type": "setState", "key": "submitting", "value": false }]
      }
    ]
  }
}
```

## Form event

```json
{
  "onFinish": [
    { "type": "callMethod", "name": "handleSubmit", "params": { "values": "{{ event }}" } }
  ]
}
```

## Rules

- `params` stores runtime defaults. Put parameter types and descriptions in `paramsSchema`.
- Replace `4d8c2e5f` and `e7a30b91` with actual detail and save API ids.
- Use exact component name `Form.Item`.
- Bind `Form.props.initialValues` to `{{ state.formValues }}`.
- Use `lifecycle.onMount` or a watcher to call `loadDetail`.
