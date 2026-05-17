---
name: locode
description: Use this skill when creating, reviewing, repairing, or completing 乐扣低代码 definition files for databases, metadata, APIs, pages, menus, page modules, modal workflows, and page-to-page parameter passing. Provides Locode file format rules, page DSL contracts, examples, and a validation workflow.
---

# Locode

Use this skill to generate or review 乐扣低代码 application definition files. Keep the main context lean: read only the references needed for the current task, then validate the generated output.

## Environment Rule

Before validating, decide whether the output root is a real local filesystem path.

- In Web/browser-only/IndexedDB workspaces, or when the output path is the virtual `/workspace`, never run `bash`, `node`, or the bundled validator against that path.
- Do not call Agent/subagent only to run the validator.
- In Web mode, validate inline: read `references/checklist.md` and `references/validation-rules.md`, inspect the generated files available in the workspace/context, and report `Validation: manual Web check completed` with every issue found, or state that no issues were found.
- Only in cwd/local mode where Node can access the real filesystem output root, run `node <skill-dir>/scripts/validate_lowcode.mjs <output-root>`. If it passes, report `Validation: script passed`.
- If unsure whether Node can access the output root, treat it as Web mode and do the manual check.
- Do not require a Locode-specific host command or global slash command in any mode.

## Workflow

1. Read `references/index.md` first to choose the smallest relevant reference set.
2. For database, metadata, API, or menu work, read `references/core-spec.md`.
3. For pages, forms, tables, buttons, modals, modules, page methods, or parameter passing, read `references/page-dsl.md`.
4. For concrete file examples, read `references/examples.md`.
5. Before finalizing, check `references/checklist.md`.
6. Validate according to the Environment Rule. Run the bundled validator only for cwd/local output roots that Node can read:

```bash
node <skill-dir>/scripts/validate_lowcode.mjs <output-root>
```

## Parallel Agent Workflow

For full application generation with multiple independent business modules, keep the main agent responsible for coordination:

1. Plan the complete file list, directory ownership, and all cross-file 8-character ids before delegating.
2. Launch independent Agent calls in the same assistant response when page/API/database/menu work can be split without overlapping files.
3. Tell each sub-agent exactly which files or directories it owns, which ids it must use, and which files it must not modify.
4. After sub-agents finish, the main agent must read the generated files, reconcile cross-file references, and run the validation workflow.

Do not delegate overlapping writes to multiple sub-agents. If two definitions share ids or page/API references, assign one agent to own the shared contract or keep that part in the main agent.

## Hard Rules

- Generate only Markdown definition files under these output roots and file name patterns:
  - `数据库和元数据/<数据库实例>/db.<中文描述>.md`
  - `数据库和元数据/<数据库实例>/meta.<中文描述>.md`
  - `页面和接口/<业务逻辑路径>/api.<中文描述>.md`
  - `页面和接口/<业务逻辑路径>/page.<中文描述>.md`
  - `菜单/menu.<中文业务描述>.md`
- Do not use the old top-level directories `数据库`, `元数据`, `接口`, or `页面`, and do not generate plain `.md` definition files.
- File names must put the type prefix first, then a Chinese business description, then `.md`; for example `api.考勤记录列表.md`, not `attendance-record-list.api.md`.
- The platform already includes people, organizations, roles, permissions, workflow approval, menu management, page management, their tables, and their admin pages. Do not generate business metadata, APIs, or pages for those built-in capabilities.
- It is still valid to generate business application menu mount files under `菜单/menu.<中文业务描述>.md`.
- Do not generate runtime code, frontend code, backend code, README files, or extra documentation unless the user explicitly asks for them.
- Every cross-file reference must use an 8-character `id`; never use file names, `name`, `label`, or business codes as references.
- XML attributes must always have quoted values, for example `required="true"` rather than `required`.
- API files must declare `method="get|post|put|delete"`.
- Page scripts may call APIs only through `get(apiId, params)`, `post(apiId, body)`, `put(apiId, body)`, and `remove(apiId, params)`.
- Use `remove(...)` for DELETE APIs; never write `delete(...)` in page scripts.
- Page-to-page composition must use `<module pageId="..." ref="..." params="..." />`.
- Modals must use `ref`, and scripts open/close them with `modalRef.open(params)` and `modalRef.close()`.
- List pages open add, edit, and view workflows through modals. Modal content must be implemented by reusable page modules.
- Group `页面和接口` by business logic. Put the list page, modal module pages, and related APIs for the same business logic in the same directory.
- Put shared page modules and shared APIs under `页面和接口/通用/<能力>/`.
- Use `CreateDirectory` when an empty business directory is needed. Do not create temporary placeholder files only to make directories appear.
- Menus are navigation entries, not page/API grouping units. Menus use nested `<menu>` nodes; parent menus may omit `pageId`, and leaf menus must include an entry page `id`.
- Table row buttons bind with `onClick`; the method receives the current row as `row`.

## Validation Focus

Treat the bundled validator as a quality gate, not a replacement for reading the references. The validator catches common structural mistakes, while the references define intended design, platform built-in boundaries, page reuse patterns, and examples. Locode validation must remain skill-local: do not add Locode-specific commands, exports, or runtime code to the host application.
