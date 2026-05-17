# Locode Flow Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or bundled scripts; do not call Agent/subagent only to run validation.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed` plus every issue found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.

## Machine-Checked Rules

- JSON must parse.
- Flow fragments must be an ActionChain array or an object with `body` as an ActionChain.
- Page methods must use `methods.<name>.body` arrays.
- Lifecycle hooks, watcher handlers, and datasource callbacks must be ActionChain arrays when present.
- Every action must be an object with a known `type`.
- Required fields for common action nodes must be present.
- Nested ActionChain fields must be arrays.
- Static `callGateway.gatewayFileId` values must be 8-character lowercase hex ids.
- `delay`, `debounce`, and `throttle` wait values must be numbers.

## Known Limits

The validator checks structure and common workflow conventions. It does not prove visual behavior, real Gateway availability, backend persistence, or business authorization.
