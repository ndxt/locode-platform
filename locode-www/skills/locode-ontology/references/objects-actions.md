# Object and action modelling

Start from business terms and ownership, not one object per table. Separate authoritative objects, read projections, value types, and event/operation records. A workflow status projection is not automatically the lifecycle of the business document.

Record identity scope and source bindings. A physical primary key identifies a row; its business uniqueness across applications, tenants and business types requires evidence. A matching column name does not confirm a relationship or its cardinality. Preserve unknown cardinality as a review item rather than claiming one-to-one.

For each action, identify its target, input/output, preconditions, effects, risk, confirmation and audit requirements from business needs. The action guides later API/flow generation. Implementation binding is optional: leave it absent until an implementation exists; verify real contracts only when a binding is supplied. Missing implementations do not block model review or model publication. A query must not declare write effects even when unbound. Upsert/reconcile may be repeatable; append-only logging does not imply idempotency or tamper protection. Hidden or undiscoverable actions must not be made visible to help generation.

Example: stage5 has flowInfo keyed by FLOW_INST_ID, flowTask keyed by NODE_INST_ID and operationLog keyed by LOG_ID. Tasks and logs reference the flow projection; an operation may have no NODE_INST_ID. These are integration projections, not invented application/leave entities. The three sync/append templates perform writes and do not establish a formal approval lifecycle.

The authoritative machine-readable format is `locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json` in the platform repository, served by the backend as `/ontology/ontology-schema-v1.json`. Retrieve the exact server-side copy with `ontology_schema`; its HTTP source is `/app/ontology/meta/schema`. Do not maintain a second handwritten schema here. If the schema is unavailable, report structural validation pending.

## Incremental model editing

Keep storage fileId separate from the schema's semantic ontologyId; do not add root `id` or a
`definition` wrapper to carry it. Resolve storage identity using
`skill://locode/references/artifact-identity.md`. Existing path edits retain that identity.

When creating or updating an ontology document from a requirement document, do not emit the
whole model in one huge Write/Edit call. Write the document skeleton (objects with identifiers
and key fields) first, then add properties, actions, relations, and states through several
targeted edits. Keep each tool call payload small: streamed JSON arguments of many thousands of
characters are frequently corrupted before they reach the platform, and a corrupted call is
rejected without executing.
