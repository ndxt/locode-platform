---
name: locode
description: Creates, reviews, and validates Locode JSON definition workspaces when Codex needs overall file relationships, business-folder organization, page-to-api references, page workflow coordination, or coordination between Locode page, flow, and api-gateway files.
---

# Locode

Use this skill as the overall Locode JSON definition guide. Keep the main context lean: read only the references needed for the current task, then validate the generated output.

## Environment Rule

Before validating, decide whether the output root is a real local filesystem path.

- In Web/browser-only/IndexedDB workspaces, or when the output path is the virtual `/workspace`, never run `bash`, `node`, or bundled validator scripts against that path.
- Do not call Agent/subagent only to run validation.
- In Web mode, validate inline: read `references/checklist.md` and `references/validation-rules.md`, inspect the generated files available in the workspace/context, and report `Validation: manual Web check completed` with every issue found, or state that no issues were found.
- Only in cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate-locode-json.mjs <output-root>`. If it passes, report `Validation: script passed`.
- If unsure whether Node can access the output root, treat it as Web mode and do the manual check.

## Workflow

1. Read `references/file-relationships.md` before creating or reviewing more than one Locode JSON file.
2. Read `references/naming.md` before choosing folders, file names, page ids, or api ids.
   In local cwd mode, generate page/API document ids with `node scripts/generate-locode-id.mjs --map list,form,detail,query,get,save,delete`.
3. For page body, dialogs, Model nesting, state, or component events, use the `locode-page` skill.
4. For page methods, lifecycle hooks, watchers, datasource callbacks, or ActionChain workflows, use the `locode-flow` skill.
5. For Gateway API nodes, edges, request params, or response shape, use the `locode-api` skill.
6. For a compact working example, read `references/examples/attendance-approval/`.
7. Before finalizing, check `references/checklist.md`.
8. Validate according to the Environment Rule.

## Hard Rules

- Generate Locode JSON definition files only; do not generate frontend code, backend code, runtime code, README files, or extra documentation unless the user explicitly asks for them.
- Do not create metadata, pages, or APIs for system users, organizations, roles, or permissions; these capabilities are already integrated and can be used directly.
- Do not create approval/workflow metadata or approval APIs unless the user explicitly asks for a custom business approval extension; approval capabilities are already integrated by the system.
- Create workflow-related business files only when the user explicitly needs approval. Ordinary CRUD, list, form, and detail workflows do not require workflow files.
- When an approval workflow is required, the generated business set must include a todo list page and an approval handling page.
- Group files by business logic, not by menu structure or technical layer. A business folder should contain the list page, modal module pages, detail pages, and related API files for that business capability.
- Prefer this business grouping pattern: `用户/用户列表.page.json`, `用户/用户表单.page.json`, `用户/用户详情.page.json`, `用户/用户查询.api.json`, `用户/用户保存.api.json`, `用户/用户删除.api.json`.
- A list page opens add/edit workflows through a `Modal` and opens detail through a `Drawer` or read-only `Modal`.
- Modal/Drawer content must be a nested `Model` component whose `props.fileId` points to the form or detail page id.
- Form pages own their submit logic and call the save API through `callGateway`.
- Detail pages own their load logic and call the detail API through `callGateway`.
- Page actions may call APIs only through `callGateway`; keep direct fetch-style actions out of Locode JSON output unless a user explicitly asks for lower-level fetch.
- `callGateway.gatewayFileId` must point to an API document id in the same generated business set.
- `Model.props.fileId` must point to a page document id in the same generated business set.
- Page/API document ids must be stable 8-character lowercase hex short UUIDs such as `82e4a1c9`; do not use semantic slugs as JSON ids.
- Business meaning belongs in the folder name, file name, and `name`, while references use the 8-character document id.
- The 8-character document id rule does not apply to component ids, method names, Gateway node ids, or edge ids.
- In local cwd mode, use `scripts/generate-locode-id.mjs` instead of inventing document ids in model text.
- For page component selection, use the `locode-page` component index first; after choosing components, read only the matching component contract files.
- For workflow/action selection, use the `locode-flow` Action node index first; after choosing actions, read only the matching action contract files.
- For API node selection, use the `locode-api` Gateway node index first; after choosing nodes, read only the matching node contract files.

## Reference Index

- `references/file-relationships.md`: cross-file ownership, page-to-page, and page-to-api rules.
- `references/naming.md`: business-folder, file-name, id, and method-name conventions.
- `references/checklist.md`: final review checklist.
- `references/validation-rules.md`: manual and script validation rules.
- `references/examples/attendance-approval/`: compact page/API relationship example.
- `scripts/generate-locode-id.mjs`: local helper for generating keyed maps or checking 8-character page/API document ids.

## Validation

Treat the bundled validator as a quality gate, not a replacement for reading the references. In local cwd mode, run:

```bash
node <skill-dir>/scripts/validate-locode-json.mjs <output-root>
```

Report `Validation: script passed` only after the script exits successfully. In Web mode, report `Validation: manual Web check completed`.
