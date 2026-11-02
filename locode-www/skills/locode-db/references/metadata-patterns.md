# Locode Metadata Patterns

Use this reference before creating, modifying, synchronizing, or publishing Locode DB metadata.

## Live Locode Mode

When live resources are available, resolve resourceId and design docId independently, and use the
hidden database context for actual table facts. Do not create an offline file or folder as a
substitute for live shared metadata. This does not prohibit a real native table-design document
created through the supported artifact contract.

For this application, zero databases requires binding, one may be used automatically, and multiple
require an explicit session/plan choice or clarification. Default flags and the active ER tab do
not choose a multi-database target. List all native design documents separately: zero stages one
native empty document, one uses it, multiple require a developer choice. A document may contain
several databases; do not filter candidates by the current database or infer docId from resourceId.
Invalid or conflicting explicit choices never fall back to another candidate.

Embedded `mcp__locode_db_host__select_targets` confirms and persists exact target identities and their
source; get_selection reports actual candidates and unresolved dimensions. For zero design
documents, `mcp__locode_db__stage_design_document` prepares an empty native V2 document with
expectedNoDesignDocuments:true; the original artifact commit and readback establish saving.
Its native absence/revision guard prevents concurrent automatic creation. On conflict relist;
on unknown retain the original stage/operation and recover its receipt only. Creating the design
document does not create tables, synchronize metadata or execute DDL.

Use these Agent tools when available:

- `mcp__locode_db__create_draft_table`: create a `/res/table` table-structure draft for a new ER table.
- `mcp__locode_db__save_draft_table_columns`: replace the saved draft column list for one table.
- `mcp__locode_db__preview_publish_table_sql`: read the SQL that backend would execute for a saved draft.
- `mcp__locode_db__publish_table`: preview SQL, request confirmation, publish the draft to the real table, and refresh current table context.
- `mcp__locode_db__sync_metadata`: synchronize an existing `physical_only` physical table into platform metadata.
- `mcp__locode_dictionary__list` / `mcp__locode_dictionary__read`: inspect tenant-visible catalog
  metadata and exact entries before configuring a reference.
- `mcp__locode_db__update_metadata_columns`: preview and explicitly confirm allowlisted behavior
  changes on existing metadata columns; it is not a structural draft tool.

After any create/save/sync/publish operation, re-read `database-er-ai-context` and the target `database-er-ai-table-context` before generating API/page work.

## Database Resource Prerequisite

DB metadata work requires an application-bound database resource.

1. Check already bound database resources for the current application.
2. Select the required resourceId explicitly. When several resources exist, do not silently use the default database.
3. If none is bound, stop dependent DB metadata work and report that the application's resource configuration must be completed through the platform with an authorized identity. Do not search other applications or the tenant-wide catalog to substitute an unbound resource.
4. After selecting a bound resource, read its context or preview the intended operation to capture the shared project baseline. Catalog discovery alone cannot authorize a confirmed write. Do not invent `.db.json`, `tableId`, or table structure state.

Relevant host commands/endpoints include:

- `locode.database.listResources`
- `GET /res/meta/tables/{resourceId}`
- Live resource schema snapshot, used for hidden AI context; it does not select or overwrite a design file.

## Existing Metadata Discovery

For a bound DB resource, use only these derived local DB file shapes:

- Index: `__db_resource__<serviceId>__context`, JSON `type: "database-er-ai-context"`.
- Target table: `__db_resource__<serviceId>__table__<tableKey>`, JSON `type: "database-er-ai-table-context"`.
- VFS file type remains `db`.

Read the index to locate the target table and its `tableContextFileId` / `tableContextFileName`; then read only that target table context for columns, source ids, and field facts.

The target table context has two field views:

- Runtime view: `columnsSource` plus `columns`. Use this for Page/Gateway/API work. It intentionally prefers metadata, then physical, then draft, because metadata nodes and physical SQL can only read published/runtime structures.
- Design view: public `db_read_context` retains `draftColumns` alongside metadata `columns`; draft-only tables use `columnsSource=draft` and `columns`. Do not expect duplicate metadataColumns in public responses. Compare independent native layers before claiming published structure.

Do not inspect ER raw graph JSON, module `table-design`, old `__db` / `__meta` sidecars, screenshots, file-search misses, or every table context file in bulk to decide metadata state.

If the index or target context is unavailable, say the DB AI context is unavailable and ask the user to open/refresh/sync the DB resource. Do not infer that a table is missing or physical-only.

## Exact Integer Data

For metadata-backed queries, primary keys and row values, `integer` is signed 32-bit;
`long` and `identity` are signed 64-bit. JavaScript numbers must be safe integers within the
column's range. Preserve an exact canonical decimal string unchanged, including in URLs and JSON
write bodies; use no spaces, plus sign, exponent, fraction, leading zero or `-0`.
HTTP Long values outside JavaScript's safe integer range are returned as decimal strings; safe
values can remain numbers. Keep that wire text for subsequent reads, updates, deletes and approval
verification. Never use `Number`, `parseInt` or another numeric coercion to reconstruct a key.
An already unsafe JavaScript number has lost its original digits: reject it and reread exact
source evidence rather than stringify or guess. Do not infer an integer column from a numeric-looking
string; resolve the native metadata type first.

## Classification Rules

Classification comes from the index plus target table context:

| Context evidence                                              | Meaning                                           | Next step                                                      |
| ------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------- |
| `classification: "metadata_backed"` plus `metadataTableId`    | Published metadata exists                         | Gateway metadata nodes use `metadataTableId`                   |
| `classification: "metadata_backed"` plus `hasPhysical: false` | Metadata exists but physical table may be missing | Use metadata id, warn about missing physical table if relevant |
| `classification: "physical_only"`                             | Real database table only                          | Ask sync metadata vs SQL node                                  |
| `hasDraft: true` / `draftTableId`                             | Table-structure draft exists                      | Save/preview/publish through draft tools                       |
| Missing context/table id                                      | Insufficient evidence                             | Refresh/open resource; do not invent ids                       |

Never use `draftTableId`, `physicalTableId`, `table:<NAME>`, graph/layout ids, generated short ids, Gateway node ids, or API ids as Gateway metadata `query.config.tableId` / `update.config.tableId`.

## Draft Table Creation And Modification

For a new business table in live Locode:

1. Build the complete draft column list with uppercase table/column physical codes; keep business property names and SQL defaults unchanged.
2. Preview `db_create_draft_table` with the canonical application/resource identity fields, `tableName`, `tableLabelName`, optional `tableComment`, `columns`, optional `indexes`, and optional `position`. Write the reviewed intent with `confirmWrite:true` only within the authorized task scope.
3. Re-read hidden context before using the table in downstream work. A saved shared draft does not add document membership. When the task requires it, update the explicitly selected design document through artifact stage/commit with its real resource/draft identities, preserve other members/groups/layout, and independently reread the document.

For modifying an existing table:

1. Read the target table context to get `draftTableId`/state, `draftFingerprint` and source-specific columns before editing.
   Use `draftColumns` as the complete replacement baseline when metadata exists; for a draft-only table require `columnsSource=draft` and use `columns`. A missing indicated draft view requires rereading, not replacing it with metadata.
2. Build the complete replacement `columns` list, including unchanged columns.
3. Preview `db_save_draft_table_columns` with the canonical application/resource/table identity fields, complete `columns` using uppercase physical codes, and the original `draftFingerprint` as `expectedFingerprint`. Apply the reviewed replacement with `confirmWrite:true` within the authorized task scope. If changing indexes, follow `index-publication.md`; omitted indexes preserve current definitions. A conflict requires rereading and reviewing the differences, not adopting a new fingerprint to overwrite the latest draft.
4. Re-read hidden context.

Column payloads should use the backend draft structure: `columnName`, `fieldLabelName`, `fieldType`, `maxLength`, `scale`, `primaryKey`, `mandatory`, `defaultValue`, `columnComment`, and `index`.

Saving only writes `/res/table`. It does not create/alter the real physical table and does not mean draft differences should disappear.
After saving a draft, Page/Gateway/API generation still uses runtime `columns` until publish and metadata refresh expose the new field through metadata/physical structures.

`defaultValue` is published as a SQL default expression, not a plain display value. Numeric defaults can be `0`; SQL expressions can be `CURRENT_TIMESTAMP`; string defaults must be SQL string literals such as `'abc'` or `'待处理'`.

## Publishing Draft Tables

Publishing is a separate, confirmed operation:

1. Ensure the draft is saved and there are no unsaved local edits.
2. Before physical creation/alteration, save and independently reread the corresponding design
   in the explicitly selected native ER document. Follow the developer's explicit design-review
   requirements and relevant ER instructions; clarify an actual conflict before dependent DDL.
   Required review must approve the saved docId/version and exact structure. Without an extra human
   review requirement, retain normal SQL preview, publication permission and current fingerprints;
   a missing SOP stage policy is not itself a global gate. See the
   `ER Design Before Physical DDL` section in `../SKILL.md`.
   Call `mcp__locode_db__preview_publish_table_sql` with the canonical application identity,
   `resourceId`, and either `tableId` or `tableName`. A design `docId`/`fileId` is not a shared
   table identity and is not a DB tool parameter.
3. Inspect SQL, metadata before/after values, and the returned fingerprint. Supply that fingerprint when confirming publication.
4. Call `mcp__locode_db__publish_table` with the exact reviewed `fingerprint` and `confirmPublish:true` within confirmed authorization. A conflict requires rereading and reviewing before any new publication request.
5. Re-read the hidden DB context and target table context. After successful publish, use the refreshed `metadataTableId` for Gateway metadata nodes.

## Physical Table Without Metadata

Enter this path only when the derived context explicitly says `classification: "physical_only"`.

Ask the user whether to:

1. Run metadata sync, then use metadata `query` / `update` nodes.
2. Skip metadata sync and use `locode-api` SQL nodes.

If the user chooses sync, preview `mcp__locode_db__sync_metadata` with the canonical application identity, explicit `resourceId` and `tableNames`, then apply the reviewed request with `confirmWrite:true` within authorized scope. If the canonical tool/service is unavailable, report that dependency and continue independent work. An available authorized native UI/API can also perform synchronization while retaining its actual scope/version/confirmation contract; do not bypass those protections or invent an endpoint.

Only after synchronization succeeds and refreshed context provides a real `metadataTableId` should metadata-backed Gateway nodes use that table.

## Default Creation Rule

When the requested capability needs new storage and existing sources do not suffice, create the needed live table-structure drafts within scope. This default rule does not apply to an existing `physical_only` table; sync it or use SQL.

Skip metadata for built-in capabilities:

- Employees, personnel, users, and user management.
- Organizations, units, and departments.
- Roles and role management.
- Permissions and permission management.
- Approval/workflow runtime metadata.

## Gateway Metadata Nodes

For ordinary single-table CRUD, use Gateway metadata nodes once metadata exists:

- List query: `query` node with `queryType: "list"`, `tableId` from target context `metadataTableId`, pagination enabled.
- Detail query: `query` node with `queryType: "get"` and request params appended.
- Save: `update` node with `updateType: "merge"` unless separate create/update behavior is required.
- Delete: `update` node with `updateType: "delete"` or `softDelete` when needed.

Use `propertyName` as the page/API payload field key. Keep physical names for DB/SQL mapping.

## Offline `.db.json` Fallback

Use one `.db.json` document per business capability only when live Locode DB tools/context are unavailable or the user explicitly requests file output. In offline mode, allocate stable document IDs and separate graph-local table node IDs and validate with the bundled checklist/validator.

## Reverse Engineering, Restore And Multi-Database Designs

Reverse engineering updates formal metadata from the physical database and recalculates draft publication status; it never creates or overwrites draft bodies. `mcp__locode_db__revert_table` previews and restores fields and ORM from formal metadata, with indexes and view SQL read from the current physical table, without DDL. Draft-only tables and missing or unreadable physical tables are skipped; no stored historical baseline is required. Revert uses the reviewed fingerprint and write authorization; publication requires separate publish authorization.

V2 design files contain `resources[]` and per-table `resourceId`. Canvas node ID, draftTableId and metadataTableId are distinct. Saving/deleting a design file affects only its membership/layout; shared drafts and physical databases remain separate. Current-view batch scope follows database/group/search filters. Existing cross-database lines are display-only.

A successful write followed by a failed refresh remains a successful write with a warning: retry the read, not the write. Unknown DDL outcomes prohibit automatic replay. MySQL may normalize view SQL; after a successful reviewed view publication, the saved draft adopts the actual readback SQL.
