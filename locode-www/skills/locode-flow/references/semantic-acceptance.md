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

Use `mcp__locode_flow__verify_approval` with the saved flow `fileId`, actual `flowInstId` and
`nodeInstId`, and the reviewed `expected` contract: `flowCode`, `flowVersion`, `nodeCode`,
`approvalResult` (`agree`/`reject`), `reviewerUserCode`/`applicantUserCode`, `recordKey`, and
`business` (`resourceId`, `tableId`, native `keyProperty`/`stateProperty`, `terminalState`). Select
the resource explicitly when the application has multiple databases; these arguments never grant
resource access or replace actual native readback. Never supply proof, record values or SQL.
Actor separation follows the reviewed workflow business rules. The verifier checks both actual
native identities against the expectation; it does not impose different people for every workflow.

Obtain the current published `flowVersion` from a successful read-only `artifact_publish`
preview (`fileType: "flow"`); its status exposes a positive native version, or null when
unpublished. Freeze that observed version in reviewed `expected`; draft version0 and a version
from an older instance do not establish the current published definition. A changed version or
failed preview requires fresh review before acceptance, never a guessed version or publish replay.

The shared SDK, Agent and MCP verifier reread current native application/tenant, published
definition/version, node identity, explicit application database membership, table columns and a
single record through its actual primitive primary key. It returns only bound key/state values.
The current closed loop covers normal completion `C` and immediate rejection `F`, with completed
approval node `C` and matching outcome/business state. Rejection requires the published approval
rule's explicit `reject: "end"`; route/toStart/toPrev or unknown rejection policy remain unverified.
It does not establish every branch, parallel/multi-instance convergence or recovery behavior.
Composite/nonprimitive keys, incomplete metadata, absent permissions, missing source bindings,
nonterminal state or concurrent source/version changes remain unverified.

Runtime acceptance compares actual native evidence with the reviewed target and relevant dependencies.
The tool itself performs no approval or business write. When reporting was assigned, reference the
observed version, checks and evidence in the ordinary Markdown plan using its normal save/readback
path. A plan-save failure does not rerun business behavior. Diagnosis alone cannot mark the business
task accepted, and ordinary plan prose never creates runtime proof.
