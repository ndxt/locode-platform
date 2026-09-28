# Workflow semantic acceptance

Use for runtime acceptance of an explicitly requested workflow. Map reviewed states, transitions
and actors to definition nodes, branch conditions, assignments, handling pages, API writeback
and business-record binding. Do not infer actor rules or add approval to ordinary CRUD.

On an authorized isolated test instance, verify the relevant pass/reject/cancel paths, resolved
actors and final instance **and business** state. Retain actual `flowCode`, definition version,
`flowInstId` and `nodeInstId`, branch evidence and before/after record values. Verify required
permission/state rejection and recovery behavior rather than counting a saved graph as success.

Use `definition-workflow.md` for editing/persistence and `instance-workflow.md` for instance tools.
Keep runtime progress out of the definition. Unavailable runtime operations leave their checks
explicitly unverified; a simulated event or static test is separate from an actual approval loop.
