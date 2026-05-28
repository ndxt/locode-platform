# Locode API Checklist

Use this checklist before finalizing Gateway API JSON.

- API has stable 8-character lowercase hex `id` and user-facing `name`.
- `type` is exactly `api-gateway`.
- Gateway node choices were made from `references/nodes/index.md`.
- Detailed node contracts were read only for the node kinds actually used.
- `nodes` and `edges` are arrays.
- One `start` node exists.
- One `end` node exists.
- `start.config.httpMethod` is valid and uppercase.
- `start.config.path` starts with `/`.
- Every edge references existing source and target node ids.
- Single-table metadata `query`/`update` APIs have a corresponding `locode-db` metadata table.
- Physical-only grey tables use SQL or were synced to metadata first; metadata-only grey tables were treated as metadata with a missing physical table warning.
- Metadata `query`/`update` nodes use `config.tableId` from a real metadata table id, and generated table ids are 8-character lowercase hex values.
- No `query`/`update` node uses `table:<NAME>`, `graph.tableIds[]`, `draftTableId`, or a physical table id as `config.tableId`.
- Single-table list/detail APIs use `query` unless a special requirement says otherwise.
- Single-table create/update/delete APIs use `update`; create/update defaults to `updateType: "merge"` when possible.
- Cross-table or join queries use `sql-query`.
- Script nodes have `config.variableName` and `config.code`.
- Query API returns `objList` and `pageDesc`.
- Detail API accepts or derives an `id`.
- Save API reads `request.body`.
- Delete API reads `request.body.id` or `request.body.ids`.
- API response shapes match `references/recipes/response-shapes.md` when the API is consumed by generated pages.
- Output is JSON only unless the user asked for other artifacts.
