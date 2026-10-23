# Form Submit Recipe

## Required form behavior contract

Every `methods[name]` is an object with `params` and an array `body`, never a bare action array.
Put interactions in `node.events`; `node.actionChain` and `props.onClick` are not event bindings.
Use Form `events.onFinish` with `{ "type":"callMethod", "name":"save", "params":{"values":"{{ event }}"} }`.
Define `methods.save` as `{ "params":["values"], "body":[...] }`; read submitted values from
`params.values`, not invented `mainForm.values` or unsynchronized row metadata.
The submit Button belongs inside the Form and uses `props.htmlType:"submit"`.
Bind the save method only to Form `events.onFinish`, not also to the submit Button's
`events.onClick`: the click happens before form validation and has no submitted values.
Test invalid input produces no request and one valid submission produces exactly one request.

Canonical actions: `setState` uses `key`/`value`; `callMethod` uses `name`/`params`;
`message` uses `level`/`content`; `condition` uses `if`/`then`/`else`.
`callGateway` uses the real `gatewayFileId`, `method` and `data`, with `onSuccess`, `onError`,
`onFinally`. Read `response` inside onSuccess and `error` inside onError. Use `throw` to stop a
failed chain. Do not invent generic action `param`, `target`, `children` wrappers.
Whitelist actual API fields. For editable rows use the keyed Form values and current row order
described in editable-detail-table; never submit removed rows or client-only keys.

Use this for a reusable add/edit form page embedded by `Model` or opened by route navigation.
Replace `userCode` with the real metadata primary key `propertyName`; use `id` only when the
primary key is actually named `id`.

## Params and state

```json
{
  "params": {
    "userCode": ""
  },
  "paramsSchema": {
    "userCode": { "kind": "string", "description": "编辑时传入的用户编码" }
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
        "if": "{{ !!params.userCode }}",
        "then": [
          { "type": "setState", "key": "loading", "value": true },
          {
            "type": "callGateway",
            "gatewayFileId": "4d8c2e5fa004",
            "params": "{{ { userCode: params.userCode } }}",
            "onSuccess": [
              { "type": "setState", "key": "formValues", "value": "{{ response || {} }}" },
              {
                "type": "setFormField",
                "formRef": "record-form-ref",
                "field": "userName",
                "value": "{{ (response || {}).userName }}"
              },
              { "type": "setState", "key": "recordId", "value": "{{ params.userCode }}" },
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
        "gatewayFileId": "e7a30b91a002",
        "method": "POST",
        "data": "{{ Object.assign({}, state.isEdit ? {} : { addTime: new Date().toISOString().slice(0, 19).replace('T', ' ') }, params.values, state.isEdit ? { userCode: state.recordId || params.userCode } : {}, state.isEdit ? { updateTime: new Date().toISOString().slice(0, 19).replace('T', ' ') } : {}) }}",
        "onSuccess": [
          {
            "type": "message",
            "level": "success",
            "content": "{{ state.isEdit ? '更新成功' : '提交成功' }}"
          },
          { "type": "emit", "event": "save", "payload": "{{ response || params.values }}" }
        ],
        "onError": [
          { "type": "message", "level": "error", "content": "{{ '提交失败: ' + error.message }}" },
          { "type": "throw", "message": "{{ '提交失败: ' + error.message }}" }
        ],
        "onFinally": [{ "type": "setState", "key": "submitting", "value": false }]
      }
    ]
  },
  "submitFromDialog": {
    "params": [],
    "body": [
      {
        "type": "validate",
        "formRef": "record-form-ref",
        "onSuccess": [
          {
            "type": "callMethod",
            "name": "handleSubmit",
            "params": { "values": "{{ values }}" }
          }
        ],
        "onError": [
          { "type": "message", "level": "error", "content": "请先修正表单校验错误" },
          { "type": "throw", "message": "表单校验失败" }
        ]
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
- Metadata-backed edit params use the real primary key `propertyName`, for example `userCode`; do not rename it to `id` unless the metadata primary key is actually `id`.
- In route-jump edit pages, the source list row action must pass the same primary key through both `navigate.to.query.userCode` and `navigate.to.params.userCode`; this page then reads `params.userCode` for `loadDetail`.
- Replace `4d8c2e5fa004` and `e7a30b91a002` with actual detail and save API ids.
- `callGateway` defaults to GET; save APIs using `data` must set `method` to the target API method, usually `"POST"`.
- Replace `record-form-ref` with the actual Form component id/ref used in the page.
- Use exact component name `Form.Item`.
- Every editable field `Form.Item` must set `props.name` matching the API payload and `Form.props.initialValues` keys; only action/layout/help-text `Form.Item` nodes may omit `name`.
- For simple required fields, set `Form.Item.props.required: true`; runtime turns this shorthand into AntD required validation. Use `rules` only for complex validation.
- If fields come from DB metadata, use column `propertyName` for `Form.Item.props.name`, `initialValues`, submitted `values`, and save API payload keys.
- Bind `Form.props.initialValues` to `{{ state.formValues }}`.
- After async detail load succeeds, update `state.formValues` and set visible Form fields with `setFormField` (one action per generated field, or an equivalent supported form action) so edit values appear immediately.
- If a metadata required/not-null field is not rendered in the form, include a submit default. Use metadata `defaultValue` first; for hidden audit datetime fields such as `addTime`, `createTime`, or `createdAt`, pass current time on create; for `updateTime`, `modifyTime`, or `updatedAt`, pass current time on save. Do not guess values for other hidden required fields.
- Use `lifecycle.onMount` or a watcher to call `loadDetail`.
- In route-jump form pages, visible cancel/back controls should use `{ "type": "navigate", "back": true }`; embedded form pages should keep save/cancel in the parent Modal footer.
- When the form page is embedded in a `Modal` or `Drawer` through `Model`, do not generate visible save/cancel buttons inside the form body unless the user explicitly asks for in-form actions.
- Embedded form pages should expose `submitFromDialog`; the parent Modal footer calls it with `callModuleMethod`.
- In embedded submit flows, validation/save failure branches must use `throw` after any message so the parent `Modal.onOk` chain stops before refresh/close.
- `emit` remains optional for notification-style parent reactions; it is not awaited and should not control Modal close.

For optional workspace titles, dirty declarations and save-to-list data refresh, read [workspace tabs](skill://locode-page/references/workspace-tabs.md). Existing routes and embedded Model callbacks remain valid.
