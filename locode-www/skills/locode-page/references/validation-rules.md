# Locode Page Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or bundled scripts; do not call Agent/subagent only to run validation.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed` plus every issue found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.

## Machine-Checked Rules

- Page JSON must parse.
- Page must be an object.
- Page must not use `type: "api-gateway"`.
- Page must include string `id` and `name`.
- Page `id` must be unique in the checked output root, and static `Model.props.fileId` / `callGateway.gatewayFileId` references must be 8-character lowercase hex ids.
- In a real workspace, the page top-level `id` should match that file's actual `fileId`; report mismatches instead of silently rewriting them.
- Page must include `body`.
- `methods.*.body` must be an array.
- `dialogs`, when present, must be an array.
- Every component node must include `id`, including nested nodes in `Table.columns[].render` and `Table.columns[].editRender`.
- `callGateway` actions must include a string `gatewayFileId`.
- `Model` components must include string `props.fileId`.
- List pages should have `query`, a table data state, and dialogs for nested form/detail pages.
- Form pages should have `handleSubmit`.
- Detail pages should have `params.id` and a detail loading method.
- Page input defaults should live in `params`; type metadata such as `{ "kind": "string" }` should live in `paramsSchema`.
- Detail `Descriptions` should bind `props.dataSource` once and use `Descriptions.Item.props.name` for simple fields.
- `Table.props.pagination.showTotal` must not be boolean. Omit it, or define it as `{ "type": "JSFunction", "params": ["total"], "body": "return '共 ' + total + ' 条';" }`.

## Known Limits

The validator checks page structure and common workflow conventions. It does not prove visual layout quality, component contract completeness, or API availability.
