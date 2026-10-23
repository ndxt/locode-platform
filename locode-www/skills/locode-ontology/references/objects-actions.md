# Object and action modelling

Start from business terms and ownership, not one object per table. Separate authoritative objects, read projections, value types, and event/operation records. A workflow status projection is not automatically the lifecycle of the business document.

Record stable semantic identity, scope and known source bindings. A requirements object may have no business key or properties yet; never invent a key from the first column. A physical primary key identifies a row; its business uniqueness across applications, tenants and business types requires evidence. A matching column name does not confirm a relationship or its cardinality. Preserve unknown cardinality as a review item rather than claiming one-to-one.

For each action, identify its target and known input/output, preconditions, effects and relevant business security needs. Risk, confirmation, policy, audit and idempotency details are optional design information, not mandatory model-publication configuration; never invent them to satisfy a check. The action guides later API/flow generation. Implementation binding is optional: leave it absent until an implementation exists; verify real contracts only when a binding is supplied. Missing implementations do not block model review or model publication. A query description that declares write effects produces a warning to clarify the business meaning; the model does not authorize writes. Upsert/reconcile may be repeatable; append-only logging does not imply idempotency or tamper protection. Hidden or undiscoverable actions must not be made visible to help generation.

An action does not require a new Gateway API. Reuse the actual native capability or existing
artifact under its supported `implementation.kind` (`workflow`, `metaobject`, `function` or
`dde-api`), rather than generating one API per semantic action. A workflow binding retains its
real `flowCode`; supply `startApiId` only when an actual custom start API is used, never to make
the binding look complete. Check the current native execution entry separately; a model binding
does not create an employee runtime endpoint or grant access.

`implementation` is optional implementation-tracking information, not executable configuration.
For a newly verified binding use the canonical identity: `dde-api` with the actual `optApiId`,
`workflow` with `flowCode`, `function` with `functionRef`, or the documented `metaobject` shape.
A `dde-api` binding may include `nodeId` to locate the implementation inside that authorized
Gateway artifact. Node-level evidence does not show that calling the entire API implements the
action; check its actual semantics separately. Do not use the Gateway palette payload
`kind: "gateway-node"` as a new ontology binding or rename a storage `gatewayFileId` to a runtime
`optApiId` without independently resolving the real identity.

Preserve supplied implementation clues, including unknown kinds, extra fields and incomplete
bindings, exactly until a supported correction is evidenced. The shared report marks these as
non-blocking `ONT-IMPL-407` **实现关联待核实 / Implementation association needs verification**
warnings. This concerns supplied association evidence and does not mean the action is
unimplemented; an absent association does not produce this warning. These clues are neither
verified implementations nor execution receipts. Do not delete the association, replace it with an invented API or silently
convert its identity to make diagnostics disappear. Report what remains to be checked; leave an
implementation absent when nothing is known.

`ONT-SEM-109` reports the action target object and the policy's object separately, using their
business names and stable IDs. A legitimate cross-object association may be retained, such as
checking permission on the owning business document before writing an operation record. Review
the intended business relationship and the object used by the actual authorization check; do
not change or remove a shared policy merely to make the object IDs equal. The model declaration
does not itself grant access or execution permission.

Example: stage5 has flowInfo keyed by FLOW_INST_ID, flowTask keyed by NODE_INST_ID and operationLog keyed by LOG_ID. Tasks and logs reference the flow projection; an operation may have no NODE_INST_ID. These are integration projections, not invented application/leave entities. The three sync/append templates perform writes and do not establish a formal approval lifecycle.

The authoritative machine-readable format is `locode-www/packages/schema/contracts/ontology/ontology-schema-v1.json`, exported with the shared validator as `@shenbi/schema/ontology`. Retrieve this bundled contract with `ontology_schema` before authoring; it does not request a backend Schema. The IDE, ShenBi tools and standalone Skill CLI execute the same TypeScript document rules. Its `x-diagnostic-severity` and `x-diagnostic-code` annotations identify technical tracking checks that require review rather than block requirements design. Do not maintain a second handwritten schema or validator. If the shared contract is unavailable, report document validation pending.

## Incremental model editing

For an existing live model in embedded ShenBi:

1. Resolve its actual storage fileId/path with `mcp__locode_file__read` (`fileType: "ontology"`).
   Keep that identity, application/module scope and semantic ontologyId unchanged.
2. Use workspace `Read` once for the entire current path, omitting offset/limit, before small
   `Edit` calls. Native `file_read` does not satisfy the workspace complete-read protection.
3. `Edit` uses automatic workspace synchronization. Pending synchronization is not saved;
   independently `mcp__locode_file__read` the original fileId and compare the intended fields,
   scope and native revision. Matching native content needs no additional artifact commit.
4. Use `mcp__locode_ontology__validate` for the module's shared TypeScript document checks
   with its real applicationId/moduleId. Confirm the report's input hash, rules version and
   revisions describe the same native readback, rather than unsaved or unsynchronized text.
   Request `mcp__locode_ontology__drift` separately when checking implementations or changed
   requirement sources; it uses available authorized workspace entries and cached bodies,
   loading uncached content through the existing file reader. Repair core errors and repeat
   after edits; retain unresolved associations and their evidence needs. Neither check proves
   approval, publication or business execution.

The current `artifact_validate`, `artifact_diff` and `artifact_stage` batch schemas do not accept
ontology. Do not relabel it as another type or stage/commit again after an observed native save.
`ontology_candidates` only discovers candidates; `ontology_query_draft`, `ontology_transition_draft`
and `ontology_approval_draft` generate downstream fragments from approved designs. They cannot
edit or approve the model. Use those generators only for their selected, supported route;
an approval prerequisite is not resolved by repeatedly calling the generator.

Keep storage fileId separate from the schema's semantic ontologyId; do not add root `id` or a
`definition` wrapper to carry it. Resolve storage identity using
`skill://locode/references/artifact-identity.md`. Existing path edits retain that identity.

When creating or updating an ontology document from a requirement document, do not emit the
whole model in one huge Write/Edit call. Write the document skeleton (objects with stable semantic
identifiers and names) first, then add properties, actions, relations, and states through several
targeted edits. Keep each tool call payload small: streamed JSON arguments of many thousands of
characters are frequently corrupted before they reach the platform, and a corrupted call is
rejected without executing.
