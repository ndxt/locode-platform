# Locode Flow Schema

Use this reference before writing or reviewing PageSchema ActionChain workflow.

## Persisted Locations

Locode page workflows are `ActionChain` arrays embedded in PageSchema:

- `methods.<name>.body`: named user-triggered or reusable workflow.
- `lifecycle.onLoad`, `lifecycle.onMount`, `lifecycle.onUnmount`: page lifecycle workflow.
- `watchers[].handler`: reactive workflow triggered by `watch`, `sourcePath`, or `methodName`.
- `dataSources.<name>.onSuccess`, `onError`, `onFinally`: datasource callback workflow.

Do not use this ActionChain schema for standalone approval `.flow.json` documents. For approval/workflow files, switch to `flow-document-schema.md`. If a standalone ActionChain fragment is useful for generation or review, use:

```json
{
  "name": "handleSubmit",
  "category": "method",
  "body": []
}
```

## Method Shape

Inside a page JSON:

```json
{
  "methods": {
    "handleSubmit": {
      "params": ["id"],
      "body": []
    }
  }
}
```

`params`, `paramSchema`, and `returnSchema` are optional. `body` is required and must be an array.

## Watcher Shape

```json
{
  "watchers": [
    {
      "id": "watch-current-user-code",
      "watch": "params.userCode",
      "immediate": true,
      "handler": []
    }
  ]
}
```

Use watchers for reactive reloads such as detail pages reloading when the real primary-key param,
for example `params.userCode`, changes.

## Action Shape

Each action node is an object with a `type`:

```json
{ "type": "setState", "key": "loading", "value": true }
```

Nested branches are ActionChain arrays stored under contract-defined fields such as `then`, `else`, `body`, `catch`, `finally`, `onSuccess`, `onError`, `onFinally`, `onOk`, or `actions`.

## Expressions

- Template expressions use `{{ ... }}`.
- Read page state with `state.<key>`.
- Read incoming page params with `params.<key>`.
- Read method params with `params.<name>`.
- Read Gateway success data in `callGateway.onSuccess` with `response`.
- Read errors in `onError` or `catch` with `error`.
