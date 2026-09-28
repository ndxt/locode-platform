# Locode DB Validation Rules

Use these rules to interpret live tool results or to manually validate offline files when script execution is unavailable.

## Live Locode Validation

Live create/save/sync/publish work is validated by:

- Successful MCP tool result.
- Refreshed hidden `database-er-ai-context`.
- Refreshed target `database-er-ai-table-context`.
- Correct classification and ids after the operation.

Expected live outcomes:

- `mcp__locode_db__create_draft_table`: target table appears with draft state/`draftTableId`.
- `mcp__locode_db__save_draft_table_columns`: target table draft columns reflect the saved list.
- `mcp__locode_db__preview_publish_table_sql`: SQL is returned and no publish mutation occurs.
- `mcp__locode_db__publish_table`: target table refreshes from real physical/metadata state and provides a usable `metadataTableId` when metadata is available.
- `mcp__locode_db__sync_metadata`: `physical_only` table refreshes to metadata-backed state with a real `metadataTableId`.

Do not use the offline `.db.json` validator to validate live ER state.

## Offline Execution Modes

Offline validation applies only to explicit `.db.json` file output.

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed`.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.

## Offline Structural Rules

- DB documents are JSON objects, usually stored as `.db.json`.
- DB document ids must match `/^(?:[0-9a-f]{12}|[0-9a-f]{8})$/`.
- `nodes`, `edges`, and `groups` must be arrays.
- Table nodes must have a non-empty graph-local `id`, `type: "table"`, numeric `position.x`, numeric `position.y`, and `data.tableName`.
- `data.columns` must be a non-empty array.
- Each column must have non-empty `name` and `type`.
- Each table should have at least one primary key column with `isPrimaryKey: true` and `notNull: true`.
- Edge `source` and `target` must reference existing table node ids.
- Relation edge type must be `1:1`, `1:N`, `N:1`, or `N:N` when present.

## Known Limits

The offline validator checks JSON shape and common relationship mistakes. It does not prove DDL correctness, backend metadata publication, database connectivity, or migration safety.

- Require explicit database identity for multi-database work. Reverse engineering preserves drafts; restore requires a complete formal baseline; publication uses a reviewed fingerprint. Never infer metadataTableId from a canvas or draft ID.
