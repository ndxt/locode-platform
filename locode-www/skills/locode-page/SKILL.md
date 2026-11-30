---
name: locode-page
description: Creates, reviews, and validates Locode PageSchema JSON files when an AI agent needs list pages, form pages, detail pages, dashboards, dialogs, nested Model components, page state, or page layout definitions. Use locode-page-theme when visual guidance is needed.
---

# Locode Page

Create and repair concrete PageSchema JSON. Keep structure and behavior here; use
`locode-page-theme` when visual design or missing project conventions need it; a small behavior
repair does not require a theme pass. JSON is a useful default; supported React/TSX is also available
through `locode-react-page` without a reason token or separate approval.

New pages default to PC when no surface is explicitly requested: `.page.json`, `docType:"page"`,
`surface:"page"`; do not ask merely to confirm this default. Explicit mobile-only work follows
`locode-mobile`. For explicit PC-and-mobile work, this skill owns the PC document; use separate
document IDs, surface-specific navigation and acceptance for its mobile counterpart. Editing an
existing target preserves its surface unless conversion is explicitly requested. Follow
`skill://locode/references/business-delivery-workflow.md` for conflicting choices and source records.

## Choose the smallest applicable workflow

1. Read the actual target, requirements and bound API/metadata contracts before changing behavior.
   Preserve existing IDs, unrelated manual edits, operations and working state/props/event paths.
   A local repair stays local; do not regenerate the application or unrelated page content.
2. For a new page or a changed page/input structure, read `references/page-schema.md`. Describe
   its purpose in `description` and add requirement-backed `aliases` where useful. Use native
   `paramsSchema` to expose applicable list or report filters, create-form prefill fields and
   detail keys to callers such as AgentBubble. Use the names and value types accepted by the
   page and its bound APIs. Mark inputs required only when opening needs them.
   Keep ordinary menu entry available with optional filters and keep a shared create/edit key
   optional for creation. Put genuine defaults in `params` and keep business records out of it.
   Use the existing page fields for this contract. For a report explicitly intended for assistant-operated filters, follow “Assistant-operated report filters” in `references/page-schema.md`. Menu visibility does not grant entry permission.
3. For new or restructured list/form/detail pages, read `references/page-patterns.md`. Standard
   CRUD can use a compact spec with `scripts/generate-page-template.mjs`; the model selects fields,
   APIs, operations, real primary key and route/dialog mode, while the generator owns the shell.
   In Web mode the existing `mcp__locode_page__delegate` / `locode-page-writer` is an option;
   read the writer handoff in `references/page-patterns.md` before delegating.
4. Follow the conditional router below. Read only matching recipes and contracts for components
   actually used or changed. Use `references/recipes/index.md` or
   `references/components/index.md` to discover an unknown path; a known, catalog-listed resource
   can be read directly. Complete examples are final comparison anchors, not initial context.
5. Use `locode-flow` before writing non-trivial methods, watchers, lifecycle or callback
   ActionChains. Bind actual API results; do not infer event/props/action contracts from UI-library
   familiarity.
6. Use `locode-ontology` only when the task explicitly adopts a model or edits existing ontology
   bindings. An ontology elsewhere in the application does not select it for ordinary page work.
   Read `skill://locode-ontology/references/context-generation.md` through the active host's
   resource reader and follow the selected draft or published-context evidence path. Keep the
   selected model, existing bindings, source revisions and visibility constraints through recovery;
   do not replace a selected draft with published discovery. For a model-assisted writer task,
   also follow the `modelBasis` handoff in `references/page-patterns.md`. Definition discovery or
   model approval does not authorize business execution or page publication.
7. Apply project/theme guidance when useful, then check the changed structure and affected
   behavior as specified below.

An explicit request to use the page writer also applies to local edits: use edit mode with the
current target as baseline. Do not substitute parent Write/Edit after delegation fails or times
out; report the actual result within the user's retry limit. Without that explicit request,
ordinary edits can use existing editing tools without delegation or a model. Unavailable
delegation is a chain-acceptance limitation, not a reason to block ordinary non-delegated work.

## Rules that apply across pages

- Allocate new page document IDs using `skill://locode/references/artifact-identity.md`.
  Never invent document IDs; preserve existing IDs. Static `Model.props.fileId` and
  `callGateway.gatewayFileId` references are target document IDs, not names or paths.
- Chinese business filenames use the visible business description plus role, such as
  `用户列表.page.json`, `用户表单.page.json`, `用户详情.page.json`; use English only when requested
  or established by the project.
- Standard list/table viewport is fixed `1200 x 800`; form/detail viewport uses content mode and
  fill width. List pages own query, filters, pagination, sorting, data and row operations.
- Ordinary CRUD must not include batch delete, `rowSelection`, `selectedRowKeys`, `selectedRows`, or `handleBatchDelete` unless batch/multi-select is explicit.
- Use the real metadata primary key `propertyName` for `rowKey`, routes, load/delete/save payloads
  and form/detail params. Do not replace it with `id`. Route jumps pass the same key in both
  `navigate.to.query` and `navigate.to.params`; the target declares and reads that key.
- Every value `Form.Item` has `props.name`. Use `props.required: true` for simple required fields
  and `rules` for complex validation. Hidden required fields must be rendered or supplied with
  safe defaults: metadata `defaultValue` first, timestamps only for audit datetime fields, never
  guessed business values. Loaded edit data must reach both state and the actual Form fields.
- Component ActionChains belong in `events`, never event-like `props`. Use `Model` for embedded
  pages, never `PageEmbed`; visible row delete uses `Popconfirm.events.onConfirm` by default.
- Business `Modal`/`Drawer` dialogs use `props.mask: { "closable": false }`, `keyboard: false`, and
  `closable: true` by default. Dismiss through cancel/close controls or the top-right X, preserving
  normal successful-submit closing actions. Enable backdrop/Esc dismissal only when explicitly
  requested; do not add autosave or a new confirmation state to protect form input.
- Button labels belong in node `children`, not top-level `text`; verify the visible label.
  `Button.props.icon` is a SchemaNode, normally `Icon`, not an icon-name string. Desktop text areas use
  `Input.TextArea`, not the mobile-only standalone `TextArea`.
- `callGateway.onSuccess` receives `response`, the actual unwrapped business data, not `result`
  or a guessed transport envelope. Use `callGateway` for JSON APIs and declare `method` for
  POST/PUT/DELETE/PATCH according to the real API. HTTP success with an empty table does not prove
  a query page works.
- Use platform actions such as `{ "type": "message", "level": "error", "content": "..." }`
  and `{ "type": "resetForm", "formRef": "actual-form-id" }`; `message.error` and
  `form.resetFields` are not action types. Reset visible Form-managed fields, not only state.
  Unsupported action `return` cannot stop a chain; use `condition` or `throw` for failure paths.

## Conditional router — read before implementing that behavior

Paths below are relative to this skill. Resolve their actual indexed URI in the active adapter;
Web uses `skill://locode-page/...`, not local filesystem paths or guessed resource names.

| Task or field meaning                                                        | Required reference for that branch                                                                                                                                                         |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Existing-page batch input audit, prefill or params repair                    | `references/recipes/context-schema.md` and `references/page-schema.md`; follow the batch readback and runtime checks                                                                       |
| Custom list query/paging/sorting                                             | `references/recipes/list-shell.md`, `references/recipes/list-query-method.md`, `references/recipes/table-pagination.md`                                                                    |
| Search or reset                                                              | `references/recipes/list-search-form.md`; named Form/onFinish, explicit filters and pagination, no stale state after `setState`                                                            |
| Row view/edit/delete                                                         | `references/recipes/table-row-actions.md`, `references/recipes/delete-confirm.md`                                                                                                          |
| Embedded form/detail                                                         | `references/recipes/dialog-model-form.md` / `references/recipes/drawer-model-detail.md`, plus `references/recipes/form-submit.md` / `references/recipes/detail-load.md` as needed          |
| Route form/detail, submit or edit echo                                       | `references/recipes/form-submit.md` / `references/recipes/detail-load.md`                                                                                                                  |
| Workflow handling/view page or task-list navigation                          | Workflow entry guidance in `references/page-schema.md`; follow its links to the `locode-flow` interaction-node and approval contracts                                                      |
| Editable detail rows, line items, master/detail CRUD, child-table add/remove | `references/recipes/editable-detail-table.md`; SchemaNode cell renderers and named Form fields, never stringified render functions                                                         |
| Explicit batch/multi-select                                                  | `references/recipes/batch-selection.md`                                                                                                                                                    |
| Metadata references, dictionaries, platform people or organizations          | `references/metadata-reference-fields.md` before selecting controls; read each selected Picker contract                                                                                    |
| Business files, attachments, avatars, images or evidence upload              | `references/components/data-entry/file-upload.md`; use `FileUpload` by default. Native `Upload` / `Upload.Dragger` require an explicit custom-backend, third-party or raw AntD upload need |
| Download or Excel export                                                     | `references/recipes/runtime-context.md` file-response rules; use `downloadGateway`, with query `params` or POST/PUT body `data`                                                            |
| Dates or Select fields                                                       | `references/components/data-entry/date-picker.md` / `references/components/data-entry/select.md` as applicable; preserve date formatting, primitive values and event argument contracts    |
| Business month calendar, attendance, scheduling, roster or booking           | `references/recipes/calendar-cell-template.md` plus the Calendar contract                                                                                                                  |
| Expressions or callback arguments; typed state/methods                       | `references/recipes/runtime-context.md`; add `references/recipes/context-schema.md` for typing                                                                                             |
| Business assistant, AI chat or `AgentBubble`                                 | `references/components/other/agent-bubble.md` and `references/recipes/agent-bubble.md`; new ordinary assistants use built-in `agentProfileId: "default"`, preserve existing profiles       |

## Validation and delivery

Use `references/checklist.md` or `references/validation-rules.md` for unresolved checks in the affected output,
including deprecated props. Validate the actual current document, not only a template or a tool's
success message. Check rendered labels, visible form echo, search/reset/paging, actual request and
response mapping, and the relevant branch behavior. Preserve unverified or unmappable items as
explicit gaps; static validation is not runtime acceptance.

- Web/browser-only/IndexedDB or virtual `/workspace`: never run local validators or invoke an
  Agent solely to run them. Inspect available documents and report manual checks accurately.
- Local cwd with real output files: the available checker is
  `node <locode-skill-dir>/scripts/validate-locode-json.mjs <output-root>` and report its actual result.
- If unsure, use Web mode. Required publish/runtime steps remain subject to their existing
  authorization; no validator result supplies that authority.

Use the actual workspace save or external stage/commit branch. Validate/diff are optional diagnostics;
reuse observed save evidence and perform independent native readback when requested or needed. Batch entry repairs also require parameterized and ordinary opening,
rerender and asynchronous-dictionary checks from the routed recipe. Initialization never saves
business data, and adding metadata alone does not prove prefill.

For optional application workspace tabs, record-specific titles, unsaved protection or cross-tab data refresh, read [workspace tabs](references/workspace-tabs.md). Preserve old page behavior unless the new capability is requested.
