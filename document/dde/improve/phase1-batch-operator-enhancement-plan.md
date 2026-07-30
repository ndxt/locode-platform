# 第一阶段：批处理研发算子增强方案与实施计划

> 状态：**详细研发方案，待评审，未实施代码改动**
> 日期：2026-07-30
> 范围：`check`、`desensitize`、`query`、`sqlQuery`、`sqlWrite`、`update`
> 产品边界：这些改动服务于研发数据治理工具等项目，不在 Locode 平台内创建数据治理领域模型或数据表。

## 1. 目标、范围与原则

### 1.1 目标

第一阶段的目标不是增加一个“治理模块”，而是把现有 DDE 节点增强为可用于批量数据处理、质量检查、规则驱动转换和项目数据库装载的可靠开发原语：

```text
项目规则表 / 元数据 / 请求参数
              ↓ query / sqlQuery
       check / desensitize / map
              ↓
     sqlWrite / update 批量装载
              ↓
        项目数据库中的结果表
```

本阶段必须同时解决四个问题：

1. `check` 的规则可以来自当前平台，也可以来自输入数据集/项目数据库；
2. `desensitize` 的策略可以由输入数据集决定，并且不会因未知规则而静默放过敏感字段；
3. `query/sqlQuery/sqlWrite` 支持可控的分页、分块、离线和结果摘要，能够承载批处理研发；
4. `update` 与 `sqlWrite` 的批处理语义清晰分离：前者保留元数据关系、级联和版本校验，后者负责直接装载和幂等写入。

### 1.2 非目标

- 不新增平台内置的 `DataAsset`、`DataQualityIssue`、`DataStandard` 等治理 PO；
- 不把项目的规则、脱敏策略、质量结果、血缘和批次记录写入 Locode 平台库；
- 不在本阶段实现 Spark/Flink 级分布式执行；
- 不改变现有 DDE API 的默认事务策略、旧参数和基本输出形态；
- 不把自由脚本作为批处理引擎，脚本仍受现有安全边界约束。

### 1.3 兼容性原则

旧 API 未设置新参数时，行为保持兼容：

- `check` 默认继续使用平台规则引用，输出失败项数组；
- `desensitize` 默认继续使用 `desensitizeFields`，原地修改目标数据；
- `query` 默认仍是 `get/list`，列表分页和 `isReturnPageInfo` 语义不变；
- `sqlQuery` 默认仍将结果放入内存，`offlineFile=true` 和 `isPaging=true` 的旧用法继续有效；
- `sqlWrite` 的 `saveAsWhole` 继续有效；新 `commitMode` 未设置时按旧值映射；
- `update` 默认按现有 DDE API 事务范围运行，级联深度和 `updateType` 不变。

## 2. 现状代码盘点

### 2.1 `check` 当前实现与问题

入口：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/CheckRuleOperation.java`

当前流程：

1. 从 `targetData` 取左值数据集；
2. 读取 `checkRules` 和 `ruleRefTableMate`；
3. 从引用的 `MetaTable` 生成字段规则；
4. 收集所有 `ruleId`，调用 `DataCheckRuleManager.listRulesByIds(...)` 一次加载平台规则；
5. 对每条数据调用 `DataCheckResult.checkData(...)`；
6. 只把失败项放入当前节点数据集，失败项结构包含 `data/ruleId/ruleName/checkField/checkValue/errorMsg`；
7. `appendResult/appendMsg` 会原地修改输入对象。

关键问题：

| 问题 | 影响 |
| --- | --- |
| `checkRules` 每项仍必须有 `ruleId` | Gateway fixture 和帮助文档声称支持内联规则，但后端实际上会查询平台规则；缺少规则时可能出现空引用或异常 |
| `listRulesByIds` 没有显式传入租户 | 规则执行需要按“当前租户 + 公共 system 租户”读取，不能仅按 `ruleId` 全库读取 |
| 每条规则失败都追加一条错误记录 | 一条记录多条规则失败时结果可能膨胀；没有最大错误数和截断标志 |
| `checkValue` 原文直接放入错误结果 | 对敏感字段可能造成结果、日志或后续项目表泄露 |
| 没有规则级汇总 | 无法直接研发质量看板和批次统计，只能再次遍历失败数组 |
| 没有统一的失败策略 | 规则计算异常、规则缺失、数据类型错误的行为没有区分 |

另一个需要纠正的事实是：`document/help-doc/chapter4-optflow/4.6-transform-nodes.md` 已描述“内联定义校验规则”，但现实现仍依赖 `ruleId`。本阶段必须以实际可运行契约为准，补齐文档、fixture、后端和测试。

### 2.2 `desensitize` 当前实现与问题

入口：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/DesensitizeOperation.java`

当前流程：

1. 从 `targetData` 取得可写左值；
2. 用 `getStringMapParam` 读取 `desensitizeFields`；
3. 通过 `DesensitizeOptUtils.mapDesensitizeOpt(...)` 将规则字符串映射为 `SensitiveTypeEnum`；
4. 对 `Collection` 或 `Map` 原地脱敏，并通过 `BizOptUtil.setTargetData(...)` 写回。

现有底层算法在 `centit-commons/centit-utils` 中支持：`chinese_name`、`id_card`、`phone`、`address`、`email`、`bank_card`、`account`、`password`。未知规则会被映射成 `NONE` 并被忽略。

关键问题：

- 策略只能来自节点 `mapTable`，不能直接接收项目数据库查出的策略数据集；
- 未知策略静默忽略，不适合数据安全工具研发；
- 空字段、非字符串值、缺失字段和规则错误没有逐行结果；
- 只修改目标变量，没有稳定的当前节点输出；
- 没有复制/原地两种模式，项目批处理无法明确是否污染上游数据；
- 现有算法只有固定规则，`hash/tokenize/partial/custom` 等策略需要可扩展接口，但不能把密钥放入节点 JSON。

### 2.3 `query` 当前实现与问题

入口：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/MetadataQueryOperation.java`

当前能力：

- `queryType=get/list`；
- 元数据对象查询和级联查询；
- 列表分页 `pageNo/pageSize`；
- 用户数据范围过滤；
- 字典映射和按元数据 `sensitiveType` 脱敏；
- `isReturnPageInfo` 可返回 `PageQueryResult`。

批处理研发时的主要短板：

1. 只有页码分页，没有明确的游标/续取结果；
2. 没有 `maxRows`、`hasMore`、`nextPage` 等批循环友好信息；
3. 结果始终构造为内存 `JSONArray`；
4. 分页参数同时可能存在于 `queryParams` 和独立字段，优先级需要固定；
5. Gateway contract 的 `isReturnPageInfo` 默认值为 `true`，后端默认值为 `false`，存在生成配置和运行行为不一致；
6. 运行节点依赖元数据表和资源授权，批处理方案必须把资源不存在、无权访问和页大小越界转成明确错误。

### 2.4 `sqlQuery` 当前实现与问题

入口：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/QuerySqlOperation.java`

当前能力：

- 参数驱动 SQL；
- 用户数据范围过滤；
- `firstRowAsObject`；
- 分页和可选分页信息；
- CSV/JSON/Excel 离线文件流式写出；
- `extraFilters` 替换 `{condition}`。

关键问题：

- 非分页、非离线模式会把全部结果读成 `JSONArray`；
- 离线文件响应目前只返回成功计数 `1`，调用方拿不到真实行数和文件摘要；
- `isPaging`、`offlineFile`、`firstRowAsObject` 的互斥关系主要靠前端控制，后端缺少完整参数校验；
- 页码/页大小既可放在 `queryParams` 又由独立字段读取，需定义唯一优先级；
- `includeTotal`/总数统计没有独立开关，分页信息可能触发额外 count 查询；
- 资源不存在、空 SQL、非法格式和查询超限需要统一错误码；
- `extraFilters` 仍涉及 SQL 结构拼接，字段和操作符必须白名单化，不能把任意字符串当 SQL 片段。

### 2.5 `sqlWrite` 当前实现与问题

入口：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/WriteSqlOperation.java`

当前能力：

- `insert/update/merge/insertIgnore`；
- `saveAsWhole=true` 时使用 JDBC batch，固定批大小 `INT_BATCH_NUM=1000`；
- `saveAsWhole=false` 时逐条执行并逐条 `conn.commit()`；
- 支持字段映射、类型转换、自增主键回填；
- `merge` 当前逐条检查主键是否存在后批量插入/更新。

关键问题：

- 批大小写死为 1000；
- 批处理失败时只返回异常，缺少已成功/失败行和批次边界；
- `saveAsWhole` 同时表达批量执行和提交策略，概念混杂；
- `batchMerge` 对每一行执行一次存在性查询，数据量大时为 N+1；
- 逐条模式直接提交，无法用统一 `failurePolicy` 表达“分块提交后继续”；
- 当前节点最终写回 `optData`，但成功/失败摘要不稳定；
- 生成主键回填依赖 JDBC driver 的 generated keys 顺序，需要专门测试多数据库行为。

### 2.6 `update` 当前实现与问题

入口：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/MetadataUpdateOperation.java`

当前 `updateType`：`new`、`update`、`delete`、`merge`、`softDelete`、`updateWithVersion`。

当前流程是把输入转成 `List<Map<String,Object>>` 后逐根记录调用 `MetaObjectService`：

- `withChildrenDeep` 大于 0 时，递归处理元数据关系中的子表；
- 数据范围过滤在写入前逐行检查；
- `updateWithVersion` 先读当前记录版本，再调用普通更新，存在读写竞态；
- 每次循环都 `putDataSet(nodeId, objectMap)`，最终节点数据集实际上只保留最后一行；
- `JSONObject.from(currentUserDetails)` 在无登录用户的任务场景存在空值风险；
- 没有批大小、失败策略、行级错误摘要和分块提交；
- 子表替换、级联删除和版本校验不能简单等同于 `sqlWrite` 的 JDBC batch。

结论：`update` 必须纳入本阶段，但与 `sqlWrite` 分开实现。

## 3. 统一批处理契约

### 3.1 通用选项

建议新增一个内部 `BatchExecutionOptions`（不作为平台业务 PO），统一解析以下可选参数。各组件只暴露适用字段。

| 参数 | 类型 | 默认 | 适用 | 说明 |
| --- | --- | --- | --- | --- |
| `batchSize` | int | 1000 | check/desensitize/sqlWrite/update | 单批处理行数；范围建议 1–5000，受平台上限约束；查询使用已有 `pageSize` 和新增 `fetchSize` |
| `maxRows` | long | 0 | 全部数据节点 | 0 表示不设置节点级上限，但仍受平台安全上限或离线模式约束 |
| `failurePolicy` | enum | `failFast` | check/desensitize/sqlWrite/update | `failFast` 遇不可恢复错误终止；`continue` 收集行错误后继续 |
| `errorSampleSize` | int | 100 | check/desensitize/sqlWrite/update | 最多保留多少条错误详情，防止错误结果无限膨胀 |
| `resultMode` | enum | `legacy` | 全部 | `legacy` 保持旧节点输出；`data` 输出处理数据；`summary` 输出摘要；`dataAndSummary` 数据仍在节点输出，摘要写入 `nodeId__summary` |
| `runTag` | string | 空 | 全部 | 调用方传入的项目批次标识，只用于结果关联，不写平台库 |

不把 `batchSize` 误当作数据库提交大小：提交策略单独使用 `commitMode`。

### 3.2 写入事务选项

只对 `sqlWrite/update` 暴露：

| 参数 | 值 | 默认兼容映射 | 说明 |
| --- | --- | --- | --- |
| `commitMode` | `api\|batch\|row` | `sqlWrite` 根据 `saveAsWhole` 映射；`update` 为 `api` | `api` 由 DDE API 事务统一提交；`batch` 每批根记录/SQL batch 成功后提交；`row` 每条根记录独立提交 |
| `dryRun` | boolean | false | 只做参数、字段、规则和权限校验，不执行写入；不通过回滚模拟写入 |
| `failurePolicy` | `failFast\|continue` | 旧行为映射 | `continue` 必须返回行号、主键、错误码和错误摘要 |
| `resultMode` | 见上 | `legacy` | 兼容旧节点输出，同时通过摘要承载成功/失败/跳过数量 |

事务语义必须与 `DataOptContext` 已有的 `commitPartial/rollbackOnError` 协同：

- `rollbackOnError` + `commitMode=api`：任意节点错误由 DDE resource scope 统一回滚；
- 新配置显式指定 `rollbackOnError` + `commitMode=batch/row` 时直接判为配置冲突，因为已经提交的批次或行无法被外层 scope 撤销；
- 旧 `sqlWrite(saveAsWhole=false)` 在兼容模式下暂时保留逐行提交，但记录事务兼容警告，并提供迁移到 `commitMode=api` 的建议；
- `commitPartial` + `commitMode=api`：按现有 API 事务提交，不因某个“返回错误摘要”自动回滚；
- `commitPartial` + `commitMode=batch`：每批成为业务原子单元；失败策略继续时，已提交批次不再回滚；
- `commitPartial` + `commitMode=row`：父记录及其级联子记录必须在同一个连接事务内提交，不能只提交父表。

### 3.3 统一摘要结构

在 `resultMode=summary/dataAndSummary` 时，使用稳定的内部数据集键 `${nodeId}__summary`：

```json
{
  "runTag": "project-quality-20260730-01",
  "inputCount": 10000,
  "processedCount": 10000,
  "successCount": 9970,
  "failureCount": 30,
  "skippedCount": 0,
  "truncated": false,
  "batchCount": 10,
  "committedBatchCount": 10,
  "errors": [
    {
      "rowNo": 23,
      "key": { "id": "..." },
      "code": "RULE_FAILED",
      "message": "字段校验失败"
    }
  ]
}
```

摘要中的 `key` 使用主键或调用方指定业务键；默认不放完整原始行和敏感字段。

## 4. `check` 研发方案

### 4.1 新旧参数契约

保留现有参数：`targetData`、`appendResult`、`resultFieldName`、`appendMsg`、`msgFieldName`、`ruleRefTableMate`、`checkRules`。

新增参数：

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `ruleSource` | enum | `platform` | `platform`、`input`、`mixed`；旧配置自动视为 `platform` |
| `rulesData` | variable/dataset | 空 | 项目数据库查询结果或上游规则数据集 |
| `ruleKeyField` | string | `ruleKey` | 输入规则的稳定标识字段 |
| `outputData` | enum | `errors` | `errors` 只输出失败项，`annotated` 输出带校验标记的数据 |
| `resultMode` | enum | `legacy` | `legacy`、`data`、`summary`、`dataAndSummary`；旧模式仍输出失败数组 |
| `maxErrorRows` | int | 1000 | 失败数据最大保留数，超出后摘要标记 `truncated` |
| `includeCheckValue` | enum | `none` | `none`、`masked`、`raw`；生产默认不返回原值 |
| `nullAsTrue` | boolean | false | 输入规则缺省值；规则自身有配置时规则值优先 |

建议的 `rulesData` 最小结构：

```json
[
  {
    "ruleKey": "email-format-v1",
    "ruleName": "邮箱格式",
    "checkField": "email",
    "ruleFormula": "isEmpty(checkValue) or contains(checkValue, '@')",
    "params": {},
    "faultMessage": "邮箱格式不正确",
    "severity": "error",
    "nullAsTrue": false
  }
]
```

`ruleFormula` 继续使用现有 `VariableFormula` 解释器；不允许在规则中调用任意 Java 方法、文件、网络或反射。字段引用参数继续支持现有 `checkValue` 和 `f:` 语义。

### 4.2 规则解析与执行设计

新增中性的规则 DTO 和解析器，不让 `CheckRuleOperation` 直接分支大量 JSON 字段：

```text
CheckRuleResolver
  ├─ PlatformRuleProvider
  │    └─ DataCheckRuleManager + current/system 过滤
  ├─ InputRuleProvider
  │    └─ rulesData → CheckRuleSpec
  └─ TableMetadataRuleProvider
       └─ ruleRefTableMate → MetaColumn.checkRuleId/params
```

`CheckRuleSpec` 至少包含：`ruleKey`、`ruleName`、`checkField`、`ruleFormula`、`params`、`faultMessage`、`severity`、`nullAsTrue`、`source`。

#### system 公共租户规则语义

`ConstValueRepo.SYSTEM_TENANT_TOP_UNIT` 的值为 `system`。`system` 是平台特殊租户，不是普通业务租户：

| 当前执行租户 | 可执行的 `DataCheckRule` | 不可执行的规则 |
| --- | --- | --- |
| 普通租户 `T1` | `TOP_UNIT = T1` 或 `TOP_UNIT = system` | 其他业务租户 `T2` |
| 普通租户 `T2` | `TOP_UNIT = T2` 或 `TOP_UNIT = system` | `T1` |
| `system` | `TOP_UNIT = system` | 普通业务租户规则，除非另有明确的平台管理上下文 |

实现要求：

1. `PlatformRuleProvider` 必须接收 `dataOptContext.fetchTopUnit()`，普通租户查询条件固定为 `topUnit_in = [currentTopUnit, ConstValueRepo.SYSTEM_TENANT_TOP_UNIT]`；当前租户为 `system` 时只查询 `system`；
2. 可以参考现有 `DataCheckRuleDao.listRulesByTopUnitWithSystem(...)` 的筛选语义，但不能继续使用不带租户条件的 `listRulesByIds(...)`；建议新增 `listRulesByIdsForExecution(ruleIds, currentTopUnit)`，在 DAO 层完成过滤；
3. 规则执行时，`system` 规则对任何业务租户可复用；业务租户规则不能被其他业务租户通过猜测 `ruleId` 复用；
4. “可执行”与“可管理”分离：业务租户可以执行 `system` 规则，但创建、修改、删除 `system` 规则仍需 `system` 侧的资源管理权限；普通租户只管理自己的规则；
5. 返回规则列表或缓存规则时，结果需要标记 `sourceTenant/topUnit`，前端可显示“公共规则”或“本租户规则”，并按本租户规则优先、system 规则其次的顺序展示；
6. 规则 ID 命中多个可见记录时必须报配置错误，不能根据数据库返回顺序随机选择；同名不是同一规则，不能用 `ruleName` 代替 `ruleId` 做授权。

执行步骤：

1. 先解析和校验全部规则，规则缺字段、重复 key、公式为空、未知平台 ID 在处理数据前失败；
2. 对平台规则按当前 `topUnit` 校验：普通租户只允许当前租户规则或公共 `system` 规则，当前租户为 `system` 时只允许 `system` 规则，不能仅按 `ruleId` 全库读取；
3. 合并 `ruleRefTableMate`、`checkRules`、`rulesData`，按 `ruleSource` 和稳定 `ruleKey` 去重；
4. 将规则中的 `checkField`、`params` 解析为当前行值；
5. 每行执行规则，记录规则级结果和错误，按 `failurePolicy` 处理执行异常；
6. 根据 `outputData/resultMode` 生成旧失败数组、标注数据或摘要；
7. `appendResult/appendMsg` 继续原地回写，但不改变旧默认值。

### 4.3 错误和敏感值策略

错误项统一包括：`rowNo`、`ruleKey`、`ruleName`、`checkField`、`code`、`message`。`checkValue` 只有在 `includeCheckValue=masked/raw` 时写入；`raw` 必须要求显式配置并记录审计级别。

规则执行异常和规则不通过要区分：

| code | 含义 | 默认处理 |
| --- | --- | --- |
| `RULE_FAILED` | 数据不满足规则 | 收集，继续下一规则/行 |
| `RULE_EVALUATION_ERROR` | 公式或参数执行异常 | `failFast` 终止，`continue` 收集 |
| `RULE_NOT_FOUND` | 引用规则不存在/无权限 | 配置错误，预解析阶段失败 |
| `RULE_RESULT_TRUNCATED` | 错误详情达到上限 | 摘要标志，不改变失败计数 |

### 4.4 兼容与迁移

- `ruleSource` 不配置：读取现有 `ruleRefTableMate/checkRules`，继续按平台 `ruleId` 执行；
- 旧 `checkRules` 只有 `ruleId` 时不改变；
- 新内联规则使用 `ruleFormula`，不要求写入 `F_DATA_CHECK_RULE`；
- 帮助文档和 fixture 需要删除“内联但仍必须填写 ruleId”的歧义。

## 5. `desensitize` 研发方案

### 5.1 新旧参数契约

保留：`targetData`、`desensitizeFields`。

新增：

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `policySource` | enum | `fields` | `fields`、`dataset`、`merge`；旧配置为 `fields` |
| `policyData` | variable/dataset | 空 | 项目策略表查询结果或上游策略数据集 |
| `policyField` | string | `field` | 策略数据中的字段名 |
| `ruleField` | string | `rule` | 策略数据中的规则名 |
| `invalidRulePolicy` | enum | `legacyIgnore` | `legacyIgnore`、`failFast`、`collect` |
| `missingFieldPolicy` | enum | `ignore` | `ignore`、`collect`、`failFast` |
| `copyMode` | enum | `legacy` | `legacy` 原地修改、`copy` 复制后处理 |
| `resultMode` | enum | `legacy` | `legacy` 返回原行为、`dataAndSummary` 增加摘要 |
| `errorSampleSize` | int | 100 | 缺失字段/规则错误的最大详情数 |

`policyData` 示例：

```json
[
  { "field": "phone", "rule": "phone" },
  { "field": "idCard", "rule": "id_card" },
  { "field": "email", "rule": "email" }
]
```

项目可以使用：

```text
[sqlQuery 项目脱敏策略表] → [desensitize.policyData=上游数据集]
```

### 5.2 策略解析

新增 `DesensitizePolicyResolver`，将旧 map 和输入数据集统一转换为：

```text
DesensitizePolicy(fieldName, ruleName, params, source, version)
```

第一阶段规则执行继续委托 `DesensitizeOptUtils`，只开放已经存在且有测试基础的规则：

`chinese_name`、`id_card`、`phone`、`address`、`email`、`bank_card`、`account`、`password`。

未知规则不再默认静默忽略：

- `legacyIgnore` 只用于旧配置，记录被忽略规则数；
- 新 `dataset/merge` 模式默认建议 `failFast`；
- `collect` 返回 `INVALID_POLICY` 详情但继续处理其它字段。

`hash`、`tokenize`、可逆加密和自定义遮蔽不在本阶段直接塞进 `SensitiveTypeEnum`。后续若增加，使用独立策略接口和 `keyRef`，不把密钥/算法实现写进节点参数。

### 5.3 数据变更和输出

- `copyMode=legacy`：继续修改目标变量，保持已有流程兼容；
- `copyMode=copy`：复制行对象后脱敏，原始输入不变；复制失败或无法复制的对象按错误策略处理；
- 无论是否回写目标变量，都将处理后的数据放入当前节点数据集，修复当前节点没有稳定输出的问题；
- 摘要写入 `${nodeId}__summary`，包括 `inputCount/processedCount/maskedFieldCount/missingFieldCount/invalidPolicyCount`；
- 脱敏摘要不包含原值、完整策略密钥或原始行。

### 5.4 与 `query` 元数据脱敏的关系

`query` 当前 `desensitize=true` 使用 `MetaColumn.sensitiveType`。本阶段不删除这一能力：

- `query` 的元数据脱敏继续作为旧的表级默认策略；
- `desensitize` 的 `policyData` 是项目可编排的运行时策略；
- 若同一流程同时使用两者，必须在文档中说明顺序，默认只脱敏一次，避免重复遮蔽。

## 6. `query` 研发方案

### 6.1 目标

让元数据查询适合“分页拉取 → 处理 → 写入项目库”的批处理 API，同时保持 `get/list` 和级联查询兼容。

### 6.2 新增参数

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `pageSize` | int | 20 | 继续支持；后端必须限制最大值 |
| `pageNo` | int | 1 | 继续支持；不得小于 1 |
| `fetchMode` | enum | `page` | `page`、`cursor`；`get` 仅允许 `page` |
| `cursorField` | string | 空 | 游标字段，必须是白名单字段，优先使用唯一/索引字段 |
| `cursorValue` | variable/template | 空 | 上一页返回的游标值 |
| `cursorOrder` | enum | `asc` | 游标方向；需要固定排序字段 |
| `maxRows` | int | 0 | 本节点最多读取行数，0 使用平台上限 |
| `includeTotal` | boolean | false | 是否执行额外总数统计；不再由 `isReturnPageInfo` 隐式触发 |
| `resultMode` | enum | `legacy` | `legacy`、`data`、`summary`、`dataAndSummary` |

游标模式在节点数据集中返回 `rows`，并在 `${nodeId}__summary` 返回：

```json
{
  "returnedCount": 1000,
  "hasMore": true,
  "nextCursor": "...",
  "totalRows": null
}
```

`resultMode=legacy` 时仍按 `isReturnPageInfo` 返回数组或旧分页对象；新批处理 API 建议使用 `dataAndSummary`，由 results 节点按项目接口需要组合数据和摘要。

### 6.3 执行与安全

1. 规范化参数优先级：独立 `pageNo/pageSize/sort/order` > `queryParams` 中同名旧参数 > 默认值；同时记录兼容警告；
2. 游标字段、排序字段通过 `MetaTable` 字段白名单映射，禁止把调用者字符串直接拼到 SQL；
3. 游标查询必须产生确定顺序，若排序字段非唯一，追加主键作为稳定 tie-breaker；
4. `maxRows` 达到上限时返回 `hasMore/truncated`，不悄悄当作完整结果；
5. 每页仍复用 `MetaObjectService.pageQueryObjects` 和数据权限过滤；
6. `tableId`、数据服务不存在或当前应用未绑定资源时，返回明确的资源/权限错误；
7. `queryType=get` 保留 `withChildrenDeep`，但与 `fetchMode=cursor` 互斥。

### 6.4 Gateway 修正

- 将 `query` contract 的 `isReturnPageInfo` 默认值与后端统一为 `false`，除非确认已有生成文档依赖 `true`；
- 增加 `fetchMode/cursorField/cursorValue/cursorOrder/maxRows/includeTotal/resultMode`，并用 `dependsOn` 控制显示；
- fixture 示例增加“读取项目规则表的分页批次”场景；
- 更新帮助文档中分页、游标和参数优先级说明。

## 7. `sqlQuery` 研发方案

### 7.1 新增/整理参数

保留旧参数，并新增：

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `executionMode` | enum | `memory` | `memory`、`page`、`offline`；旧 `offlineFile/isPaging` 自动映射 |
| `fetchSize` | int | 0 | JDBC ResultSet fetch hint；0 使用驱动默认，不保证所有数据库都按此分批 |
| `maxRows` | long | 0 | 内存/分页模式的硬上限 |
| `queryTimeoutSeconds` | int | 0 | JDBC 查询超时；0 使用资源默认值 |
| `includeTotal` | boolean | false | 分页时是否执行 count；替代隐式 count |
| `resultMode` | enum | `legacy` | `legacy`、`data`、`summary`、`dataAndSummary` |
| `pageSize` | int | 20 | `executionMode=page` 的批大小，继续兼容 `queryParams.pageSize` |

互斥规则由后端强校验：

- `firstRowAsObject=true` 不能与 `page/offline` 同时使用；
- `executionMode=page` 不能启用 `offlineFile`；
- `executionMode=offline` 只能使用 CSV/JSON/Excel；
- `maxRows`、`pageSize`、`fetchSize` 必须在平台上限内。

### 7.2 内存、分页和离线三种模式

| 模式 | 数据承载 | 适用 |
| --- | --- | --- |
| `memory` | `JSONArray` | 小结果、页面/API 下游继续处理 |
| `page` | 一页 `JSONArray` + `hasMore/total` | 项目批处理循环，每页处理后写入项目库 |
| `offline` | `FileDataSet` + 摘要 | 大结果文件交换、离线质量检查、下游文件节点 |

离线模式必须把真实 `rowCount`、文件格式、文件大小、文件名、是否截断写入 `${nodeId}__summary` 或 envelope；不能继续只返回“成功 1 条”。

### 7.3 SQL 和资源安全

- `querySql` 仍使用参数驱动 SQL，所有值通过命名参数绑定；
- `extraFilters` 只允许结构化字段、操作符和参数，后端把字段映射到 `ResultSetMetaData`/白名单，禁止原始 SQL 片段；
- `databaseId` 为空、资源不存在或不是可读资源时立即返回参数/资源错误；
- 数据权限过滤继续通过 `DataScopePowerManager`，并在 DDE 入口增加统一资源授权守卫；
- debug 日志只打印脱敏后的 SQL 参数和摘要，不能打印全量结果或敏感值；
- PreparedStatement、ResultSet 和文件输出使用明确的 try-with-resources；连接释放仍交给 DDE `TransactionScope`，不在节点中提前关闭共享事务连接。

### 7.4 参数优先级与结果兼容

规范化优先级：

```text
独立参数 pageNo/pageSize/fetchSize
  > queryParams 中同名参数（兼容旧配置）
  > 默认值
```

当发现同一字段两个值不同时，使用独立参数并在 debug/运行摘要记录 `parameterConflict`，不静默使用不确定值。

## 8. `sqlWrite` 研发方案

### 8.1 新增参数

保留 `tableId`、`data`、`fieldMap`、`writeType`、`saveAsWhole`、`resultTag`、`resultMsgTag`，新增：

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `batchSize` | int | 1000 | 替代硬编码常量，建议上限 5000 |
| `commitMode` | enum | 旧值映射 | `api`、`batch`、`row` |
| `failurePolicy` | enum | 旧值映射 | `failFast`、`continue` |
| `maxRows` | long | 0 | 防止输入数据集无限增长 |
| `resultMode` | enum | `legacy` | `legacy`、`summary`、`dataAndSummary` |
| `errorSampleSize` | int | 100 | 错误行摘要上限 |
| `dryRun` | boolean | false | 只做字段、类型、主键和权限校验 |

兼容映射：

- `saveAsWhole=true` 且未配置 `commitMode` → `commitMode=api`；
- `saveAsWhole=false` 且未配置 `commitMode` → `commitMode=row`；
- 旧逐条模式的 `resultTag/resultMsgTag` 继续写回输入行；
- 新 `commitMode=batch` 使用 `batchSize` 分块提交，不改变旧默认。

### 8.2 批量写入路径

拆分为可测试的 `SqlBatchWriter`：

```text
校验资源/字段/类型
    ↓
把输入转为行迭代器（限制 maxRows）
    ↓
按 batchSize 生成 PreparedStatement 批次
    ↓
执行批次 + 主键回填 + 记录 updateCounts
    ↓
按 commitMode 提交/保留事务
    ↓
生成摘要和错误样本
```

实现要求：

1. `fieldMap` 只能映射元数据字段，表达式值通过现有 `MapDataOperation.mapDataRow` 计算；
2. 类型转换和必填/字段规则在进入 JDBC batch 前完成；
3. 批次失败时优先使用 `BatchUpdateException.updateCounts` 定位行，定位不到时只返回批次范围，不伪造精确行号；
4. `failurePolicy=continue` 时把失败批次拆成更小批次或逐行重放，设置最大重试/拆分深度，防止异常数据导致指数级开销；
5. 生成键回填必须按每个 batch 验证顺序和数量，不依赖跨 batch 的全局下标；
6. `merge`/`insertIgnore` 先保持当前语义，N+1 优化另列任务；
7. `dryRun` 不执行数据库写入，不用“执行后回滚”冒充 dry-run。

### 8.3 写入摘要

摘要至少区分：`insertedCount`、`updatedCount`、`skippedCount`、`failedCount`、`batchCount`、`committedBatchCount`、`rolledBackBatchCount`。失败项使用 `rowNo + primaryKey + code + message`，不返回完整原始行。

## 9. `update` 研发方案

### 9.1 与 `sqlWrite` 的边界

| 组件 | 主要语义 | 是否处理元数据关系 |
| --- | --- | --- |
| `sqlWrite` | 直接装载一张元数据表，强调字段映射、批量 JDBC、幂等写和吞吐 | 否 |
| `update` | 业务对象新建/更新/删除/合并，支持子表级联、逻辑删除和版本校验 | 是 |

不能把 `update` 简单替换成 `sqlWrite`，否则会破坏 `withChildrenDeep`、`MetaRelation`、删除标志和版本字段语义。

### 9.2 新增参数

保留 `tableId`、`updateType`、`withChildrenDeep`、`data`，新增：

| 参数 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `batchSize` | int | 100 | 根对象分块大小；级联场景建议小于 `sqlWrite` |
| `commitMode` | enum | `api` | `api`、`batch`、`row`；旧行为是 API 事务范围 |
| `failurePolicy` | enum | `failFast` | `failFast`、`continue` |
| `maxRows` | int | 0 | 根对象上限，不把子对象计入根行数但摘要需统计总操作数 |
| `resultMode` | enum | `legacy` | 旧输出或完整结果摘要 |
| `errorSampleSize` | int | 100 | 错误根对象详情上限 |
| `dryRun` | boolean | false | 做关系、字段、权限、版本和规则校验，不执行写入 |

### 9.3 分层执行策略

#### 快速路径

适用：`withChildrenDeep=0`、没有逐行特殊生成逻辑、`updateType` 为 `new/update`，且目标数据库支持稳定 JDBC batch。

```text
全部根对象预校验
  → 按 batchSize 生成表级 PreparedStatement
  → batch 执行并记录 updateCounts
  → commitMode 提交
```

#### 兼容路径

适用：存在子表、`merge`、`softDelete`、`updateWithVersion`、自动字段生成或复杂关系替换。

```text
根对象预校验
  → 每个根对象在同一连接事务内调用 MetaObjectService
  → 子表递归/删除/版本检查
  → 按 row/batch/api 提交
  → 记录根对象级结果和子操作计数
```

先交付兼容路径的批次控制和结果摘要，再把无级联的常见路径升级为真正 JDBC batch，避免第一期重写整个 `MetaObjectServiceImpl`。

### 9.4 必须修复的行为

1. `JSONObject.from(currentUserDetails)` 改为无登录用户时使用空 `extParams`，支持定时任务和 Agent 调用；
2. 不再在循环中反复覆盖 `bizModel.putDataSet(nodeId, objectMap)`；旧 `legacy` 可保留最后对象兼容，但新模式返回结果列表/摘要；
3. 所有根对象先做字段规则、数据范围和关系结构预校验，避免写了一半才发现配置错误；
4. `updateWithVersion` 改为数据库侧原子条件更新：`where pk and version = expectedVersion`，根据 affected rows 判断冲突；
5. 级联 row commit 必须把根对象和其子对象放在同一事务；
6. `failurePolicy=continue` 时不能吞掉错误，必须返回根对象主键、失败阶段（主表/子表/版本/删除）和错误码；
7. 级联删除和软删除的子对象数量进入 `cascadeOperationCount`，不与根对象成功数混淆。

### 9.5 事务矩阵

| 场景 | `commitMode=api` | `commitMode=batch` | `commitMode=row` |
| --- | --- | --- | --- |
| 无子表 insert/update | API 结束统一提交 | 每批根对象提交 | 每根对象提交 |
| 有子表 new/update/merge | API 结束统一提交 | 每批根对象，根及子表同批事务 | 每根对象及子表同一事务 |
| delete/softDelete | API 结束统一提交 | 每批根对象 | 每根对象 |
| updateWithVersion | 冲突时按 API 策略处理 | 冲突批可继续/回滚 | 单根冲突不影响已提交根 |
| `rollbackOnError` | 支持，由外层 scope 全部回滚 | 新配置拒绝；已提交批次无法由外层回滚 | 新配置拒绝；旧 `saveAsWhole=false` 仅兼容保留并告警 |

事务矩阵需要在实现前通过集成测试确认 `TransactionScope` 和显式 `commit` 的组合，不允许只凭参数名称承诺原子性，也不承诺跨多个外部数据源的分布式原子提交。

## 10. 共享实现拆分与文件计划

### 10.1 后端新增/调整

| 文件/模块 | 计划 |
| --- | --- |
| `dde/engine/bizopt/logic/CheckRuleOperation.java` | 规则来源解析、预校验、批次处理、摘要和错误截断 |
| `resource/utils/DataCheckResult.java` | 抽取可复用的 `CheckRuleSpec` 执行逻辑；保留 `DataCheckRule` 兼容入口 |
| `dde/engine/bizopt/logic/CheckRuleSpec.java`、`CheckRuleResolver.java` | 中性规则 DTO 和 platform/input/table 三种 provider，不是治理 PO |
| `resource/service/DataCheckRuleManager` / DAO | 新增按 `ruleIds + topUnit` 的安全查询或服务层过滤，禁止跨租户规则引用 |
| `dde/engine/bizopt/logic/DesensitizeOperation.java` | 策略数据集解析、严格/兼容错误模式、copyMode、稳定输出和摘要 |
| `dde/engine/bizopt/logic/DesensitizePolicyResolver.java` | 将旧 map 和输入策略统一为规则列表；未知规则处理策略 |
| `dde/engine/bizopt/data/MetadataQueryOperation.java` | 游标/分页 envelope、maxRows、参数优先级、资源校验和摘要 |
| `dde/engine/bizopt/data/QuerySqlOperation.java` | executionMode、fetch/timeout/maxRows、离线摘要、互斥校验和结构化过滤 |
| `dde/engine/bizopt/data/WriteSqlOperation.java` | `SqlBatchWriter`、batchSize、commitMode、failurePolicy、错误定位和摘要 |
| `dde/engine/bizopt/data/MetadataUpdateOperation.java` | 分块/失败策略/结果摘要、预校验、空用户修复和兼容路径 |
| `resource/service/MetaObjectService(Impl)` | 原子版本更新、必要的无级联 batch API；不改变关系递归公共接口 |
| `dde/engine/bizopt/support/BatchExecutionOptions.java`、`BatchSummary.java` | 通用参数解析和内部摘要模型，避免六个 Operation 各写一套 |

### 10.2 前端契约和文档

同步修改：

```text
locode-www/packages/schema/contracts/gateway/nodes/check.ts
locode-www/packages/schema/contracts/gateway/nodes/desensitize.ts
locode-www/packages/schema/contracts/gateway/nodes/query.ts
locode-www/packages/schema/contracts/gateway/nodes/sql-query.ts
locode-www/packages/schema/contracts/gateway/nodes/sql-write.ts
locode-www/packages/schema/contracts/gateway/nodes/update.ts
locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams/*.json
locode-www/packages/schema/contracts/gateway/index.test.ts
document/ai-prompt/template/optNodeList.json
document/help-doc/chapter4-optflow/4.6-transform-nodes.md
document/help-doc/chapter1-resource/1.3-check-rule.md
```

契约要求：

- 新 enum 使用 `enumProp`，数值使用带边界的 `numberProp`；
- `rulesData/policyData` 使用 variable/typed value setter，不强制绑定平台规则表；
- `commitMode/failurePolicy/resultMode/executionMode/fetchMode` 用 `dependsOn` 控制互斥字段；
- fixture 字段名必须与 Operation 实际读取一致；
- 旧配置回放 fixture 必须保留，新增 fixture 覆盖 input rule、policy dataset、分页、离线、分块提交和错误继续。

## 11. 研发阶段与交付计划

### 阶段 A：契约冻结和基线回放

交付：参数兼容矩阵、旧 API 样例、输出快照、事务行为记录和错误码清单。

工作项：

1. 从现有 fixture、帮助文档和 Java 读取逻辑生成真实参数表；
2. 修订“check 内联规则”的定义，确定 `ruleSource/rulesData` 字段；
3. 确认 `query` contract 的 `isReturnPageInfo` 默认值迁移策略；
4. 记录 `saveAsWhole`、DDE `transactionErrorPolicy` 和 `commit` 节点组合的现有行为；
5. 建立六个节点的旧配置回放测试。

完成门槛：旧配置在改动前后输出 JSON 结构、错误码和提交结果有可比较快照。

### 阶段 B：共享批处理和结果基础设施

交付：`BatchExecutionOptions`、`BatchSummary`、`RowErrorCollector`、错误样本截断、结果数据集命名约定。

工作项：

- 统一参数默认值、上限和非法值错误；
- 统一 `nodeId__summary` 写入和 `resultMode`；
- 统一行号、主键、错误码、消息和 `truncated` 语义；
- 统一敏感值不落错误摘要的默认策略；
- 为 API 事务 scope、batch commit、row commit 写最小集成测试。

完成门槛：至少一个逻辑节点和一个写入节点能共用同一套摘要/错误模型。

### 阶段 C：`check` 与 `desensitize`

交付：输入规则、项目策略数据集、兼容模式、严格模式、复制模式和 Gateway 配置。

顺序：

1. 先实现 `CheckRuleSpec` 和三种 provider；
2. 给 platform provider 加租户/system 规则过滤；
3. 实现 check 的规则预校验、批次错误采集和结果模式；
4. 实现 `DesensitizePolicyResolver` 和 policyData；
5. 增加 copyMode、未知策略处理和稳定节点输出；
6. 更新帮助文档和 fixture。

完成门槛：规则/策略从项目 `sqlQuery` 输出直接接入节点，不创建平台业务规则记录；敏感值默认不出现在错误摘要。

### 阶段 D：`query` 与 `sqlQuery`

交付：分页/游标 envelope、内存/分页/离线模式、maxRows、fetchSize、timeout、真实离线摘要和结构化过滤。

顺序：

1. 先修复资源校验、互斥参数和参数优先级；
2. `query` 实现 page envelope，再实现 cursor 模式；
3. `sqlQuery` 抽取统一 SQL 执行选项和分页结果；
4. 增加离线文件真实行数、文件信息和摘要；
5. 增加大数据量、count 开关和 PreparedStatement 生命周期测试。

完成门槛：可以用 `query/sqlQuery → check → sqlWrite` 循环处理项目数据库中的多批数据，单批不超过内存上限。

### 阶段 E：`sqlWrite` 与 `update`

交付：分块写入、失败继续、提交模式、dry-run、写入摘要、级联更新兼容路径和无级联快速路径。

顺序：

1. `sqlWrite` 先抽取 batch writer，保留旧 `saveAsWhole`；
2. 增加 batch commit 和错误批次拆分；
3. 修复生成键回填、结果输出和错误定位；
4. `update` 先实现预校验/摘要/commitMode/failurePolicy；
5. 修复无用户任务和最终只输出最后一行的问题；
6. 最后实现无级联 `update/new` 的 JDBC batch 和原子版本更新；
7. 级联路径以兼容性和事务正确性优先，不强行批量 SQL 化。

完成门槛：批量装载和业务对象级联更新能分别解释成功数、失败数、提交批次和回滚结果。

### 阶段 F：联调、性能和发布

交付：Gateway 契约、文档、前后端测试、H2/目标数据库验证、升级说明。

工作项：

- 运行 schema package 相关 Vitest 和 type-check；
- 执行 `mvn -pl locode-platform-core -am -DskipTests compile`；
- 在 H2 和至少一种生产目标数据库验证分页、批写、版本和关系；
- 使用 1 万、10 万、100 万行测试内存、吞吐和错误详情上限；
- 验证 `commitPartial/rollbackOnError`、显式 `commit` 节点和 `commitMode` 组合；
- 更新 AI 算子摘要、帮助文档、升级迁移说明和回滚开关。

## 12. 测试矩阵与验收标准

### 12.1 `check`

| 场景 | 验收 |
| --- | --- |
| 旧平台规则 | 输出与旧版本一致；普通租户可执行自身和 `system` 公共规则，不能执行其他业务租户规则 |
| system 公共规则 | 普通租户可以复用；system 规则的创建/修改/删除仍受 system 管理权限保护 |
| input 规则 | 不写平台规则表，公式、参数、消息可执行 |
| mixed 规则 | 平台/输入规则合并去重，重复 key 行为确定 |
| 缺失规则/非法公式 | 预解析失败，不能处理一半后才报错 |
| 多规则多行 | `rowNo/ruleKey` 正确，错误样本受限 |
| 敏感字段 | 默认不返回原值；masked/raw 语义可测试 |
| 空、Map、JSONArray | 数据集类型和空集合行为稳定 |
| `appendResult/appendMsg` | 旧原地修改兼容，新的 resultMode 输出正确 |

### 12.2 `desensitize`

| 场景 | 验收 |
| --- | --- |
| 旧 `desensitizeFields` | 所有现有规则输出保持一致 |
| 项目策略数据集 | `sqlQuery → desensitize` 可运行 |
| merge 冲突 | 同字段策略重复时有明确优先级/报错 |
| 未知规则 | legacyIgnore/collect/failFast 三种结果正确 |
| 缺字段/非字符串/null | 不抛不可解释异常，按 missingFieldPolicy 处理 |
| copyMode | copy 不污染上游；legacy 保持旧行为 |
| 输出和摘要 | 当前节点有稳定输出，摘要不含明文敏感值 |

### 12.3 `query/sqlQuery`

| 场景 | 验收 |
| --- | --- |
| 旧 get/list | 输出、字典映射、元数据脱敏和权限过滤不回归 |
| page/cursor | `hasMore/nextCursor` 正确，排序稳定，不重复/漏行 |
| SQL memory/page/offline | 三种模式互斥校验和输出正确 |
| 参数冲突 | 独立字段优先，记录兼容冲突 |
| maxRows | 达到上限有 `truncated`，不会假装完整 |
| count 开关 | `includeTotal=false` 不执行额外 count |
| 超时/资源不存在 | 错误码和资源释放正确 |
| 大结果 | 内存模式受限，离线模式流式写文件并报告真实行数 |

### 12.4 `sqlWrite/update`

| 场景 | 验收 |
| --- | --- |
| insert/update/merge/insertIgnore | 记录数、主键回填和幂等语义正确 |
| update 各类型 | new/update/delete/merge/softDelete/version 不回归 |
| commitMode | api/batch/row 与 DDE scope 组合可验证 |
| failurePolicy | failFast/continue 的已成功、失败、跳过数量准确 |
| batchSize | 1、1k、最大值和非法值行为明确 |
| 级联 | 根/子表同事务，深度和删除语义正确 |
| 版本冲突 | 数据库侧原子判断，不出现读写竞态覆盖 |
| dryRun | 不发生写入、提交、触发器副作用 |
| 资源/权限 | 跨租户 tableId/serviceId 被拒绝 |
| 错误结果 | 只输出主键/行号/错误码，不泄露完整敏感行 |

## 13. 风险、回滚与发布策略

### 13.1 风险

- 新的输入规则可能执行来自项目数据库的表达式，必须复用受限 `VariableFormula`，不能开放任意脚本；
- `commitMode=batch/row` 与 DDE 外部资源事务无法提供跨库原子性，文档必须明确边界；
- 游标分页依赖稳定排序和可比较字段，不应默认对任意字符串字段启用；
- `BatchUpdateException` 在不同 JDBC 驱动上的 updateCounts 语义不同，错误行定位必须允许“不精确”；
- 级联更新性能和事务锁范围可能显著扩大，需要分别压测快速路径和兼容路径；
- `copyMode=copy` 对 JSONObject、Map、Java Bean 和嵌套集合的深复制成本不同，先限定支持的数据形态。

### 13.2 发布开关

建议通过 API/节点参数启用新语义，不修改旧配置的默认行为：

- 新 `ruleSource/input`、`policySource/dataset` 显式启用；
- 新 `executionMode/page/cursor` 显式启用；
- 新 `commitMode=batch`、`failurePolicy=continue` 显式启用；
- 发生异常时可按节点类型回退到旧实现路径；
- 在 `CallApiLogDetail` 中记录新参数模式和摘要版本，便于灰度比较。

## 14. 第一阶段完成定义

第一阶段完成不是“六个类增加了几个参数”，而是同时满足：

1. `check` 可从项目数据库读取规则数据集运行，且旧平台规则兼容；
2. `desensitize` 可从项目数据库读取策略数据集运行，未知规则有明确错误策略；
3. `query/sqlQuery` 可以安全地分页/离线读取大批数据，返回可继续循环的摘要；
4. `sqlWrite` 支持可配置分块、失败策略和提交模式；
5. `update` 支持批次控制但保留元数据级联、软删除和版本语义；
6. 所有治理相关结果仍由被研发项目自行使用 `sqlWrite/update/workflow` 持久化，Locode 核心不新增治理业务表；
7. Gateway、fixture、帮助文档、后端实现和测试的字段语义完全一致。
