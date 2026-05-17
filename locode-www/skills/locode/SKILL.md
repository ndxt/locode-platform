---
name: locode
description: Creates, reviews, and validates Locode JSON definition workspaces when Codex needs overall file relationships, business-folder organization, metadata/menu defaults, page-to-api references, page workflow coordination, or coordination between Locode db, menu, page, flow, and api-gateway files.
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

## ID Generation

After this skill loads, use the declarative tool `skill_locode_generate_locode_id` with `count` set to the number of required DB/menu/page/API/flow document ids and DB table node ids. The tool returns an id array; map the ids to task-local keys in order. Do not generate Locode document ids with Node scripts or model-invented values.

## Workflow

1. Read `references/file-relationships.md` before creating or reviewing more than one Locode JSON file.
2. Read `references/naming.md` before choosing folders, file names, or document ids.
   Generate DB/menu/page/API/flow and table ids with the declarative id tool in one batch by passing `count`, then record the resulting key map.
3. Unless the user explicitly rejects metadata, use the `locode-db` skill for business storage metadata.
4. Unless the user explicitly rejects menus, use the `locode-menu` skill for visible business entry menus.
5. For page body, dialogs, Model nesting, state, or component events, use the `locode-page` skill.
6. For page methods, lifecycle hooks, watchers, datasource callbacks, or ActionChain workflows, use the `locode-flow` skill.
7. For Gateway API nodes, edges, request params, or response shape, use the `locode-api` skill.
8. For a compact working example, read `references/examples/attendance-approval/`.
9. Before finalizing, check `references/checklist.md`.
10. Validate according to the Environment Rule.

## Hard Rules

- Generate Locode JSON definition files only; do not generate frontend code, backend code, runtime code, README files, or extra documentation unless the user explicitly asks for them.
- Unless the user explicitly rejects metadata creation, create DB metadata for non-built-in business entities that need storage or single-table CRUD.
- Unless the user explicitly rejects menu creation, create menu JSON for visible business entry pages.
- Do not create metadata, pages, or APIs for system users, organizations, roles, or permissions; these capabilities are already integrated and can be used directly.
- Do not create menu entries for built-in users, organizations, roles, or permissions unless the user explicitly asks to customize the built-in permission center.
- Do not create built-in approval/workflow runtime metadata or built-in approval APIs unless the user explicitly asks for a custom business approval extension; approval capabilities are already integrated by the system.
- Create workflow-related business files only when the user explicitly needs approval. Ordinary CRUD, list, form, and detail workflows do not require workflow files.
- When an approval workflow is required, the generated business set must include a todo list page, an approval handling page, and a standalone `<业务>流程.flow.json` document.
- When an approval workflow is required, create a menu entry for the todo/list entry page; keep the approval handling page nested or hidden unless direct navigation is requested.
- In approval `.flow` documents, the interaction node must reference the approval handling page through `commonly.properties.optCode`.
- Group files by business logic, not by menu structure or technical layer. A business folder should contain the list page, modal module pages, detail pages, and related API files for that business capability.
- Prefer this business grouping pattern: `考勤/考勤元数据.db.json`, `考勤/考勤菜单.menu.json`, `考勤/考勤列表.page.json`, `考勤/考勤表单.page.json`, `考勤/考勤详情.page.json`, `考勤/考勤查询.api.json`, `考勤/考勤保存.api.json`, `考勤/考勤删除.api.json`.
- For approval, extend the same folder with `考勤待办.page.json`, `考勤审批处理.page.json`, and `考勤流程.flow.json`.
- Menu entries target visible list, todo, or dashboard pages; form/detail pages opened through Modal/Drawer should not get separate visible menus unless explicitly requested.
- A list page opens add/edit workflows through a `Modal` and opens detail through a `Drawer` or read-only `Modal`.
- Modal/Drawer content must be a nested `Model` component whose `props.fileId` points to the form or detail page id.
- Form pages own their submit logic and call the save API through `callGateway`.
- Detail pages own their load logic and call the detail API through `callGateway`.
- Page actions may call APIs only through `callGateway`; keep direct fetch-style actions out of Locode JSON output unless a user explicitly asks for lower-level fetch.
- `callGateway.gatewayFileId` must point to an API document id in the same generated business set.
- `Model.props.fileId` must point to a page document id in the same generated business set.
- Page/API/flow document ids must be stable 8-character lowercase hex short UUIDs such as `82e4a1c9`; do not use semantic slugs as JSON ids.
- DB/menu document ids and DB table node ids use the same stable 8-character lowercase hex rule. Menu item ids are graph/domain-local ids and do not use this document-id rule.
- Business meaning belongs in the folder name, file name, and `name`, while references use the 8-character document id.
- The 8-character id rule does not apply to component ids, method names, Gateway node ids, workflow graph node ids, menu item ids, or edge ids.
- Use the declarative id tool instead of inventing document ids in model text.
- For page component selection, use the `locode-page` component index first; after choosing components, read only the matching component contract files.
- For page workflow/action selection, use the `locode-flow` Action node index first; after choosing actions, read only the matching action contract files.
- For approval `.flow` topology, use the `locode-flow` workflow node index and read only the selected workflow node group contracts.
- For API node selection, use the `locode-api` Gateway node index first; after choosing nodes, read only the matching node contract files.
- For single-table Gateway APIs, create or reuse `locode-db` metadata first, then use `query`/`update` metadata nodes.

## Reference Index

- `references/file-relationships.md`: cross-file ownership, page-to-page, and page-to-api rules.
- `references/naming.md`: business-folder, file-name, id, and method-name conventions.
- `references/checklist.md`: final review checklist.
- `references/validation-rules.md`: manual and script validation rules.
- `references/examples/attendance-approval/`: compact DB/menu/page/API/flow relationship example.
- `tools/generate_locode_id.tool.json`: Web Skill declarative tool for 8-character lowercase hex Locode ids.

## Validation

Treat the bundled validator as a quality gate, not a replacement for reading the references. In local cwd mode, run:

```bash
node <skill-dir>/scripts/validate-locode-json.mjs <output-root>
```

Report `Validation: script passed` only after the script exits successfully. In Web mode, report `Validation: manual Web check completed`.
