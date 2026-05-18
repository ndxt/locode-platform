---
name: locode
description: Creates, reviews, and validates Locode JSON definition workspaces when Codex needs overall file relationships, business-folder organization, metadata/menu defaults, page-to-api references, page workflow coordination, or coordination between Locode db, menu, page, flow, and api-gateway files.
---

# Locode

Use this skill as the light entry point for Locode JSON definition work. Keep the context small: read the minimum DSL reference, one task-matched example, then load deeper references only when the task needs them.

## Fast Path

For ordinary generation:

1. Read `references/minimal-dsl.md`.
2. Read exactly one relevant example:
   - List page: `references/examples/list-page.json`
   - Form page: `references/examples/form-page.json`
   - Detail or drawer detail page: `references/examples/detail-drawer.json`
   - Modal/Drawer nested module wiring: `references/examples/modal-module.json`
   - Metadata-backed Gateway CRUD APIs: `references/examples/api-crud.md`
   - Menu JSON: `references/examples/menu.json`
3. Generate every required DB/menu/page/API/flow document id and DB table node id with `skill_locode_generate_locode_id` in one batch by passing `count`; map returned ids to task-local keys in order.
4. Use the specialized skills only for the artifact details actually being written: `locode-db`, `locode-menu`, `locode-page`, `locode-flow`, and `locode-api`.
5. At final review only, read `references/checklist.md` and `references/validation-rules.md`, then validate according to the environment.

## Deep Reference Router

- Multi-file business set, built-in capability boundary, ownership, or cross-file references: read `references/file-relationships.md`.
- Folder names, file names, ids, method names, or API paths: read `references/naming.md`.
- Approval workflow: read `references/file-relationships.md`, then use `locode-flow` for workflow/page action details.
- Full DB/menu/page/API/flow relationship sample: read only the needed files under `references/examples/attendance-approval/`.
- Validation: read `references/checklist.md` and `references/validation-rules.md` only after generation or when reviewing existing output.

## Hard Constraints

- Generate Locode JSON definition files only unless the user explicitly asks for code or documentation.
- Use the declarative id tool for document ids and DB table node ids; never invent these ids in model text.
- Create DB metadata for non-built-in business storage and menu JSON for visible business entries unless the user explicitly rejects them.
- Do not generate files for built-in users, organizations, roles, permissions, or approval runtime capabilities unless the user explicitly asks for a custom extension.
- Group files by business capability, not by technical layer.
- Keep page-to-API, page-to-page, API-to-DB, menu-to-page, and flow-to-page references inside the same generated business set.
- Ordinary CRUD does not need workflow files. Add workflow files only when the user explicitly needs approval.
- Pages call APIs through `callGateway`; nested page modules are embedded with `Model.props.fileId`.

## Validation

Before validating, decide whether the output root is a real local filesystem path.

- In Web/browser-only/IndexedDB workspaces, or when the output path is the virtual `/workspace`, do not run `bash`, `node`, or bundled validator scripts against that path.
- In Web mode, validate inline with `references/checklist.md` and `references/validation-rules.md`, then report `Validation: manual Web check completed`.
- In cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate-locode-json.mjs <output-root>`. Report `Validation: script passed` only after success.
