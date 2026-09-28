# Locode API Gateway Schema

Use this reference before writing or reviewing a Gateway API JSON document.

## Top-Level Shape

An API document is a JSON object:

- `id`: stable actual API id used by page `callGateway.gatewayFileId`; for new files it must also be the real workspace/backend `fileId`.
- `name`: user-facing API name.
- `type`: must be `api-gateway`.
- `meta`: API runtime metadata; `meta.taskType` decides which backend context roots exist.
- `params`: optional request defaults/debug values; not a replacement for the MCP input contract.
- `extProps`: full runtime metadata, including the canonical input/output contract below.
- `nodes`: ordered Gateway nodes.
- `edges`: connections between node handles.

## Runtime Meta

### Shared API documentation and discovery metadata

Generate these fields from the actual graph, resolved table metadata and confirmed requirements.
On edits, update affected members and retain all unrelated extProps members: saving a non-null
JSON column replaces the entire column.

- `meta.optDesc`: business purpose, applicable situations, known synonyms and limitations.
- `meta.fakeData`: mock/example text matching the confirmed response; encode JSON examples as a
  JSON string in this field. Examples do not prove actual behavior or define missing constraints.
- `extProps.params`: query/path/cookie/header descriptor array with `paramName`, `paramIn`, `type`,
  `description`, `required` and supported JSON Schema constraints. Auth headers are platform-owned,
  never business parameters. Do not overwrite descriptors with top-level debug `params`.
- `extProps.requestBody`: `{ required, schema }` for an object body. MCP exposes this as
  `inputSchema.properties.body`; do not add another body wrapper inside the schema or duplicate
  body fields in the query descriptor array.
- `extProps.responses`: descriptors with `statusCode` and `schema` for actual business payloads
  returned by `end`, without an invented extra transport envelope. Preserve pagination, record
  IDs, enums, units and relevant error/partial-result semantics.
- `extProps['x-agent'].execution.effect`: `read` only for verified reads including callees/remote
  work; `write` for save, approval, workflow transition, notification or other effects. If
  unresolved, omit and report uncertainty. HTTP method/name cannot prove effect or idempotency.

Documentation and MCP share these canonical fields. `/dde/meta/{optApiId}` dynamically builds an
`ApiDocView` from the formal API version; it is not a persisted OpenAPI document and does not read
draft-only changes. Formal records are not proof of publication: this GET does not filter by
publishTime. Reading documentation does not require a new publication. Do not create or refresh
`extProps.swagger/openapi` snapshots. Temporary
OpenAPI inference/export is a derived view only; review its candidates before changing the contract.

Example extProps body contract (replace fields with the actual application contract):

```json
{
  "requestBody": {
    "required": true,
    "schema": {
      "type": "object",
      "properties": { "projectId": { "type": "string", "description": "目标项目 ID" } },
      "required": ["projectId"],
      "additionalProperties": false
    }
  },
  "responses": [{ "statusCode": "200", "schema": { "type": "object", "properties": { "projectId": { "type": "string" } } } }],
  "x-agent": { "execution": { "effect": "write" } }
}
```

Read back the saved draft and compare complete extProps, optDesc and fakeData. Publishing and role authorization follow
the existing lifecycle; do not auto-publish for this check. After legitimate publication, verify
`/dde/meta/mcp-tools/{optApiId}` with the intended business user. Missing metadata is an explicit
unresolved item, never a reason to invent fields. Business assistants operate through DDE APIs,
not raw SQL or workflow definitions. Optional ontology evidence never grants execution permission.

### Business assistant parameter cards

Declare business attachment references as `type: "string", format: "locode-file-id"` when the API
expects an existing platform file ID. The card uploads through the platform file service and submits
that ID; a chat attachment is not a business binding. Raw file/multipart APIs still use their native
page flow. Do not replace the backend's file ownership or business validation with this format.

Conditional required fields can use JSON Schema `if/then/else`: `if.properties` may contain only
`const`/`enum` comparisons on declared scalar fields, `if.required` must name those same fields,
and each branch may only add `required` names already declared in that object. The original API
must enforce the same business condition. Other conditional logic remains unsupported by the card
and uses a suitable published business page rather than silently dropping validation.

Object selectors are derived from actual authorized read results. Their field names may identify
declared scalar IDs or scalar-ID arrays through object paths such as `body.productId`; array-index
paths are unsupported. Keep the original request-body schema and binding metadata; do not flatten
the body merely to fit a selector. Changing prices, stock and workflow state remain subject to
normal backend validation even when the selected object ID is still visible.

### Execution configuration

- `meta.moduleId` selects the actual business permission module. Preserve it when editing; when
  a target module is specified, resolve and use its real id. A workspace folder does not select
  a permission module. Omitting it uses the application's common module.
- `meta.taskType` selects the request context roots described below.
- For state-changing APIs such as create, update, delete, SQL write, and inventory deduction, set
  `meta.exitWhenError: true`. Use `false` only for explicit best-effort or batch-tolerant flows.
- `exitWhenError: true` stops the flow only after a node returns an error response or throws an
  exception that is treated as an error. It does not convert a `check` node's failed-row output into
  an error by itself.
- For atomic business writes, also set `meta.transactionErrorPolicy: "rollbackOnError"`.
  `exitWhenError` alone does not roll back a normal `end` node returning `resultType: "error"`.
  Omitting the transaction policy uses the platform's `commitPartial` default. Preserve an
  explicitly intended partial/batch commit policy; do not claim rollback across independently
  committed resources, external services, or explicit commit nodes. Verify failure after a write
  by checking persisted data, not only the returned error code.

## Required Nodes

Every API must include:

- `start`: declares `config.httpMethod` and `config.path`.
- `end`: declares the returned data through `config.resultType` and `config.returnData`.

Common processing nodes:

- `define-data`: creates an intermediate dataset or save payload from JSONTransformer-compatible
  values.
- `assignment`: mutates a writable dataset for derived fields, defaults, merge, append, delete, and
  next-code assignment.
- `script`: transforms Gateway context roots such as `__request_params`, `__request_body`, or previous node variables.
- `query`, `update`, `sql-query`, `sql-write`: use when the business API should bind real metadata or database logic.

Use the exact node-contract links in `SKILL.md` for common nodes. If the node kind or path is
unknown, select it from `references/nodes/index.md`. Read each selected node's contract and make
its `config` follow the listed props, port ids, and max-instance limits; do not load unused contracts.

## Edge Rules

- Each edge has `id`, `source`, `target`, and optional handles.
- `source` and `target` must be existing node ids.
- Connect request/data flow from `start` through processing nodes to `end`.
- Keep ids readable, for example `edge-start-script`.
- Node ids are backend dataset variable names. Use expression-safe ids matching `[A-Za-z_][A-Za-z0-9_]*`, for example `node_query`; do not use hyphens like `node-query`.
- `sourceHandle` must be one of the source node contract's output port ids, and `targetHandle`
  must be one of the target node contract's input port ids. Read each selected node's `Ports`
  section before writing edges; handles are not interchangeable. For example, `sql-query` outputs
  `rows`, not `result`.
- Branch editor JSON stores conditions on the branch node. Branch outgoing edges set
  `sourceHandle` to a condition id or `else`; do not put `expression` on edges.
- Except for `branch`, a node has at most one outgoing edge. For normal multi-step logic, connect
  nodes serially, for example `start -> sql-run -> script -> sql-run -> end`.
- Do not connect multiple edges to the same `target + targetHandle`. If two upstream values are
  needed, merge them in an upstream data-shaping node such as `define-data` / `assignment`, or a
  `script` node when expressions are not enough, and connect one edge to the
  downstream input handle.
- When `end.config.returnData` uses `{ "__type__": "variable" }` to return an upstream node result, `value` is the upstream node `id` only, for example `node_query`. Do not write `node_query.result`; output handles belong on edges.

## Context Root Access

- GET (`meta.taskType: "G"`) and DELETE (`"D"`): read request/default params from `__request_params`.
- POST/PUT object payloads (`"P"` / `"U"` with `meta.requestBodyType: "obj"`): read payload fields from `__request_body`.
- POST/PUT file payloads (`"P"` / `"U"` with `meta.requestBodyType: "file"`): read upload data from `__request_file`.
- HTTP metadata roots `__request_url_params`, `__request_headers`, and `__request_cookies` are available for HTTP task types.
- Current login context is already present: read current user fields from `__session_user` and
  login metadata such as the top unit from `__session_login`. Do not use legacy `__session.*`, and
  do not add `session-data` just to read session fields.
- Timer (`"T"`): read default params from `__request_params`.
- Message trigger (`"M"`): read message content from `__queue_message`.
- Sub route (`"S"`): read call parameters from `__module_params`; inherited `__request_params`, headers, cookies, and session may also be present.
