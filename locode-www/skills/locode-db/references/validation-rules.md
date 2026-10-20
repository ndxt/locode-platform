# Locode DB Validation Rules

Use these rules to interpret live tool results or to manually validate offline files when script execution is unavailable.

## Live Locode Validation

Before native IDs exist, retain each table's intended structure and unfinished checks in the
existing work notes; plan task/check numbering is optional and does not authorize a native write.
After create/read confirms an identity, register its returned canonical URI and checks derived
from the original requirements/design before the corresponding target's first intent capture and
verification. A table read after saving proves identity, not that its prior write met the intended
contract. Adding a table-name segment or a `pending` suffix does not create a native identity, and
raw resource IDs inside a fabricated URI may violate canonical encoding.

Tool success alone is not verification. Read `db_read_context` with explicit `resourceId`, `tableId` and `verificationLayer: "draft" | "metadata" | "physical"` for fresh native structure. Draft uses draftTableId; metadata and physical use metadataTableId. Physical resolves the real table name from that metadata identity, then reads JDBC structure; never substitutes a SELECT or a synchronization write.

Register the returned `locode-db://<layer>/<encoded-resource>/<encoded-native-id>` target in TodoWrite. This host-supported resource target is not a workspace file; never pass it to file read/write/stage tools. Register exact `/columns` equality against the complete intended sorted column array; metadata also requires `/relations` equality, including `[]` when no relations are required. Compare the full contract from requirements and approved design, not a copied read result or count-only checks. Fix an incorrect check using audited reviseChecks with its source/reason; never weaken it merely to finish.

Draft and metadata targets also require complete `/tableProperties` equality, including table labels and ORM behavior (such as deleteTagField/checkVersionField). These business configuration fields are not artifact revisions. Dictionary/check/generation settings remain part of the full column snapshot; preserving field count alone does not verify them.

To diagnose differences across all three layers, use `db_read_context` with `compareLayers: true`, explicit `resourceId`, metadata `tableId` and `draftTableId`; omit other selectors. It returns each layer's content SHA-256, full column denominator, compared scope, differences and unresolved items, without repeating all three bodies. At most 100 differences/unresolved items are shown; total counts and `truncated` remain explicit, and individual layer reads provide the rest. A failed layer has null counts/hash, not an empty successful structure. Only driver-declared identifier folding is used. Blank/null design defaults produce no DEFAULT clause under the current DDL generator, but raw representations remain distinct in layer revisions. Non-identical SQL expressions/type aliases require review; metadata relations do not imply physical foreign keys. `aligned-within-coverage` is diagnostic and never completes a task; retain native targets and intended checks plus runtime acceptance.

Snapshots preserve native field types, explicit null/default/false and stable column/relation identities. A changed structure changes the evidence fingerprint and must pass current checks again. Read errors, duplicate identities, missing pages or changed totals leave the target unverified; continue independent targets. No cross-layer equality is inferred from a single successful target. If physical-only tables have no metadataTableId, report that dependency and use the existing authorized synchronization workflow; do not invent a metadata identity.

Physical verification uses the strict JDBC `/verification` endpoint and also requires complete `/primaryKeys`, `/indexes`, `/importedKeys`, `/exportedKeys` equality checks (empty arrays are explicit). Preserve composite-key sequence, constraint names, both table identities, index direction/uniqueness, and `defaultDefinition.present/expression`; do not coerce absent defaults to zero or an empty expression. Failed JDBC reads are unavailable evidence, with no fallback to the ordinary table projection. CHECK constraints, triggers, unknown driver fields, expression indexes and runtime behavior listed in `unverified` remain unresolved. Draft persistence, metadata configuration and physical structure need separate targets when required. Fixture structure checks do not establish business inserts/updates or transaction behavior.

Expected live outcomes:

- `mcp__locode_db__create_draft_table`: target table appears with draft state/`draftTableId`.
- `mcp__locode_db__save_draft_table_columns`: target table draft columns reflect the saved list.
- `mcp__locode_db__preview_publish_table_sql`: SQL is returned and no publish mutation occurs.
- `mcp__locode_db__publish_table`: target table refreshes from real physical/metadata state and provides a usable `metadataTableId` when metadata is available.
- `mcp__locode_db__sync_metadata`: `physical_only` table refreshes to metadata-backed state with a real `metadataTableId`.

Do not use the offline `.db.json` validator to validate live ER state.

## Correct pure planning identities

Normally register each real layer URI when native create/publish returns its ID. If the existing
ledger instead contains exactly one unsaved `.db.json` aggregate and three same-resource `pending`
layer URIs, the root agent can allocate those planning representations after both native IDs exist:

```json
{
  "allocateDatabase": {
    "workspaceTarget": "/workspace/T02.db.json",
    "resourceId": "actual-resource-id",
    "draftTableId": "actual-draft-id",
    "metadataTableId": "actual-metadata-id",
    "tableName": "ACTUAL_TABLE_NAME",
    "reason": "Native create/publish receipts and independent reads identify the same table."
  }
}
```

Call this separately from todos, batch registration, updates or checkpoint. The host independently
reads draft and metadata identities twice and compares the whole ledger fingerprint before its
atomic replacement. It requires the same resource and table name; metadata/physical bind the real
metadata ID and draft binds the real draft ID. These IDs need not match. Identity confirmation
does not verify physical structure or acceptance.

`workspaceTarget` must name the exact already registered unsaved `.db.json` aggregate, never a
`locode-db://` layer URI. If that item or the three exact pending targets are absent, this narrow
correction is inapplicable. Inspect the retained ledger instead of repeating the rejected input,
creating a placeholder file, renaming targets or deleting frozen evidence to make it pass.

TodoWrite can append a real target or later phase, but it retains every earlier item and check.
Appending a new canonical target does not repair an old identity, reset its frozen intent or make
the old obligation complete. If the old/frozen ledger has no lawful correction, preserve its
blocked/concern state, cite the independent native evidence and report the unresolved limitation;
do not rebuild the ledger or infer completion from the newly appended target.

Pending targets are shared identities within a resource, not per-table identifiers. If any phase
scope lists a chosen pending layer with another `.db.json` aggregate, allocation rejects before
native reads. Scopes retain cumulative obligations: a narrower phase does not override a broader
ambiguous scope. This conservatively rejects mixed multi-aggregate planning scopes; it is not a
general multi-table rebinding mechanism. Preserve the original scope evidence rather than changing
scope labels solely to force eligibility.

Only the old four items must be pure planning: pending or unavailable-verifier blocked, unreviewed,
with no frozen expected content, saved/native evidence, successful verification, decision history or
external blockers. Even a resolved prior concern excludes an old item from this narrow operation;
retain that audit and inspect the remaining blocker rather than deleting it to force allocation.
An unavailable-verifier blocker alone can be corrected. Their scopes and dependencies expand to the three real layers; the aggregate
workspace obligation covers all three. Only aggregate `/columns` and `/tableProperties` checks have
a draft mapping. Layer-specific checks map to their own layer. Ambiguous aggregate `equalsFrom`,
conflicting predicates, cycles or authoritative requirement checks still naming the old paths reject
the entire operation. Correct the genuine source allocation or audited mistaken checks first while
preserving every criterion; allocation never rewrites that source or shrinks its denominator.

An already registered canonical layer can merge only after host identity proof and compatibility
with its stored identity, table name, frozen intent and checks. Its expected content, checks,
dependencies, correction/decision history and prior evidence are retained. The full old planning
and native items, scope mapping, before/after fingerprints and actual target counts are audited in
`databaseAllocations`. Four duplicate planning representations become three native layer targets;
business target and requirement obligations do not decrease. Changed layer/dependent evidence
requires fresh review and ordinary `in_progress`/`verify`; allocation does not mark completion or
copy native actual content into expected. A rejection leaves the entire ledger unchanged.

## Offline Execution Modes

Offline validation applies only to explicit `.db.json` file output.

- Web/browser-only/IndexedDB workspaces and virtual `/workspace` paths cannot be validated by local `node` scripts.
- In Web mode, inspect visible files directly and apply these rules manually. Report `Validation: manual Web check completed`.
- In cwd/local mode where Node can read the real filesystem output root, the bundled validator may be used. Report `Validation: script passed` only after it exits successfully.

## Offline Structural Rules

- DB documents are JSON objects, usually stored as `.db.json`.
- DB document ids follow `skill://locode/references/artifact-identity.md` (UUID32); graph-local table ids do not substitute for metadataTableId.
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
