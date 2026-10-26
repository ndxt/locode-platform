# Workflow business integration

Read for Gateway APIs that create/submit a workflow or synchronize its business projection.
Use `locode-flow` for the definition, assignment and approval semantics. Use existing native
workflow operations directly when no custom business orchestration is needed.

## Decide the projection before adding nodes

First determine whether the application uses native pending tasks directly, a business todo
table, or an external todo consumer. Native tasks alone do not require a duplicate todo table.
For a requested projection, confirm its actual table/resource identity, business key, visible
states, actor/department fields and handling-page reference. Do not infer these from sample names.

Separate three purposes: business flow summary, pending-task projection and business operation
log. A workflow engine log is not automatically the application's business-operation history.
Persist only the projections required by the confirmed business contract.

## Shared synchronization submodule

When projection is needed, implement one reusable API/submodule and invoke it after the native
workflow operation succeeds. Creation and submission use the same projection contract; include
other operations that change tasks, such as cancel, withdraw, rollback, assignment or convergence,
when those operations are in the business scope. Read the actual resulting `flowInstId` rather
than allocate a second instance or replay the workflow operation to repair synchronization.

| Mode                | Source and write rule                                                                                                                                                                                                     | Absence means                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Full reconciliation | `view-flow` with `viewType: "nodeList"` reads the target instance's complete node list. Merge each node's actual state, then close only target-instance active projection rows absent from that successful full snapshot. | Eligible for reconciliation only after the complete read succeeds.                                     |
| Incremental update  | `view-flow` with `viewType: "lastUpdateNode"` and the actual window reads only changed nodes. Merge returned explicit states; an empty result changes nothing.                                                            | Unknown; never close an absent local row. Use a separate full reconciliation to repair missed changes. |

A recent-update window is not a complete active-task snapshot. Increasing the window or receiving
HTTP 200 does not establish completeness. If a full read fails, is paged but not exhausted, or is
otherwise partial, do not perform absence-based closure. Keep failed projection synchronization
distinct from a workflow operation whose original receipt already succeeded or is uncertain.

Use the actual node-instance identity as the stable projection key. In full mode, a `SYNC_BATCH`
or equivalent batch marker supports reconciliation of that instance; it is business synchronization
state, not an extra generic request-idempotency service. Derive visible tasks from the source's
actual activity/assignment states, not from whether a row was returned this time.

## Assignment and native boundaries

Bind current-instance participants through the actual module `BJ` roles and create/submit
`workTeam`. Organizational approval uses the intended unit and real `XZ`/`GW` codes plus actual
appointments; permission roles do not automatically identify approvers. Read
`skill://locode-flow/references/approval-flow-patterns.md` for the distinction.

`create-flow.userCode` identifies the actual flow creator; `submit-flow.userCode` identifies
the person handling this submission. Do not keep passing the applicant merely because they
created the flow. The authenticated user comes from the platform runtime context; `grantorUser`
is a separate delegation-source parameter, not a replacement for the handler or a way to grant
permission. Native task ownership and existing delegation relationships remain authoritative.

Read only the selected contracts: [create-flow](../nodes/gateway-workflow/create-flow.md),
[submit-flow](../nodes/gateway-workflow/submit-flow.md),
[view-flow](../nodes/gateway-workflow/view-flow.md),
[sql-write](../nodes/gateway-database/sql-write.md),
[sql-run](../nodes/gateway-database/sql-run.md) and
[call-module](../nodes/gateway-http/call-module.md).
Call the saved submodule by its real `optApiId`; pass its inputs through `requestParams`.
The submodule reads `__module_params`. Its `input` port orders execution and does not
populate those parameters from the incoming dataset.
Author canonical `.api.json` `kind/config` and declared ports; backend test graphs with
`type/callParams` are execution fixtures, not editor documents to copy verbatim.

`create-flow`, `submit-flow`, `view-flow` and `flow-query` use `input` to order execution.
Set business identities in config: `flowCode` for creation, `nodeInstId` for submission,
`flowInstId` for viewing, and `queryType/queryParams` for queries. Connecting a port does not
populate those fields. The `instance` output is the actual Java FlowInstance; use its getters
in internal scripts or the reflected `nodeId.flowInstId` path in typed formulas. Submission's
`nextNodeInstIds` is a direct list of next node IDs. `view` is a node array for `nodeList` and
`lastUpdateNode`, or an object for `flowGraph`. Output ports add no dataset wrapper; reference
the actual node dataset and its real fields.

## Verify the behavior

Check an activity unchanged outside the incremental window remains visible, explicit completion
updates its projection, an empty incremental result preserves active tasks, full reconciliation
closes true orphans, and parallel branches/repeated synchronization do not duplicate rows. Verify
business summary and operation history independently when required. A successful graph save or
zero editor problems is not evidence that actual users can handle tasks or that business and
workflow terminal states match. Use the existing readback and semantic-acceptance routes.
