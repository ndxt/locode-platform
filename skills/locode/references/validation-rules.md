# Locode Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or `scripts/validate_lowcode.mjs`; do not call Agent/subagent only to run validation.
- In Web mode, inspect available generated files directly and apply these rules manually. Report `Validation: manual Web check completed` plus all issues found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.
- Do not require a Locode-specific host command or global slash command.

## Inputs

The validator checks generated Markdown definition files under a Locode output root. It expects only these top-level directories:

- `数据库`
- `元数据`
- `接口`
- `页面`
- `菜单`

All generated files must be `.md` files directly inside one of those directories.

## Machine-Checked Rules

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
- Menu files must use root `<menu>` and include `pageId`.

## Forbidden Patterns

- Quoted all-caps underscore business references such as `"USER_GET"` or `"USER_EDIT"`.
- `moduleId`
- `fetch(`
- `delete(`
- Standalone `source=`
- Unquoted boolean attributes such as `required`

## Known Limits

The bundled validator catches structural and consistency mistakes. It does not prove SQL correctness, business completeness, or visual layout quality. Use `core-spec.md`, `page-dsl.md`, and `examples.md` for those decisions.
