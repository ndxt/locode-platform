---
name: locode-page
description: Creates, reviews, and validates Locode PageSchema JSON files when Codex needs list pages, form pages, detail pages, dashboards, dialogs, nested Model components, page state, or page layout definitions. For visible backend/admin pages, use locode-page-theme after this skill by default to apply the admin page shell, panels, density, spacing, timelines, and visual hierarchy.
---

# Locode Page

Use this skill for concrete Locode page JSON files. Keep PageSchema structure and behavior rules here; use `locode-page-theme` after structure and behavior are clear for every visible backend/admin page. `locode-page` owns state, params, methods, API wiring, dialogs, and reusable page composition; `locode-page-theme` owns the page shell, Card panels, statistics cards, Timeline usage, table density, form density, spacing, and visual hierarchy. Use `locode` for cross-file organization, `locode-flow` for page methods/action chains, and `locode-api` for Gateway API JSON.

## Environment Rule

Before validating, decide whether the output root is a real local filesystem path.

- In Web/browser-only/IndexedDB workspaces, or when the output path is the virtual `/workspace`, never run `bash`, `node`, or bundled validator scripts against that path.
- Do not call Agent/subagent only to run validation.
- In Web mode, validate inline: read `references/checklist.md` and `references/validation-rules.md`, inspect the generated files available in the workspace/context, and report `Validation: manual Web check completed` with every issue found, or state that no issues were found.
- Only in cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate-page-json.mjs <output-root>`. If it passes, report `Validation: script passed`.
- If unsure whether Node can access the output root, treat it as Web mode and do the manual check.

## ID Generation

After this skill loads, use the declarative tool `skill_locode-page_generate_locode_id` with `count` set to the number of required page document ids. `count > 1` returns `{ ids: [...] }`; a single id returns `{ id }`. Map the ids to task-local keys in order. Do not generate page document ids with Node scripts or model-invented values.

## Workflow

1. Read `references/page-schema.md` before writing a page JSON top-level structure.
2. Read `references/page-patterns.md` before choosing list, form, or detail page behavior.
3. Read `references/recipes/index.md`, then read only the recipes matching the requested page behavior.
4. Read `references/components/index.md` before choosing page components.
5. After choosing components, read only the matching component contract files listed in `references/components/index.md`; do not load every component contract at once.
6. Use `locode-flow` before writing non-trivial `methods`, `watchers`, `lifecycle`, or datasource callback ActionChains.
7. Generate page document ids with the declarative id tool in one batch by passing `count`, then record the resulting key map.
8. For standard backend list, form, or detail pages, create a compact template spec and use `scripts/generate-page-template.mjs` as the default path. The model should choose fields, APIs, operations, and embed mode; the script owns the page shell, common behavior, and canonical layout. In Web mode, mirror the script output pattern manually instead of running Node.
9. Use recipe fragments only for special cases that the template generator does not cover, or to extend the generated page without changing the canonical shell.
10. Read the smallest relevant complete file in `references/examples/` only as a final end-to-end comparison anchor.
11. For every visible backend/admin page, use `locode-page-theme` for visual recipes without changing the page behavior contract. Select the scenario by page role: list, form, detail, dashboard, analysis dashboard, or workbench. This is required by default for full business systems, even when the user does not mention theme or visual polish.
12. Before finalizing, check `references/checklist.md`.
13. Validate according to the Environment Rule.

## Hard Rules

- Generate JSON page definitions only; do not generate React, Vue, backend, runtime, README, or extra documentation unless explicitly requested.
- Write each page file inside the owning business capability folder alongside the APIs, metadata, and flow files it uses. Do not write generated pages under a root `pages/` folder unless the user explicitly requested a technical-layer layout. Visible navigation belongs in the single root `菜单.menu.json`.
- Use `id`, `name`, `state`, `params`, `methods`, `watchers`, `lifecycle`, `body`, and `dialogs` according to the page role.
- When `dialogs` is present, write it as an array of `Modal` / `Drawer` SchemaNodes; never write an object dictionary keyed by dialog id.
- When `watchers` is present, write it as an array. Do not use a single object shortcut; each enabled watcher must have a valid `watch`/`sourcePath` and `methodName` or a non-empty `handler` action array.
- Component nodes must use `component` for the component name. Never write `_component`; it is not a valid PageSchema node field.
- Page document ids and static `Model.props.fileId` / `callGateway.gatewayFileId` references must be 8-character lowercase hex short UUIDs.
- Use the declarative id tool instead of inventing page document ids in model text.
- For new page files, the generated page document id must become the real workspace/backend `fileId`; write it as the JSON top-level `id` before creating the file.
- When editing an existing page file, read it first and preserve its real `fileId` / top-level `id`; do not generate a replacement page id.
- Static `Model.props.fileId` and `callGateway.gatewayFileId` references must use the target file's actual id, not a file name, path, or temporary alias.
- List pages own table query state. Open add/edit/detail modules through dialogs by default, or
  use `navigate` when the user explicitly asks for page route jumps.
- Standard backend list, form, and detail pages should be generated from the template spec path before hand-written recipes are considered.
- New standard backend pages must set top-level `viewport`: list/table management pages use `{ "mode": "fixed", "width": 1200, "height": 800 }`; form/detail content pages use `{ "mode": "content", "widthMode": "fill" }`. Content mode means editor height is `auto`; do not write a fixed height for form/detail defaults.
- When page fields come from DB metadata, use the metadata column `propertyName` as the PageSchema field key. `Form.Item.props.name`, `Table.props.columns[].dataIndex`, `Table.props.rowKey`, detail expressions, `params`, `state`, and `callGateway` payload keys must use `propertyName`, not raw physical column names such as `USER_NAME` or `user_name`. Only legacy metadata without `propertyName` may use a compatibility fallback.
- Standard backend list pages must occupy the available page height by default: root `height: "100%"` + `overflow: "hidden"`, fixed-height search panel, flex-column table panel, flexing table region, and `Table.props.style.height: "100%"` plus `Table.props.scroll.y` for internal body scrolling.
- Standard backend list search Forms must pass AntD `onFinish` values from `event` into `handleSearch`, store them in `state.filterValues`, and call `query` with explicit `params.filters` from the submitted values plus `pagination.pageNo = 1`. Do not call `query` with no params immediately after `setState`; state updates are async and the first click will use stale filters. Reset must call `resetForm`, clear `state.filterValues`, reset pagination, and call `query` with `params.filters = {}`; `htmlType: "reset"` alone is insufficient. Runtime clears UI fields when `initialValues` drops old keys.
- Standard backend list page state must store pagination as `{ pageNo, pageSize, totalRows }`. Never generate `state.pagination.current` or `state.pagination.total`; those are AntD component prop names only. Map state to Table props with `current: "{{ state.pagination.pageNo }}"`, `pageSize: "{{ state.pagination.pageSize }}"`, and `total: "{{ state.pagination.totalRows }}"`.
- Standard backend list query params must send `pageNo/pageSize`; list query success must read `response.pageDesc.pageNo`, `response.pageDesc.pageSize`, and `response.pageDesc.totalRows`. Do not invent `current`, `total`, `totalCount`, or other pagination aliases unless preserving an existing legacy page.
- The backend pagination contract is fixed. Never ask the backend/Gateway to rename `pageNo` to `current` or `totalRows` to `total`, and never rewrite `response.pageDesc` into AntD field names in page state. Keep backend-shaped pagination in `state.pagination`; translate to AntD only inside `Table.props.pagination`.
- Never set `Table.props.pagination` to `"{{ state.pagination }}"` on standard backend list pages. AntD Table does not read `pageNo` or `totalRows`; always provide an object with `current/pageSize/total` mapped from page state.
- Table `onChange` receives AntD pagination with `current/pageSize`; convert it immediately to page state `{ pageNo: event[0].current, pageSize: event[0].pageSize, totalRows: state.pagination.totalRows }`.
- Search filter controls must be collected through named `Form.Item` nodes; do not use child Input/Select `props.value` plus `events.onChange` as the primary query-value path.
- Visible list row delete controls must use `Popconfirm` by default, with the real delete request executed from `events.onConfirm`. Do not generate visible delete buttons that directly call delete methods without confirmation, and do not add a second `confirm` action inside methods already invoked by `Popconfirm`.
- Ordinary CRUD does not include batch delete. Generate `rowSelection`, `selectedRowKeys`, `selectedRows`, `handleBatchDelete`, or a `批量删除` toolbar button only when the user explicitly asks for batch, bulk, or multi-select operations.
- Metadata-backed CRUD must use the real primary key `propertyName` end to end. For example, if the primary key is `userCode`, list row actions pass `userCode`, form/detail pages accept `params.userCode`, detail calls send `{ userCode: params.userCode }`, delete calls send `{ userCode: params.record.userCode }`, and save payloads keep `userCode` on edit. Use `id` only when the metadata primary key itself is named `id`.
- In page route-jump CRUD, list row edit/view actions use `navigate.to.pageId` with both `to.query` and `to.params` containing the same real primary key, and the target form/detail page declares and reads the same `params.<primaryKey>`. `query` keeps the URL visible; `params` gives the target runtime page a direct page-param payload. Do not require `dialogs` / `Model` for this route-jump mode.
- When metadata has a required/not-null field that is not rendered in the form, either render it or provide a submit default. Use metadata `defaultValue` first; for hidden audit datetime fields such as `addTime` / `createTime` / `createdAt`, pass the current time on create; for `updateTime` / `modifyTime` / `updatedAt`, pass the current time on save. Do not silently invent defaults for other hidden required fields.
- Form pages own submit logic and save API calls.
- Form field wrappers must use the exact registered component name `Form.Item`; never use `FormItem`, `FormItemItem`, or other aliases.
- Every `Form.Item` that wraps a value control must set `props.name` so AntD Form can collect, validate, reset, and submit the field value. Omit `name` only for action/layout/help-text items.
- For simple required fields, use `Form.Item.props.required: true` and do not generate `rules: [{ required: true, ... }]`. Runtime converts this shorthand into AntD required validation. Reserve `rules` for complex validation such as pattern, length, custom validator, or multiple validation triggers.
- Detail pages own read-only loading logic.
- Use `callGateway` for API calls; do not use direct fetch-style actions unless explicitly requested.
- `callGateway` defaults to GET. When the target Gateway API is POST/PUT/DELETE/PATCH, always set `method` to the exact API method. Save, enable/disable, and other body-based calls using `data` usually need `"method": "POST"`.
- Use `Model` for every page/module embed, including pages embedded in `Modal`, `Drawer`, or `Tabs.TabPane` content. Never generate `PageEmbed`.
- `Model.props.fileId` must be the embedded page id, and `Model.props.params` passes dialog/tab/page payload into the child page.
- Use `navigate` only for visible runtime route changes between application pages. For embedded
  form/detail workflows, keep using `Modal` / `Drawer` + `Model`.
- `navigate.to.pageId` / `navigate.to.fileId` must use the target page's actual 8-character page id.
  Pass route parameters through `navigate.to.query` and `navigate.to.params` with the same keys when the target page reads `params.<key>`; use `replace: true`
  to replace history and `back: true` to return to the previous route.
- Child page `emit("xxx", payload)` is received by the host Model as `Model.events.onXxx`.
  Always write `onOpenStockOut`, `onSaved`, etc.; never write `events.openStockOut` or
  `events.saved`.
- `callModuleMethod.moduleNodeId` must match a same-page `Model.id` / `data-shenbi-node-id` that is already mounted when the action runs. Do not call sibling Models hidden in inactive Tabs, conditional regions, or unopened dialogs; bubble child notifications with `emit("saved")` and let the parent refresh mounted areas.
- `callModuleMethod` is awaited by the action chain; use it for dialog submit methods that must finish before refresh/close. `emit` is notification-style and is not awaited.
- For `Tabs`, write editable PageSchema as `Tabs` with `Tabs.TabPane` children. Each pane uses `props.key` and `props.label`; do not use deprecated `props.tab`.
- Do not put page nodes such as `Model` directly inside `Tabs.props.items[].children`; the renderer converts `Tabs.TabPane` children to Ant Design `items` at runtime.
- There is no generic `Chart` page component. For charts, use the exact registered components from
  `references/components/index.md`: `Chart.Line`, `Chart.Column`, `Chart.Bar`, `Chart.Area`,
  `Chart.Pie`, or `Chart.Gauge`.
- Keep table row buttons calling page methods instead of embedding gateway calls directly in every button.
- Keep generated component ids stable and unique within the page.
- Component ids are page-local and do not use the 8-character document id rule, but they must still be unique across the whole page document, including dialogs, slots, prop-node content, and `Table.columns[].render` nodes. Do not reuse simple ids such as `button`, `space`, or `actions` in repeated render nodes.
- Component ActionChains must be stored in `events`, never in `props`. For nested component callbacks, use dotted event keys such as `events["rowSelection.onChange"]`; do not generate `props.rowSelection.onChange: [...]` or `props.onClick: [...]`.
- Use progressive disclosure for component contracts: read the component index first, then read only the contracts for components actually used in the page.
- Use progressive disclosure for page examples: prefer small recipes first, then use complete examples only to compare the assembled PageSchema.
- For AntD function-valued props, never use boolean placeholders. In particular, `Table.props.pagination.showTotal` must be omitted or written as a `JSFunction` object, not `true` / `false`.
- For AntD Card, use `props.variant: "outlined"` or `"borderless"` and do not generate deprecated `props.bordered`.
- For AntD Space and Space.Compact, use `props.orientation` and do not generate deprecated `props.direction`.
- For AntD Tabs, use `props.tabPlacement` instead of deprecated `props.tabPosition`, and use `props.destroyOnHidden` instead of deprecated `props.destroyInactiveTabPane`.
- For AntD Skeleton.Button and Skeleton.Input, use `props.size: "medium"` when a default-sized skeleton is needed; do not generate deprecated `props.size: "default"`.
- For AntD Spin, use `props.description`; do not generate deprecated `props.tip`.
- For AntD Modal and Drawer, use `props.destroyOnHidden`; do not generate deprecated `props.destroyOnClose`.
- For AntD Drawer, use `props.size` for panel width/height; do not generate deprecated `props.width` or `props.height`.

## Reference Index

- `references/page-schema.md`: PageSchema top-level fields and action basics.
- `references/page-patterns.md`: list/form/detail page patterns and dialog composition.
- `references/recipes/index.md`: small page recipe index for list shells, query/search/table/dialog/delete/batch/form/detail fragments.
- `references/recipes/<recipe>.md`: focused PageSchema fragments to assemble into one complete page JSON.
- `references/recipes/runtime-context.md`: runtime variables available in events, Table renderers, dialogs, methods, Gateway callbacks, and watchers.
- `references/recipes/context-schema.md`: minimum typing guidance for params, state, method params, and method returns.
- `references/components/index.md`: lightweight page component index generated from `packages/schema/contracts/page`.
- `references/components/<category>/<component>.md`: detailed contract for one selected component.
- `scripts/generate-page-template.mjs`: canonical generator for standard backend list/form/detail PageSchema files. Input is a compact template spec containing page kind, ids, entity name, primaryKey, APIs, fields, operations, embed mode, and optional `navigationMode: "route"`. API refs may be an id string or `{ "id": "<apiId>", "method": "POST" }`; query/detail default to GET, save/delete default to POST.
- Standard list sorting uses `state.sorter: { sort, order }`, where `order` is backend-facing `asc` or `desc`; AntD `sorter.field` maps to backend `sort`, AntD `sorter.order` is converted from `ascend/descend`, and only fields explicitly marked `sortable: true`, `sorter: true`, `defaultSort: true`, or page spec `defaultSorter` generate `columns[].sorter: true`.
- If a list API has a default sort, mirror it in the page: set `state.sorter.default` to `{ "sort": "<field>", "order": "asc|desc" }`, mark the matching table column with `sorter: true`, and set that column's `defaultSortOrder` to `ascend` or `descend` so the table header shows the initial arrow.
- `references/checklist.md`: page review checklist.
- `references/validation-rules.md`: manual and script validation rules.
- `references/examples/list.json`: complete list page with Modal/Drawer nested pages; use as a final comparison anchor, not the default first context.
- `references/examples/form.json`: complete form page with load and submit.
- `references/examples/detail.json`: complete detail page loaded by id.
- `tools/generate_locode_id.tool.json`: Web Skill declarative tool for 8-character lowercase hex page document ids.

## Validation

Treat the bundled validator as a quality gate, not a replacement for reading the references. In local cwd mode, run:

```bash
node <skill-dir>/scripts/validate-page-json.mjs <output-root>
```

Report `Validation: script passed` only after the script exits successfully. In Web mode, report `Validation: manual Web check completed`.
