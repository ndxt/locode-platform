# Locode Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or bundled scripts; do not call Agent/subagent only to run validation.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed` plus every issue found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.

## Structural Rules

- Page documents must be JSON objects with `id`, `name`, and `body`.
- API documents must be JSON objects with `id`, `name`, `type: "api-gateway"`, `nodes`, and `edges`.
- DB metadata documents should be JSON objects with `id`, `name`, `nodes`, `edges`, and `groups`.
- Menu documents should be JSON objects with `id`, `name`, `type: "permission-menu"`, and `menus`.
- Page/API/DB/menu document ids and static `Model.props.fileId` / `callGateway.gatewayFileId` references must be unique 8-character lowercase hex ids.
- API nodes must include one `start` node and one `end` node.
- API edges must reference existing node ids.
- `start.config.httpMethod` must be a valid HTTP method.
- `start.config.path` must start with `/`.
- Page `callGateway` actions must include `gatewayFileId`.
- Page `Model` components must include `props.fileId`.
- DB table nodes must include `type: "table"`, `data.tableName`, and `data.columns`.
- Menu items must include route, component, permission, status, visible, and open mode fields.

## Cross-File Rules

- Do not generate metadata, pages, or APIs for built-in users, organizations, roles, permissions, approval metadata, or approval APIs.
- Do not generate menu entries for built-in users, organizations, roles, or permissions.
- Create DB metadata and menu JSON by default unless the user explicitly rejects them.
- Workflow-related business files should appear only for explicit approval requirements.
- If approval workflow files are generated, the same business output should include a todo list page and an approval handling page.
- Each `callGateway.gatewayFileId` should resolve to an API document id in the same generated output root.
- Each `Model.props.fileId` should resolve to a page document id in the same generated output root.
- Each visible menu leaf `component` should resolve to a generated page id or to the page filePath convention used by the workspace.
- A business list page should reference its form/detail pages through dialogs, not inline duplicate form/detail structures.
- A form page should reference save and detail APIs from its own methods.

## Known Limits

The validator checks common structural and reference mistakes. It does not prove visual quality, business completeness, real backend persistence, or SQL correctness.
