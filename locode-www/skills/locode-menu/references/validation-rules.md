# Locode Menu Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Live Locode backend mode validates by `menu_validate`, `menu_stage`, and confirmed `menu_commit` tool results and
  refreshed backend menu data. Do not run local validators for backend-synced menus.
- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or bundled scripts; do not call Agent/subagent only to run validation.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed` plus every issue found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.

## Structural Rules

- Live backend payloads are JSON objects with a non-empty `operations` array. Each operation uses `action: create|update|delete|move|sort` and only the fields accepted by that action.
- Offline menu documents are JSON objects with `id`, `name`, `type: "permission-menu"`, and `menus`.
- Menu document ids must match `/^(?:[0-9a-f]{12}|[0-9a-f]{8})$/`.
- `menus` must be a non-empty array.
- Each menu item must include `id`, `parentId`, `name`, `order`, `status`, `route`, `component`, `permission`, `icon`, `visible`, `cache`, `external`, `externalUrl`, `openMode`, and `remark`.
- `status` must be `enabled` or `hidden`.
- `openMode` must be `internal` or `new-tab`.
- `route` must begin with `/`.
- Internal visible leaf menus must have a non-empty `component`.
- `status: "enabled"` must use `visible: true`; `status: "hidden"` must use `visible: false`.
- Menu item ids must be unique and `parentId` must point to an existing parent id or `null`.
- Offline `menuRoleGrants.menuId` values must reference existing menu ids.
- Live MCP menu operations must not contain `menuRoleGrants`; authorization changes require a separate authorized workflow.

## Known Limits

The validator checks offline menu JSON structure and common reference mistakes. It does not prove runtime route registration, role authorization correctness, backend ModuleInfo persistence, or actual page rendering.
