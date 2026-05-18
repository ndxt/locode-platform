---
name: locode-menu
description: Creates, reviews, and validates Locode menu JSON definitions when Codex needs permission menu entries, route/component/permission naming, visible business menu trees, or menu role grants for generated Locode pages.
---

# Locode Menu

Use this skill for Locode menu JSON. Keep cross-file coordination in `locode`, page JSON in `locode-page`, API JSON in `locode-api`, and metadata JSON in `locode-db`.

## Environment Rule

Before validating, decide whether the output root is a real local filesystem path.

- In Web/browser-only/IndexedDB workspaces, or when the output path is the virtual `/workspace`, never run `bash`, `node`, or bundled validator scripts against that path.
- Do not call Agent/subagent only to run validation.
- In Web mode, validate inline: read `references/checklist.md` and `references/validation-rules.md`, inspect the generated files available in the workspace/context, and report `Validation: manual Web check completed` with every issue found, or state that no issues were found.
- Only in cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate-menu-json.mjs <output-root>`. If it passes, report `Validation: script passed`.
- If unsure whether Node can access the output root, treat it as Web mode and do the manual check.

## ID Generation

After this skill loads, use the declarative tool `skill_locode-menu_generate_locode_id` with `count` set to the number of required menu document ids. The tool returns an id array; map the ids to task-local keys in order. Do not generate menu document ids with Node scripts or model-invented values.

## Workflow

1. Read `references/menu-contract.md` before writing or reviewing menu JSON.
2. Read `references/menu-patterns.md` before choosing parent/child layout, route, component, or permission keys.
3. Generate menu document ids with the declarative id tool in one batch by passing `count`, then record the resulting key map.
4. Read `references/examples/attendance-menu.menu.json` for compact JSON shape when needed.
5. Before finalizing, check `references/checklist.md`.
6. Validate according to the Environment Rule.

## Hard Rules

- Generate Locode menu JSON definitions only; do not generate frontend routes, Vue/React files, backend code, README files, or extra documentation unless the user explicitly asks.
- Write each menu JSON file inside the business capability folder that owns the visible entry page. Do not write generated menus under a root `menu/` folder unless the user explicitly requested a technical-layer layout.
- Unless the user explicitly rejects menu creation, create menu JSON for visible business entry pages.
- Do not create menu entries for built-in users, organizations, roles, or permissions; these are already integrated.
- Menu entries should point to list, dashboard, or todo pages. Form/detail pages opened by `Modal`/`Drawer` through `Model` should not get separate visible menus unless explicitly requested.
- When approval workflow is required, create a menu entry for the todo list page; keep the approval handling page as a nested/hidden page unless the user asks for a direct menu.
- Preferred deliverable shape is a document with `id`, `name`, `type: "permission-menu"`, `menus`, and optional `menuRoleGrants`.
- Menu document `id` must be a stable 8-character lowercase hex short UUID.
- Each item in `menus` must follow `PermissionMenuItem`: `id`, `parentId`, `name`, `order`, `status`, `route`, `component`, `permission`, `icon`, `visible`, `cache`, `external`, `externalUrl`, `openMode`, `remark`, optional `children`.
- `component` must match the page file option value. In generated JSON, prefer the target list/todo page document id when no existing filePath convention is provided.
- `permission` must be a stable colon-delimited key such as `attendance:approval:list`.
- `status` and `visible` must agree: visible menu uses `status: "enabled"` and `visible: true`; hidden menu uses `status: "hidden"` and `visible: false`.

## Reference Index

- `references/menu-contract.md`: PermissionMenuItem and menu grant contracts from the permission plugin.
- `references/menu-patterns.md`: default menu generation rules and page reference behavior.
- `references/checklist.md`: menu review checklist.
- `references/validation-rules.md`: manual and script validation rules.
- `references/examples/attendance-menu.menu.json`: compact menu example.
- `tools/generate_locode_id.tool.json`: Web Skill declarative tool for 8-character lowercase hex menu document ids.

## Validation

Treat the bundled validator as a quality gate, not a replacement for reading the references. In local cwd mode, run:

```bash
node <skill-dir>/scripts/validate-menu-json.mjs <output-root>
```

Report `Validation: script passed` only after the script exits successfully. In Web mode, report `Validation: manual Web check completed`.
