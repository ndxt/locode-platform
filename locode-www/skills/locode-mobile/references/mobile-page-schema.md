# Locode Mobile PageSchema

Use this reference before writing or reviewing a `.mobile.json` document.

## Top-Level Shape

A mobile document is a normal Locode PageSchema JSON object with mobile file type and mobile
contracts:

- `id`: stable 12-character lowercase hex page id.
- `name`: user-facing mobile page name.
- `surface`: must be `"mobile"` for new `.mobile.json` files.
- `viewport`: phone design viewport. New pages use
  `{ "mode": "content", "widthMode": "fixed", "width": 375 }` unless a project-specific phone width
  preset exists.
- `state`: page-local state fields with `type` and `default`.
- `params`: runtime defaults passed from parent pages or navigation.
- `paramsSchema`: parameter type descriptions.
- `methods`: named ActionChains for query, submit, refresh, open filters, and row operations.
- `watchers`: reactive handlers. Same shape as `locode-page`; each watcher needs `watch` or
  `sourcePath`, plus `methodName` or non-empty `handler`.
- `lifecycle`: page lifecycle actions such as `onMount`.
- `body`: root mobile component or component array.
- `dialogs`: SchemaNode array for overlay definitions when needed.

Component nodes use `component` for the registered mobile component name. Every component node must
include a stable page-local `id`, and every component id must be unique within the whole document.

## Mobile Root Layout

- Start with a vertical structure: `SafeArea`, `NavBar`, `Tabs`, `List`, `Card`, `Form`, or `Space`
  depending on the page role.
- Root content should fit a 375px phone width. Avoid hard-coded widths over `100%` or `375`.
- Prefer vertical scrolling and bottom/top overlays. Do not recreate desktop sidebars inside phone
  width.
- Use `SafeArea` near full-screen top/bottom areas and fixed bottom navigation.

## Expressions And Actions

Mobile pages keep the same runtime expression contract as `locode-page`:

- Template expressions use `{{ ... }}`.
- Read page state with `state.<key>`.
- Read incoming params with `params.<key>`.
- Read method params with `params.<name>`.
- Read gateway response inside `onSuccess` with `response`. In applications runtime,
  `LocodeApiClient` unwraps the backend envelope `{ code, data, message }`, so `response` is the API
  `data` payload. For a standard paged list, read `response.objList` and `response.pageDesc`, not
  `response.data.objList`.
- Read gateway errors inside `onError` with `error`.
- Component events expose their first argument as `event`; multiple arguments are an array.
- Component ActionChains are stored under `node.events`, never under `node.props.onXxx`.

Use `locode-flow` for complex ActionChains.

## Structure Directives

Use PageSchema node directives for conditional and repeated UI. They are structural metadata, not
React code inside expressions:

- `if`: conditionally removes a component from render.
- `show`: keeps a component in the schema but toggles visibility.
- `loop`: repeats one static SchemaNode for array data.

For repeated records, put `loop` on the record component:

```json
{
  "id": "user-card",
  "component": "Card",
  "loop": {
    "data": "{{ state.listData }}",
    "itemKey": "record",
    "indexKey": "index",
    "key": "{{ record.userCode || index }}"
  },
  "children": [
    {
      "id": "user-name",
      "component": "List.Item",
      "props": {
        "title": "{{ record.userName }}",
        "description": "{{ record.loginName }}"
      }
    }
  ]
}
```

Do not put `state.listData.map(...)` in `children` to return component objects. Expressions may
produce scalar text or prop values, but component trees must stay as literal SchemaNode arrays so the
runtime compiler can bind nested `events`, `if`, `show`, `loop`, `Model`, ids, and editor selection.

`event` is available only while an event ActionChain runs. Render-time expressions in `props`,
`children`, `if`, `show`, `loop.data`, and `loop.key` must not read `event.*`; event values should be
read in `events.*[].params` and passed to methods.
