# Locode DB Document And Context Schema

Use this reference for two cases:

- Live Locode: read database context and update the explicitly selected native V2 ER design.
- Offline fallback: write local `.db.json` metadata documents only when explicitly requested or no live tool/context path exists.

Source contracts are in `packages/editor-plugins/database-er/src/types.ts`, `document.ts`,
`design-document-save.ts`, `table-identity.ts`, `packages/schema/types/table-design-structure.ts`,
and the current native projections in `apps/locode-shell/src/locode/database-resources.ts`.

## Live Locode Resource Storage

Live structure authority is split by responsibility: `F_TABLE_STRUCT` holds one shared draft per database/table, formal metadata holds runtime structure and business configuration, and JDBC reads physical facts. Each V2 design file owns its members, groups, positions and relation design. AI reads current tool context rather than treating raw graph JSON or hidden snapshots as a save receipt.

The shell exposes derived hidden DB files for AI:

- Index: `__db_resource__<serviceId>__context`, JSON `type: "database-er-ai-context"`.
- Target table: `__db_resource__<serviceId>__table__<tableKey>`, JSON `type: "database-er-ai-table-context"`.
- VFS file type: `db`.

The index may include `resourceId`, `resourceName`, `scannedAt`, and `tables[]` entries with `tableName`, label/comment fields, `hasMetadata`, `hasPhysical`, `hasDraft`, `classification`, `metadataTableId`, `draftTableId`, `tableContextFileId`, and `tableContextFileName`.

The target table context may include `resourceId`, `tableName`, labels/comments, `classification`, `metadataTableId`, `physicalTableId`, `draftTableId`, `draftPublishStatus`, `columnsSource`, and `columns[]` with physical `name`, runtime `propertyName`, type, primary key, nullability, defaults, and comments.

`columnsSource` plus `columns` is the runtime view for Page/Gateway/API work. The public `db_read_context` tool returns metadata columns once as `columns`, retaining distinct `draftColumns` for editing. For draft-only tables, `columnsSource=draft` and `columns` is the complete editable draft. Internal editor contexts can carry source-specific views, but do not require their duplicate arrays in public tool responses. Use native `verificationLayer` reads for independent structural evidence.

Use the index only to find the target table context. Use the target table context for column facts and `metadataTableId`.

## Valid Id Rules

- Gateway metadata `query` / `update` nodes must use target context `metadataTableId` when `classification: "metadata_backed"`.
- Existing backend metadata ids may be long backend ids. Preserve them.
- Never use ER node ids, `table:<NAME>`, `graph.tableIds[]`, `draftTableId`, `physicalTableId`, Gateway node ids, API ids, or generated short ids as a backend metadata `tableId`.
- Offline document/graph IDs are local allocations until the actual backend identity is established; they never establish metadata readiness.

## Draft Table Columns

Live draft table tools accept complete column lists using table-structure fields:

- `columnName`: uppercase physical column code, such as `PARENT_ID`; letters must be uppercase, with digits and underscores allowed after the initial letter.
- `fieldLabelName`: business label.
- `fieldType`: use exactly one supported logical code: `identity`, `string`, `integer`, `decimal`, `float`, `money`, `double`, `long`, `boolean`, `date`, `datetime`, `timestamp`, `fileId`, `enum`, `text`, `bytes`, `file`, `object`. `NUMBER` is a Java constant whose value is `decimal`; do not send `number`. Stream aliases reuse `bytes`/`text`. `list` is not supported. Keep logical codes distinct from the physical SQL type shown by JDBC.
- `maxLength`: length where meaningful.
- `scale`: digits after the decimal point where meaningful; `maxLength` supplies total precision for `decimal`. `money` uses the fixed-point mapping (24,4). Use `identity` for auto-increment fields; do not add database-specific attributes or a conflicting separate auto-increment flag.
- `primaryKey`: boolean, chosen independently from `fieldType`. `identity` does not imply a primary key; follow the current target database restrictions (SQLite requires the sole primary key, MySQL requires an index).
- `mandatory`: boolean. Set it to `true` for `identity`: native identity columns are non-null, and draft saves normalize this intrinsic constraint.
- `defaultValue`: optional string/default literal.
- `columnComment`: business remark.
- `index`: display/order number.

Use `db_save_draft_table_columns` to save these fields to `/res/table` and `F_TABLE_STRUCT`. The selected live table context exposes `draftFingerprint`; send the fingerprint read before editing as `expectedFingerprint`. The backend rejects stale replacements atomically. Keep the intended changes and reread/review on conflict. Use `db_preview_publish_table_sql` and `db_publish_table` to apply them to the real physical table.

## Offline DatabaseERDocument

Only for explicit file output/offline fallback, the runtime document is `DatabaseERDocument`:

- `id`: stable DB document id. New allocations use the existing short-ID strategy; native storage limits IDs to at most 32 characters after trimming. Preserve existing IDs and keep graph node IDs separate.
- `name`: database metadata document name.
- `databaseType`: optional; use `generic`, `mysql`, `oracle`, `postgresql`, or `sqlserver`.
- `nodes`: table graph nodes.
- `edges`: relation graph edges.
- `groups`: ER sidebar groups.
- `templateVersion`: optional marker such as `locode-db-v1`.
- `viewport`: optional `{ x, y, zoom }`.

Local exported examples may use `.db.json`.

## Offline Table Node

Each table is a React Flow node:

```json
{
  "id": "7a3e9b24a008",
  "type": "table",
  "position": { "x": 80, "y": 80 },
  "data": {
    "tableName": "ATTENDANCE_APPROVAL",
    "groupId": "group-attendance",
    "columns": []
  }
}
```

Required offline fields: `id`, `type: "table"`, `position`, `data.tableName`, and `data.columns`.

## Offline Column Contract

Each offline column follows `ColumnDef`:

- `name`: uppercase physical column code, such as `PARENT_ID`.
- `propertyName`: lowerCamelCase runtime field key used by pages and Gateway API payloads.
- `type`: the same common logical code as live `fieldType`, such as `string`, `date`, `timestamp`, or `decimal`; use `length` and `scale` for relevant sizes. Use `identity` for auto-increment. Do not generate `list` or physical SQL type strings.
- `label`: optional user-facing label (`fieldLabelName` belongs to live draft tool input).
- `comment`: optional business description.
- `isPrimaryKey`, `isForeignKey`, `notNull`, `autoIncrement`, `defaultValue`.

For `identity`, set `notNull: true` and derive `autoIncrement: true` from the type. Keep `isPrimaryKey` independent and do not supply a default value. Changing an existing column into or out of identity is unsupported by the current DDL contract; review an external identity change before adopting the physical definition into the draft.

- `syncState`: optional `added`, `modified`, `deleted`, or `synced`.

`data.tableName` and column `name` follow `[A-Z][A-Z0-9_]*`. `name` is not the PageSchema/API payload field key. Use `propertyName` for generated page fields and API payload fields; do not uppercase it.

## Offline Relation Edge And Groups

Use relation edges only for real relationships. Edge endpoints must reference existing table node ids. Allowed `relationType` values are `1:1`, `1:N`, `N:1`, and `N:N`.

Groups are lightweight objects such as `{ "id": "group-attendance", "name": "考勤管理", "order": 10 }`. Keep groups business-oriented.

## Persisted live design V2

Use this shape when updating an existing native `tableDesign` document. The earlier
`nodes`/`edges` examples describe the offline editor model, not the persisted V2 envelope.
Read the complete selected document and preserve its identity, members, source snapshots,
extensions, groups, layout and CAS baseline. A normal open/save of a stored V1 document keeps
its docId and saves canonical V2; do not create a replacement document or run a global migration.

- Root: `type: "database-er-module-table-design"`, `version: 2`, `format: "unified"`,
  `resources`, `tables` and `graph`.
- `resources[]`: `{resourceId, resourceName, databaseType?}` from the selected native database.
  Every table's `resourceId` must match a declared resource. `id`/`name` are not these resource keys.
- `tables[]`: canvas `id`, native `resourceId`, `tableName`, and independent `sources.draft`,
  `sources.metadata` or `sources.physical` snapshots. The document docId, canvas id, draft id
  and metadata id have separate meanings.
- Each new or changed source needs its real native `id`, complete canonical `columns`, and
  all intended source properties from independent native reads. Draft snapshots additionally
  need the current native `draftFingerprint`. Canonical columns use `name`/`type` and the
  applicable constraints, property names, labels, defaults and references; live draft-edit
  input names `columnName`/`fieldType` are not replacements. Never copy one source's columns
  into a different source without checking its own native evidence. Unchanged old sources
  remain exact baselines, not new proof of identity or freshness.
- A design document contains snapshots, not shared-table write instructions. Native validation
  refreshes changed sources from their own authoritative tables, including the current Draft
  fingerprint, and returns `normalizedContent` only when a correction was needed. Artifact
  validation exposes these as `normalizedContents`; staging freezes the refreshed candidate.
  The ordinary save receipt includes the actual corrected body. Editing a shared draft still
  uses its separate save operation and expected fingerprint; document normalization never
  updates TableStruct, metadata or physical tables.
- Map each native column into its complete canonical source representation. Do not delete
  constraints merely to make structural validation pass:

  | Native read field                                                   | Canonical source field |
  | ------------------------------------------------------------------- | ---------------------- |
  | `columnName`                                                        | `name`                 |
  | `primaryKey`                                                        | `isPrimaryKey`         |
  | `mandatory`                                                         | `notNull`              |
  | `foreignKey`                                                        | `isForeignKey`         |
  | `maxLength` for a draft, or the actual metadata/physical size field | `length`               |
  | `fieldLabelName`                                                    | `label`                |
  | `columnComment`                                                     | `comment`              |

  Preserve `scale`, `propertyName`, the actual `autoIncrement`, defaults and applicable
  generation/reference behavior. Flags must be actual JSON booleans; decode only a documented
  native representation and never use JavaScript truthiness (`Boolean("false")` is true).
  `length` and `scale` must be nonnegative safe-integer numbers when present; preserve zero
  and false when meaningful instead of dropping them through `||` or a truthy check. A native
  metadata decimal precision of zero means unspecified and is omitted, as in the current
  native projection. Do not guess missing values or rewrite SQL default expressions.
  Native extra fields may be retained under a column's `raw`; when retaining it, preserve
  the complete native row, including its non-null fields, rather than a fabricated subset.
  Native aliases such as `primaryKey` or `mandatory` do not belong at the canonical column's
  top level. `fieldType` may remain as its separate original native field when present;
  it does not replace canonical `type`.

- Source `type` is layer-specific: draft columns use that draft's logical `fieldType` code
  (for example `string` or `identity`); metadata and physical snapshots use their own native
  display/SQL type projection (for example `VARCHAR`, `INT` or `BIGINT`). Preserve the current
  projection's type normalization and sizing; do not apply the draft-write logical-type rule
  to a metadata/physical snapshot, or reuse one layer's columns in another layer.
- `graph.tables[]`: `{id, resourceId, tableName, position:{x,y}, groupIds:[]}` using the canvas
  IDs. `graph.tableIds` lists those IDs; `graph.groups`, `graph.relations` and `graph.viewport`
  retain the corresponding layout information. Persistent relation entries use the existing
  canvas edge contract (`source`/`target` reference canvas IDs, optional handles, and existing
  relation data such as `relationType`/`relationDetail`). Graph layout cannot
  substitute for source columns; `graph.nodes[].data.columns` is not a persisted source.

This is an illustrative shape, not native identity evidence or a ready-to-save payload. Replace
all placeholder IDs/fingerprints and every source snapshot with complete independent reads of
that source; the one-column example applies only to a table whose complete structure is that
one column. Omit a source that does not exist rather than inventing it.

```json
{
  "type": "database-er-module-table-design",
  "version": 2,
  "format": "unified",
  "resources": [
    { "resourceId": "<selected-native-resource-id>", "resourceName": "<resource-name>" }
  ],
  "tables": [
    {
      "id": "canvas-table-1",
      "resourceId": "<selected-native-resource-id>",
      "tableName": "EXAMPLE_TABLE",
      "sources": {
        "draft": {
          "id": "<native-draft-id>",
          "tableName": "EXAMPLE_TABLE",
          "draftFingerprint": "<fresh-native-draft-fingerprint>",
          "columns": [
            { "name": "ID", "type": "string", "length": 32, "isPrimaryKey": true, "notNull": true }
          ]
        }
      }
    }
  ],
  "graph": {
    "id": "<existing-document-canvas-id>",
    "name": "<design-name>",
    "tableIds": ["canvas-table-1"],
    "tables": [
      {
        "id": "canvas-table-1",
        "resourceId": "<selected-native-resource-id>",
        "tableName": "EXAMPLE_TABLE",
        "position": { "x": 80, "y": 80 },
        "groupIds": []
      }
    ],
    "groups": [],
    "relations": [],
    "viewport": { "x": 0, "y": 0, "zoom": 1 }
  }
}
```

For an existing document, load both `locode` and `locode-db`, then discover the ordinary
`mcp__locode_artifact__validate` / `diff` / `stage` / `commit` tools. Embedded tools take selected
workspace `paths` entries with explicit native `fileId` and `docType: "tableDesign"`; external
stdio uses its declared inline `artifacts` envelope. Read the current tool schema. The separate
`mcp__locode_db__stage_design_document` tool only stages a first empty document after zero native
design documents were discovered. It is not the update path; do not send false or fabricated
`expectedNoDesignDocuments` to it. A rejected schema or missing-Skill response is not a saved ER.

After a local edit, validate the complete V2 document and review the diff before committing the
original stage through its permission channel. Independently reread the same native docId and
check members, full source snapshots, groups, positions and relations. A workspace Write success,
green tool card, local canvas update or failed native sync does not establish native persistence.
Retain unsaved/conflicted work and repair it explicitly; do not refresh it away, recreate the
physical table, or replay an uncertain commit under a new ID.
