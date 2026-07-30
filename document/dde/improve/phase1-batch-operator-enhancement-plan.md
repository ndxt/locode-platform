# 第一阶段：规则输入与 SQL 批处理算子重设计方案

> 状态：**正式上线前的契约重设计评审稿，未实施代码改动**
> 日期：2026-07-30
> 范围：`check`、`desensitize`、`query`、`update`、`sqlQuery`、`sqlWrite`
> 前提：项目尚未正式上线，不保留旧参数和旧输出兼容层，优先保证职责清楚、契约一致和实现简洁。
> 产品边界：这些算子用于研发数据治理工具等项目，项目规则、策略和处理结果存放在项目数据库中，Locode 核心不增加数据治理业务模型。

## 1. 核心决策

### 1.1 主数据字段统一使用 `data`

所有节点都使用 `data` 表示主要输入或主要输出，不再同时使用 `rows`、`result`、`targetData` 等名称。

基础结果结构：

```json
{
  "data": [],
  "rejected": [],
  "errors": [],
  "page": null,
  "summary": {}
}
```

字段按节点需要出现，不要求返回无意义的空字段：

| 字段 | 说明 |
| --- | --- |
| `data` | 节点的主要成功结果；所有节点统一使用这个字段 |
| `rejected` | 输入数据本身不满足规则或无法写入的记录；仅检查和写入节点需要 |
| `errors` | 规则、策略、资源、SQL 或系统执行错误摘要 |
| `page` | 页码、批次续取信息；仅查询节点需要 |
| `summary` | 数量、耗时、提交批次、截断等摘要 |

因此：

- `query/sqlQuery` 查询结果放在 `data`，不使用 `rows`；
- `check/desensitize` 处理后的数据放在 `data`；
- `sqlWrite/update` 成功写入或回填主键后的数据放在 `data`；
- file 模式的 `sqlQuery.data` 是文件描述对象，而不是另设顶层 `file`。

这样做的原因是 `data` 表示数据通道，不绑定 SQL 的行概念：同一份 envelope 可以在查询、规则检查、脱敏和写入之间直接传递；`page` 只描述查询位置和续取状态，`summary` 只描述执行统计。`mode=one` 也返回长度为 0 或 1 的 `data` 数组，避免调用方同时处理 Map 和 Array 两种结果类型。

### 1.2 三类节点分工

```text
元数据业务对象通道
  query  ⇄ update
  支持关系、级联、字典、版本、软删除
  面向单个或少量业务对象

SQL 批数据通道
  sqlQuery → sqlWrite
  不支持关系和级联
  面向大量扁平数据的分批读取和批量装载

纯数据转换通道
  check → desensitize
  不读写数据库、不控制分页、不提交事务
  只处理上游传入的一批数据
```

### 1.3 只有 `sqlQuery/sqlWrite` 增加批处理能力

| 节点 | 是否增加批处理参数 | 原因 |
| --- | --- | --- |
| `query` | 否 | 元数据对象查询支持关系和级联，主要用于详情和普通列表；保留常规分页即可 |
| `update` | 否 | 元数据对象写入需要级联、版本和软删除；应使用流程级事务处理少量业务对象 |
| `check` | 否 | 处理上游当前批次；批次边界由 sqlQuery 或流程编排决定 |
| `desensitize` | 否 | 处理上游当前批次；不应自行分页或拆分项目数据 |
| `sqlQuery` | 是 | 负责把大数据按批次或文件读取出来 |
| `sqlWrite` | 是 | 负责把一批扁平数据高效写入单表 |

推荐的大数据处理流程：

```text
[sqlQuery 第 N 批]
       ↓ data
[check]
       ↓ data/rejected
[desensitize]
       ↓ data
[sqlWrite]
       ↓ summary
[循环下一批]
```

因此，`query/update` 不增加 `chunkSize`、部分提交或逐条错误恢复等批处理开关。把这些开关加入支持级联的元数据操作，会把“业务对象事务”与“扁平数据装载事务”混在一起；批量研发场景改用 `sqlQuery → ... → sqlWrite`，职责和失败语义更清楚。

## 2. 统一契约规范

### 2.1 节点不原地修改输入

`check/desensitize` 只读取输入 `data` 并返回新结果，不使用 `leftValue` 回写上游变量。

好处：

- 分支间不会互相污染；
- 失败后可以使用原输入重试；
- 同一批数据可以同时用于检查、统计、存档和脱敏；
- 避免二次脱敏或重复追加校验字段；
- 测试只比较输入和输出，不依赖隐藏副作用；
- 后续可以安全并行处理不同分支。

实现约束：

- 对行 Map 做浅复制；
- 暂不支持通过路径修改深层嵌套字段；
- 大数据由 sqlQuery 分批输入，避免一次复制全量数据；
- 原始敏感数据不应被 API results 节点返回，不再需要时由流程显式释放引用。

### 2.2 错误结构

```json
{
  "rowNo": 23,
  "key": { "id": "..." },
  "stage": "validate | transform | query | write | cascade | version",
  "code": "RULE_EVALUATION_ERROR",
  "message": "规则执行失败"
}
```

原则：

- 默认不返回完整原始行；
- 默认不返回被检查或脱敏的原值；
- `key` 使用主键或调用方指定业务键；
- `message` 面向开发调试，但不能包含连接密码和敏感参数；
- 错误详情有数量上限，summary 中的错误总数不截断。

### 2.3 统一资源授权

新增 `DataResourceAccessGuard`：

1. 从 `DataOptContext.fetchTopUnit()` 取得当前租户；
2. 检查 `tableId/databaseId` 存在；
3. 按现有策略检查资源归属和共享范围；
4. 检查当前应用已经绑定资源；
5. 区分只读和可写授权；
6. 禁止节点参数覆盖 `topUnit`；
7. `system` 规则公共不代表所有 `system` 数据资源都公共。

## 3. `check` 重设计

### 3.1 职责

`check` 对当前输入数据执行规则，返回通过数据、拒绝数据、执行错误和规则统计。它不负责读取项目规则表，也不保存质量结果。

项目规则由上游 `query/sqlQuery/http` 读取后传入。

### 3.2 参数

```json
{
  "data": { "__type__": "variable", "value": "sqlQueryNode.data" },
  "platformRuleIds": ["RULE_REQUIRED", "RULE_EMAIL"],
  "metadataTableIds": ["table-id"],
  "rules": { "__type__": "variable", "value": "projectRules.data" },
  "errorPolicy": "stop",
  "errorLimit": 100,
  "includePassedData": true,
  "includeRejectedData": true,
  "includeRejectedValue": false
}
```

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `data` | 是 | 当前批次的对象或数组 |
| `platformRuleIds` | 否 | 平台 DataCheckRule ID |
| `metadataTableIds` | 否 | 引用 MetaColumn 上绑定的规则 |
| `rules` | 否 | 完整输入规则，可来自项目数据库或内联 JSON |
| `errorPolicy` | 否 | `stop\|continue`；只控制规则执行异常，不控制数据是否通过 |
| `errorLimit` | 否 | 最大错误详情数，默认 100 |
| `includePassedData` | 否 | 是否返回通过记录，默认 true |
| `includeRejectedData` | 否 | 是否返回未通过记录，默认 true |
| `includeRejectedValue` | 否 | 是否返回失败字段原值，默认 false |

至少配置一种规则来源。没有 `ruleSource`：对应输入存在即启用，减少输入和枚举状态不一致。

### 3.3 输入规则结构

```json
{
  "ruleKey": "email-format-v1",
  "ruleName": "邮箱格式",
  "checkField": "email",
  "ruleFormula": "isEmpty(checkValue) or contains(checkValue, '@')",
  "params": {},
  "faultMessage": "邮箱格式不正确",
  "severity": "error",
  "nullAsPass": false
}
```

内部 `CheckRuleSpec`：

```text
ruleKey, ruleName, checkField, ruleFormula,
params, faultMessage, severity, nullAsPass,
source, sourceTenant
```

公式继续使用受限 `VariableFormula`，不允许任意 Java、文件、网络、反射或进程调用。

### 3.4 system 公共规则

`ConstValueRepo.SYSTEM_TENANT_TOP_UNIT = "system"`。

| 当前租户 | 可执行规则 |
| --- | --- |
| 普通租户 `T1` | `TOP_UNIT = T1` 或 `TOP_UNIT = system` |
| 普通租户 `T2` | `TOP_UNIT = T2` 或 `TOP_UNIT = system` |
| `system` | `TOP_UNIT = system` |

实现：

1. 新增 `listRulesByIdsForExecution(ruleIds, currentTopUnit)`；
2. 普通租户使用 `ruleId_in + topUnit_in[current, system]`；
3. system 当前租户只查询 system；
4. 普通租户可以执行 system 规则，但不能修改或删除；
5. 不允许执行其他普通租户规则；
6. 同一 `ruleKey` 多个定义直接报重复，不隐式覆盖。

### 3.5 输出

```json
{
  "data": [],
  "rejected": [
    {
      "rowNo": 2,
      "data": { "id": "2", "email": "bad-value" },
      "violations": [
        {
          "ruleKey": "email-format-v1",
          "field": "email",
          "message": "邮箱格式不正确",
          "severity": "error"
        }
      ]
    }
  ],
  "errors": [],
  "summary": {
    "inputCount": 100,
    "passedCount": 90,
    "rejectedCount": 10,
    "errorCount": 0,
    "ruleStats": []
  }
}
```

数据不满足规则进入 `rejected`，不是系统 `errors`。公式错误、规则缺失、规则重复属于 `errors`。

## 4. `desensitize` 重设计

### 4.1 职责

`desensitize` 对当前批次应用输入策略，返回新的脱敏数据。它不读取策略表、不修改上游数据、不持久化策略和审计。

### 4.2 参数

```json
{
  "data": { "__type__": "variable", "value": "checkNode.data" },
  "policies": { "__type__": "variable", "value": "policyQuery.data" },
  "errorPolicy": "stop",
  "errorLimit": 100
}
```

策略：

```json
[
  { "field": "phone", "rule": "phone" },
  { "field": "idCard", "rule": "id_card" },
  { "field": "email", "rule": "email" }
]
```

只保留：`data`、`policies`、`errorPolicy`、`errorLimit`。

不保留 `targetData/desensitizeFields/policySource/copyMode` 等重复概念。

### 4.3 策略模型和执行

`DesensitizePolicy`：

```text
field, rule, params, version
```

第一阶段支持：

```text
chinese_name, id_card, phone, address,
email, bank_card, account, password
```

执行：

1. 处理数据前一次性校验全部策略；
2. 未知策略直接作为配置错误，不静默忽略；
3. 字段不存在或值类型不能处理时进入 errors；
4. 对行 Map 做浅复制后脱敏；
5. 正常结果放入 data；
6. errors 不包含原始敏感值；
7. summary 返回输入数、成功数、脱敏字段数和错误数。

`hash/tokenize/encrypt` 涉及密钥和可逆性，不混入第一阶段固定遮蔽规则，后续单独设计。

### 4.4 输出

```json
{
  "data": [],
  "errors": [],
  "summary": {
    "inputCount": 100,
    "successCount": 100,
    "maskedFieldCount": 300,
    "errorCount": 0
  }
}
```

## 5. `query`：元数据业务对象查询

### 5.1 定位

`query` 用于查询元数据业务对象，支持明确选择的关联关系，但不承担大数据批量抽取。

典型用途：

- 查询一个资产、标准、规则或问题单；
- 查询普通管理列表；
- 查询主对象及指定子关系；
- 页面表格和详情接口。

### 5.2 参数

```json
{
  "tableId": "meta-table-id",
  "mode": "one",
  "filters": {
    "__type__": "list-as-map",
    "value": []
  },
  "withChildrenDeep": 1
}
```

需要精确选择关系时，将 `withChildrenDeep` 替换为 `relations`，例如 `"relations": ["items", "items.details"]`；只查询根对象时显式传入 `"relations": []`。

| 参数 | 说明 |
| --- | --- |
| `mode` | `one\|list` |
| `filters` | 结构化过滤条件，不混入排序和分页 |
| `sort` | 结构化字段和方向数组 |
| `page` | list 模式分页；pageSize 有管理接口上限 |
| `withChildrenDeep` | 深度级联模式；非负整数，表示递归读取的关系层数；仅 `mode=one` 有效，默认 1 |
| `relations` | 路径级联模式；仅 `mode=one` 有效；例如 `items`、`items.details`；显式传入 `[]` 表示只读取根对象 |

级联配置使用以下两种方式之一：

- 深度模式：省略 `relations`，使用 `withChildrenDeep`，适合快速读取固定深度的完整对象树；
- 路径模式：传入 `relations`（包括空数组），按明确路径读取，适合精确控制返回关系。

`relations` 和 `withChildrenDeep` 同时配置时直接返回 `RELATION_CONFIG_CONFLICT`，不采用静默覆盖或参数优先级。两者都省略时使用 `withChildrenDeep=1` 的默认深度；需要只查询根对象时显式传入 `relations=[]`。`mode=list` 不执行级联，传入任一关系配置时直接拒绝并提示改用 `mode=one`。

不提供：

- `chunkSize`、`runTag`、批次事务；
- 大结果 file 模式；
- 游标续取；
- 自动请求参数合并；
- 自动运行时脱敏；需要时显式连接 desensitize；

### 5.3 输出

```json
{
  "data": [],
  "page": {
    "pageNo": 1,
    "pageSize": 20,
    "returnedCount": 20,
    "totalRows": 126
  },
  "summary": {
    "durationMs": 35
  }
}
```

`mode=one` 仍返回 `data` 数组，长度为 0 或 1，避免 Map/Array 类型分裂；page 为 null。

## 6. `update`：元数据业务对象写入

### 6.1 定位

`update` 处理单个或少量业务对象，保留元数据关系、自动字段、软删除和版本校验。它不提供批次分块和部分提交。

所有更新加入 DDE 流程级事务：任一业务对象写入错误使当前流程回滚。

### 6.2 参数

```json
{
  "tableId": "meta-table-id",
  "operation": "update",
  "data": { "__type__": "variable", "value": "businessObject" },
  "relations": ["items", "attachments"],
  "validateOnly": false
}
```

| 参数 | 说明 |
| --- | --- |
| `operation` | `create\|update\|upsert\|delete\|softDelete\|updateWithVersion` |
| `data` | 一个业务对象或小数组；平台设置根对象数量上限 |
| `withChildrenDeep` | 深度级联模式；非负整数，递归处理指定深度内的关联对象；默认 1 |
| `relations` | 路径级联模式；明确允许处理的关系路径；空数组只处理根表 |
| `validateOnly` | 只校验字段、关系、权限、版本和规则，不执行 SQL |

`withChildrenDeep` 与 `relations` 是两种可选的级联配置方式，规则与 `query` 相同：传入 `relations`（包括 `[]`）即使用路径模式；省略 `relations` 时才使用 `withChildrenDeep`；同时传入则返回 `RELATION_CONFIG_CONFLICT`。两者都省略时使用 `withChildrenDeep=1` 的默认深度。

不提供 `chunkSize/transactionMode/errorPolicy`。需要大量扁平数据写入时使用 `sqlWrite`。

### 6.3 必须修复的实现

1. 新增统一级联配置解析：支持 `withChildrenDeep` 深度模式和 `relations` 路径模式，校验两者互斥及关系权限；
2. 无当前用户时 extParams 使用空 Map；
3. 返回完整结果，不再只保留最后一个 objectMap；
4. 写入前检查全部根对象、关系和数据范围；
5. `updateWithVersion` 使用 `where pk and version=expectedVersion` 原子更新；
6. 影响行数为 0 返回 `VERSION_CONFLICT`；
7. 关系不存在、无权限或形成循环时写入前失败；
8. 根对象和关联对象在同一流程事务中提交或回滚。

### 6.4 输出

```json
{
  "data": [],
  "errors": [],
  "summary": {
    "rootCount": 2,
    "affectedRootCount": 2,
    "cascadeOperationCount": 8,
    "durationMs": 45
  }
}
```

流程事务模式下发生错误直接抛出，由 DDE 回滚；errors 主要用于 validateOnly 的结构化校验结果。

## 7. `sqlQuery`：SQL 批量读取

### 7.1 定位

`sqlQuery` 不支持级联关系，只负责从单个 DataService 执行只读 SQL，并以一批数据或离线文件返回。

### 7.2 参数

```json
{
  "databaseId": "data-service-id",
  "sql": "select ... where status = :status order by id",
  "params": {
    "__type__": "list-as-map",
    "value": []
  },
  "output": "data",
  "batchNo": 1,
  "batchSize": 1000,
  "includeTotal": false,
  "fileFormat": null,
  "fetchSize": 1000,
  "limit": 100000,
  "timeoutSeconds": 60,
  "runTag": "extract-001"
}
```

| 参数 | 说明 |
| --- | --- |
| `sql` | 单条参数化只读 SQL |
| `params` | 唯一参数 Map |
| `output` | `data\|file` |
| `batchNo/batchSize` | output=data 时的偏移批次；默认每批 1000 |
| `includeTotal` | 是否执行 count；默认 false |
| `fileFormat` | `csv\|json\|excel`，仅 file 模式 |
| `fetchSize` | JDBC ResultSet 提示 |
| `limit` | 本次允许读取的最大行数 |
| `timeoutSeconds` | JDBC 超时 |
| `runTag` | 项目批次标识，只进入 summary |

file 模式不使用 batchNo/batchSize，而是流式读取直到结束或达到 limit。

`output=data` 的分批 SQL 必须提供稳定的 `order by`（最好使用唯一键）；平台不替调用方猜测排序。这样 `batchNo + batchSize` 的续取才不会因数据库返回顺序不确定而漏行或重复行。对需要强一致快照或超大偏移量的场景，使用 file 模式或在项目 SQL 中自行实现基于业务键的游标条件。

### 7.3 输出

data 模式：

```json
{
  "data": [],
  "page": {
    "batchNo": 1,
    "batchSize": 1000,
    "returnedCount": 1000,
    "hasMore": true,
    "totalRows": null
  },
  "summary": {
    "runTag": "extract-001",
    "truncated": false,
    "durationMs": 80
  }
}
```

file 模式：

```json
{
  "data": {
    "type": "file",
    "fileName": "query_20260730.csv",
    "fileSize": 102400,
    "fileContent": "FileDataSet引用"
  },
  "summary": {
    "runTag": "extract-001",
    "outputCount": 100000,
    "truncated": false,
    "durationMs": 1200
  }
}
```

### 7.4 SQL 安全

1. 解析为单条只读查询；拒绝 DML、DDL、多语句和注释绕过；
2. 值全部使用命名参数；
3. 删除 `extraFilters` 和 `{condition}` 原始 SQL 拼接；
4. 数据范围使用明确权限锚点协议；
5. Statement/ResultSet/文件使用 try-with-resources；连接由 TransactionScope 释放；
6. 达到 limit 设置 truncated；
7. Excel 超过格式行数上限时拒绝并提示改用 CSV。

## 8. `sqlWrite`：SQL 批量装载

### 8.1 定位

`sqlWrite` 不处理元数据关系，只对一张 MetaTable 执行高吞吐写入。它接收 sqlQuery/check/desensitize 的 `data`。

### 8.2 参数

```json
{
  "tableId": "meta-table-id",
  "operation": "upsert",
  "data": { "__type__": "variable", "value": "desensitizeNode.data" },
  "fieldMappings": {
    "__type__": "list-as-map",
    "value": []
  },
  "batchSize": 1000,
  "limit": 100000,
  "transactionMode": "flow",
  "errorPolicy": "stop",
  "errorLimit": 100,
  "validateOnly": false,
  "returnGeneratedKeys": true,
  "runTag": "load-001"
}
```

与 `sqlQuery` 对齐的契约：

```text
sqlQuery 输出 data → sqlWrite 输入 data
公共批参数：batchSize、limit、runTag
```

`batchNo` 只属于 `sqlQuery`：它表示读取第几批；`sqlWrite` 直接处理当前输入批次，不重复维护批次序号。

sqlWrite 特有参数：

| 参数 | 说明 |
| --- | --- |
| `operation` | `insert\|update\|upsert\|insertIgnore` |
| `fieldMappings` | 目标元数据字段到输入值/表达式的映射 |
| `transactionMode` | `flow\|batch` |
| `errorPolicy` | `stop\|continue` |
| `errorLimit` | 错误详情上限 |
| `validateOnly` | 只验证，不写入 |
| `returnGeneratedKeys` | 是否回填生成主键 |

合法事务组合：

| transactionMode | errorPolicy | 语义 |
| --- | --- | --- |
| `flow` | `stop` | 全部批次加入 DDE 流程事务，任一错误整体回滚 |
| `batch` | `stop` | 失败批次回滚，已提交批次保留，随后停止 |
| `batch` | `continue` | 失败批次回滚并记录，继续后续批次 |

`flow + continue` 非法。需要逐条隔离时设置 `batchSize=1`，不增加 record 第三种模式。

### 8.3 执行

```text
资源和写权限检查
  → 校验 operation、fieldMappings 和数据类型
  → 按 batchSize 构建目标行
  → PreparedStatement batch
  → 按 transactionMode 提交
  → 返回 data/rejected/errors/summary
```

要求：

1. fieldMappings 目标字段必须属于 MetaTable；
2. 当前批次全部映射和类型校验成功后再执行 SQL；
3. 行级数据/约束错误进入 rejected；连接、SQL 和资源错误进入 errors；
4. continue 时失败批次最多降级一次为逐行定位，避免指数拆分；
5. 生成键按批次校验数量和顺序；
6. validateOnly 不执行 SQL；
7. summary 区分 inserted/updated/skipped/rejected/error 数量。

### 8.4 upsert

不保留逐行 `select count(*)`：

- 优先使用数据库方言原生 upsert/merge；
- 不支持原生 upsert 时，按主键一次批量查询当前批次的已存在键；
- 将当前批次拆成 insert 和 update 两个 JDBC batch；
- insertIgnore 同样使用方言或批量已存在键集合。

### 8.5 输出

```json
{
  "data": [],
  "rejected": [],
  "errors": [],
  "summary": {
    "runTag": "load-001",
    "inputCount": 1000,
    "insertedCount": 900,
    "updatedCount": 80,
    "skippedCount": 10,
    "rejectedCount": 10,
    "errorCount": 0,
    "batchSize": 1000,
    "committedBatchCount": 1,
    "durationMs": 100
  }
}
```

## 9. 后端实现拆分

### 9.1 通用结果和授权

```text
dde/engine/bizopt/support/
├── OperationResult.java
├── OperationError.java
└── DataResourceAccessGuard.java
```

`OperationResult` 是运行时 DTO，不是持久化 PO。

### 9.2 check/desensitize

```text
dde/engine/bizopt/logic/check/
├── CheckRuleSpec.java
├── CheckRuleResolver.java
├── PlatformRuleProvider.java
├── MetadataRuleProvider.java
├── InputRuleProvider.java
└── CheckExecutor.java

dde/engine/bizopt/logic/desensitize/
├── DesensitizePolicy.java
├── DesensitizePolicyResolver.java
└── DesensitizeExecutor.java
```

### 9.3 query/update

保留现有 `MetaObjectService` 作为业务对象入口，新增：

- 统一解析 `withChildrenDeep` 和 `relations` 两种级联配置；
- 校验两种配置互斥、深度范围、关系存在性和访问权限；
- 原子版本更新；
- 统一 OperationResult 转换；
- 资源访问守卫；
- 删除原地赋值和最后一行输出逻辑。

### 9.4 sqlQuery/sqlWrite

```text
dde/engine/bizopt/data/support/
├── SqlBatchOptions.java
├── SqlReadExecutor.java
├── SqlBatchWriter.java
├── SqlDialectUpsert.java
└── SqlOperationSummary.java
```

`SqlBatchOptions` 统一解析：

```text
batchSize, limit, runTag
```

sqlWrite 再解析 transactionMode/errorPolicy/errorLimit。

## 10. Gateway 契约

修改：

```text
packages/schema/contracts/gateway/nodes/check.ts
packages/schema/contracts/gateway/nodes/desensitize.ts
packages/schema/contracts/gateway/nodes/query.ts
packages/schema/contracts/gateway/nodes/update.ts
packages/schema/contracts/gateway/nodes/sql-query.ts
packages/schema/contracts/gateway/nodes/sql-write.ts
packages/schema/contracts/gateway/fixtures/nodeCallParams/*.json
packages/schema/contracts/gateway/index.test.ts
document/ai-prompt/template/optNodeList.json
document/help-doc/chapter4-optflow/4.6-transform-nodes.md
document/help-doc/chapter1-resource/1.3-check-rule.md
```

统一约定：

| 字段 | Setter |
| --- | --- |
| `data/rules/policies` | typed value，支持 variable/constant/template |
| `platformRuleIds/metadataTableIds/relations` | command enum / structured list |
| `withChildrenDeep` | number，非负整数，级联深度 |
| `filters/params/fieldMappings` | mapTable |
| `sort` | objectList |
| `operation/mode/output/transactionMode/errorPolicy` | enum |
| `batchNo/batchSize/limit/fetchSize/errorLimit` | number，带最小/最大值 |

所有节点输出端口的主数据路径统一为 `data`。

## 11. 实施计划

### 阶段 A：契约冻结

1. 定义 `OperationResult` JSON Schema；
2. 固定六个 fixture 和 Gateway props；
3. 确定错误码、默认值和上限；
4. 删除旧字段和重复概念；
5. 静态检查 fixture、TypeScript 和 Java 字段一致性。

### 阶段 B：check/desensitize

1. 实现 CheckRuleSpec 和三种 provider；
2. 实现 current+system 平台规则查询；
3. 实现 passed/rejected/errors；
4. 实现输入策略全量校验和纯输出脱敏；
5. 更新 contract、fixture 和帮助文档。

### 阶段 C：query/update 清理

1. query 改为 one/list + data/page；
2. 支持 `withChildrenDeep` 深度级联和 `relations` 路径级联两种配置方式，并校验互斥；
3. 删除 query 自动脱敏和请求参数自动混入；
4. update 固定流程级事务；
5. 修复完整结果、空用户 extParams 和原子版本更新。

### 阶段 D：sqlQuery 批读取

1. 参数化只读 SQL 校验；
2. data 批次模式；
3. file 流式模式；
4. batchNo/batchSize/hasMore；
5. limit、timeout、includeTotal 和资源释放测试。

### 阶段 E：sqlWrite 批装载

1. insert/update JDBC batch；
2. 数据库方言 upsert/insertIgnore；
3. flow/batch 事务模式；
4. rejected/errors/summary；
5. 生成键回填和 validateOnly；
6. 与 sqlQuery 参数和输出联调。

### 阶段 F：清理与发布检查

1. 删除或重建开发期旧 API/fixture；
2. 不保留旧参数解析和迁移器；
3. 完成 H2 和目标数据库集成测试；
4. 完成 1 万、10 万、100 万行性能基线；
5. 更新 AI 组件描述和正式帮助文档。

## 12. 测试与验收

### 12.1 check/desensitize

| 场景 | 验收 |
| --- | --- |
| 当前租户规则 | 可执行 |
| system 公共规则 | 所有业务租户可执行但不能管理 |
| 其他普通租户规则 | 即使知道 ID 也拒绝 |
| 项目输入规则/策略 | 可直接使用项目查询结果 |
| 输入不变 | 原始 Map/JSONArray 不被修改 |
| 重复/未知规则 | 执行前失败 |
| 数据不通过 | 进入 rejected，不作为系统错误 |
| 敏感值 | errors/summary 不包含原值 |

### 12.2 query/update

| 场景 | 验收 |
| --- | --- |
| one/list | 都以 data 数组返回 |
| page | 普通管理分页正确 |
| withChildrenDeep | 按指定深度级联，深度范围非法时拒绝 |
| relations | 只处理明确路径，`[]` 只处理根对象 |
| 两者同时配置 | 返回 `RELATION_CONFIG_CONFLICT` |
| 软删除 | 缺少删除标志时拒绝 |
| 版本更新 | 数据库原子条件更新 |
| 事务 | 任一写入错误回滚整个流程 |
| 大数据误用 | 根对象数量超过上限时提示改用 sqlQuery/sqlWrite |

### 12.3 sqlQuery/sqlWrite

| 场景 | 验收 |
| --- | --- |
| 参数一致性 | 主数据都是 data，公共批参数名称一致 |
| 多批读取 | batchNo/hasMore 正确，无资源泄露 |
| file 读取 | 流式输出并返回真实 outputCount |
| flow+stop | 任一批写错误整体回滚 |
| batch+continue | 失败批回滚，后续批继续 |
| upsert | 无逐行存在性查询 |
| 生成键 | 数量和顺序正确 |
| limit/errorLimit | 达到上限有明确摘要，内存不无限增长 |
| 跨租户资源 | 拒绝 |

### 12.4 性能基线

使用 1 万、10 万、100 万行测试：

- sqlQuery 批读取吞吐、延迟和内存；
- sqlQuery file 流式输出；
- check/desensitize 对单批 1000/5000 行的处理耗时；
- sqlWrite insert/upsert 吞吐；
- batch+continue 在少量错误和大量错误下的性能；
- errorLimit 生效后内存曲线。

## 13. 第一阶段完成定义

1. 六个节点的主数据字段统一为 `data`；
2. `query/update` 只承担元数据业务对象和关系处理，不包含批处理复杂度；
3. `sqlQuery/sqlWrite` 使用一致的批参数和结果结构，承担大数据处理；
4. `check/desensitize` 是纯输入输出节点，只处理当前批次；
5. `check` 支持项目规则、当前租户规则和 system 公共规则；
6. `desensitize` 完全由输入策略驱动且不修改上游数据；
7. `sqlWrite` 的 upsert 不产生逐行存在性查询；
8. 后端、Gateway、fixture、帮助文档和 AI 摘要字段完全一致；
9. 项目可以组合 `sqlQuery → check → desensitize → sqlWrite` 完成分批处理；
10. 所有治理数据仍由项目数据库管理，Locode 核心没有治理业务表。
