# Locode DB Checklist

For required runtime/semantic acceptance, also use `semantic-acceptance.md`.

Use this checklist before finalizing DB metadata, draft-table, or offline `.db.json` work.

## Live Locode Checklist

- A bound database resource was found, or the user selected one from referenceable resources.
- Existing metadata state was checked only through `database-er-ai-context` and the target `database-er-ai-table-context`.
- ER raw graph JSON, module `table-design`, old sidecars, screenshots, file-search misses, and non-target table files were not used to infer metadata state.
- Page/Gateway/API generation used `columns` with `columnsSource`; structure editing used complete `draftColumns` when metadata exists, otherwise `columnsSource=draft` and `columns`. Native verification independently compared draft/metadata/physical values.
- New live tables were created with `db_create_draft_table`, not local directories or `.db.json`.
- Existing table changes were saved with `db_save_draft_table_columns`, sending the complete replacement column list and the `expectedFingerprint` captured before editing; a conflict was reviewed instead of overwriting with a new fingerprint.
- Generated table/field codes use uppercase letters, digits and underscores, starting with a letter; labels, propertyName and default expressions keep their intended values.
- Draft save was treated as `/res/table` only, not as real physical table publish.
- Column `defaultValue` entries were treated as SQL default expressions; string defaults are quoted SQL literals.
- Publish used SQL preview first, then confirmed `mcp__locode_db__publish_table`.
- The corresponding native ER design was saved and independently read before physical DDL;
  the plan or explicit standalone conversation decision required or waived design review.
  Missing/conflicting policy was clarified,
  required review covered the actual saved ER version, and changes were reviewed again as needed.
- After create/save/sync/publish, the hidden index and target table context were re-read before downstream work.
- `physical_only` tables used `mcp__locode_db__sync_metadata` before metadata nodes, or SQL nodes if the user chose SQL.
- Gateway metadata node `tableId` uses target context `metadataTableId`.
- No `draftTableId`, `physicalTableId`, `table:<NAME>`, graph id, generated short id, Gateway node id, or API id was used as metadata `tableId`.
- Built-in user, organization, role, permission, and approval runtime metadata were not duplicated.
- User-facing metadata column summaries show `propertyName` first; physical names appear only as DB mapping detail.

## Offline `.db.json` Checklist

Use this section only for explicit file output/offline fallback.

- File uses a clear suffix such as `<业务>元数据.db.json`.
- Top-level object has `id`, `name`, `databaseType`, `nodes`, `edges`, and `groups`.
- DB document ID is stable; table node IDs are non-empty and unique within the graph. Neither substitutes for backend `metadataTableId`.
- Every table node has `type: "table"`, `position`, `data.tableName`, and `data.columns`.
- Every generated table has a not-null primary key column.
- Every generated column has `name`, `propertyName`, and `type`.
- Generated `data.tableName` and column `name` match `[A-Z][A-Z0-9_]*`; `propertyName` remains lowerCamelCase.
- Column labels and comments explain business meaning.
- `data.groupId` values match existing `groups`.
- Relation edges reference existing table node ids and use a valid relation type.
- Single-table APIs can use generated metadata through `query` and `update` nodes only after a usable metadata id is available.

- Require explicit database identity for multi-database work. Reverse engineering preserves draft bodies; restore uses formal metadata and complete current physical index/view details; publication uses a reviewed fingerprint. Never infer metadataTableId from a canvas or draft ID.
