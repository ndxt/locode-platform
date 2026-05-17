# Locode Flow Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or bundled scripts; do not call Agent/subagent only to run validation.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed` plus every issue found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.

## Machine-Checked Rules

- JSON must parse.
- Files ending in `.flow.json` or documents with `type: "workflow-flow"` are validated as standalone workflow documents.
- Other workflow fragments are validated as ActionChain arrays or PageSchema embedded ActionChains.
- Flow fragments must be an ActionChain array or an object with `body` as an ActionChain.
- Page methods must use `methods.<name>.body` arrays.
- Lifecycle hooks, watcher handlers, and datasource callbacks must be ActionChain arrays when present.
- Every action must be an object with a known `type`.
- Required fields for common action nodes must be present.
- Nested ActionChain fields must be arrays.
- Static `callGateway.gatewayFileId` values must be 8-character lowercase hex ids.
- `delay`, `debounce`, and `throttle` wait values must be numbers.
- `.flow` documents must include `id`, `name`, `type: "workflow-flow"`, `attrs`, `nodes`, and `edges`.
- Generated `.flow` ids must be 8-character lowercase hex ids.
- `.flow` node types must be one of `start`, `commonly`, `auto`, `child`, `synchro`, `end`, `branch`, `parallel`, `instance`, `converge`, or `youli`.
- `.flow` start nodes must appear exactly once; end nodes must appear at least once.
- `.flow` edges must reference existing `startNodeId` and `endNodeId`.
- `.flow` `commonly` nodes must include `optCode`, `optRunType`, and `roleType`; `roleType: "EN"` requires `powerExp`, and other non-`NO` role types require `roleCode`.
- `.flow` `auto`, `child`, `synchro`, `instance`, and `converge` nodes are checked against the workflow plugin's required property rules.

## Known Limits

The validator checks structure and common workflow conventions. It does not prove visual behavior, real Gateway availability, backend persistence, or business authorization.
