# Locode API Gateway Schema

Use this reference before writing or reviewing a Gateway API JSON document.

## Top-Level Shape

An API document is a JSON object:

- `id`: stable 8-character lowercase hex API id used by page `callGateway.gatewayFileId`; for new files it must also be the real workspace/backend `fileId`.
- `name`: user-facing API name.
- `type`: must be `api-gateway`.
- `params`: optional request parameter descriptions.
- `nodes`: ordered Gateway nodes.
- `edges`: connections between node handles.

## Required Nodes

Every API must include:

- `start`: declares `config.httpMethod` and `config.path`.
- `end`: declares the returned data through `config.resultType` and `config.returnData`.

Common processing nodes:

- `data-definition`: defines mock or fixed data while designing.
- `script`: transforms `request.query`, `request.body`, or previous variables.
- `query`, `update`, `sql-query`, `sql-write`: use when the business API should bind real metadata or database logic.

Read `references/nodes/index.md` before choosing processing nodes. After choosing a node kind, read that node's contract file and make its `config` follow the listed props, port ids, and max-instance limits.

## Edge Rules

- Each edge has `id`, `source`, `target`, and optional handles.
- `source` and `target` must be existing node ids.
- Connect request/data flow from `start` through processing nodes to `end`.
- Keep ids readable, for example `edge-start-script`.
- Node ids are backend dataset variable names. Use expression-safe ids matching `[A-Za-z_][A-Za-z0-9_]*`, for example `node_query`; do not use hyphens like `node-query`.
- When `end.config.returnData` uses `{ "__type__": "variable" }` to return an upstream node result, `value` is the upstream node `id` only, for example `node_query`. Do not write `node_query.result`; output handles belong on edges.

## Request Access

- GET query params: `request.query`.
- POST body params: `request.body`.
- Detail id: read from `request.query.id` or a normalized params object.
- Mutation data: read from `request.body`.
