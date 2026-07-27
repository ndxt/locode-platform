---
name: locode-menu
description: Creates, syncs, reviews, and validates Locode menu definitions when an AI agent needs permission menu entries, ModuleInfo-backed backend menus, route/component/permission naming, visible business menu trees, or menu role grants for generated Locode pages.
---

# Locode Menu

Use this skill for Locode menu definitions. Keep cross-file coordination in `locode`, page JSON in `locode-page`, API JSON in `locode-api`, and metadata JSON in `locode-db`.

## Live Backend Rule

When a live Locode shell/backend context is available, backend ModuleInfo and RolePower are the
menu authority. Do not create or open `菜单.menu.json` as the source of truth. Instead call
`menu_list` first, then describe the desired create/update/delete/move/sort changes as `operations`
and call `menu_validate`, `menu_stage`, and confirmed `menu_commit` with:

```json
{
  "operations": [
    {
      "action": "create",
      "moduleId": "attendance-approval",
      "moduleName": "考勤审批",
      "parentId": null,
      "pageCode": "actual-page-id",
      "orderInd": 10,
      "visible": true
    }
  ]
}
```

The commit tool applies the staged menu operations through `/app/module`. Role grants are outside
this operation contract and must not be inferred or changed unless a dedicated authorization tool is
available and the user explicitly requests it. In live backend mode, validate by the tool result plus
the refreshed backend menu view, not by local file validators.

## Environment Rule

Before validating, decide whether the output root is a real local filesystem path.

- In live Locode backend mode, do not run local menu validators for backend-synced menus. Validate
  by `menu_validate`, `menu_stage`, and confirmed `menu_commit` result and refreshed
  `/app/module/list/{applicationId}?onlyMenu=true` menu data.
- In Web/browser-only/IndexedDB workspaces, or when the output path is the virtual `/workspace`, never run `bash`, `node`, or bundled validator scripts against that path.
- Do not call Agent/subagent only to run validation.
- In Web mode, validate inline: read `references/checklist.md` and `references/validation-rules.md`, inspect the generated files available in the workspace/context, and report `Validation: manual Web check completed` with every issue found, or state that no issues were found.
- Only in cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate-menu-json.mjs <output-root>`. If it passes, report `Validation: script passed`.
- If unsure whether Node can access the output root, treat it as Web mode and do the manual check.

## ID Generation

Use `id_generate` only for offline menu document ids.
Live backend sync does not need a menu document id; menu item `id` becomes backend `moduleId` and
should be a stable readable business id such as `attendance-approval`.

## Workflow

1. Read `references/menu-contract.md` before writing or reviewing menu JSON.
2. Read `references/menu-patterns.md` before choosing parent/child layout, route, component, or permission keys.
3. If live Locode backend sync is available, call `menu_list`, build the `operations` batch from that context, then call `menu_validate`, `menu_stage`, and confirmed `menu_commit`.
4. If live backend sync is unavailable, generate menu document ids with the declarative id tool in one batch by passing `count`, then record the resulting key map.
5. Read `references/examples/attendance-menu.menu.json` for compact offline application-level JSON shape when needed.
6. Before finalizing, check `references/checklist.md`.
7. Validate according to the Environment Rule.

## Hard Rules

- Generate Locode menu definitions or backend operation batches only; do not generate frontend routes, Vue/React files, backend code, README files, or extra documentation unless the user explicitly asks.
- In live Locode backend mode, do not create `菜单.menu.json`; call `menu_list` and `menu_validate`, `menu_stage`, and confirmed `menu_commit`.
- In offline/file-only mode, unless the user explicitly rejects menu creation, create or replace one application-level menu document named `菜单.menu.json` at the workspace root. Do not create one `.menu.json` file per business capability.
- Offline root `菜单.menu.json` should contain the complete visible business menu tree for generated pages.
- Do not create menu files or menu entries for built-in employees/personnel/users, organizations/units, roles, or permissions; these are already integrated.
- Menu entries should point to list, dashboard, or todo pages. Form/detail pages opened by `Modal`/`Drawer` through `Model` should not get separate visible menus unless explicitly requested.
- When approval workflow is required, create a menu entry for the todo list page or approval business entry page; keep the approval handling page as a nested/hidden page unless the user asks for a direct menu.
- Do not create menu entries for workflow definition `.flow.json` files. Flow files are opened by the workflow editor, not by runtime business navigation.
- Live backend deliverable shape is `{ "operations": [...] }`, using create/update/delete/move/sort operations accepted by the menu tools.
- Offline deliverable shape is a document with `id`, `name`, `type: "permission-menu"`, `menus`, and optional `menuRoleGrants`.
- Offline menu document `id` must be a stable 12-character lowercase hex short UUID.
- Each item in `menus` must follow `PermissionMenuItem`: `id`, `parentId`, `name`, `order`, `status`, `route`, `component`, `permission`, `icon`, `visible`, `cache`, `external`, `externalUrl`, `openMode`, `remark`, optional `children`.
- `component` must match an existing page id from sync context page options. In live backend sync and generated JSON, use the target list/todo page document id.
- `permission` must be a stable colon-delimited key such as `attendance:approval:list`.
- `status` and `visible` must agree: visible menu uses `status: "enabled"` and `visible: true`; hidden menu uses `status: "hidden"` and `visible: false`.
- Offline `menuRoleGrants` defaults to an empty array. Add offline grants only when the user explicitly asks for role authorization. Live MCP menu operations do not mutate role grants.

## Reference Index

- `references/menu-contract.md`: PermissionMenuItem and menu grant contracts from the permission plugin.
- `references/menu-patterns.md`: default menu generation rules and page reference behavior.
- `references/checklist.md`: menu review checklist.
- `references/validation-rules.md`: manual and script validation rules.
- `references/examples/attendance-menu.menu.json`: compact menu example.
- `tools/generate_locode_id.tool.json`: Web Skill declarative tool for 12-character lowercase hex menu document ids.

## Validation

Treat the bundled validator as a quality gate for offline menu documents, not a replacement for
reading the references. In local cwd mode with real offline `.menu.json` files, run:

```bash
node <skill-dir>/scripts/validate-menu-json.mjs <output-root>
```

Report `Validation: script passed` only after the script exits successfully. In Web mode, report `Validation: manual Web check completed`.
