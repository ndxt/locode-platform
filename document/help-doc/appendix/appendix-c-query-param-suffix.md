# 附录 C：查询参数语义后缀参考

在 Locode 平台中，元数据查询（query 节点）和 Elasticsearch 查询（esQuery 节点）的查询参数（queryParams / filterMap）采用统一的**参数名语义后缀**机制。参数名格式为：

```
字段名_语义后缀
```

其中语义后缀决定了查询条件的运算方式。例如：`userName_lk` 表示对 `userName` 字段进行模糊匹配，`age_gt` 表示对 `age` 字段进行大于比较。

> 注意：当参数名不含任何已知后缀时，默认为**等于（=）**语义；如果值是数组/集合，则自动转为 **IN** 语义。

---

## C.1 语义后缀完整列表

以下后缀在关系型数据库查询（query 节点的 queryParams）和 ES 查询（esQuery 节点的 filterMap）中语义一致：

| 后缀 | 含义 | 关系型数据库 SQL | ES 查询 |
|:----:|------|------------------|---------|
| （无后缀） | 等于 / IN | `field = :value` 或 `field IN (:value)`（值是数组时） | `term` / `terms`；空值时 `mustNot exists` |
| `_eq` | 等于（显式） | 同无后缀 | 同无后缀 |
| `_ne` | 不等于 | `field <> :value` | 值为空时 `must exists`；否则 `mustNot term` |
| `_gt` | 大于 | `field > :value` | `range` → `gt` |
| `_ge` | 大于等于 | `field >= :value` | `range` → `gte` |
| `_lt` | 小于 | `field < :value` | `range` → `lt` |
| `_le` | 小于等于 | `field <= :value` | `range` → `lte` |
| `_in` | 包含（IN） | `field IN (:value)` | `terms`；空值时 `mustNot exists` |
| `_ni` | 不包含（NOT IN） | `field NOT IN (:value)` | 值为空时 `must exists`；否则 `mustNot terms` |
| `_lk` | 模糊匹配（LIKE） | `field LIKE :value` | `wildcard` 查询 |
| `_nk` | 不模糊匹配（NOT LIKE） | `field NOT LIKE :value` | ES 不支持 |
| `_nv` | 为空（IS NULL） | `field IS NULL` | ES 不支持 |
| `_nn` | 不为空（IS NOT NULL） | `field IS NOT NULL` | ES 不支持 |
| `_bk` | 为空或空字符串 | `(field IS NULL OR field = '')` | ES 不支持 |
| `_ft` | 全文检索 | `MATCH(field) AGAINST(:value)`（仅 MySQL） | ES 不适用 |

---

## C.2 关系型数据库后缀详解

代码位置：`com.centit.support.database.jsonmaptable.GeneralJsonObjectDao.dealSuffixSql()`

### C.2.1 比较运算后缀

| 后缀 | 生成的 SQL 片段 | 说明 |
|:----:|-----------------|------|
| `_gt` | `fieldName > :paramName` | 大于 |
| `_ge` | `fieldName >= :paramName` | 大于等于 |
| `_lt` | `fieldName < :paramName` | 小于 |
| `_le` | `fieldName <= :paramName` | 小于等于 |
| `_ne` | `fieldName <> :paramName` | 不等于 |

### C.2.2 空值判断后缀

| 后缀 | 生成的 SQL 片段 | 说明 |
|:----:|-----------------|------|
| `_nv` | `fieldName IS NULL` | 为空（不使用参数值） |
| `_nn` | `fieldName IS NOT NULL` | 不为空（不使用参数值） |
| `_bk` | `(fieldName IS NULL OR fieldName = '')` | 为空或空字符串（不使用参数值） |

> 注意：`_nv`、`_nn`、`_bk` 后缀不使用参数值，只需要参数名即可。

### C.2.3 集合运算后缀

| 后缀 | 生成的 SQL 片段 | 说明 |
|:----:|-----------------|------|
| `_in` | `fieldName IN (:paramName)` | 包含 |
| `_ni` | `fieldName NOT IN (:paramName)` | 不包含 |

### C.2.4 模糊匹配后缀

| 后缀 | 生成的 SQL 片段 | 说明 |
|:----:|-----------------|------|
| `_lk` | `fieldName LIKE :paramName` | 模糊匹配，值需自行添加 `%` 通配符 |
| `_nk` | `fieldName NOT LIKE :paramName` | 不模糊匹配 |

### C.2.5 全文检索后缀

| 后缀 | 生成的 SQL 片段 | 说明 |
|:----:|-----------------|------|
| `_ft` | `MATCH(fieldName) AGAINST(:paramName)` | MySQL 全文索引检索 |

### C.2.6 默认行为（无后缀）

当参数名不含任何已知后缀时：
- 如果参数值是 `Collection` 或数组 → `fieldName IN (:paramName)`
- 否则 → `fieldName = :paramName`

---

## C.3 Elasticsearch 后缀详解

代码位置：`com.centit.search.service.Impl.ESSearcher.makeFilterCondition()`

ES 查询的 filterMap 参数使用与关系型数据库相同的后缀命名，但内部实现不同。所有过滤条件都通过 `BoolQuery` 的 `must` / `mustNot` 子句构建。

### C.3.1 支持的后缀

| 后缀 | ES 查询方式 | 空值处理 |
|:----:|------------|----------|
| `_gt` | `range` → `gt` | -- |
| `_ge` | `range` → `gte` | -- |
| `_lt` | `range` → `lt` | -- |
| `_le` | `range` → `lte` | -- |
| `_ne` | `mustNot term` | 空值时改为 `must exists`（字段存在即匹配） |
| `_ni` | `mustNot terms` | 空值时改为 `must exists` |
| `_lk` | `wildcard` | 支持通配符 `*` 和 `?` |
| `_in` / 无后缀 / `_eq` | 单值用 `term`，多值用 `terms` | 空值时改为 `mustNot exists`（字段不存在即匹配） |

### C.3.2 默认行为（无后缀）

ES 查询的默认后缀为 `_UN`（内部标记，非用户可见），实际走 `_in`/`_eq` 的 default 分支：
- 空值 → `mustNot exists`（排除字段存在的文档）
- 单个值 → `term` 精确匹配
- 多个值（数组）→ `terms` 多值匹配

### C.3.3 ES 与关系型数据库的差异

| 后缀 | 关系型数据库 | ES | 差异说明 |
|:----:|------------|-----|----------|
| `_nv` | 支持 `IS NULL` | 不支持 | ES 无 NULL 概念，用空值 `_in` 的反向代替 |
| `_nn` | 支持 `IS NOT NULL` | 不支持 | ES 用 `exists` 查询代替 |
| `_nk` | 支持 `NOT LIKE` | 不支持 | ES 无直接对应，可用 `_ne` 代替 |
| `_bk` | 支持 `IS NULL OR =''` | 不支持 | ES 无 NULL 概念 |
| `_ft` | MySQL 全文检索 | 不适用 | ES 使用 `queryWord` + `queryFields` 做全文检索 |
| 空值 | 正常处理 | 空值触发反向逻辑 | ES 中空值 `_ne` 变为"字段存在"，`_in` 变为"字段不存在" |

---

## C.4 使用示例

### 元数据查询（query 节点）

```json
{
  "queryParams": {
    "__type__": "list-as-map",
    "value": [
      { "key": "userName_lk", "template": "%${name}%" },
      { "key": "age_gt", "value": 18 },
      { "key": "status", "value": "active" },
      { "key": "department_in", "template": "=deptList" },
      { "key": "createTime_ge", "template": "${startDate}" },
      { "key": "createTime_lt", "template": "${endDate}" },
      { "key": "remark_nv" }
    ]
  }
}
```

生成的 SQL 条件等价于：
```sql
WHERE user_name LIKE :userName_lk
  AND age > :age_gt
  AND status = :status
  AND department IN (:department_in)
  AND create_time >= :createTime_ge
  AND create_time < :createTime_lt
  AND remark IS NULL
```

### ES 查询（esQuery 节点）

```json
{
  "filterMap": {
    "__type__": "list-as-map",
    "value": [
      { "key": "title_lk", "template": "*${keyword}*" },
      { "key": "status", "value": "published" },
      { "key": "price_ge", "value": 100 },
      { "key": "category_in", "template": "=categoryList" }
    ]
  }
}
```

等价 ES 查询：
```json
{
  "bool": {
    "must": [
      { "wildcard": { "title": "*keyword*" } },
      { "term": { "status": "published" } },
      { "range": { "price": { "gte": 100 } } },
      { "terms": { "category": ["cat1", "cat2"] } }
    ]
  }
}
```

---

## C.5 后缀速查表

| 后缀 | 含义 | 值类型 | 数据库支持 | ES 支持 |
|:----:|------|--------|:----------:|:-------:|
| （无） | 等于 / IN | `term` / `terms` | | | |
| `_gt` | 大于 | `range` → `gt` | | | |
| `_ge` | 大于等于 | `range` → `gte` | | | |
| `_lt` | 小于 | `range` → `lt` | | | |
| `_le` | 小于等于 | `range` → `lte` | | | |
| `_ne` | 不等于 | `mustNot term` | | | |
| `_ni` | 不包含 | `mustNot terms` | | | |
| `_lk` | 模糊匹配 | `wildcard` | | | |
```

---

## C.5 代码位置索引

| 组件 | 代码位置 |
|------|----------|
| 关系型数据库后缀处理 | `centit-persistence/centit-database/src/main/java/com/centit/support/database/jsonmaptable/GeneralJsonObjectDao.java` (dealSuffixSql 方法) |
| ES 后缀处理 | `centit-commons/centit-es-client/src/main/java/com/centit/search/service/Impl/ESSearcher.java` (makeFilterCondition 方法) |
| 元数据查询节点 | `locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/MetadataQueryOperation.java` |
| ES 查询节点 | `locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/EsQueryOperation.java` |
