# Locode Mobile PageSchema

Use this reference before writing or reviewing a `.mobile.json` document.

## Top-Level Shape

A mobile document is a normal Locode PageSchema JSON object with mobile file type and mobile
contracts:

- `id`: stable actual page id.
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

## Mobile Root Layout, Header/Back & Safe Area

- Start with a vertical structure: a full-viewport root `Container` (`height: "100dvh"` or
  `"100vh"`, `overflow: "hidden"`, `display: "flex"`, `flexDirection: "column"`) containing top
  `SafeArea(position="top")`, a single top header (`NavBar` or `*-header` row), one scrollable
  content region, optional fixed bottom action bar, and a trailing `SafeArea(position="bottom")`.
- Root content should fit a 375px phone width. Avoid hard-coded widths over `100%` or `375`.
- Prefer vertical scrolling and bottom/top overlays. Do not recreate desktop sidebars inside phone
  width.
- **Dual-runtime header & back convention (H5 direct access + native `mobile-shell`)**:
  - Keep a single top `SafeArea(position="top")` (id ending with `-safe-top`) and a single top
    header (`NavBar` or a row `Container` whose id ends with `-header` / `-navbar` / `-top-bar`) as
    the first direct children of the root shell container.
  - Standalone H5 renders this top header normally. In the native `mobile-shell` WebView,
    the runtime recognizes the `LocodeMobileShell` user agent and strips the leading `SafeArea(top)` and top header
    node, adds `12px` top breathing room when the first content card starts with `margin: "0 ..."`,
    syncs `pageSchema.name` to the native navigation bar title, and drives back navigation via
    `window.history.back()`.
  - Always wire header back actions (`NavBar.events.onBack` or header back `Button.events.onClick`)
    to `{ "type": "navigate", "back": true }` (with `result` when returning after a mutation). Never
    hardcode a forward `navigate` to a parent `pageId` on a back button, or browser/WebView history
    depth will grow instead of popping.
- **Top & bottom SafeArea and gesture-bar breathing room**:
  - Every full-viewport mobile shell (`100dvh`/`100vh`) must end with `SafeArea(position="bottom")`
    (id ending with `-safe-bottom`) as a flex-none child after the scroll container or inside the
    fixed bottom action bar—even on list, workbench, or detail pages that do not have bottom buttons.
  - Keep `12px–16px` bottom margin or padding on the sheet card (`margin: "0 12px 12px"`) or bottom
    action bar (`padding: "4px 16px 12px"`) immediately above `SafeArea(position="bottom")` so cards
    and actions stay visually separated from the Android/iOS home indicator pill.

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
