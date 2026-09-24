---
name: locode-page
description: Creates, reviews, and validates Locode PageSchema JSON files when an AI agent needs list pages, form pages, detail pages, dashboards, dialogs, nested Model components, page state, or page layout definitions. For visible backend/admin pages, use locode-page-theme after this skill by default to apply the admin page shell, panels, density, spacing, timelines, and visual hierarchy.
---

# Locode Page

## Batch entry-contract audit and repair

For requested existing page batches, read the real page documents and their bound APIs, then call
`artifact_validate` with the batch. Review `contractAudit` separately from structural `ok`: it reports
missing page inputs, unread declarations and unverified prefill bindings. A clean static report is
not proof of runtime behavior. Preserve each page's IDs, component structure, business operations
and existing state/props/event flow.

For each useful create/search input or edit/detail key, derive native `paramsSchema` descriptions,
types and requiredness from the actual form and API. Keep defaults in existing `params`; never add
page extProps or embed business records. Implement the real initialization path specified in
`references/page-schema.md`: host params -> initialization action -> page state -> component props.
Keep Form's existing named-field/onFinish behavior. Do not add a second component-owned business
store, direct DOM prefill or a watcher that overwrites edits whenever params/options change.

Batch improvements use validate/diff/stage/commit and saved-document readback, followed by the
existing publish/runtime workflow when authorized. Verify controls and normal payloads using both
parameterized and ordinary opening, rerenders and asynchronous dictionaries. Initialization never
saves business. Report fields that cannot be mapped from available evidence; do not claim prefill
merely because parameter metadata was added.

Use this skill for concrete Locode PageSchema JSON. Keep structure and behavior here; use
`locode-page-theme` after behavior is correct for visible backend/admin page composition. Prefer the
template generator and small recipes over complete examples.

## Environment Rule

- Web/browser-only/IndexedDB or virtual `/workspace`: never run local validators; inspect available
  files with `references/checklist.md` and `references/validation-rules.md`.
- Local cwd with real files: run
  `node <skill-dir>/scripts/validate-page-json.mjs <output-root>`.
- If unsure, treat the output as Web mode.

## ID Generation

Use `id_generate` with `count` for page document ids. Do not invent page
document ids in model text.

## Progressive Workflow

1. Read `references/page-schema.md` for top-level structure.
   Generate business `description`, requirement-backed `aliases` where useful, and the actual
   external `paramsSchema` as part of the page, so it can be opened from menus or an assistant.
   Detail record keys are required; create/edit shared pages keep them optional for creation.
   Do not invent a second extProps schema or infer entry permission from menu visibility.
2. Read `references/page-patterns.md` for page role selection.
3. Read `references/recipes/index.md`, then only the matching recipe files.
4. Read `references/components/index.md`, then only contracts for components actually used.
   When metadata fields carry reference behavior, read `references/metadata-reference-fields.md`
   before choosing form/search controls or list/detail display properties.
5. Use `locode-flow` before writing non-trivial `methods`, `watchers`, lifecycle, or callback
   ActionChains.
6. For standard backend list/form/detail pages, create compact template specs and use
   `scripts/generate-page-template.mjs`. The model chooses fields, APIs, operations, primary key,
   and route/dialog mode; the script owns the canonical shell and common behavior. In Web mode,
   use the platform's existing `mcp__locode_page__delegate` and `locode-page-writer` when available.
   The parent prepares one typed work order from actual requirements, APIs and selected model;
   the writer consumes its bound context, submits one page, validates and diffs. The parent reviews
   and commits through the existing artifact/workspace workflow. If delegation is unavailable,
   report that limitation for chain acceptance; ordinary non-delegated page work can still follow
   the same output pattern.
7. Use complete examples only as final comparison anchors, not as first context.
8. Use `locode-page-theme` for every visible backend/admin page after behavior is settled.
9. Validate according to the Environment Rule.

For a task using a reviewed ontology, the parent reads the current model and supplies `modelBasis`
in the work order using its real module, review ID, content hash, draft revisions and relevant
element IDs. Map each model-derived field with `modelElementRef` (`objectId.propertyId`); its
`name` remains the form/API data path. The runtime resolves model facts for the existing writer;
do not duplicate or invent approved business rules. Keep unrelated manual edits, report unknowns
and conflicts, and recheck model/API evidence before stage/commit. No model is required for an
ordinary page task. Model approval does not publish the generated page or authorize API execution.

Preserve standalone page creation and local editing. A small change can use the existing editing
tools without delegation or a model; do not regenerate the application or unrelated page content.
When using the writer for an edit, keep edit mode and the current target as the baseline.
An explicit user request to use the page writer applies to local edits too. Do not substitute
parent Write/Edit when delegation fails or times out; report the actual result within the user's
retry limit. This does not require delegation for ordinary edits that did not request it.

## Task Router

- Standard CRUD list/form/detail: template generator first.
- Custom list: `list-shell.md`, `list-query-method.md`, `table-pagination.md`.
- Search/reset: add `list-search-form.md`.
- Row edit/view/delete: add `table-row-actions.md` and `delete-confirm.md`.
- Dialog form/detail modules: add `dialog-model-form.md`, `drawer-model-detail.md`,
  `form-submit.md`, and/or `detail-load.md`.
- Route-jump form/detail pages: add `form-submit.md` and/or `detail-load.md`; use `navigate` with
  the real primary key in `to.query` and `to.params`.
- Form pages with editable detail rows, line items, or child-table add/remove: add
  `editable-detail-table.md`.
- Explicit batch/multi-select only: add `batch-selection.md`.
- Attendance, scheduling, duty roster, booking, or business month calendar: add
  `calendar-cell-template.md`.
- Runtime expressions or callback values: add `runtime-context.md`.
- Params/state/method typing: add `context-schema.md`.
- Page business assistant, AI chat, or `AgentBubble`: read
  `references/components/other/agent-bubble.md` and `references/recipes/agent-bubble.md`.
  New ordinary assistants explicitly use `agentProfileId: "default"`, the built-in runtime
  profile. Do not block on searching for an Agent Profile file or asking the user for its ID.
  Preserve an existing component's profile ID when editing.

## Hard Rules

- Generate JSON page definitions only.
- Button text belongs in node `children`, not top-level `text`. Check the rendered button label,
  not just successful JSON validation.
- `callGateway.onSuccess` receives `response` (the response data), not `result` or the transport
  envelope. Bind the returned shape from the actual API contract; a successful HTTP call with an
  empty table is not a successful query-page check.
- Use platform actions: `{ "type": "message", "level": "error", "content": "..." }` and
  `{ "type": "resetForm", "formRef": "actual-form-id" }`. `message.error` and
  `form.resetFields` are UI-library method names, not ActionChain types. Reset Form-managed fields
  through `resetForm`; clearing independent state alone does not clear their visible inputs.
- New page files use their generated document id as top-level `id`; existing files preserve their
  real `id`.
- For Chinese business output, page file names should use the user-facing Chinese business
  description plus page-role suffix, such as `用户列表.page.json`, `用户表单.page.json`, and
  `用户详情.page.json`. Do not default to English slugs such as `user-list.page.json` unless the
  project convention or user request is English.
- Static `Model.props.fileId` and `callGateway.gatewayFileId` references use target document ids,
  not names or paths.
- Standard backend pages include `viewport`: list/table pages use fixed `1200 x 800`; form/detail
  pages use content mode with fill width.
- List pages own query state, filters, pagination, sorting, table data, and row operations.
- Search Forms collect values through named `Form.Item` fields. `onFinish` passes `event` values
  into `handleSearch`; reset clears the form, filter state, pagination, and calls `query` with
  explicit empty filters. Do not rely on state immediately after `setState`.
- Pagination state uses backend shape `{ pageNo, pageSize, totalRows }`; map to AntD
  `current/pageSize/total` only inside `Table.props.pagination`.
- Table `onChange` converts AntD `current/pageSize` and sorter `ascend/descend` into backend
  `pageNo/pageSize` and `asc/desc`.
- Ordinary CRUD does not include batch delete, `rowSelection`, `selectedRowKeys`,
  `selectedRows`, or `handleBatchDelete` unless batch/multi-select is explicit.
- Metadata-backed pages use the real primary key `propertyName` for table `rowKey`, route params,
  detail/load payloads, delete payloads, and edit save payloads. Use `id` only when the primary key
  itself is named `id`.
- Route-jump CRUD passes the same primary key in both `navigate.to.query` and
  `navigate.to.params`; target pages declare and read the same `params.<primaryKey>`.
- Hidden required metadata fields must be rendered or supplied with safe defaults. Use metadata
  `defaultValue` first; use current timestamps only for audit datetime fields.
- Every value `Form.Item` has `props.name`. Use `props.required: true` for simple required fields;
  reserve `rules` for complex validation.
- Desktop business file, attachment, avatar, image, or evidence upload fields use `FileUpload` by
  default. `FileUpload` stores `fileId`/`fileId[]`, auto-wires Locode `/file` upload/info/preview
  APIs, and does not need a Gateway API or manual AntD `action`. Use native `Upload` or
  `Upload.Dragger` only when the user explicitly needs a custom backend, third-party upload, or raw
  AntD upload behavior.
- Business people fields that refer to platform accounts use `UserPicker`, storing `userCode` or
  `userCode[]`; organization/department fields use `UnitPicker`, storing `unitCode` or
  `unitCode[]`. Do not generate local user/organization option tables or free-text person fields
  when the business meaning is a platform identity.
- Dictionary fields use `DictionaryPicker` with required `catalogCode`. Metadata forms and search
  filters always bind/submit the code property; list/detail views display
  `reference.displayPropertyName` (normally `${propertyName}Desc`). Keep the original code in a
  reference table column's `key`, so sorting submits the code rather than the derived label.
- Use `UnitUserPicker` only for an explicit “机构人员” interaction. Its `unitCode` filter is
  optional and its value is still `userCode`; a normal user reference remains `UserPicker`.
- All four pickers support `keyword`, `pageNo`, and `pageSize`. Only `UserPicker`, `UnitPicker`,
  and `UnitUserPicker` support the system-directory filters `unitCode`, `includeSubUnits`,
  `formula`, `formulaCode`, and `calcParams`; do not put those props on `DictionaryPicker`.
  `topUnit` is legacy/cache compatibility only and never a client-controlled tenant switch. Do not
  invent `permissionExpression`; use `formula` on the three system-directory pickers.
- DatePicker default values and edit echoes use `utils.dayjs(...)` in expressions. Do not generate
  bare `dayjs(...)`; the page runtime exposes date helpers under `utils`.
- DatePicker values sent to Gateway APIs must be formatted before submission, for example
  `value.format('YYYY-MM-DD')`. Do not send raw Dayjs values when the API SQL uses
  `TO_DATE(:date, 'YYYY-MM-DD')`; JSON serialization turns them into ISO timestamps.
- Calendar keeps native Ant Design behavior when `children` is absent. Use `children` only as a
  month-view date-cell template, read the date from `calendarDate`, and use `event[0]` in
  `onSelect`/`onChange` ActionChains. Do not combine the visual template with `fullCellRender`.
- Desktop page text areas use `component: "Input.TextArea"`. Do not use standalone
  `component: "TextArea"` in desktop pages; standalone `TextArea` is a mobile contract.
- `Button.props.icon` must be a SchemaNode, normally
  `{ "component": "Icon", "props": { "name": "PlusOutlined" } }`. Do not write icon names as
  strings such as `"PlusOutlined"`; strings render as button text.
- Editable Table cells must render SchemaNode content. Do not use stringified column render
  functions such as `"{{ function(...) { ... } }}"`; the engine ignores them. Any table-cell value
  control (`Input`, `InputNumber`, `Select`, etc.) must be wrapped by a named `Form.Item`.
- Select option values are primitive strings/numbers/booleans by default. Do not use objects as
  option values unless `labelInValue` is intentionally enabled and all consumers handle object
  values.
- Select `onChange` has multiple runtime arguments. In ActionChains use `event[0]` for the selected
  value and `event[1]` for the option; do not read `event.value`.
- Do not use unsupported action types such as `return` to stop an ActionChain. Use `condition`
  branches and `throw` for failure paths.
- Detail/form pages that load existing records must query by the real primary key and write loaded
  values into state and the Form instance so edit values are visible.
- Use `callGateway` for JSON API calls. Set `method` for POST/PUT/DELETE/PATCH APIs.
  - Use `downloadGateway` for file download APIs such as Excel export. Use `params` for query
    string parameters; when export filters must be sent in a request body, set `method` to `"POST"`
    or `"PUT"` and put the payload in `data`. Do not generate browser-only data-uri/HTML table
    Excel downloads when a Gateway file API exists or is requested.
- Use `Model` for embedded page modules; never use `PageEmbed`.
- Visible row delete controls use `Popconfirm.events.onConfirm` by default.
- Component ActionChains live in `events`, never event-like `props`.
- Read component contracts progressively; do not load every component contract.
- Avoid deprecated AntD props documented in `references/validation-rules.md`.

## Reference Index

- `references/recipes/index.md`: recipe selector.
- `references/components/index.md`: component contract selector.
- `references/metadata-reference-fields.md`: metadata reference kinds, code/Desc behavior, four
  system pickers, filter props, and code-preserving sorting.
- `scripts/generate-page-template.mjs`: canonical generator for standard backend list/form/detail
  pages.
- `references/examples/list.json`, `form.json`, `detail.json`: compact golden anchors for final
  comparison only.
- `references/checklist.md` and `references/validation-rules.md`: final review.

## Validation

Run the validator only when Node can access the real output root:

```bash
node <skill-dir>/scripts/validate-page-json.mjs <output-root>
```

## Optional ontology context

When the application uses an ontology, read `locode-ontology` before generating or changing business artifacts. Search published context with `ontology_summary`, then retrieve the selected object contract with `ontology_full`; preserve the returned version and respect visibility filters. Follow `skill://locode-ontology/references/context-generation.md` for the handoff. If ontology is not used, continue this skill's ordinary workflow without creating one. Definition discovery does not authorize business execution.
