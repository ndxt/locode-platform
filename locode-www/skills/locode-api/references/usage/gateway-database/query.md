# 元数据查询 — Usage

## Single-object parameter sources

`queryType: "get"` selects one object by the metadata primary key; it does not require an HTTP
GET API. Use raw metadata primary key fields in `queryParams`, without list-filter suffixes.
Explicit templates may read `__request_body`, prior node datasets or `__request_params`.
For example, a PUT chain can read its previous record before updating it:

```json
{
  "tableId": "<metadataTableId>",
  "queryType": "get",
  "isAppendRequestParams": false,
  "queryParams": {
    "id": { "__type__": "template", "value": "=__request_body.id" }
  }
}
```

Replace `id` with the actual metadata primary key. A prior dataset can supply the key through a
template such as `=prior_record.id`; connect its producer before this query. `isAppendRequestParams`
only merges URL `__request_params`; it does not supply body or prior dataset fields. Keep it false
when those URL values should not participate in the lookup.

For a standard detail GET whose URL keys already match the metadata primary key, omit duplicate
`queryParams` and set `isAppendRequestParams: true`. The detail recipe is a convenient parameter
binding for that scenario, not a restriction on every `get` node. The single-object result may be
returned directly or consumed by later nodes according to the API's purpose.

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
