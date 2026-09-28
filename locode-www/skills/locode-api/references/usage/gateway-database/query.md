# 元数据查询 — Usage

## Relations

`relations`（仅 `queryType=get`）按元数据中已定义的精确关系路径加载子表，例如
`["items", "items.details"]`。它与 `withChildrenDeep` 互斥：显式配置两者会失败。

- `relations` 缺省 = `withChildrenDeep=1` 的旧级联语义（向下加载一层子表）。
- `relations: []`（空数组）只返回根对象，不级联。
- `queryType=list` 不级联，`relations` 无效。
- 路径存在性、最大深度、数量与循环在访问数据库前校验（`MetaRelationPathUtil.validate`）。访问或
  写入无权限的子表关系会被数据范围守卫拒绝。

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
