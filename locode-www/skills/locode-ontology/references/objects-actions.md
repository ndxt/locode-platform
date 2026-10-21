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

Example: stage5 has flowInfo keyed by FLOW_INST_ID, flowTask keyed by NODE_INST_ID and operationLog keyed by LOG_ID. Tasks and logs reference the flow projection; an operation may have no NODE_INST_ID. These are integration projections, not invented application/leave entities. The three sync/append templates perform writes and do not establish a formal approval lifecycle.

The authoritative machine-readable format is `locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json` in the platform repository, served by the backend as `/ontology/ontology-schema-v1.json`. Retrieve the exact server-side copy with `ontology_schema`; its HTTP source is `/app/ontology/meta/schema`. Do not maintain a second handwritten schema here. If the schema is unavailable, report structural validation pending.

## Incremental model editing

For an existing live model in embedded ShenBi:

1. Resolve its actual storage fileId/path with `mcp__locode_file__read` (`fileType: "ontology"`).
   Keep that identity, application/module scope and semantic ontologyId unchanged.
2. Use workspace `Read` once for the entire current path, omitting offset/limit, before small
   `Edit` calls. Native `file_read` does not satisfy the workspace complete-read protection.
3. `Edit` uses automatic workspace synchronization. Pending synchronization is not saved;
   independently `mcp__locode_file__read` the original fileId and compare the intended fields,
   scope and native revision. Matching native content needs no additional artifact commit.
4. Use `mcp__locode_ontology__validate` and `mcp__locode_ontology__drift` for the saved module
   with its real applicationId/moduleId; repeated reads are not model changes or approval.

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
