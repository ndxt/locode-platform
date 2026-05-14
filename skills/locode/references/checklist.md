# Locode Generation Checklist

Run this checklist before finalizing generated or repaired lowcode files.

## Required Structure

- Files exist only under `数据库`, `元数据`, `接口`, `页面`, and `菜单`.
- Every file is Markdown (`.md`).
- Each XML attribute value is quoted.
- Every `id` value is 8 characters.
- Cross-file attributes such as `db`, `table`, `result`, and `pageId` use 8-character ids.

## API Checks

- Every `<api>` has `method="get"`, `method="post"`, `method="put"`, or `method="delete"`.
- Metadata operations use only `query`, `get`, `insert`, `update`, or `delete`.
- Page scripts call APIs only with `get`, `post`, `put`, or `remove`.
- Delete actions call `remove("deleteApiId", params)`, not `delete(...)`.

## Page Checks

- Pages bind data with `datasource`, not standalone `source`.
- Buttons use `onClick`.
- Table row button methods declare `row` when they use current-row data.
- Every modal has `ref`.
- Modal scripts use `modalRef.open(params)` and `modalRef.close()`.
- Every module uses `pageId`, `ref`, and `params`.
- No page uses `moduleId`.
- Parent pages call child page methods through the module `ref`, for example `userFormModule.submit()`.

## Forbidden Old Patterns

- `USER_GET`, `USER_EDIT`, or any quoted all-caps underscore business reference.
- `moduleId`
- `fetch(`
- `delete(`
- standalone `source=`
- unquoted boolean attributes such as `required`

## Final Step

When Node execution is available, run the validator bundled with this skill:

```bash
node <skill-dir>/scripts/validate_lowcode.mjs <output-root>
```

When script execution is unavailable, apply this checklist and `validation-rules.md` manually. Do not depend on a Locode-specific host command in Web mode. Fix every reported or discovered error before finalizing.
