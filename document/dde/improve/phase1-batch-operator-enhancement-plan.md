# 第一阶段：数据处理与批处理算子重设计方案

> 状态：**正式上线前的契约重设计评审稿，未实施代码改动**
> 日期：2026-07-30
> 范围：`check`、`desensitize`、`query`、`sqlQuery`、`sqlWrite`、`update`
> 前提：项目尚未正式上线，不保留旧参数和旧输出兼容层，优先保证设计合理、语义一致和实现简洁。
> 产品边界：这些算子用于研发数据治理工具等项目，项目规则、策略和处理结果存放在项目数据库中，Locode 核心不增加数据治理业务模型。

## 1. 设计结论

### 1.1 本次不做兼容增强，而是重建正式契约

由于系统尚未正式上线，本阶段可以直接清理现有契约中的历史问题：

- 删除 `legacy`、旧参数映射、双默认值和新旧输出并存；
- 一个概念只保留一个参数名；
- 查询统一返回查询结果 envelope；
- 检查、脱敏和写入统一返回批处理结果 envelope；
- 输入数据默认不原地修改；
- 事务模式和错误策略只允许少量、可解释的组合；
- 规则和策略可以由项目数据库查询后作为输入数据集传入；
- 平台规则仍可复用，但平台规则不是项目数据治理模型的强制存储方式。

### 1.2 六个组件的职责

| 组件 | 单一职责 |
| --- | --- |
| `check` | 使用平台规则或输入规则检查数据，输出通过数据、失败数据、规则错误和统计摘要 |
| `desensitize` | 使用输入策略生成脱敏后的新数据集，输出策略执行摘要 |
| `query` | 根据 `MetaTable` 查询一个项目表，支持单条、偏移分页和游标续取 |
| `sqlQuery` | 执行参数化只读 SQL，结果返回内存数据或离线文件 |
| `sqlWrite` | 对一张元数据表执行直接批量装载，不处理表关系 |
| `update` | 根据元数据执行业务对象写入，保留级联、软删除和版本控制 |

`sqlWrite` 和 `update` 必须同时增强，但不能合并：

```text
sqlWrite = 单表 + 高吞吐 + 字段映射 + JDBC batch
update   = 业务对象 + 元数据关系 + 级联 + 版本/软删除
```

## 2. 统一设计规范

### 2.1 不原地修改输入

`check` 和 `desensitize` 改为纯输入/输出节点：

```text
输入数据集 → 节点 → 新结果数据集
```

删除以下设计：

- `targetData` 的 `leftValue` 赋值语义；
- `appendResult`、`appendMsg`、`resultFieldName`、`msgFieldName`；
- `desensitize` 原地回写目标变量；
- 为兼容旧流程保留的 `copyMode/legacy`。

新参数统一使用 `data` 引用输入数据。项目需要保留原数据、通过数据和失败数据时，从结果 envelope 中显式选择。

### 2.2 统一结果 envelope

所有批处理节点返回：

```json
{
  "data": [],
  "rejected": [],
  "errors": [],
  "summary": {
    "runTag": "project-run-001",
    "inputCount": 10000,
    "processedCount": 10000,
    "successCount": 9970,
    "rejectedCount": 20,
    "errorCount": 10,
    "skippedCount": 0,
    "chunkCount": 10,
    "committedChunkCount": 10,
    "truncated": false,
    "durationMs": 1200
  }
}
```

字段语义：

| 字段 | 说明 |
| --- | --- |
| `data` | 成功处理后的数据；查询节点使用 `rows`，文件查询使用 `file` |
| `rejected` | 数据本身不满足规则或业务条件的记录；不是系统异常 |
| `errors` | 规则错误、策略错误、数据库错误等执行异常摘要 |
| `summary` | 稳定的数量、分块、提交、截断和耗时信息 |

错误项统一格式：

```json
{
  "rowNo": 23,
  "key": { "id": "..." },
  "stage": "validate | transform | write | cascade | version",
  "code": "RULE_EVALUATION_ERROR",
  "message": "规则执行失败"
}
```

默认不放完整原始行和敏感字段。

### 2.3 统一批处理参数

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `chunkSize` | int | 1000 | 内存处理或写入分块；范围 1–5000 |
| `limit` | long | 平台上限 | 节点最多处理的记录数；超出立即拒绝或按离线模式处理 |
| `errorPolicy` | enum | `stop` | `stop` 遇执行错误终止；`continue` 记录错误后继续 |
| `errorLimit` | int | 100 | 最多返回多少条错误详情，错误总数仍完整统计 |
| `runTag` | string | 空 | 项目批次标识，只随结果返回，不写平台业务表 |

不用一个参数同时表示多个概念：

- 查询批大小使用 `pageSize`；
- JDBC/内存分块使用 `chunkSize`；
- ResultSet 提示使用 `fetchSize`；
- 事务提交使用 `transactionMode`。

### 2.4 统一写入事务

`sqlWrite/update` 使用：

| 参数 | 值 | 说明 |
| --- | --- | --- |
| `transactionMode` | `flow` | 加入 DDE 流程级事务，任一写入错误使整个流程回滚；默认且推荐 |
| `transactionMode` | `chunk` | 每个 chunk 独立提交，允许已完成批次保留 |
| `transactionMode` | `record` | 每个根记录独立提交；仅用于需要逐记录隔离的场景 |
| `errorPolicy` | `stop\|continue` | 控制发生执行错误后是否继续后续 chunk/记录 |
| `validateOnly` | boolean | 只做字段、规则、权限、关系和版本预检查，不执行 SQL |

合法组合限定为：

| transactionMode | errorPolicy | 语义 |
| --- | --- | --- |
| `flow` | `stop` | 流程级原子处理；任一错误全部回滚 |
| `chunk` | `stop` | 当前失败 chunk 回滚，已提交 chunk 保留，随后停止 |
| `chunk` | `continue` | 失败 chunk 回滚并记录，继续后续 chunk |
| `record` | `stop` | 当前记录回滚，已提交记录保留，随后停止 |
| `record` | `continue` | 每条记录独立成功或失败 |

`flow + continue` 直接判为非法配置：既要求流程整体原子，又要求发生错误后保留部分成功，没有清晰语义。

删除：

- `saveAsWhole`；
- `commitMode`；
- 旧 `commitPartial/rollbackOnError` 对这些节点的二次解释。

实施时应让新节点的 `transactionMode` 成为唯一写入事务来源。DDE 外层 `TransactionScope` 负责连接生命周期和 `flow` 模式；`chunk/record` 由节点显式建立分段提交边界。跨多个外部数据库仍不承诺分布式原子事务。

### 2.5 统一资源授权

新增 `DataResourceAccessGuard`，六个 Operation 在读取元数据或打开连接前统一调用：

1. 从 `DataOptContext.fetchTopUnit()` 取得当前租户；
2. 校验 `tableId/databaseId` 存在；
3. 按现有资源策略校验资源归属和共享范围；`system` 规则公共不代表所有 `system` 数据资源都自动公共；
4. 校验当前应用已绑定资源；
5. 区分只读和可写权限；
6. 禁止调用方通过参数覆盖 `topUnit`。

## 3. `check` 重设计

### 3.1 参数契约

```json
{
  "data": { "__type__": "variable", "value": "rows" },
  "platformRuleIds": ["RULE_REQUIRED", "RULE_EMAIL"],
  "metadataTableIds": ["table-id"],
  "rules": { "__type__": "variable", "value": "projectRules" },
  "chunkSize": 1000,
  "errorPolicy": "stop",
  "errorLimit": 100,
  "includePassedData": true,
  "includeRejectedData": true,
  "includeRejectedValue": false,
  "runTag": "quality-run-001"
}
```

参数：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `data` | 是 | 待检查的对象或数组；统一使用普通 variable/template，不使用 leftValue |
| `platformRuleIds` | 否 | 显式引用平台 `DataCheckRule` |
| `metadataTableIds` | 否 | 引用 `MetaColumn.checkRuleId/checkRuleParams` |
| `rules` | 否 | 完整输入规则数据集，可来自项目数据库、HTTP 或内联 JSON |
| `includePassedData` | 否 | 是否在结果 `data` 中返回通过记录，默认 true |
| `includeRejectedData` | 否 | 是否在 `rejected` 中返回失败记录，默认 true |
| `includeRejectedValue` | 否 | 是否在规则错误中返回被检查值，默认 false |

至少配置一种规则来源。删除 `ruleSource`：是否使用某种规则由对应输入是否存在决定，不再增加一个需要与输入同步的枚举开关。

### 3.2 输入规则模型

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

中性 DTO `CheckRuleSpec` 包含：

```text
ruleKey, ruleName, checkField, ruleFormula,
params, faultMessage, severity, nullAsPass, source
```

`ruleFormula` 继续使用受限的 `VariableFormula`，不允许任意 Java、文件、网络、反射或进程调用。

### 3.3 system 公共租户规则

`ConstValueRepo.SYSTEM_TENANT_TOP_UNIT = "system"`。`system` 是公共规则租户：

| 当前租户 | 可执行平台规则 |
| --- | --- |
| 普通租户 `T1` | `TOP_UNIT = T1` 或 `TOP_UNIT = system` |
| 普通租户 `T2` | `TOP_UNIT = T2` 或 `TOP_UNIT = system` |
| `system` | `TOP_UNIT = system` |

实现要求：

1. 新增 `listRulesByIdsForExecution(ruleIds, currentTopUnit)`；
2. 普通租户的 DAO 条件固定为 `ruleId_in + topUnit_in[current, system]`；
3. 当前租户为 `system` 时只查询 `system`；
4. 业务租户可以执行 system 规则，但不能修改或删除 system 规则；
5. 业务租户规则不能被其他业务租户通过猜测 ID 执行；
6. 规则结果标明 `sourceTenant`，便于项目展示“公共规则/本租户规则”；
7. 同一个 `ruleKey` 出现多个定义时直接报重复规则错误，不做隐式覆盖。

### 3.4 执行流程

```text
解析三种规则来源
  → 转换为 CheckRuleSpec
  → 校验租户、必填字段、重复 key 和公式
  → 编译/准备表达式
  → 按 chunkSize 检查数据
  → 分离 passed/rejected/errors
  → 生成 summary
```

数据不满足规则属于 `rejected`，不是 `errors`：

| code | 分类 |
| --- | --- |
| `RULE_FAILED` | rejected |
| `RULE_NOT_FOUND` | errors，规则预检查失败 |
| `RULE_DUPLICATED` | errors，规则预检查失败 |
| `RULE_EVALUATION_ERROR` | errors，按 errorPolicy 处理 |

### 3.5 后端拆分

```text
CheckRuleOperation
CheckRuleSpec
CheckRuleResolver
  ├─ PlatformRuleProvider
  ├─ MetadataRuleProvider
  └─ InputRuleProvider
CheckBatchExecutor
```

`DataCheckResult` 保留底层表达式计算职责，但改为接受 `CheckRuleSpec`，不再以持久化 PO `DataCheckRule` 作为唯一执行模型。

## 4. `desensitize` 重设计

### 4.1 参数契约

```json
{
  "data": { "__type__": "variable", "value": "rows" },
  "policies": { "__type__": "variable", "value": "maskingPolicies" },
  "chunkSize": 1000,
  "errorPolicy": "stop",
  "errorLimit": 100,
  "runTag": "export-001"
}
```

策略数据集：

```json
[
  { "field": "phone", "rule": "phone" },
  { "field": "idCard", "rule": "id_card" },
  { "field": "email", "rule": "email" }
]
```

只保留两个业务输入：`data` 和 `policies`。删除：

- `targetData`；
- `desensitizeFields`；
- `policySource`；
- `copyMode`；
- `invalidRulePolicy` 和 `missingFieldPolicy` 两套独立开关。

错误统一使用 `errorPolicy`：策略定义非法在执行前失败；某一行数据类型异常按 stop/continue 处理。字段不存在记入 `errors`，不静默忽略。

### 4.2 策略模型

`DesensitizePolicy`：

```text
field, rule, params, version
```

第一阶段支持：

```text
chinese_name, id_card, phone, address,
email, bank_card, account, password
```

这些规则复用现有 `DesensitizeOptUtils`。不在本阶段混入 `hash/tokenize/encrypt`；这些能力需要独立密钥和可逆性语义，应在后续作为新的通用数据保护策略实现。

### 4.3 执行和输出

1. `policies` 必须在处理数据前全部校验；
2. 输入对象做行级浅复制，嵌套字段暂不支持，避免不明确的深复制成本；
3. 每行根据策略生成新对象；
4. 正常数据放入 `data`；处理失败的行放入 `errors`，不返回包含敏感原值的完整行；
5. summary 记录 `maskedRowCount/maskedFieldCount/errorCount`；
6. 原始输入不被修改。

`query` 不再承担运行时脱敏职责。删除 `query.desensitize`，需要脱敏时显式连接 `desensitize`，避免读取和策略执行耦合。

## 5. `query` 重设计

### 5.1 参数契约

```json
{
  "tableId": "meta-table-id",
  "mode": "page",
  "filters": {
    "__type__": "list-as-map",
    "value": []
  },
  "sort": [
    { "field": "updateTime", "order": "asc" },
    { "field": "id", "order": "asc" }
  ],
  "pageNo": 1,
  "pageSize": 1000,
  "cursor": null,
  "includeTotal": false,
  "limit": 1000
}
```

参数：

| 参数 | 说明 |
| --- | --- |
| `mode` | `one\|page\|cursor` |
| `filters` | 结构化元数据查询条件；不混入分页和排序 |
| `sort` | 结构化排序数组，字段必须映射到 MetaTable 属性 |
| `pageNo/pageSize` | 偏移分页，仅 page 模式 |
| `cursor` | 上次结果返回的续取对象，仅 cursor 模式 |
| `includeTotal` | 是否执行 count；默认 false |
| `limit` | 本次最大返回行数 |

删除：

- `queryType`，统一为 `mode`；
- `queryParams`，统一为 `filters`；
- `isAppendRequestParams`，请求参数必须显式映射进 filters；
- `isReturnPageInfo`，查询始终返回统一 envelope；
- 单独字符串 `sort/order`；
- `desensitize`；
- `withChildrenDeep` 的通用暴露。

若确实需要级联详情，`mode=one` 增加明确的 `relations` 列表，而不是用一个不透明的递归深度读取所有子表。

### 5.2 结果

```json
{
  "rows": [],
  "page": {
    "mode": "page",
    "pageNo": 1,
    "pageSize": 1000,
    "returnedCount": 1000,
    "hasMore": true,
    "nextCursor": null,
    "totalRows": null
  },
  "summary": {
    "truncated": false,
    "durationMs": 80
  }
}
```

`mode=one` 仍返回 `rows`，长度只能是 0 或 1，避免单条返回 Map、列表返回 Array 的类型分裂。

### 5.3 游标分页

游标模式必须满足：

- 至少一个排序字段；
- 最后追加主键形成唯一稳定顺序；
- cursor 包含全部排序字段值；
- 排序字段通过元数据白名单生成 SQL；
- 返回 `hasMore/nextCursor`；
- 不执行总数统计。

## 6. `sqlQuery` 重设计

### 6.1 参数契约

```json
{
  "databaseId": "data-service-id",
  "sql": "select ... where status = :status",
  "params": {
    "__type__": "list-as-map",
    "value": []
  },
  "output": "rows",
  "paging": null,
  "fileFormat": null,
  "fetchSize": 1000,
  "limit": 10000,
  "timeoutSeconds": 60,
  "includeTotal": false
}
```

参数：

| 参数 | 说明 |
| --- | --- |
| `sql` | 只读参数化 SQL；替代 `querySql` |
| `params` | 唯一参数 Map；替代 `queryParams` 和请求参数自动合并 |
| `output` | `rows\|file` |
| `paging` | `{pageNo,pageSize}` 或 null |
| `fileFormat` | `csv\|json\|excel`，仅 output=file |
| `fetchSize` | JDBC fetch hint |
| `limit` | 最大读取行数 |
| `timeoutSeconds` | JDBC 查询超时 |
| `includeTotal` | paging 模式是否执行 count |

`paging` 和 `includeTotal` 只适用于 `output=rows`；file 模式读取完整结果或达到 `limit` 后停止，不再叠加分页语义。

删除：

- `querySql`；
- `queryParams`；
- `extraFilters` 和 `{condition}` 原始结构替换；
- `isAppendRequestParams`；
- `firstRowAsObject`；
- `offlineFile/offlineFileFormat`；
- `isPaging/isReturnPageInfo`；
- 顶层 `pageNo/pageSize`。

获取第一行由下游表达式 `rows[0]` 完成，不需要查询节点增加返回类型分支。

### 6.2 结果

rows 模式与 `query` 一致：

```json
{
  "rows": [],
  "page": null,
  "summary": {
    "rowCount": 100,
    "truncated": false,
    "durationMs": 50
  }
}
```

file 模式：

```json
{
  "file": {
    "fileName": "query_20260730.csv",
    "fileSize": 102400,
    "fileContent": "FileDataSet引用"
  },
  "summary": {
    "rowCount": 100000,
    "truncated": false,
    "durationMs": 1200
  }
}
```

### 6.3 安全与执行

1. SQL 必须解析为单条只读查询；拒绝 insert/update/delete/DDL、多语句和注释绕过；
2. 值全部使用命名参数；
3. 删除 `extraFilters` 后，不再把任意字段名/操作符动态拼入 SQL；
4. 数据范围过滤继续通过明确的权限锚点协议，不使用不透明字符串替换；
5. PreparedStatement、ResultSet、文件输出均用 try-with-resources；共享 Connection 由 TransactionScope 释放；
6. `limit` 达到时设置 `truncated=true`；
7. file 模式流式写出，不构造全量 JSONArray；
8. Excel 行数超过格式上限时拒绝或切换 CSV，不静默截断。

## 7. `sqlWrite` 重设计

### 7.1 参数契约

```json
{
  "tableId": "meta-table-id",
  "operation": "upsert",
  "data": { "__type__": "variable", "value": "rows" },
  "fieldMappings": {
    "__type__": "list-as-map",
    "value": []
  },
  "chunkSize": 1000,
  "transactionMode": "flow",
  "errorPolicy": "stop",
  "errorLimit": 100,
  "validateOnly": false,
  "returnGeneratedKeys": true,
  "runTag": "load-001"
}
```

参数：

| 参数 | 说明 |
| --- | --- |
| `operation` | `insert\|update\|upsert\|insertIgnore` |
| `data` | 输入对象或数组 |
| `fieldMappings` | 目标元数据属性到输入值/表达式的映射 |
| `chunkSize` | JDBC batch 分块 |
| `transactionMode/errorPolicy` | 使用统一合法组合 |
| `validateOnly` | 只校验，不执行写入 |
| `returnGeneratedKeys` | 是否回填自动主键 |

删除：

- `writeType`；
- `fieldMap`；
- `saveAsWhole`；
- `resultTag/resultMsgTag`；
- `databaseId`（由 tableId 唯一确定）。

### 7.2 执行设计

```text
资源/权限检查
  → 校验 operation、字段映射、主键和数据类型
  → 生成目标行
  → 按 chunkSize 执行 PreparedStatement batch
  → 按 transactionMode 提交
  → 返回 data/rejected/errors/summary
```

要求：

1. `fieldMappings` 目标字段必须属于 MetaTable；
2. 所有行先完成字段映射和类型校验后再进入当前 chunk；
3. `BatchUpdateException.updateCounts` 只能在驱动提供可靠信息时用于定位行；
4. `errorPolicy=continue` 时允许把失败 chunk 降级为逐行定位，但限制最多一次降级，避免指数拆分；
5. 生成键必须按 chunk 校验数量和顺序；
6. `validateOnly` 不执行 SQL，不用执行后回滚模拟；
7. summary 区分 `insertedCount/updatedCount/skippedCount/errorCount`。

### 7.3 upsert 实现

当前 `merge` 对每行先查是否存在，形成 N+1。正式实现不保留该路径：

- 优先使用数据库方言的原生 upsert/merge；
- 不支持原生 upsert 的数据库，按主键批量查询已存在键，再拆分 insert/update 两个 batch；
- 禁止逐行 `select count(*)`；
- `insertIgnore` 同样使用方言或批量已存在键集合。

## 8. `update` 重设计

### 8.1 参数契约

```json
{
  "tableId": "meta-table-id",
  "operation": "update",
  "data": { "__type__": "variable", "value": "businessObjects" },
  "relations": ["items", "attachments"],
  "chunkSize": 100,
  "transactionMode": "flow",
  "errorPolicy": "stop",
  "errorLimit": 100,
  "validateOnly": false,
  "runTag": "business-update-001"
}
```

参数：

| 参数 | 说明 |
| --- | --- |
| `operation` | `create\|update\|upsert\|delete\|softDelete\|updateWithVersion` |
| `data` | 根业务对象或数组 |
| `relations` | 明确允许处理的关系名称；空数组表示只处理根表 |
| `chunkSize` | 根对象分块大小，默认 100 |
| `transactionMode/errorPolicy` | 使用统一合法组合 |
| `validateOnly` | 预检查但不执行数据库写入 |

删除：

- `updateType`；
- `withChildrenDeep`；
- 递归深度决定所有关系的隐式行为。

用 `relations` 明确选择需要处理的子关系。嵌套关系使用路径，例如 `items.details`。这样可以审计、校验和估算实际影响范围。

### 8.2 快速路径和关系路径

#### 快速路径

条件：`relations=[]`，operation 为 `create/update`。

使用批量 SQL，复用 `sqlWrite` 的底层 batch executor，但不复用其 Operation 参数模型。

#### 关系路径

条件：存在 relations，或 operation 为 `upsert/delete/softDelete/updateWithVersion`。

按根对象执行 `MetaObjectService`：

```text
根对象预检查
  → 解析允许关系
  → 根和子对象在同一事务内写入
  → 按 transactionMode 提交根对象组
  → 统计 rootCount/cascadeCount
```

### 8.3 必须修复的实现

1. 无当前用户时 `extParams` 使用空 Map，支持定时任务；
2. 节点返回完整结果 envelope，不再只保留最后一个 objectMap；
3. 所有根对象先做字段、数据范围、关系和规则预检查；
4. `updateWithVersion` 使用数据库原子条件更新：`where pk and version = expectedVersion`；
5. 受影响行数为 0 时返回 `VERSION_CONFLICT`，不使用先查后改；
6. 软删除必须检查元数据删除标志配置；
7. `relations` 中不存在、无权限或形成循环的关系在写入前失败；
8. summary 分开统计 `rootSuccessCount/cascadeOperationCount/versionConflictCount`。

## 9. 后端公共实现

### 9.1 新增中性支持类

```text
dde/engine/bizopt/support/
├── BatchOptions.java
├── BatchResult.java
├── BatchError.java
├── BatchChunker.java
├── DataResourceAccessGuard.java
└── TransactionMode.java
```

这些类只表示通用执行语义，不是持久化 PO。

### 9.2 规则和策略支持类

```text
dde/engine/bizopt/logic/check/
├── CheckRuleSpec.java
├── CheckRuleResolver.java
├── PlatformRuleProvider.java
├── MetadataRuleProvider.java
├── InputRuleProvider.java
└── CheckBatchExecutor.java

dde/engine/bizopt/logic/desensitize/
├── DesensitizePolicy.java
├── DesensitizePolicyResolver.java
└── DesensitizeBatchExecutor.java
```

### 9.3 数据读写支持类

```text
dde/engine/bizopt/data/support/
├── QueryResult.java
├── PageResult.java
├── SqlReadExecutor.java
├── SqlBatchWriter.java
└── MetadataObjectBatchWriter.java
```

## 10. Gateway 契约

同步修改：

```text
packages/schema/contracts/gateway/nodes/check.ts
packages/schema/contracts/gateway/nodes/desensitize.ts
packages/schema/contracts/gateway/nodes/query.ts
packages/schema/contracts/gateway/nodes/sql-query.ts
packages/schema/contracts/gateway/nodes/sql-write.ts
packages/schema/contracts/gateway/nodes/update.ts
packages/schema/contracts/gateway/fixtures/nodeCallParams/*.json
packages/schema/contracts/gateway/index.test.ts
document/ai-prompt/template/optNodeList.json
document/help-doc/chapter4-optflow/4.6-transform-nodes.md
document/help-doc/chapter1-resource/1.3-check-rule.md
```

由于无需兼容旧配置：

- fixture 直接更新为正式契约，不保留旧 fixture；
- TypeScript contract 删除旧 props；
- 后端删除旧字段读取和兼容分支；
- 测试只围绕正式契约；
- 测试和演示 API 直接按正式契约重建，不开发运行时兼容层或迁移脚本。

Gateway setter：

| 字段 | Setter |
| --- | --- |
| `rules/policies/data` | typed value，支持 variable/constant/template |
| `platformRuleIds/metadataTableIds/relations` | command enum / structured list |
| `filters/params/fieldMappings` | mapTable |
| `sort` | objectList |
| `transactionMode/errorPolicy/operation/mode/output` | enum |
| `chunkSize/pageSize/fetchSize/limit/errorLimit` | number，带最小/最大值 |

## 11. 实施计划

### 阶段 A：正式契约冻结

交付：六个 fixture、Java 参数 DTO、TypeScript props 和结果 JSON Schema。

任务：

1. 确定所有字段名、默认值、上限和互斥关系；
2. 删除兼容字段和重复概念；
3. 定义 BatchResult、QueryResult 和错误码；
4. 确定需要删除或重建的测试/演示草稿；
5. 用静态校验确保 fixture、contract 和 Java 读取字段一致。

### 阶段 B：公共执行基础

交付：BatchOptions、BatchResult、DataResourceAccessGuard 和事务模式集成测试。

任务：

- 参数上限和合法组合验证；
- 错误详情截断和敏感值保护；
- flow/chunk/record 提交边界；
- H2 和目标生产数据库事务测试；
- QueryResult/PageResult 序列化测试。

### 阶段 C：check 与 desensitize

交付：输入规则、system 公共规则、项目策略数据集和纯函数输出。

顺序：

1. CheckRuleSpec 和三种 provider；
2. `listRulesByIdsForExecution` 的 current+system 过滤；
3. check 分块执行和 passed/rejected/errors；
4. DesensitizePolicy 解析和全量预校验；
5. desensitize 复制处理和摘要；
6. Gateway、fixture、帮助文档。

### 阶段 D：query 与 sqlQuery

交付：统一查询结果、page/cursor、rows/file 和安全 SQL 读取。

顺序：

1. query 的 one/page envelope；
2. query 的稳定 cursor；
3. sqlQuery rows 模式；
4. sqlQuery file 流式模式；
5. 资源权限、limit、timeout 和 count 测试；
6. 删除旧参数路径。

### 阶段 E：sqlWrite 与 update

交付：正式批量写入、原生 upsert、明确事务、关系选择和原子版本更新。

顺序：

1. SqlBatchWriter insert/update；
2. 数据库方言 upsert/insertIgnore；
3. flow/chunk/record 提交和错误定位；
4. MetadataUpdateOperation 的新契约和结果；
5. 无关系快速路径；
6. relations 关系路径；
7. 原子 updateWithVersion；
8. validateOnly。

### 阶段 F：清理与发布检查

交付：开发期旧契约清理、全量测试、性能基线和正式文档。

任务：

- 删除或按新契约重建现有测试/演示 `.api.json` 和 `OptApiDraft`；
- 删除原地赋值、动态 extraFilters、旧分页开关和旧事务字段的实现；
- 不开发旧参数转换器，不保留兼容代码；
- 更新 AI 组件描述和生成模板。

## 12. 测试与验收

### 12.1 check

| 场景 | 验收 |
| --- | --- |
| 当前租户规则 | 可执行 |
| system 公共规则 | 所有业务租户可执行，但不能管理 |
| 其他业务租户规则 | 即使知道 ruleId 也拒绝 |
| 输入规则 | 可直接使用项目数据库结果，无平台持久化 |
| 重复 ruleKey | 预检查失败 |
| 数据不通过 | 进入 rejected，不作为系统错误 |
| 公式异常 | 进入 errors，按 errorPolicy 处理 |
| 敏感字段 | 默认不返回被检查原值 |

### 12.2 desensitize

| 场景 | 验收 |
| --- | --- |
| 八种现有规则 | 输出符合算法定义 |
| 未知策略 | 执行前失败 |
| 缺失字段 | 记录错误，不静默忽略 |
| 输入不变 | 原始 Map/JSONArray 不被修改 |
| 策略来自项目数据库 | sqlQuery → desensitize 可运行 |
| 错误摘要 | 不包含敏感原值 |

### 12.3 query/sqlQuery

| 场景 | 验收 |
| --- | --- |
| one/page/cursor | 始终返回统一 QueryResult |
| cursor | 无重复、无漏行、排序稳定 |
| includeTotal=false | 不执行 count |
| SQL 非只读/多语句 | 拒绝 |
| rows/file | 内存与流式模式结果正确 |
| limit | 达到上限标记 truncated |
| timeout | 释放 Statement/ResultSet/文件资源 |
| 跨租户资源 | 拒绝 |

### 12.4 sqlWrite/update

| 场景 | 验收 |
| --- | --- |
| flow+stop | 任一错误全部回滚 |
| chunk+continue | 错误 chunk 回滚，后续 chunk 继续 |
| record+continue | 每根记录独立结果 |
| flow+continue | 参数校验拒绝 |
| insert/update/upsert/insertIgnore | 数量和主键正确，无 N+1 |
| relations | 只处理明确列出的关系 |
| 软删除 | 无删除标志配置时拒绝 |
| 版本更新 | 条件更新原子判冲突 |
| validateOnly | 不执行 SQL 和触发器 |
| 定时任务 | 无当前用户时正常生成空 extParams |

### 12.5 性能基线

至少使用 1 万、10 万、100 万行测试：

- query page/cursor 吞吐和内存；
- sqlQuery file 流式写出；
- check/desensitize 每秒行数；
- sqlWrite insert/upsert 批吞吐；
- update 无关系快速路径和关系路径分别压测；
- errorLimit 生效后内存不随失败记录数无限增长。

## 13. 第一阶段完成定义

第一阶段完成时必须满足：

1. 六个节点只有一套正式参数和一套正式输出；
2. 后端、Gateway、fixture、帮助文档和 AI 摘要字段完全一致；
3. `check` 支持项目输入规则以及当前租户 + system 公共规则；
4. `desensitize` 完全由输入策略驱动，不修改上游数据；
5. `query/sqlQuery` 返回统一 QueryResult，并支持批次续取或离线文件；
6. `sqlWrite` 没有逐行存在性查询，支持明确 batch 和事务语义；
7. `update` 支持明确关系选择、原子版本更新和批次结果；
8. 项目可以使用这些节点研发数据治理工具，但所有治理数据仍由项目数据库管理；
9. 开发期旧草稿/API 已删除或按新契约重建，核心代码中没有兼容分支或迁移器；
10. 测试覆盖租户、system 公共规则、资源授权、事务、错误截断、大数据量和敏感值保护。
