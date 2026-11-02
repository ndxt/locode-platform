# Bounded metadata governance

Read for technical metadata scan/catalog/snapshot/retirement work. This is a composition of
registered nodes, not a `metadataSync` operator or a built-in governance application.

Resolve the actual source resource, intended catalog/schema/object scope and application-owned
catalog tables first. A table name alone is not an object identity: retain the source plus native
catalog/schema/type/object key, including null versus empty catalog values.

## Scan and decide completeness

Use [schema-inspect](../nodes/gateway-data-hub/schema-inspect.md) and its usage. Set explicit
object/detail bounds. When named catalogs are required, supply `requiredCatalogs`; a catalog
hidden by permissions must not look like physical deletion. `flattenDetails` exposes bounded
index/foreign-key/issue arrays for normal loops/maps; it does not make the scan complete.

The complete-scan gate requires a successful source read, `summary.totalKnown: true`, no
object/detail/flat truncation and no inaccessible objects. Check both top-level `truncated` and
the actual summary/detail fields. Record partial/failed scans as such, with their original reasons.
Do not publish CURRENT metadata or derive retirement differences from partial or failed input.

For larger scopes, partition by explicit catalog/schema/object selections and prove non-overlap
and full coverage before treating the assembled run as complete. Merely raising `maxObjects`
does not remove the component's hard limit.

## Write an application-owned catalog

- Reuse a stable `scanRunId` for the reviewed scan/retry and stable source/object/detail keys;
  merge matching rows instead of assigning new identities on every replay.
- Save an immutable snapshot of that run with its complete/partial status and content hash.
  Snapshot/hash is provenance, not permission or proof that the physical source was modified.
- After a complete run, compute retirement only within the same source/catalog/schema/object
  selection and that run's discovered set. Never retire other scopes or invisible catalogs.
- Keep issue rows separate from valid catalog rows. Map native names to the actual metadata
  property names before SQL/metadata writes; do not use graph IDs as table IDs.

Use normal [map](../nodes/gateway-data-proc/map.md),
[loop-start](../nodes/gateway-flow/loop-start.md),
[loop-end](../nodes/gateway-flow/loop-end.md) and
[sql-write](../nodes/gateway-database/sql-write.md) contracts only when selected. Stable keys,
merge and the complete-scan gate are required business semantics; do not add unrelated generic
authentication/idempotency/format-check subgraphs.

## Verify

Exercise a complete scan, truncation, an inaccessible required catalog, same-name objects in
different catalogs, repeated same-run writes and an object actually removed from a complete
scope. Partial input must preserve existing CURRENT rows. Read saved catalog and snapshot content
independently; node registration, structural validation and a historical integration fixture do
not establish that the generated application has this behavior.
