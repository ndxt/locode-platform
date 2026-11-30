# Locode PageSchema

Use this reference before writing or reviewing a page JSON document.

## Top-Level Shape

A page document is a JSON object. Common fields:

- `id`: stable actual page id used by `Model.props.fileId`; for new files it must also be the real workspace/backend `fileId`.
- `name`: user-facing page name.
- `moduleId`: optional actual business module ID. In the embedded editor, author this metadata at
  the root of the complete page JSON when module ownership is required, preserving the existing
  owner on updates. Workspace artifact tools hydrate it into the outer draft `moduleId`; the
  existing draft adapter also retains the root field in `pageDefinition`. The backend raw outer
  `moduleId` is authoritative for ownership; a matching body field alone does not prove it was saved.
- `description`: concise business purpose and when to use this page; plain descriptive data.
- `aliases`: optional string array of business synonyms supported by the requirements.
- `viewport`: editor simulation viewport. Omit only for legacy compatibility; new standard pages must set it. List/table management pages use `{ "mode": "fixed", "width": 1200, "height": 800 }`. Form/detail content pages use `{ "mode": "content", "widthMode": "fill" }`; content mode height is always treated as `auto`.
- `state`: page-local state fields with `type` and `default`.
- `params`: genuine page defaults. A host can supply opening values through a route or
  `Model.props.params`. Omit defaults for inputs whose values come from the caller.
- `paramsSchema`: parameter type descriptions; for metadata-backed form/detail pages, use the real
  primary key param such as `params.userCode` instead of forcing every page to `params.id`.
  Use `ContextValueSchema` (`kind`, `description`, `required`, `enum`, `properties`, `items`), not
  JSON Schema `type`. Match actual page reads and API bindings. A detail page requires its key;
  a combined create/edit page permits an absent key to create. No real records, tokens or invented
  object IDs in defaults. Defaults do not substitute for the parameter contract.
- `methods`: named action chains for query, submit, open dialog, and row actions.
- `watchers`: reactive handlers, often used by detail pages to reload on their primary key param
  such as `params.userCode`. When present, it must be an array. Each watcher needs `watch` as a
  non-empty string/string array or `sourcePath`, plus `methodName` or a non-empty `handler` action
  array.
- `lifecycle`: page lifecycle actions such as `onMount`.
- `body`: root component or component array.
- `dialogs`: Modal/Drawer definitions for nested page composition. When present, this must be an array of SchemaNodes such as `[{ "id": "form-dialog", "component": "Modal", ... }]`, not an object dictionary.

Component nodes use `component` for the registered component name. Do not use `_component`.

The existing draft adapter stores `params` in `dataStructure` and preserves `paramsSchema`,
`description` and `aliases` in `pageDefinition`; runtime merges page and structure. Do not move or
duplicate these fields into a new page extProps. Published page entry is independent of menu
visibility; every business API still enforces its own permissions. Opening a generated page should
load data, not silently initiate an approval/save. Large business views remain normal pages.
Every component node must include a stable page-local `id`, and every component `id` must be
unique within the whole page document. This includes nodes nested under `Table.columns[].render`,
`Table.columns[].editRender`, `dialogs`, `slots`, and prop-node content. Duplicate or missing ids
can cause editor selection ambiguity and React list key warnings.

Use node-level `if` for conditional rendering or `show` to hide a mounted node. A node-level
`visible` field is not a runtime directive. For example, a draft-only row action uses
`"if": "{{ record.reviewState === 'draft' }}"` on its rendered node. Component-specific
`props.visible` is a separate component property and does not replace these directives.

## Workflow handling and view pages

Use the existing [interaction-node contract](skill://locode-flow/references/workflow-nodes/base.md)
for node binding, parameter sources and page selection; use
[approval handling patterns](skill://locode-flow/references/approval-flow-patterns.md) for approval
fields and submission. Reuse the pages and APIs the business needs rather than generating a fixed set.

Declare every input the page actually consumes in native `paramsSchema`, including automatically
supplied task context and `mode` when read. Put only genuine defaults in `params`; do not fabricate
record IDs or copy a task's current values into defaults. Use actual business parameter names with
useful descriptions, types and requiredness. Automatic context is still part of the page's input
contract, but the node's mapping list does not repeat or override same-name native parameters;
map a native field to another business parameter name when the page requires an alias.

A task list receives the full `optParamsJson` configuration/mappings alongside the task record's
available dynamic context. Preserve that configuration when adapting task rows and reuse the standard opener's
mapping and handling/view selection. `optCode: "NO"` leaves handling to the task list and does not
remove parameters; view navigation may still use a configured `viewPageId`. Do not assume that
`optParamsJson` itself is another page input or discard its unknown extension fields. The detailed
selection and native context contract stays in the interaction-node reference above.

For a generated general-purpose handling page using standard navigation, `params.mode === 'view'`
defaults to a read-only form and a submission chain that performs no write; hiding a submit button
alone is insufficient. This matches the editor scaffold. Preserve explicitly requested custom
handling/view behavior, and keep business authorization in the existing server APIs.

## Action Basics

### Entry parameters and one-way state flow

Page parameters are inputs to page initialization, not a second mutable form store. Preserve the
existing Flux-style flow: host params -> page initialization action -> page state -> component
props; user events -> existing page actions -> state -> props. For create/search pages, map only
declared parameters to `state.formValues` / `state.filterValues` once per page opening, then bind
`Form.props.initialValues` to that stable state value. Keep the existing Form `onFinish` / named-field
submission path. Form's existing field store, validation and event collection remain unchanged;
do not add another input-level `value`/`onChange` store or mutate fields from the assistant.

- Resolve and validate host parameters before initialization. Distinguish an absent value from an
  explicit `false`, `0` or empty value; never use truthiness to overwrite supplied values.
- Do not regenerate `initialValues` on every render or watch all params and overwrite edited fields.
  The engine synchronizes changes of `initialValues` into Form, so changing it is an explicit reset
  or initialization action, not a harmless recomputation.
- Dictionary loading may resolve labels/options; it must not clear already initialized dependent
  values. User-triggered changes can run the page's existing dependent-field reset actions.
- Describe the wire format and identifier meaning in each input's `description`. Resolve a
  display name or application-defined alias through the application's authoritative options or
  an authorized lookup. If the name is ambiguous or unknown, preserve the other supplied
  filters and let the user choose. Keep the stable value for the request.
- For a static choice shared with a page control, a top-level `string` or `number` parameter
  can use `enumFromState`. Give it the bare key of a page state array whose `default` contains
  `{ value, label, aliases? }` entries, with optional aliases expressed as strings in an array.
  For example, `"mode": { "kind": "string", "enumFromState": "modeOptions" }` and
  `Select.props.options = "{{ state.modeOptions }}"` share one published list. Omit `enum` on
  that parameter. For dynamic objects, resolve candidates through a read operation authorized
  for the current user. A control's available options alone do not declare an entry contract.
- For a list or report that should show results on entry, adapt the declared inputs to the
  controls and pass the same resolved filters to the existing read-only query once on opening.
  Wait for any required context or selection first. Verify that opening with filters shows
  them in the controls and sends them on the first request, and that opening from the menu
  preserves its original behavior.
- For edit/detail pages, load the real record using the declared key. Route defaults must not
  overwrite the loaded record. Reusing a mounted page for another record/opening needs an explicit
  initialization transition, preserving the existing unsaved-change handling.
- Initialization never submits, saves or authorizes business. Verify defaults appear in the actual
  controls and existing submit payload, user changes survive rerender/async option loading, and
  opening without params retains ordinary behavior. Trace the normal initialization actions.

### Existing actions

- Use `setState` to update local state.
- Use `callMethod` to reuse a page method.
- Use `callGateway` to invoke a Gateway API document.
- Use `navigate` for visible runtime route changes between application pages.
- Use `setQuery` to update URL query parameters without changing the current page.
- Use `openUrl` for external links or non-Locode URLs.
- Use `modal` and `drawer` actions to open or close dialogs.
- Use `confirm` before destructive actions.
- Use `message` for success, warning, and error feedback.
- Use `tryCatch` when a method has loading state and error handling.
- Component interaction ActionChains are stored under `node.events`, not under `node.props`.
- Nested component callbacks use dotted event keys. For example, Table row selection writes
  `events["rowSelection.onChange"]`, while `props.rowSelection` only keeps data options such as
  `selectedRowKeys`.
- Do not generate event-like ActionChain props such as `props.onClick: [...]` or
  `props.rowSelection.onChange: [...]`. Those are runtime functions in AntD, but Locode page
  actions must go through the PageSchema `events` map.
- For application page route jumps, prefer object targets so the runtime can preserve the current
  application route shell:

```json
{
  "type": "navigate",
  "to": {
    "pageId": "target8id",
    "query": {
      "userCode": "{{ params.record.userCode }}"
    },
    "params": {
      "userCode": "{{ params.record.userCode }}"
    }
  }
}
```

- `navigate.to.pageId` / `navigate.to.fileId` must be the target page's real page id.
  For route-jump CRUD, put the real metadata primary key in both `to.query` and `to.params`;
  target pages declare the same key in top-level `params` / `paramsSchema` and read
  `params.<primaryKey>` for detail/edit loading.
  Use `replace: true` to replace the current history entry, or `{ "type": "navigate", "back": true }`
  to return to the previous route.

## Component Basics

- `body` should start with a layout component such as `Container`, `Flex`, `Space`, `Row`, or `Col`.
- The root layout node should include padding so generated pages do not touch the canvas edges. Standard backend templates usually use `24`; compact embedded forms may use `0`; minimal custom pages may use `8`.
- A blank page can use `{ "component": "Container", "props": { "style": { "padding": 8 } }, "children": [] }` or an array containing that node.
- Use `Form` and `Form.Item` for editable forms.
- Use `Table` for list pages and keep row actions in method calls.
- Use `Descriptions` for detail pages; bind `Descriptions.props.dataSource` to the detail object and set each `Descriptions.Item.props.name` to the field path.
- Use `Modal` or `Drawer` in `dialogs` for nested workflows.
- Use `Model` only to embed another page by `props.fileId`; never use `PageEmbed`.
- In `Tabs`, keep editable content as `Tabs.TabPane` children with `props.key` and `props.label`. The runtime converts panes to Ant Design `items`.
- For `Card`, use `props.variant: "outlined"` or `"borderless"` instead of deprecated `props.bordered`.
- For `Space` and `Space.Compact`, use `props.orientation` instead of deprecated `props.direction`.

## Expressions

- Template expressions use `{{ ... }}`.
- The whole string must be an expression. Write `{{ "编号：" + params.recordId }}`;
  `编号：{{ params.recordId }}` is literal text and will not substitute the parameter.
- Read page state with `state.<key>`.
- Read incoming params with `params.<key>`.
- Read method params with `params.<name>`.
- Read gateway response inside `onSuccess` with `response`. In applications runtime,
  `LocodeApiClient` unwraps the backend envelope `{ code, data, message }`, so `response` is the API
  `data` payload. Standard paged lists read `response.objList` and `response.pageDesc`, not
  `response.data.objList`.
- Read gateway errors inside `onError` with `error`.
- Read dialog payload inside `dialogs` with `dialogPayload`.

For optional workspace titles, dirty declarations and save-to-list data refresh, read [workspace tabs](skill://locode-page/references/workspace-tabs.md). Existing routes and embedded Model callbacks remain valid.

## Assistant-operated report filters

A desktop JSON report can opt in to queries from the assistant workspace. Add an
`assistantActions` entry only when the requirement includes operating a report and the
published API contracts support its filters. Keep aliases, date conventions, department
choices, units and metric definitions in the application.

- Declare `label`, `effect: "query"`, the id of the mounted root `Form` in `formRef`,
  `inputs` referencing scalar fields of `paramsSchema`, and a named `method` whose
  `params` array matches those inputs in order.
- Use a fixed synchronous published read-only GET once per source, with literal
  query bindings such as `{"q":"{{ params.keyword }}"}`. An optional success callback
  can copy `{{ response }}` or an explicit response path into a declared state field.
  Shape display data in the application. Check manual and assistant requests against
  the same API semantics for absent filters, dates and sentinel values.
- A newly opened controlled report starts from its static state and form defaults.
  Its first query is the declared action. A report depending on lifecycle scripts to
  initialize permissions, required options or effective filters needs an application
  adaptation first. A current-page action reads actual form values and preserves
  fields omitted by the user. Watchers, URL synchronization and reactive data sources
  are outside this execution contract. Use `Button.onClick` or `Form.onFinish` for
  manual actions. Embedded page modules and component callbacks that run on mount,
  focus or visibility changes cannot participate in a declared assistant report.
- Add `result: {apiId, path, label, unit}` only for a scalar justified by the formal
  output schema and metric definition. Verify the same user can query the same
  filters independently. Grouped rows, partial pages and chart text do not establish a
  total. A report without a declared output can still return query status.
