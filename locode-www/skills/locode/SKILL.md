---
name: locode
description: Creates, reviews, and validates Locode JSON definition workspaces when Codex needs overall file relationships, business-folder organization, metadata/menu defaults, page-to-api references, page workflow coordination, or coordination between Locode db, menu, page, flow, and api-gateway files.
---

# Locode

Use this skill as the light entry point for Locode JSON definition work. Keep the context small: read the minimum DSL reference, one task-matched example, then load deeper references only when the task needs them.

## Fast Path

For ordinary generation:

1. Read `references/minimal-dsl.md`.
2. Decide the business capability folders before writing any file. For a full system, split only by custom business logic such as `考勤申请/`, `考勤审批/`, `考勤记录/`, and `考勤设置/`. Do not create folders for built-in employees/users, organizations, roles, or permissions unless the user explicitly requests a custom extension of those built-ins.
3. For ordinary CRUD, skip page examples at this stage and use the page template generator after
   ids and metadata are known. Read exactly one relevant example only for a special pattern not
   covered by the template generator:
   - List page: `references/examples/list-page.json`
   - Form page: `references/examples/form-page.json`
   - Detail or drawer detail page: `references/examples/detail-drawer.json`
   - Modal/Drawer nested module wiring: `references/examples/modal-module.json`
   - Metadata-backed Gateway CRUD APIs: `references/examples/api-crud.md`
   - Menu JSON: `references/examples/menu.json`
4. Generate every required DB/page/API/flow document id, the single application menu document id when a menu is needed, and DB table node ids with `skill_locode_generate_locode_id` in one batch by passing `count`; `count > 1` returns `{ ids: [...] }` and a single id returns `{ id }`. Map returned ids to task-local keys in order.
5. Use the specialized skills only for the artifact details actually being written: `locode-db`, `locode-menu`, `locode-page`, `locode-flow`, and `locode-api`.
6. For standard backend list/form/detail pages, first convert the requirement and DB metadata into compact page template specs, then use `locode-page/scripts/generate-page-template.mjs` as the default generation path. In Web mode, mirror the generated template structure manually instead of freely composing bare `Flex` / `Form` / `Table` layouts.
7. For every visible backend/admin `.page.json`, use `locode-page-theme` after `locode-page`: read the scenario recipe matching the page role (`list-page`, `form-page`, `detail-page`, `dashboard-page`, or `workbench`) and apply its layout, density, panel, and component-choice guidance before writing or finalizing the page. This is the default for full business systems; do not wait for the user to ask for "theme", "visual polish", or "prettier" pages.
8. At final review only, read `references/checklist.md` and `references/validation-rules.md`, then validate according to the environment.

## Deep Reference Router

- Multi-file business set, built-in capability boundary, ownership, or cross-file references: read `references/file-relationships.md`.
- Folder names, file names, ids, method names, or API paths: read `references/naming.md`.
- Approval workflow: read `references/file-relationships.md`, then use `locode-flow` for workflow/page action details.
- Full DB/menu/page/API/flow relationship sample: read only the needed files under `references/examples/attendance-approval/`.
- Validation: read `references/checklist.md` and `references/validation-rules.md` only after generation or when reviewing existing output.

## Hard Constraints

- Generate Locode JSON definition files only unless the user explicitly asks for code or documentation.
- Use the declarative id tool for document ids and DB table node ids; never invent these ids in model text.
- For new Locode files, the generated document id is also the real workspace/backend `fileId`; write it as the JSON top-level `id` before creating the file.
- When editing an existing file, read it first and preserve its real `fileId` / top-level `id`; do not generate a replacement document id.
- Create DB metadata only for custom, non-built-in business storage. Built-in employees/personnel/users, organizations/units, roles, and permissions are referenced, not generated.
- Create one application-level `菜单.menu.json` for visible business entries unless the user explicitly rejects menus. Do not create one menu file per business folder.
- Do not generate folders, metadata, pages, APIs, menus, or workflow files for built-in employees/personnel/users, organizations/units, roles, permissions, or approval runtime capabilities unless the user explicitly asks for a custom extension.
- Group files by business capability, not by technical layer. Do not create root technical-layer folders such as `api/`, `pages/`, `flow/`, `menu/`, or `db/` for generated deliverables unless the user explicitly requests that layout.
- In multi-capability systems, create one folder per custom business capability and keep that capability's page/API/DB/flow files together; avoid one broad folder that mixes unrelated business concepts.
- Keep page-to-API, page-to-page, API-to-DB, menu-to-page, and flow-to-page references consistent across the generated business set. The application menu file may live at the workspace root.
- When pages or APIs use DB metadata columns, use the column `propertyName` as the runtime field key. Keep physical `name` / `columnName` values only for `.db.json` metadata, table creation, and SQL-specific contexts.
- Static cross-file references must use the target file's actual id, not a file name, path, temporary alias, or post-create substitute.
- Standard backend list, form, and detail pages must follow the page template generator shape unless the user requests a custom page layout.
- New standard backend pages must include top-level `viewport`: list/table pages use `{ "mode": "fixed", "width": 1200, "height": 800 }`; form/detail pages use `{ "mode": "content", "widthMode": "fill" }` so the editor shows `100% × auto`.
- Standard backend list pages must occupy the available page height by default: full-height root shell, fixed search panel, flex-column table panel, flexing table region, and `Table.props.scroll.y` for internal table-body scrolling.
- Standard backend list pages must wire search values end to end: `Form.events.onFinish` passes `event` values into `handleSearch`, `handleSearch` stores `state.filterValues`, `query` merges `params.filters || state.filterValues`, and reset calls `resetForm` before clearing filters.
- Standard backend list page state must store pagination as `{ pageNo, pageSize, totalRows }`. Do not generate `state.pagination.current` or `state.pagination.total`; map those only into AntD Table props as `current` and `total`.
- Standard backend list page state must store sorting as `{ sort, order }`, where `order` is backend-facing `asc` or `desc`. Only metadata fields explicitly marked `sortable: true`, `sorter: true`, `defaultSort: true`, or page spec `defaultSorter` generate `Table.props.columns[].sorter: true`; map AntD `sorter.field` to Gateway query param `sort`, and convert AntD `sorter.order` from `ascend/descend` to backend `asc/desc`.
- If a list API has a default sort, mirror it in the page: initialize `state.sorter.default`, mark the matching table column `sorter: true`, and set `defaultSortOrder` to `ascend` or `descend` so the initial table header arrow is visible.
- Query APIs return pagination metadata as `pageDesc.pageNo`, `pageDesc.pageSize`, and `pageDesc.totalRows`; page query actions should send `pageNo/pageSize`, not `current/total`.
- The backend pagination fields are not negotiable. Do not ask Gateway/backend code to return AntD names, do not store `current/total` in page state, and do not bind `Table.props.pagination` directly to `"{{ state.pagination }}"`; map backend state to AntD props explicitly.
- Search filter controls must be collected through named `Form.Item` nodes; do not use child Input/Select `props.value` plus `events.onChange` as the primary query-value path.
- Visible row delete controls use `Popconfirm.events.onConfirm` by default. Keep the `confirm` action for non-visual or special workflow confirmations; do not put direct delete calls on visible delete buttons.
- Ordinary CRUD does not include batch delete. Generate row selection state, `rowSelection`, `selectedRowKeys`, `selectedRows`, `handleBatchDelete`, or a `批量删除` button only when the user explicitly asks for batch/bulk/multi-select operations.
- Metadata-backed CRUD uses the real primary key `propertyName` end to end. For example, if the primary key is `userCode`, table `rowKey`, edit/detail route params, form/detail `params`, detail API calls, delete payloads, and save payloads all use `userCode`. Use `id` only when the metadata primary key itself is named `id`.
- If the user asks for add/edit/view by page jump, list actions use `navigate.to.pageId` with the real primary key in `to.query`, and the target form/detail pages read the same param. Do not require list `dialogs` for this route-jump mode.
- If metadata has required/not-null fields that are not rendered in the form, generated submit payloads must provide safe defaults: metadata `defaultValue` first, current timestamp for hidden audit datetime fields such as `addTime`/`createTime`/`createdAt` on create and `updateTime`/`modifyTime`/`updatedAt` on save. Do not guess defaults for other hidden required fields.
- Form fields that only need a required marker/basic required validation should use `Form.Item.props.required: true`; do not generate `rules: [{ required: true, ... }]` unless the field also needs complex validation.
- Every `Form.Item` that wraps a value control must set `props.name` so AntD Form can collect, validate, reset, and submit the field value. Omit `name` only for action/layout/help-text items.
- Ordinary CRUD does not need workflow files. Add workflow files only when the user explicitly needs approval.
- Pages call APIs through `callGateway`; nested page modules are embedded with `Model.props.fileId`. Never use `PageEmbed`.
- Page `callModuleMethod.moduleNodeId` must target a same-page `Model.id` / `data-shenbi-node-id` that is already mounted when the action runs. Do not call hidden sibling Models in inactive Tabs, conditional regions, or unopened dialogs from child Model events.
- Use `callModuleMethod` for awaited child submit methods. Child `emit("xxx")` is notification-style and maps to `Model.events.onXxx`; it is not awaited.
- Pages must use exact registered chart components such as `Chart.Line`, `Chart.Column`, or
  `Chart.Pie`; never generate a generic `Chart` component.
- Page component ActionChains belong in `events`, not in `props`. Nested component callbacks use dotted event keys such as `events["rowSelection.onChange"]`; do not generate `props.rowSelection.onChange: [...]` or other `props.onXxx` ActionChain arrays.
- Page `watchers` must be arrays, never a single watcher object shortcut.
- Page `dialogs` must be arrays of `Modal` / `Drawer` SchemaNodes, never object dictionaries keyed by dialog id.
- Card panels use AntD `props.variant` and must not generate deprecated `props.bordered`.
- Space groups use AntD `props.orientation` and must not generate deprecated `props.direction`.
- AntD 6 deprecated props must not be generated: use `Skeleton.Button/Input.props.size: "medium"` instead of `"default"`, `Spin.props.description` instead of `tip`, `Modal/Drawer.props.destroyOnHidden` instead of `destroyOnClose`, and `Drawer.props.size` instead of `width` / `height`.
- Visible backend/admin pages must not be bare control layouts. They need a themed page shell, panel/card grouping, consistent 8px-based spacing, dense table/form settings, and a clear visual hierarchy from `locode-page-theme`.

## Validation

Before validating, decide whether the output root is a real local filesystem path.

- In Web/browser-only/IndexedDB workspaces, or when the output path is the virtual `/workspace`, do not run `bash`, `node`, or bundled validator scripts against that path.
- In Web mode, validate inline with `references/checklist.md` and `references/validation-rules.md`, then report `Validation: manual Web check completed`.
- In cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate-locode-json.mjs <output-root>`. Report `Validation: script passed` only after success.
