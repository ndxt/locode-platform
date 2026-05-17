# Locode DB Validation Rules

Use these rules to interpret bundled validator output or to manually validate files when script execution is unavailable.

## Execution Modes

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, do not run `bash`, `node`, or bundled scripts; do not call Agent/subagent only to run validation.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed` plus every issue found, or explicitly say no issues were found.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.

## Structural Rules

- DB documents are JSON objects, usually stored as `.db.json` in generated output.
- DB document ids must match `/^[0-9a-f]{8}$/`.
- `nodes`, `edges`, and `groups` must be arrays.
- Table nodes must have an 8-character lowercase hex `id`, `type: "table"`, numeric `position.x`, numeric `position.y`, and `data.tableName`.
- `data.columns` must be a non-empty array.
- Each column must have non-empty `name` and `type`.
- Each table should have at least one primary key column with `isPrimaryKey: true` and `notNull: true`.
- Edge `source` and `target` must reference existing table node ids.
- Relation edge type must be `1:1`, `1:N`, `N:1`, or `N:N` when present.

## Known Limits

The validator checks JSON shape and common relationship mistakes. It does not prove DDL correctness, backend metadata publication, database connectivity, or migration safety.
