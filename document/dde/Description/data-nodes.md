# 数据服务节点

所属领域：dde。更新日期：2026-10-14；当前Java/Gateway合同为真源。保留调用表和阅读示例，原运行实现叙述由源码替代；算子全集不由旧章节数量限定。


数据服务节点提供对平台元数据表、自定义 SQL、Elasticsearch、Redis 以及外部 HTTP 服务的读写能力,并支持手动事务控制。所有节点实现均位于 `bizopt/data/` 目录下,对应的节点类型(nodeType)分别为: query、update、sqlQuery、sqlRun、sqlWrite、commit、http、esQuery、esWrite、redisRead、redisWrite。

---

## 4.5.1 query -- 元数据查询节点

### 功能说明

query 节点基于平台的元数据表(meta table)进行数据查询。元数据表是平台通过数据建模工具定义的业务表,引擎会自动完成对象关系映射(ORM),将查询结果转换为结构化的数据对象。支持单条查询(get)和列表查询(list)两种模式,列表查询支持分页。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `tableId` | string | 是 | -- | 元数据表 ID,对应平台数据建模中的表定义 |
| `queryType` | string | 否 | `get` | 查询类型: `get`(单条记录) / `list`(列表) |
| `desensitize` | boolean | 否 | false | 是否对敏感字段进行脱敏处理 |
| `withChildrenDeep` | number | 否 | 1 | 级联查询深度,仅 queryType=get 时有效,0 表示不查子表 |
| `relations` | array<string> | 否 | -- | queryType=get 时按精确路径加载子表，例如 `items`、`items.details`；与显式 `withChildrenDeep` 互斥，空数组只查询根对象 |
| `pageNo` | number | 否 | 1 | 页码,仅 queryType=list 时有效 |
| `pageSize` | number | 否 | 20 | 每页记录数,仅 queryType=list 时有效 |
| `isReturnPageInfo` | boolean | 否 | false | 是否返回分页信息(总记录数、总页数等),仅 queryType=list 时有效 |
| `isAppendRequestParams` | boolean | 否 | false | 是否将 HTTP 请求参数追加到查询条件中 |
| `queryParams` | list-as-map | 否 | -- | 查询参数 MAP,支持分页参数 pageNo 和 pageSize |

**queryParams 参数名语义后缀:**

queryParams 中每项的 key 支持语义后缀格式 `字段名_语义后缀`,例如 `userName_lk` 表示对 userName 字段进行模糊匹配。详细后缀说明参见附录 C。

list-as-map 中每项的结构为:

```json
{
  "key": "参数名(可带语义后缀)",
  "template": "模板表达式,优先级高于 value",
  "value": "常量值"
}
```

### 配置示例

**示例 1: 查询单条记录(get 模式)**

```json
{
  "nodeId": "query_user",
  "nodeType": "query",
  "callParams": {
    "tableId": "T_USER_INFO",
    "queryType": "get",
    "withChildrenDeep": 2,
    "queryParams": {
      "__type__": "list-as-map",
      "value": [
        {
          "key": "userCode",
          "value": "requestParams.userCode"
        }
      ]
    }
  }
}
```

返回数据: 单条对象,包含主表字段及级联子表数据。

需要只加载指定关系时使用 `relations`，不要同时配置 `withChildrenDeep`：

```json
{
  "relations": ["items", "items.details"]
}
```

```json
{
  "userCode": "U001",
  "userName": "张三",
  "email": "zhangsan@example.com",
  "roles": [
    { "roleCode": "ADMIN", "roleName": "管理员" }
  ]
}
```

**示例 2: 分页列表查询(list 模式)**

```json
{
  "nodeId": "query_orders",
  "nodeType": "query",
  "callParams": {
    "tableId": "T_ORDER",
    "queryType": "list",
    "pageNo": 1,
    "pageSize": 20,
    "isReturnPageInfo": true,
    "isAppendRequestParams": true,
    "desensitize": false,
    "queryParams": {
      "__type__": "list-as-map",
      "value": [
        {
          "key": "status",
          "value": "requestParams.status"
        },
        {
          "key": "createTime_ge",
          "value": "requestParams.startDate"
        }
      ]
    }
  }
}
```

返回数据:

- 当 `isReturnPageInfo=true` 时,返回 `PageQueryResult` 结构:

```json
{
  "objList": [
    { "orderId": "ORD001", "orderNo": "202506150001", "status": "pending" }
  ],
  "pageDesc": {
    "pageNo": 1,
    "pageSize": 20,
    "totalRows": 156
  }
}
```

- 当 `isReturnPageInfo=false` 时,返回 JSON 数组。

---

## 4.5.2 update -- 元数据更新节点

### 功能说明

update 节点基于平台的元数据表进行数据写入操作,支持新增、修改、删除、合并、软删除和乐观锁更新六种操作类型。引擎根据元数据表定义自动处理字段映射、主键生成和关联表操作。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `tableId` | string | 是 | -- | 元数据表 ID |
| `updateType` | string | 否 | `new` | 操作类型,见下表 |
| `withChildrenDeep` | number | 否 | 1 | 级联更新深度；0 表示不按深度级联 |
| `relations` | array<string> | 否 | -- | 按精确关系路径级联更新，例如 `items`、`items.details`；仅与显式非零的 `withChildrenDeep` 互斥，允许与 0 并存；空数组只更新根对象 |
| `data` | variable | 是 | -- | 操作数据,使用 variable 格式引用数据集 |

**updateType 取值说明:**

| 值 | 说明 |
|----|------|
| `new` | 新增,插入一条新记录,主键自动生成 |
| `update` | 更新,根据主键更新已有记录 |
| `delete` | 删除,根据主键物理删除记录 |
| `merge` | 合并,记录存在则更新,不存在则新增(UPSERT) |
| `softDelete` | 软删除,将记录标记为已删除 |
| `updateWithVersion` | 乐观锁更新,带版本号校验防止并发冲突 |

### 配置示例

**示例 1: 新增记录**

```json
{
  "nodeId": "update_new_user",
  "nodeType": "update",
  "callParams": {
    "tableId": "T_USER_INFO",
    "updateType": "new",
    "data": {
      "__type__": "variable",
      "value": "requestParams"
    }
  }
}
```

**示例 2: 合并写入(UPSERT)**

```json
{
  "nodeId": "update_merge_product",
  "nodeType": "update",
  "callParams": {
    "tableId": "T_PRODUCT",
    "updateType": "merge",
    "withChildrenDeep": 1,
    "data": {
      "__type__": "variable",
      "value": "productData"
    }
  }
}
```

**示例 3: 乐观锁更新**

```json
{
  "nodeId": "update_inventory",
  "nodeType": "update",
  "callParams": {
    "tableId": "T_INVENTORY",
    "updateType": "updateWithVersion",
    "data": {
      "__type__": "variable",
      "value": "inventoryData"
    }
  }
}
```

返回数据: 保持输入对象/数组形态，包含自动生成的主键等信息。

---

## 4.5.3 sqlQuery -- SQL 查询节点

### 功能说明

sqlQuery 节点用于执行自定义 SQL 查询语句。与 query 节点不同,sqlQuery 不依赖元数据表定义,可以直接编写任意 SQL 进行查询,灵活性更高。支持参数驱动 SQL、分页查询和离线文件导出。

输入仅允许单条只读 SELECT/WITH。SQL 进入节点时会去掉一个可选的末尾语句分号及尾部注释，
字符串/标识符中的分号不删除，工件原文不改写；分页、总数查询和导出使用规范化后的同一句 SQL。
参数驱动 SQL 翻译后再次按同一规则检查。真实多语句、DML/DDL、写 CTE 和 SELECT INTO 仍拒绝；
含分号且无法按现有 SQL 词法器确定边界的特殊转义、嵌套/可执行注释等歧义写法保持拒绝。
这次放行复用现有词法器的普通单/双引号、反引号及非嵌套块注释；`--` 后只认 ASCII 空白。
不额外推断 Oracle 替代引号、PostgreSQL dollar quote 或受会话配置影响的反斜杠转义。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `databaseId` | string | 是 | -- | 数据库资源 ID |
| `querySql` | string | 是 | -- | SQL 查询语句,支持参数驱动 SQL |
| `firstRowAsObject` | boolean | 否 | false | 仅返回首行作为对象(非数组),与 isPaging 互斥 |
| `offlineFile` | boolean | 否 | false | 是否将结果导出为离线文件,与 isPaging 互斥 |
| `offlineFileFormat` | string | 否 | `csv` | 离线文件格式: `csv` / `json` / `excel`,offlineFile=true 时有效 |
| `isPaging` | boolean | 否 | false | 是否启用分页 |
| `pageNo` | number | 否 | 1 | 页码,isPaging=true 时有效 |
| `pageSize` | number | 否 | 20 | 每页记录数,isPaging=true 时有效 |
| `isReturnPageInfo` | boolean | 否 | false | 是否返回分页信息,isPaging=true 时有效 |
| `fetchSize` | number | 否 | 驱动默认 | JDBC ResultSet fetch size |
| `limit` | number | 否 | -- | 单次节点最大读取行数，超过时按截断/限额语义处理 |
| `timeoutSeconds` | number | 否 | API deadline | JDBC 查询超时时间（秒），与 API deadline 取较小值 |
| `isAppendRequestParams` | boolean | 否 | false | 是否将请求参数自动注入查询条件 |
| `queryParams` | list-as-map | 否 | -- | 查询参数 |
| `extraFilters` | list-as-map | 否 | -- | 额外过滤条件,用于替换 SQL 中的 `{condition}` 占位符 |

**参数驱动 SQL 语法:**

querySql 字段支持 `:paramName` 形式的命名参数占位符,引擎会自动将 queryParams 中的参数绑定到对应占位符。

SQL 分页的 `pageNo/pageSize` 可配置在节点顶层或 `queryParams` 中，不必重复。顶层非 null 值
经求值后写入最终参数 Map，覆盖 `queryParams` 的同名值；省略顶层字段、仅使用 `queryParams`
仍有效。两处均未提供时默认第 1 页、每页 20 条。

当 `isPaging=true` 时，`pageNo` 可作为批次序号、`pageSize` 作为批大小。流程可以在每批处理
后递增 `pageNo`，直到返回行数小于 `pageSize`；查询应提供稳定排序，数据持续变化时建议使用
业务键游标或 `offlineFile`。

### 配置示例

**示例 1: 基本参数查询**

```json
{
  "nodeId": "sqlquery_orders",
  "nodeType": "sqlQuery",
  "callParams": {
    "databaseId": "DB_MAIN",
    "querySql": "SELECT order_no, customer_name, amount FROM t_order WHERE status = :status ORDER BY create_time DESC",
    "queryParams": {
      "__type__": "list-as-map",
      "value": [
        {
          "key": "status",
          "value": "requestParams.status"
        }
      ]
    }
  }
}
```

返回数据: JSON 数组,每个元素为一行查询结果。

**示例 2: 单条记录查询**

```json
{
  "nodeId": "sqlquery_user",
  "nodeType": "sqlQuery",
  "callParams": {
    "databaseId": "DB_MAIN",
    "querySql": "SELECT * FROM t_user WHERE user_code = :userCode",
    "firstRowAsObject": true,
    "queryParams": {
      "__type__": "list-as-map",
      "value": [
        {
          "key": "userCode",
          "value": "requestParams.userCode"
        }
      ]
    }
  }
}
```

返回数据: 单个 JSON 对象(非数组)。

**示例 3: 分页查询**

```json
{
  "nodeId": "sqlquery_report",
  "nodeType": "sqlQuery",
  "callParams": {
    "databaseId": "DB_REPORT",
    "querySql": "SELECT * FROM t_report WHERE create_time >= :startDate {condition}",
    "isPaging": true,
    "isReturnPageInfo": true,
    "queryParams": {
      "__type__": "list-as-map",
      "value": [
        {
          "key": "startDate",
          "value": "requestParams.startDate"
        }
      ]
    },
    "extraFilters": {
      "__type__": "list-as-map",
      "value": [
        {
          "key": "category",
          "value": "requestParams.category"
        }
      ]
    }
  }
}
```

返回数据(isReturnPageInfo=true):

```json
{
  "objList": [ { "id": 1, "name": "报表A" } ],
  "pageDesc": { "pageNo": 1, "pageSize": 20, "totalRows": 50 }
}
```

**示例 4: 离线文件导出**

```json
{
  "nodeId": "sqlquery_export",
  "nodeType": "sqlQuery",
  "callParams": {
    "databaseId": "DB_MAIN",
    "querySql": "SELECT * FROM t_large_data WHERE create_time >= :startDate",
    "offlineFile": true,
    "offlineFileFormat": "excel",
    "queryParams": {
      "__type__": "list-as-map",
      "value": [
        {
          "key": "startDate",
          "value": "requestParams.startDate"
        }
      ]
    }
  }
}
```

返回数据: FileDataSet,包含文件名、文件大小和文件流。

---

## 4.5.4 sqlRun -- SQL 执行节点

### 功能说明

sqlRun 节点用于执行数据变更类 SQL 语句(INSERT、UPDATE、DELETE)或 DDL 语句。支持单条执行和批量执行两种模式。与 sqlQuery 的区别在于: sqlQuery 用于只读查询,sqlRun 用于数据变更操作。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `databaseId` | string | 是 | -- | 数据库资源 ID |
| `runSql` | string | 是 | -- | 要执行的 SQL 语句,非批量时支持参数驱动 SQL |
| `isBatch` | boolean | 否 | false | 是否批量执行 |
| `isAppendRequestParams` | boolean | 否 | false | 是否将请求参数注入,仅非批量时有效 |
| `runParams` | 对象或数组 | 是 | -- | 执行参数: 非批量时为对象,批量时为数组 |
| `runParamTypes` | 静态对象 | 否 | -- | 参数名到 `CLOB` 的映射；字符串或 null，支持重复绑定 |

显式 `CLOB` 参数按目标数据库绑定：PostgreSQL（含海量 PG 兼容连接）的文本列使用字符流和 `VARCHAR` 空值，其他数据库使用 JDBC CLOB。空字符串沿用显式 CLOB 的 null 语义；普通参数仍由公共 JDBC 转换逻辑处理。字符流在执行结束或异常时关闭，算子不自行提交或回滚事务。

### 配置示例

**示例 1: 单条 UPDATE**

```json
{
  "nodeId": "sqlrun_update_status",
  "nodeType": "sqlRun",
  "callParams": {
    "databaseId": "DB_MAIN",
    "runSql": "UPDATE t_order SET status = :status, update_time = NOW() WHERE order_id = :orderId",
    "isBatch": false,
    "runParams": {
      "status": "completed",
      "orderId": "ORD001"
    }
  }
}
```

返回数据: 影响行数。

**示例 2: 批量 INSERT**

```json
{
  "nodeId": "sqlrun_batch_insert",
  "nodeType": "sqlRun",
  "callParams": {
    "databaseId": "DB_MAIN",
    "runSql": "INSERT INTO t_log (log_id, action, operator) VALUES (:logId, :action, :operator)",
    "isBatch": true,
    "runParams": [
      { "logId": "L001", "action": "login", "operator": "U001" },
      { "logId": "L002", "action": "query", "operator": "U001" },
      { "logId": "L003", "action": "export", "operator": "U002" }
    ]
  }
}
```

返回数据: 总影响行数。批量执行时引擎会对数组中每个对象分别执行一次 SQL,在同一个批次中完成。

**示例 3: DDL 操作**

```json
{
  "nodeId": "sqlrun_ddl",
  "nodeType": "sqlRun",
  "callParams": {
    "databaseId": "DB_MAIN",
    "runSql": "CREATE TABLE IF NOT EXISTS t_temp (id VARCHAR(32) PRIMARY KEY, data TEXT)",
    "isBatch": false,
    "runParams": null
  }
}
```

---

## 4.5.5 sqlWrite -- SQL 写入节点

### 功能说明

sqlWrite 节点提供结构化的数据写入能力,支持 insert(插入)、merge(合并)和 update(更新)三种写入方式。与 update 节点的区别在于: sqlWrite 直接操作数据库表,不依赖元数据 ORM,且支持灵活的字段映射。支持整体提交(事务)和逐条提交两种模式。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明                                                 |
|--------|------|------|--------|----------------------------------------------------|
| `databaseId` | string | 是 | -- | 数据库资源 ID                                           |
| `tableId` | string | 是 | -- | 目标元数据表 ID                                          |
| `writeType` | string | 否 | `merge` | 写入类型: `insert` / `merge` / `update` / `insertIgnore`   |
| `saveAsWhole` | boolean | 否 | false | 是否作为整体事务提交。true: 所有记录作为一个事务; false: 逐条提交,出错不影响其他记录 |
| `resultTag` | string | 否 | `__rmdb_writer_result` | 写入结果标记字段名,saveAsWhole=false 时有效。成功写入 "T",失败写入 "F"  |
| `resultMsgTag` | string | 否 | `__rmdb_writer_result_msg` | 写入结果消息标记字段名,saveAsWhole=false 时有效                  |
| `batchSize` | number | 否 | 1000 | 整体提交时 JDBC batch 大小，范围 1-10000；不改变 saveAsWhole 的事务语义 |
| `transactionMode` | string | 否 | 由 saveAsWhole 推导 | `flow` 或 `batch`；显式配置时可控制批次提交边界 |
| `errorPolicy` | string | 否 | 由 saveAsWhole 推导 | `stop` 或 `continue`；`flow + continue` 非法 |
| `data` | variable | 是 | -- | 写入数据,使用 variable 格式引用数据集                           |
| `fieldMap` | list-as-map | 否 | -- | 字段映射,定义源数据字段到目标表字段的映射关系                            |

**fieldMap 字段映射说明:**

fieldMap 使用 list-as-map 格式。如果不指定 fieldMap,引擎会按字段名自动匹配。

```json
{
  "__type__": "list-as-map",
  "value": [
    {
      "key": "目标表字段名",
      "template": "源数据字段名或表达式(=开头表示计算值)",
      "value": "常量值"
    }
  ]
}
```

### 配置示例

**示例 1: 简单插入**

```json
{
  "nodeId": "sqlwrite_insert",
  "nodeType": "sqlWrite",
  "callParams": {
    "databaseId": "DB_MAIN",
    "tableId": "t_order",
    "writeType": "insert",
    "saveAsWhole": true,
    "data": {
      "__type__": "variable",
      "value": "orderData"
    },
    "fieldMap": {
      "__type__": "list-as-map",
      "value": [
        { "key": "order_id", "template": "orderId" },
        { "key": "order_no", "template": "orderNo" },
        { "key": "amount", "template": "totalAmount" }
      ]
    }
  }
}
```

返回数据: 整体提交时返回成功写入的记录数;逐条提交时返回成功数和失败数。

**示例 2: 带字段映射的合并写入**

```json
{
  "nodeId": "sqlwrite_merge",
  "nodeType": "sqlWrite",
  "callParams": {
    "databaseId": "DB_MAIN",
    "tableId": "t_customer",
    "writeType": "merge",
    "saveAsWhole": true,
    "resultTag": "mergeResult",
    "data": {
      "__type__": "variable",
      "value": "customerSource"
    },
    "fieldMap": {
      "__type__": "list-as-map",
      "value": [
        { "key": "customer_id", "template": "custId" },
        { "key": "customer_name", "template": "custName" },
        { "key": "contact_phone", "template": "phone" },
        { "key": "register_time", "template": "=NOW()" },
        { "key": "status", "template": "=1" }
      ]
    }
  }
}
```

**示例 3: 逐条更新**

```json
{
  "nodeId": "sqlwrite_update",
  "nodeType": "sqlWrite",
  "callParams": {
    "databaseId": "DB_MAIN",
    "tableId": "t_product_price",
    "writeType": "update",
    "saveAsWhole": false,
    "resultTag": "updateResult",
    "resultMsgTag": "updateMsg",
    "data": {
      "__type__": "variable",
      "value": "priceList"
    },
    "fieldMap": {
      "__type__": "list-as-map",
      "value": [
        { "key": "product_id", "template": "productId" },
        { "key": "price", "template": "newPrice" },
        { "key": "update_time", "template": "=NOW()" }
      ]
    }
  }
}
```

返回数据: 逐条提交时,每条记录会附加 resultTag 和 resultMsgTag 字段标识该条记录的执行结果。

---

## 4.5.6 commit -- 事务控制节点

### 功能说明

commit 节点用于手动控制数据库事务,支持提交(commit)和回滚(rollback)操作。可以对所有数据库执行全局事务控制,也可以针对指定的数据库列表进行事务控制。在需要跨多个数据库操作节点保证数据一致性的场景下使用。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `optType` | string | 否 | `commit` | 操作类型: `commit`(提交) / `rollback`(回滚) |
| `databaseType` | string | 否 | `list` | 数据库范围: `all`(所有数据库) / `list`(指定数据库列表) |
| `databaseCodes` | string[] | 条件 | -- | 数据库代码列表,databaseType=list 时必填 |

### 配置示例

**示例 1: 提交所有数据库事务**

```json
{
  "nodeId": "commit_all",
  "nodeType": "commit",
  "callParams": {
    "optType": "commit",
    "databaseType": "all"
  }
}
```

**示例 2: 回滚指定数据库事务**

```json
{
  "nodeId": "commit_rollback",
  "nodeType": "commit",
  "callParams": {
    "optType": "rollback",
    "databaseType": "list",
    "databaseCodes": ["DB_MAIN", "DB_LOG"]
  }
}
```

### 典型事务控制流程

```
update_001 (扣除库存)
  |
  v
update_002 (创建订单)
  |
  v
update_003 (扣减账户余额)
  |
  v
branch_001 (判断余额是否充足)
  |
  +-- 余额不足 --> commit_rollback (回滚事务)
  |                  |
  |                  v
  |              results_error (返回余额不足提示)
  |
  +-- 余额充足 --> commit_commit (提交事务)
                     |
                     v
                 results_success (返回下单成功)
```

注意事项:

- 手动事务控制需要确保 commit 节点在所有可能的执行路径上都能被到达,避免事务挂起。
- branch 节点的每个分支都应该有对应的 commit 节点(提交或回滚)。
- 跨数据库事务需要考虑分布式事务的一致性问题。

---

## 4.5.7 http -- HTTP 服务调用节点

### 功能说明

http 节点用于调用外部 HTTP(S) REST 服务或 Web Service(SOAP)。支持 GET、POST、PUT、DELETE 四种 HTTP 方法,支持 JSON、Form、Multipart、File、SOAP 等多种请求体格式。可通过服务资源 ID 引用在平台资源管理中预先配置的服务地址和认证信息。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `httpServiceId` | string | 是 | -- | HTTP 服务资源 ID,在平台资源管理中配置 |
| `method` | string | 否 | `post` | HTTP 请求方法: `get` / `post` / `put` / `delete` |
| `url` | string | 是 | -- | 相对 URL 路径,相对于 httpServiceId 配置的基础地址 |
| `timeOut` | number | 否 | 300000 | 超时时间,单位毫秒,默认 5 分钟 |
| `autoUnpack` | boolean | 否 | false | 是否自动解包返回数据。当返回 JSON 格式为 {code,message,data} 结构时自动提取 data |
| `returnAsFile` | boolean | 否 | false | 是否将响应作为文件返回,仅 method=get 时有效 |
| `inheritParameter` | boolean | 否 | false | 是否继承上游请求参数 |
| `parameters` | list-as-map | 否 | -- | 请求参数 |
| `inheritHeader` | boolean | 否 | false | 是否继承上游请求头(仅 x-auth-token 和 accept-language) |
| `headers` | list-as-map | 否 | -- | 自定义请求头 |
| `inheritCookie` | boolean | 否 | false | 是否继承上游 Cookie |
| `cookies` | list-as-map | 否 | -- | 自定义 Cookie |
| `bodyType` | string | 否 | -- | 请求体类型: `multipart` / `file` / `json` / `form` / `soap`,仅 POST/PUT 有效 |
| `fileFieldName` | string | 否 | `file` | 文件上传时的表单字段名,仅 bodyType=file 或 multipart 时有效 |
| `file` | file | 否 | -- | 文件数据,仅 bodyType=file 或 multipart 时有效 |
| `body` | template | 否 | -- | 请求体内容,仅 POST/PUT 有效 |

### 配置示例

**示例 1: POST JSON 请求**

```json
{
  "nodeId": "http_post_json",
  "nodeType": "http",
  "callParams": {
    "httpServiceId": "SVC_EXTERNAL_API",
    "method": "post",
    "url": "/api/v1/orders",
    "autoUnpack": true,
    "inheritParameter": true,
    "bodyType": "json",
    "body": {
      "__type__": "template",
      "value": "orderData"
    }
  }
}
```

返回数据: 当 autoUnpack=true 时,直接返回远程服务响应中的 data 部分;否则返回完整响应。

**示例 2: GET 请求并返回文件**

```json
{
  "nodeId": "http_get_file",
  "nodeType": "http",
  "callParams": {
    "httpServiceId": "SVC_FILE_SERVER",
    "method": "get",
    "url": "/files/report.xlsx",
    "returnAsFile": true,
    "parameters": {
      "__type__": "list-as-map",
      "value": [
        {
          "key": "reportId",
          "value": "requestParams.reportId"
        }
      ]
    }
  }
}
```

返回数据: FileDataSet 对象,包含文件名、大小和文件流。

**示例 3: 带认证头的 PUT 请求**

```json
{
  "nodeId": "http_put",
  "nodeType": "http",
  "callParams": {
    "httpServiceId": "SVC_EXTERNAL_API",
    "method": "put",
    "url": "/api/v1/users/{userId}",
    "inheritHeader": true,
    "headers": {
      "__type__": "list-as-map",
      "value": [
        {
          "key": "X-Custom-Header",
          "value": "custom-value"
        }
      ]
    },
    "bodyType": "json",
    "body": {
      "__type__": "template",
      "value": "userData"
    }
  }
}
```

**示例 4: SOAP Web Service 调用**

```json
{
  "nodeId": "http_soap",
  "nodeType": "http",
  "callParams": {
    "httpServiceId": "SVC_SOAP_SERVICE",
    "method": "post",
    "url": "GetUserInfo:Input",
    "bodyType": "soap",
    "body": {
      "__type__": "template",
      "value": "soapParams"
    }
  }
}
```

SOAP 模式下,url 格式为 `actionName:inputName`,引擎会自动构建 SOAP XML 请求体并解析 XML 响应。

---

## 4.5.8 esQuery -- Elasticsearch 查询节点

### 功能说明

esQuery 节点用于查询 Elasticsearch 索引数据。支持全文检索关键字查询、字段过滤、排序、分页和搜索结果高亮。当未指定查询关键字时,默认执行 matchAll 查询。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `databaseId` | string | 是 | -- | Elasticsearch 数据库资源 ID |
| `index` | string | 是 | -- | 查询的索引名 |
| `queryWord` | string | 否 | -- | 查询关键字,为空时执行 matchAll 查询 |
| `minimumShouldMath` | number | 否 | 0 | 最小匹配数量百分比,如 75 表示至少匹配 75% 的词项 |
| `highlightColor` | color | 否 | 红色 | 高亮显示颜色 |
| `filterMap` | list-as-map | 否 | -- | 过滤条件,参数名支持语义后缀(同 queryParams,参见附录 C) |
| `queryFields` | list-as-map | 否 | -- | 查询字段列表,key 为字段名,value 为 true/false 表示是否高亮显示 |
| `sortFields` | list-as-map | 否 | -- | 排序字段,key 为字段名,value 为 `ASC` 或 `DESC` |
| `pageNo` | number | 否 | 1 | 页码 |
| `pageSize` | number | 否 | 20 | 每页数量 |

### 配置示例

**示例 1: 全文检索**

```json
{
  "nodeId": "esquery_search",
  "nodeType": "esQuery",
  "callParams": {
    "databaseId": "ES_MAIN",
    "index": "articles",
    "queryWord": "分布式数据库",
    "minimumShouldMath": 75,
    "highlightColor": "#FF0000",
    "filterMap": {
      "__type__": "list-as-map",
      "value": [
        {
          "key": "category",
          "value": "requestParams.category"
        },
        {
          "key": "publishDate_ge",
          "value": "requestParams.startDate"
        }
      ]
    },
    "queryFields": {
      "__type__": "list-as-map",
      "value": [
        { "key": "title", "value": "true" },
        { "key": "content", "value": "true" },
        { "key": "author", "value": "false" }
      ]
    },
    "sortFields": {
      "__type__": "list-as-map",
      "value": [
        { "key": "publishDate", "value": "DESC" }
      ]
    },
    "pageNo": 1,
    "pageSize": 20
  }
}
```

返回数据:

```json
{
  "objList": [
    {
      "title": "<span style='color:#ff0000'>分布式</span><span style='color:#ff0000'>数据库</span>架构设计",
      "content": "本文介绍<span style='color:#ff0000'>分布式</span>系统的...",
      "author": "张三",
      "category": "技术"
    }
  ],
  "pageDesc": {
    "pageNo": 1,
    "pageSize": 20,
    "totalRows": 35,
    "pageTotal": 2
  }
}
```

**示例 2: 无关键字查询(matchAll)**

```json
{
  "nodeId": "esquery_all",
  "nodeType": "esQuery",
  "callParams": {
    "databaseId": "ES_MAIN",
    "index": "products",
    "filterMap": {
      "__type__": "list-as-map",
      "value": [
        {
          "key": "status",
          "value": "=1"
        }
      ]
    },
    "sortFields": {
      "__type__": "list-as-map",
      "value": [
        { "key": "createTime", "value": "DESC" }
      ]
    },
    "pageNo": 1,
    "pageSize": 50
  }
}
```

---

## 4.5.9 esWrite -- Elasticsearch 写入节点

### 功能说明

esWrite 节点用于向 Elasticsearch 索引写入数据,支持插入、更新、删除和合并(UPSERT)四种操作。支持批量操作,引擎会自动构建 BulkRequest 提升写入性能。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `databaseId` | string | 是 | -- | Elasticsearch 数据库资源 ID |
| `index` | string | 是 | -- | 索引名 |
| `optType` | string | 否 | `insert` | 操作类型: `insert` / `update` / `delete` / `merge` |
| `documentId` | string | 是 | -- | insert/update/merge 时为数据中的主键字段名; delete 时为要删除的文档 ID |
| `data` | template | 条件 | -- | 写入数据,insert/update/merge 时必填 |

### 配置示例

**示例 1: 插入文档**

```json
{
  "nodeId": "eswrite_insert",
  "nodeType": "esWrite",
  "callParams": {
    "databaseId": "ES_MAIN",
    "index": "articles",
    "optType": "insert",
    "documentId": "articleId",
    "data": {
      "__type__": "template",
      "value": "articleData"
    }
  }
}
```

articleData 中的 articleId 字段将作为文档 ID。

**示例 2: 合并写入(UPSERT)**

```json
{
  "nodeId": "eswrite_merge",
  "nodeType": "esWrite",
  "callParams": {
    "databaseId": "ES_MAIN",
    "index": "products",
    "optType": "merge",
    "documentId": "productId",
    "data": {
      "__type__": "template",
      "value": "productData"
    }
  }
}
```

合并写入时,引擎先检查文档是否存在: 存在则更新,不存在则插入。

**示例 3: 删除文档**

```json
{
  "nodeId": "eswrite_delete",
  "nodeType": "esWrite",
  "callParams": {
    "databaseId": "ES_MAIN",
    "index": "articles",
    "optType": "delete",
    "documentId": "ART_20250615_001"
  }
}
```

返回数据:

```json
{
  "success": 5,
  "errorCount": 0,
  "insertCount": 3,
  "updateCount": 2
}
```

批量写入时,如果有失败的记录,返回数据中会额外包含 `errorData` 字段,记录失败文档 ID 和错误原因。

---

## 4.5.10 redisRead -- Redis 读取节点

### 功能说明

redisRead 节点用于从 Redis 中读取指定 key 的数据。读取到的字符串数据会自动进行 JSON 解析,因此写入时的数据格式应为 JSON 字符串。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `databaseId` | string | 是 | -- | Redis 数据库资源 ID |
| `key` | string | 是 | -- | 要读取的数据 key |

### 配置示例

```json
{
  "nodeId": "redis_read",
  "nodeType": "redisRead",
  "callParams": {
    "databaseId": "REDIS_MAIN",
    "key": "session:user:U001"
  }
}
```

返回数据: Redis 中存储的值经过 JSON 解析后的对象。如果 key 不存在,返回错误提示。

---

## 4.5.11 redisWrite -- Redis 写入节点

### 功能说明

redisWrite 节点用于向 Redis 写入数据。数据会自动序列化为 JSON 字符串存储,并支持设置过期时间。过期时间单位支持秒、分钟、小时和天。

### callParams 参数说明

| 参数名 | 类型 | 必填 | 默认值 | 说明 |
|--------|------|------|--------|------|
| `databaseId` | string | 是 | -- | Redis 数据库资源 ID |
| `key` | string | 是 | -- | 数据的 key |
| `expireTime` | number | 否 | 30 | 数据有效期数值 |
| `expireTimeUnit` | string | 否 | `D` | 有效期单位: `S`(秒) / `M`(分钟) / `H`(小时) / `D`(天) / `N`(永不过期) |
| `data` | template | 是 | -- | 写入数据 |

### 配置示例

**示例 1: 写入带过期时间的数据**

```json
{
  "nodeId": "redis_write",
  "nodeType": "redisWrite",
  "callParams": {
    "databaseId": "REDIS_MAIN",
    "key": "session:user:U001",
    "expireTime": 30,
    "expireTimeUnit": "M",
    "data": {
      "__type__": "template",
      "value": "sessionData"
    }
  }
}
```

**示例 2: 写入永不过期的数据**

```json
{
  "nodeId": "redis_write_permanent",
  "nodeType": "redisWrite",
  "callParams": {
    "databaseId": "REDIS_MAIN",
    "key": "config:system",
    "expireTimeUnit": "N",
    "data": {
      "__type__": "template",
      "value": "systemConfig"
    }
  }
}
```

返回数据: 写入成功返回 1。
