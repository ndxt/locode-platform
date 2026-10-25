# 元数据更新 — Usage

## Output and API Response

The dataset stored under this node ID is the original `data` object or array, with generated values
filled in where applicable. It is not an affected-row count, a status object, or a fresh database
read. Internal operation statistics must not be relabeled as deleted rows.

For single-row delete/softDelete, construct a primary-key object from the real request fields with
a typed object template; do not pass the entire `__request_params` map. An ordinary three-node
delete can finish with `end.resultType: "state"` and no `returnData`. If a caller needs business
fields, explicitly project those fields in `end.returnData`; returning the whole write dataset can
echo request context, including platform-injected fields. No extra authentication or validation
node is needed for this output choice. See [response shapes](../../recipes/response-shapes.md).

## Relations

`relations` 按元数据中已定义的精确关系路径级联写入子表，例如 `["items", "items.details"]`，
语义与 `query.relations` 对应。仅与显式非零的 `withChildrenDeep` 互斥；
`withChildrenDeep: 0` 表示不按深度级联，可以与 `relations` 同时出现，按明确的关系路径处理。

- `relations` 缺省 = `withChildrenDeep=1` 的旧级联语义。
- `relations: []`（空数组）只更新根对象，不级联。
- `withChildrenDeep: 0` 且未配置 `relations` 时同样只更新根对象；省略深度的默认值仍为 1。
- 配置 `relations` 时会校验写权限；根对象与子对象主键在写入后回填到输出。
- 路径存在性、深度、数量与循环在写入前校验。

输入对象的子数据属性名必须与真实元数据关系名称逐段一致。例如关系为 `items`，
`data` 必须包含 `{ "items": [...] }`；请求若使用 `lines`，先用 `map` 转成 `items`。
`relations: ["items"]` 只选择关系，不会把 `lines` 自动改名；改为 `withChildrenDeep`
同样不会改名。缺少子数据时可能只保存根对象，不能以返回数组或 HTTP 成功证明级联成功。
经授权执行写入测试后，按返回主键回读主表和子表，核对行数、外键及字段值。

## tableId Resolution

`tableId` is the published metadata table id. For bound DB resources, use
the target `database-er-ai-table-context.metadataTableId` when the index and table context have
`classification: "metadata_backed"`. Use the `database-er-ai-context` index only to locate the
target table context file.

Do not read ER raw graph JSON, module `table-design`, or old `__db` / `__meta` sidecars to infer
this value. If metadata was just synchronized, refresh/re-read the derived index and target table
context and then use its `metadataTableId`.

Never use the API document id, Gateway node id, generated short DB table id for an already synced
table, parent/display id such as `table:USERS`, `physicalTableId`, physical id such as
`<resourceId>:users`, or `draftTableId`.
