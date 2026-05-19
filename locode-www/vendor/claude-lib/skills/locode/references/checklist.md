# Locode Generation Checklist

Run this checklist before finalizing generated or repaired lowcode files.

## Validation Mode

- Web/browser-only/IndexedDB workspaces, including virtual `/workspace` paths: do not run `bash`, `node`, or `scripts/validate_lowcode.mjs`.
- Do not call Agent/subagent only to run the validator.
- In Web mode, validate manually with this checklist and `validation-rules.md`, then report `Validation: manual Web check completed` and list every issue found, or state that no issues were found.
- cwd/local mode with a real filesystem output root: run `node <skill-dir>/scripts/validate_lowcode.mjs <output-root>` after this checklist. If it passes, report `Validation: script passed`.
- Do not ask for or depend on a Locode-specific host command, global slash command, or `/workspace` local script path.

## Required Structure

- Files exist only under `数据库和元数据`, `页面和接口`, and `菜单`.
- Database files use `数据库和元数据/<数据库实例>/db.<中文描述>.md`.
- Metadata files use `数据库和元数据/<数据库实例>/meta.<中文描述>.md`.
- API files use `页面和接口/<业务逻辑路径>/api.<中文描述>.md`.
- Page files use `页面和接口/<业务逻辑路径>/page.<中文描述>.md`.
- Menu files use `菜单/menu.<中文业务描述>.md`.
- File names put the type prefix first and contain a Chinese description between the prefix and `.md`.
- `页面和接口` is grouped by business logic, not by menu structure.
- The same business logic directory contains its list page, modal module pages, and related APIs.
- Shared page modules and shared APIs are under `页面和接口/通用/<能力>/`.
- Do not use old top-level directories `数据库`, `元数据`, `接口`, or `页面`.
- Do not generate plain `.md` definition files.
- Each XML attribute value is quoted.
- Every `id` value is 8 characters.
- Cross-file attributes such as `db`, `table`, `result`, and `pageId` use 8-character ids.

## Built-in Platform Checks

- Do not generate business metadata, APIs, or pages for platform people, organizations, roles, permissions, workflow approval, menu management, or page management.
- Do not recreate platform tables for users, organizations, roles, permissions, menus, pages, workflow tasks, or approvals.
- Business application menu mount files under `菜单/menu.<中文业务描述>.md` are allowed.

## API Checks

- Every `<api>` has `method="get"`, `method="post"`, `method="put"`, or `method="delete"`.
- Metadata operations use only `query`, `get`, `insert`, `update`, or `delete`.
- Page scripts call APIs only with `get`, `post`, `put`, or `remove`.
- Delete actions call `remove("deleteApiId", params)`, not `delete(...)`.

## Page Checks

- Pages bind data with `datasource`, not standalone `source`.
- Buttons use `onClick`.
- Table row button methods declare `row` when they use current-row data.
- Add, edit, and view actions open modals from the list page.
- Every modal has `ref`.
- Modal scripts use `modalRef.open(params)` and `modalRef.close()`.
- Modal content is implemented with reusable `<module pageId="..." ref="..." params="..." />`.
- Every module uses `pageId`, `ref`, and `params`.
- No page uses `moduleId`.
- Parent pages call child page methods through the module `ref`, for example `userFormModule.submit()`.

## Menu Checks

- Menus use nested `<menu>` nodes.
- Follow detailed menu requirements when provided.
- Without detailed requirements, use concise admin navigation: business domain parent, primary entry pages.
- Parent menus may omit `pageId`.
- Leaf menus must include `pageId`.
- Menus are navigation entries, not page/API grouping units.

## Forbidden Old Patterns

- `USER_GET`, `USER_EDIT`, or any quoted all-caps underscore business reference.
- old directories `数据库`, `元数据`, `接口`, `页面`
- plain `.md` definition files or old suffix names such as `attendance.menu.md`, `attendance.db.md`, `attendance.meta.md`, `attendance.page.md`, and `attendance.api.md`
- `moduleId`
- `fetch(`
- `delete(`
- standalone `source=`
- unquoted boolean attributes such as `required`

## Final Step

For cwd/local mode only, when Node can access the real output directory, run the validator bundled with this skill:

```bash
node <skill-dir>/scripts/validate_lowcode.mjs <output-root>
```

For Web/browser-only mode, do not run the script. Apply this checklist and `validation-rules.md` manually. Fix every reported or discovered error before finalizing.
