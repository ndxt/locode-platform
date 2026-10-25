# Locode DB validation guidance

Use the checks needed for the requested DB result. Keep intended structure and actual native
identities, not a mandatory TodoWrite registration, machine predicate inventory or ledger repair.

## Native evidence

- A draft save, formal metadata configuration and physical DDL are distinct outcomes. Read the
  corresponding target when the operation receipt does not establish the needed fact or when
  independent verification was requested. Do not reload the whole catalog after every write.
- `db_read_context` supports `verificationLayer:"draft"|"metadata"|"physical"` with the real
  resource/native IDs. Draft uses draftTableId; metadata/physical use metadataTableId. Physical
  evidence comes from the actual JDBC structure, not an empty SELECT or a synchronization write.
- Compare the requested names/types, keys, defaults, required flags, references and table behavior
  against intended requirements. Counts alone do not prove content, and copying readback into the
  intended structure does not resolve a real difference. Keep explicit null/default/false and
  exact key/column identities.
- `compareLayers:true` is useful for requested cross-layer diagnosis; its coverage, hashes,
  differences and unresolved items are evidence, not an automatic business completion flag. A
  failed layer is unavailable, not an empty successful structure. Read complete pages when that
  comparison actually needs them.
- For requested physical acceptance include the relevant primary keys, indexes and foreign keys;
  preserve composite order, table identity and SQL default meaning. Driver gaps and unsupported
  CHECK/trigger/expression-index/runtime checks remain unverified rather than guessed.
- An actual `locode-db://` verification URI is not a workspace file. Never invent pending IDs or
  pass a resource URI to workspace Write/stage tools. Such targets need no TodoWrite registration
  to perform the business work; optional notes can record the observed facts.

Expected native outcomes:

- create/save draft returns the actual draft identity/current structure; it does not execute DDL.
- SQL preview returns the current SQL/fingerprint without executing publication.
- publish uses that exact draft and preview fingerprint; verify the physical/metadata result needed
  by the task, reusing returned observed evidence.
- sync_metadata can make a physical-only table metadata-backed with a real metadataTableId.

Unknown writes recover their original operation. A successful write followed by refresh failure
needs another read, not another write. Do not use the offline JSON validator as evidence for live
DB/ER persistence or actual business mutations.

## Offline Execution Modes

Offline validation applies only to explicit `.db.json` file output.

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed`.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.

## Offline Structural Rules

- DB documents are JSON objects, usually stored as `.db.json`.
- DB document ids follow `skill://locode/references/artifact-identity.md` (short IDs by default; stable storage IDs at most 32); graph-local table ids do not substitute for metadataTableId.
- `nodes`, `edges`, and `groups` must be arrays.
- Table nodes must have a non-empty graph-local `id`, `type: "table"`, numeric `position.x`, numeric `position.y`, and `data.tableName`.
- `data.columns` must be a non-empty array.
- Each column must have non-empty `name` and `type`.
- Each table should have at least one primary key column with `isPrimaryKey: true` and `notNull: true`.
- Edge `source` and `target` must reference existing table node ids.
- Relation edge type must be `1:1`, `1:N`, `N:1`, or `N:N` when present.

## Known Limits

The offline validator checks JSON shape and common relationship mistakes. It does not prove DDL correctness, backend metadata publication, database connectivity, or migration safety.

- Require explicit database identity for multi-database work. Reverse engineering preserves draft bodies; restore uses formal metadata and complete current physical index/view details; publication uses a reviewed fingerprint. Never infer metadataTableId from a canvas or draft ID.
