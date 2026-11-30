---
name: locode-api
description: Creates, edits, validates and explains Locode Gateway APIs, CRUD/data shaping, page callGateway targets, canonical request/response metadata, mock examples and dynamic Swagger documentation.
---

# Locode API

Create, review or explain Gateway API contracts. Load only the route needed below, then only
references used by that route. Keep the user's output format and length limit; an explanation
needs no generation report or future-action checklist unless requested.

In Web/virtual /workspace, use the host's resource reader and exact skill://locode-api/ URI plus
the linked references/... path. Do not guess server names or local paths. Use a suggested URI
on a 404; list the matching resource directory only when a route does not identify the file.

## Minimal native implementation

Use the fewest nodes that express the confirmed business behavior through native operators,
metadata CRUD, `map`, `append`, `define-data`, `assignment`, branches and supported SQL. A semantic ontology
action does not require a new API; reuse its actual native implementation or existing artifact.
Do not recreate authentication, generic input checks, workflow state guards or transaction handling
already enforced by the selected platform capability. Do not add generic security branches, request
idempotency keys/tables or format/legality-validation subgraphs by default. Keep confirmed business
rules and selected components' required parameters, including stable synchronization keys, quality
checks and scan-completeness gates. A missing native capability is a concrete gap to report, not
a reason to invent extra platform infrastructure. Preserve honest handling of unknown results.
For the authenticated user, target tenant or login record, see the Context Roots section of
[Value expressions](references/value-expressions.md).
Do not generate permission-check or tenant-matching nodes, branches, or Script guards that duplicate
platform authorization. In particular, never require the login tenant to equal the target API tenant.
One login can open applications in different tenants. Read the current user when a business field needs it.

Prefer native operators for a clear, small graph. When native composition poorly fits the business
logic, supported Script can be used without an extra approval or a special user phrase. Verify its
actual runtime/dataset contract and keep the change within the task; preserve unrelated existing
Script nodes.

Choose data shaping by purpose: `map` projects one main input into a new dataset; `append`
adds or changes fields in an existing target; `define-data` assembles a new structure from
request/session/prior datasets. `assignment` changes another already existing dataset or its
field: never target the current assignment node itself, and use `define-data` for a new dataset.
Read the [data-shaping recipe](references/recipes/data-shaping-define-assignment.md) when needed.

## Choose the task

- **Contract concepts, field locations or dynamic Swagger documentation:** read
  [api-contract-metadata.md](references/api-contract-metadata.md) only. No application discovery,
  graph schema, database context or save workflow is needed without a concrete target.
- **Review or enrich an existing API's metadata:** read
  [api-contract-workflow.md](references/api-contract-workflow.md) and its canonical metadata reference.
  For a requested batch add [batch-contract-audit.md](references/batch-contract-audit.md).
- **Available typed HTTP API delegation chosen for the task, or an already bound writer child:** read
  [typed-api-delegation.md](references/typed-api-delegation.md). The parent reads the work-order
  route and required live evidence; the child reads its selected graph contracts. Do not preload
  the authoring workflow, graph schema and every node reference in the delegating parent.
- **Create/edit a Gateway graph:** read
  [api-authoring-workflow.md](references/api-authoring-workflow.md), for unfamiliar discovery, authoring or persistence details. Reuse current contracts; it is not
  a mandatory second reading pass. Use locode-db for real metadata identity, locode-page for consumers,
  and locode-flow for standalone approval workflows.
- **Workflow business integration or data integration/governance:** use the matching scene in
  [api-authoring-workflow.md](references/api-authoring-workflow.md); load only that recipe and
  the node contracts it actually uses.
- **Inspect a particular node:** read only its advertised contract; use
  [nodes/index.md](references/nodes/index.md) when the exact category/path is unknown.
- **Semantic/runtime acceptance:** read [semantic-acceptance.md](references/semantic-acceptance.md)
  and the application's confirmed requirements. Structural success alone is not acceptance.

Preserve existing IDs, permissions, unrelated metadata and verified behavior. Inference is a
candidate, not a confirmed business rule. Follow the selected workflow's save/readback and runtime
boundaries. Response contracts describe the actual HTTP payload, including its existing platform
envelope; confirm the active output mode through the canonical metadata reference.
Preserve exact Long primary-key strings end to end. Confirm the real wire representation before
declaring integer-only response schemas; see the canonical metadata reference for safe-number and
decimal-string rules.
For Script runtime/dataset questions, consult the current
[script node contract](references/nodes/gateway-data-proc/script.md) and the selected query or
create-flow contract before accessing JavaBean datasets. Graal receives live Java objects, not
HTTP JSON; keep its access rules separate from typed template/formula reflection.
Reuse scoped authorization and actual tool contracts; requested read-only inspection needs
no invented extra confirmation. Never execute business writes merely to explain documentation.
