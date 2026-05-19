# Locode Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or `scripts/validate_lowcode.mjs`; do not call Agent/subagent only to run validation.
- In Web mode, inspect available generated files directly and apply these rules manually. Report `Validation: manual Web check completed` plus all issues found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.
- Do not require a Locode-specific host command or global slash command.

## Inputs

The validator checks generated Markdown definition files under a Locode output root. It expects only these top-level directories:

- `数据库和元数据`
- `页面和接口`
- `菜单`

Expected file locations:

- `数据库和元数据/<数据库实例>/db.<中文描述>.md`
- `数据库和元数据/<数据库实例>/meta.<中文描述>.md`
- `页面和接口/<业务逻辑路径>/api.<中文描述>.md`
- `页面和接口/<业务逻辑路径>/page.<中文描述>.md`
- `菜单/menu.<中文业务描述>.md`

The old top-level directories `数据库`, `元数据`, `接口`, and `页面` are invalid.

## Machine-Checked Rules

- Files must use `db.<中文描述>.md`, `meta.<中文描述>.md`, `api.<中文描述>.md`, `page.<中文描述>.md`, or `menu.<中文业务描述>.md` according to their directory.
- The file name description between the prefix and `.md` must contain Chinese text.
- XML attributes must have quoted values.
- Root definition tags `<db>`, `<table>`, `<api>`, `<page>`, and `<menu>` must include `id`.
- `id` values must be 8 characters.
- Cross-file reference attributes `db`, `table`, `result`, and `pageId` must be 8-character ids.
- Database files must use root `<db>`.
- Metadata files must use root `<table>` and include `db`.
- API files must use root `<api>` and include `method="get|post|put|delete"`.
- `meta@type` must be `query`, `get`, `insert`, `update`, or `delete`.
- Page files must use root `<page>`.
- Page `<module>` tags must include `pageId`, `ref`, and `params`.
- Page `<module>` tags must not use `moduleId`.
- Page `<modal>` tags must include `ref`.
- Page `<button>` tags must include `onClick`.
- Menu files must use root `<menu>`.
- Every nested `<menu>` node must include `id`.
- Leaf menu nodes must include `pageId`.
- Parent menu nodes may omit `pageId`; if present, `pageId` must be an 8-character page id.

## Manual-Only Checks

- Do not generate business metadata, APIs, or pages for platform people, organizations, roles, permissions, workflow approval, menu management, or page management.
- Do not recreate platform tables for users, organizations, roles, permissions, menus, pages, workflow tasks, or approvals.
- Add, edit, and view workflows should open list-page modals and render content through reusable page modules.
- `页面和接口` should be grouped by business logic, not by menu structure.
- A business logic directory should contain its list page, modal module pages, and related APIs.
- Shared page modules and shared APIs should live under `页面和接口/通用/<能力>/`.
- Follow detailed menu requirements when provided; otherwise use concise admin navigation.

## Forbidden Patterns

- Quoted all-caps underscore business references such as `"USER_GET"` or `"USER_EDIT"`.
- old directories `数据库`, `元数据`, `接口`, `页面`
- plain `.md` definition files or old suffix names such as `attendance.menu.md`, `attendance.db.md`, `attendance.meta.md`, `attendance.page.md`, and `attendance.api.md`
- `moduleId`
- `fetch(`
- `delete(`
- Standalone `source=`
- Unquoted boolean attributes such as `required`

## Known Limits

The bundled validator catches structural and consistency mistakes. It does not prove SQL correctness, business completeness, platform built-in scope compliance, or visual layout quality. Use `core-spec.md`, `page-dsl.md`, and `examples.md` for those decisions.
