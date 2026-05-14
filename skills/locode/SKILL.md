---
name: locode
description: Use this skill when creating, reviewing, repairing, or completing 乐扣低代码 definition files for databases, metadata, APIs, pages, menus, page modules, modal workflows, and page-to-page parameter passing. Provides Locode file format rules, page DSL contracts, examples, and a validation workflow.
---

# Locode

Use this skill to generate or review 乐扣低代码 application definition files. Keep the main context lean: read only the references needed for the current task, then validate the generated output.

## Workflow

1. Read `references/index.md` first to choose the smallest relevant reference set.
2. For database, metadata, API, or menu work, read `references/core-spec.md`.
3. For pages, forms, tables, buttons, modals, modules, page methods, or parameter passing, read `references/page-dsl.md`.
4. For concrete file examples, read `references/examples.md`.
5. Before finalizing, check `references/checklist.md`.
6. Validate the generated files with the bundled skill validator when Node execution is available:

```bash
node <skill-dir>/scripts/validate_lowcode.mjs <output-root>
```

If script execution is unavailable, especially in browser-only Web mode, do not require a host command or global slash command. Manually validate with `references/checklist.md` and `references/validation-rules.md`.

## Hard Rules

- Generate only Markdown definition files under these directories: `数据库`, `元数据`, `接口`, `页面`, `菜单`.
- Do not generate runtime code, frontend code, backend code, README files, or extra documentation unless the user explicitly asks for them.
- Every cross-file reference must use an 8-character `id`; never use file names, `name`, `label`, or business codes as references.
- XML attributes must always have quoted values, for example `required="true"` rather than `required`.
- API files must declare `method="get|post|put|delete"`.
- Page scripts may call APIs only through `get(apiId, params)`, `post(apiId, body)`, `put(apiId, body)`, and `remove(apiId, params)`.
- Use `remove(...)` for DELETE APIs; never write `delete(...)` in page scripts.
- Page-to-page composition must use `<module pageId="..." ref="..." params="..." />`.
- Modals must use `ref`, and scripts open/close them with `modalRef.open(params)` and `modalRef.close()`.
- Table row buttons bind with `onClick`; the method receives the current row as `row`.

## Validation Focus

Treat the bundled validator as a quality gate, not a replacement for reading the references. The validator catches common structural mistakes, while the references define the intended design and examples. Locode validation must remain skill-local: do not add Locode-specific commands, exports, or runtime code to the host application.
