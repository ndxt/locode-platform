# Full, watermark and reviewed schema integration

Read for data movement between confirmed resources. Resolve source/target identities, actual
tables/fields, business keys, mapping and the intended consistency window. Use registered query,
loop, shaping and write nodes; `dataSync`, `cdcPull` and `ddlSync` are not registered operators.

## Choose the requested mode

| Mode                       | Required composition semantics                                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full batch                 | Stable bounded source pages and explicit target mapping; merge by actual business keys, or use a confirmed full-replacement strategy. Reading one page is not full synchronization. |
| Watermark increment        | Freeze a lower/upper interval, page in stable watermark-plus-key order, write all selected target rows successfully, then advance the actual checkpoint with its expected version.  |
| Schema/DDL synchronization | Read source/target through schema-inspect, compare the intended scope, show the proposed differences and apply only the reviewed/authorized changes, then inspect again.            |

Do not invent a generic request idempotency table. Stable business keys and merge avoid duplicate
rows in the chosen synchronization contract; a project watermark/checkpoint is domain state.
Do not auto-delete target data or execute destructive DDL merely because a full source read or
comparison returned fewer items. Follow the task's explicit replacement/DDL contract.

## One invocation owns all pages

For a count-based full load, use the serial path
`start → sql-query(count) → loop-start(range) → sql-query(page) → sql-write(merge) → loop-end → end`.
The count query returns an object containing the actual page count for the selected page size;
use the selected database's supported count/rounding syntax. Freeze a consistent source window
when the business requires it. Drive `rangeBegin: 1`, exclusive `rangeEnd` as
`{"__type__":"template","value":"=count.pageCount + 1"}`, and `rangeStep: 1`.
The page query uses `isPaging: true`, the loop's current integer as `pageNo`, the same page size,
stable ordering, and `isReturnPageInfo: false` so the write receives rows. The merge reads that
page's actual dataset and supplies an explicit target-field-to-row-formula `fieldMap`.
An empty source yields zero body executions; do not read a body dataset as the final aggregate.

Read [range/iteration semantics](../usage/gateway-flow/loop-start.md) and
[row mapping](../usage/gateway-database/sql-write.md) for their exact value forms. Do not replace
this with a single page followed by `forEach`, or rely on a caller to make later requests unless
the requested API explicitly has that caller-owned pagination contract.

## Watermark and failure behavior

Use `source > lower AND source <= upper` only when that is the confirmed watermark convention.
Handle equal timestamps through the actual stable tie-break key so pages do not skip or duplicate
boundary rows. Preserve the same interval until all its pages succeed; failure must not advance
the checkpoint. A retried interval reuses the actual business keys rather than new row identities.

Inside a native JobRun, [job-context](../nodes/gateway-data-hub/job-context.md) can read/write the
job watermark/progress; ordinary HTTP invocation is not a JobRun. For a project-owned checkpoint,
use its actual version/CAS contract. Neither mode provides log-based CDC or arbitrary historical
delete capture.

Read [sql-query](../nodes/gateway-database/sql-query.md),
[sql-write](../nodes/gateway-database/sql-write.md),
[schema-inspect](../nodes/gateway-data-hub/schema-inspect.md) and
[compare](../nodes/gateway-data-proc/compare.md) only as selected. Choose flow/batch transaction
and error policy from their actual contracts; do not silently treat partial batch success as full
completion or replay uncertain external writes.

## Verify

Check multiple source pages, same-watermark boundary rows, empty intervals, one failed page,
same-interval replay, checkpoint version conflict and actual source/target mapping. For DDL,
compare post-execution native structure with the reviewed change set and preserve unaffected
objects. Adapter support and a saved graph do not prove complete data movement or CDC.
