# SQL table lineage and bounded impact queries

Read for SQL source/target lineage or upstream/downstream impact analysis. Use
[sql-analyze](../nodes/gateway-data-hub/sql-analyze.md) for the actual dialect and schema.
It parses SQL; it does not execute the query or prove arbitrary API/nodeGraph lineage.

## Preserve what can be proved

Read the actual SQL definitions and resource/dialect identities. Form stable edges from the
provable source/target table pairs, qualified by source/catalog/schema where available. Repeated
collection of the same definition/version must merge the same edge identities.

Do not turn parse failure, unresolved `*`, complex expressions or unknown column mapping into
"no lineage" or fabricated field-level edges. Retain UNKNOWN and original warnings alongside
the collected table-level evidence. A successful table-level edge does not imply column lineage.

Keep compact summaries bounded by object/column counts and the selected storage contract. When
a summary is too large, preserve original counts plus a truncation warning and an explicit
missing/truncated summary; do not silently truncate an authoritative edge list. Edges and summaries
have separate identities and purposes.

## Query the collected graph

Resolve the actual application edge table and desired direction before SQL generation. The
current composition examples use MySQL 8 recursive CTE; do not claim the same SQL works on all
databases. Bind the seed and filters as parameters, not interpolated SQL identifiers.

Apply a visited-path cycle guard, explicit depth, row limit and timeout. Return truncation when
any bound cuts the result; an empty seed is an empty query, not permission to traverse all data.
For another dialect, generate only from its confirmed supported recursive contract.

Use [sql-query](../nodes/gateway-database/sql-query.md), data shaping, loops and normal
application persistence as needed. `lineageCollect`, `lineageQuery` and `impactAnalyze` are
scenario names, not registered Gateway node kinds.

## Verify

Cover a source/target join, unresolved column mapping, parse failure, repeated collection,
summary truncation, both query directions, a cycle, a depth-limited chain and a row-limited fanout.
Compare actual returned edges/warnings and stored stable identities; a matching diagram alone
does not prove lineage completeness.
