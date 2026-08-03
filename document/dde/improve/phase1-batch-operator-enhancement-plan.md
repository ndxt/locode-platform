# 第一阶段：基础算子与逻辑组件兼容优先增强方案

> 状态：兼容性复核完成，代码/契约/文档已实现；真实数据库集成与性能门禁待验收
>
> 日期：2026-08-02
>
> 范围：六个基础算子 `check`、`desensitize`、`query`、`update`、`sqlQuery`、`sqlWrite`，以及已确认同步增强的 `compare`、`stat`、`map`、`toTree/sortAsTree`
>
> 目标：增强 Locode 研发数据治理业务系统的能力，同时保持从老系统导入的成熟算子契约。
>
> 数据边界：数据标准、质量任务、脱敏规则、问题数据和运行结果由被研发项目自己的数据库保存。

## 1. 本次复核结论

原方案关于数据集与执行状态分离、六个算子分类、分页结构、失败关闭、权限和性能约束的
总体方向继续保留。需要修正的是原方案中的一个基础假设：Locode 尚未正式上线，不等于
这些算子没有历史契约。当前算子从已运行多年的老系统导入，参数名、默认值、输出形态和
副作用语义已经具有实际兼容价值。

因此，阶段一统一采用以下原则：

> 对现有组件进行增强时，没有充分理由，不修改已有规则；能在原参数下兼容扩展的，不更名；
> 能修复实现的，不重新发明契约。以下三类增强已经确认属于阶段一：SQL 批读取/JDBC batch、
> `compare/stat/map/toTree` 的通用能力增强、`query/update` 的互斥 `relations` 精确关系模式。

`desensitizeFields` 改名为 `policies` 不满足上述门槛。P1 保留 `desensitizeFields`，在同一
参数下增加运行时取值能力，不新增 `policies` 别名，也不要求已有流程迁移。

## 2. 兼容性与变更门禁

### 2.1 必须保持的外部契约

- 保留六个算子已有的节点类型名；
- 保留已有参数名、默认值以及参数省略时的行为；
- 保留节点数据集与 `ResponseData` 执行状态分离；
- 保留 `PageQueryResult` 的 `objList`、`pageDesc`；
- 保留 `targetData` 的 `leftValue` 原地修改语义；
- 保留 `check` 默认输出不通过明细、可选追加结果字段的语义；
- 保留 `query` 内置 `desensitize`、`isAppendRequestParams` 和旧分页参数来源；
- 保留 `query/update` 的 `withChildrenDeep` 默认值；
- 保留 `sqlWrite.saveAsWhole`、`resultTag`、`resultMsgTag` 及其事务语义；
- 不增加六个节点共用的 `data/errors/summary` envelope；
- 不在平台库增加数据治理业务表或治理领域 PO。

### 2.2 允许进入 P1 的变更

变更至少满足以下一项，并有回归测试：

1. 修复跨租户访问、敏感数据泄露、SQL 注入或权限绕过；
2. 修复与既有契约不一致的明确缺陷，例如数组只返回最后一条、单对象被改成数组；
3. 在不改变旧输入行为的前提下，为同名参数增加新的输入形态；
4. 增加显式可选的限额、超时或批大小，未配置时保持旧行为；
5. 消除可测量的 N+1、重复序列化、重复查询或资源泄露问题。

### 2.3 不进入 P1 的变更

- 仅为了命名更“现代”而重命名参数；
- 删除仍有经济价值的老参数，再用一组新参数重新表达相同行为；
- 改变参数默认值；
- 把旧输出替换成另一种默认输出；
- 为未来可能出现的需求预建通用策略或统一结果模型；
- 没有真实吞吐数据就重写数据库方言或替换既有事务语义；
- 把已确认的批处理、四个逻辑组件或 `relations` 继续延期为候选项。

若以后必须实施破坏性变更，应使用明确的契约版本，并保留旧版本执行路径；不能通过同名
字段静默改变语义。

## 3. 六个算子复核矩阵

| 算子 | 保留的老契约 | P1 必做 | 兼容增强 | 本阶段不做 |
| --- | --- | --- | --- | --- |
| `check` | `checkRules`、`ruleRefTableMate`、`appendResult/appendMsg` 和失败明细输出 | 规则租户隔离、失败前不部分标注、错误消息不带原值 | `checkRules` 同名参数可引用运行时规则数组；完整公式规则作为数组项的新增形式 | `platformRules/metadataTableIds/rules/resultMode` 重命名组合 |
| `desensitize` | `targetData`、`desensitizeFields`、原地覆盖、固定八种规则 | 全量预检查、失败关闭、日志与异常不序列化目标数据 | `desensitizeFields` 支持旧 Map 和运行时规则行数组 | `policies`、密钥型规则、条件策略、策略版本引擎 |
| `query` | `queryType`、旧分页参数来源、`desensitize`、`isAppendRequestParams`、`withChildrenDeep=1` | 权限、空值、输出形态和 count 行为修复 | 增加 `relations` 精确关系路径，与 `withChildrenDeep` 互斥；旧参数继续有效 | 删除老参数、修改级联默认值 |
| `update` | 所有 `updateType`、`withChildrenDeep=1`、流程事务 | 完整数组输出、主键回填、空用户、原子版本更新 | 增加 `relations` 精确关系路径，与 `withChildrenDeep` 互斥 | 修改默认深度、引入独立批提交 |
| `sqlQuery` | 现有分页、首行、离线文件、额外过滤和请求参数语义 | 分页批读取、SQL/资源安全、超时、资源释放、输出形态 | 可选 `fetchSize/limit/timeoutSeconds`，分页直接作为批次协议 | 用统一 envelope 替换现有输出、删除兼容参数 |
| `sqlWrite` | `saveAsWhole`、四种写类型、逐行标记、默认 1000 内部分批 | 可配置 JDBC batch、事务/错误边界、主键回填、错误安全 | 增加 `batchSize/transactionMode/errorPolicy`，缺省由 `saveAsWhole` 推导 | 删除或静默改变 `saveAsWhole` |
| `compare` | 两个单对象 Map 差异输出 | 保留单对象模式并增加集合差异 | `keyFields/compareFields/tolerance/maxDetails` | 新增 `datasetCompare/schemaCompare` 节点 |
| `stat` | 现有分组统计和统计类型 | 保留普通统计并增加可选 profile | `profile` 只在显式配置时启用 | 首期独立 `dataProfile` |
| `map` | 现有 fieldMap 表达式映射 | 保留字段映射和输出形态 | 增加受限 normalize 函数、规则数据集和安全失败记录 | 治理专用 `valueNormalize` 节点 |
| `toTree/sortAsTree` | 父子表达式的森林/扁平树语义 | 深度、环和节点数上限 | 增加明确警告和最大节点数，不改变森林语义 | 通用 `graphTraverse` 节点 |

## 4. 共同执行契约

### 4.1 数据和状态

现有 DDE 契约继续保持：

- 业务数据通过 `bizModel.putDataSet(nodeId, data)` 或现有 `leftValue` 目标发布；
- 执行状态通过 `ResponseData` 返回；
- `__last_return`、`__last_error` 和 `branch` 继续观察执行状态；
- 不把执行错误对象混进普通业务数据集；
- 不建立六个算子的公共 `OperationResult`。

### 4.2 分页

需要返回分页信息时继续使用：

```json
{
  "objList": [],
  "pageDesc": {
    "pageNo": 1,
    "pageSize": 20,
    "totalRows": 100
  }
}
```

`isReturnPageInfo=false` 时返回原始列表。P1 不引入 `data/rows/page` 等第二套分页字段。

### 4.3 性能和安全

- 不在正常热路径增加全量深拷贝、快照或统一 envelope；
- 原地修改算子使用“先解析和校验，后统一应用”，不创建目标数据副本；
- 未显式启用 `maxBytes` 时，不为统计或日志序列化完整数据；
- 日志只取有界样本并执行敏感字段处理；异常不得携带整行或完整目标数据；
- JDBC、HTTP、文件等阻塞调用在底层实际支持的位置应用 deadline/timeout；
- 超过硬限额时失败，不用 `truncated=true` 掩盖限额错误。

## 5. `desensitize`：保留参数名的运行时增强

### 5.1 决策

`desensitizeFields` 表达的是“字段到脱敏规则的映射”，与现有八种固定遮蔽规则一致；P1
没有条件、优先级、密钥引用、策略版本或义务合并等足以形成独立 policy 模型的需求。
因此不改名为 `policies`。

运行时灵活性通过同名参数的值类型解决：

1. 保留原有字段到规则 Map；
2. 允许同一参数使用 `variable` 引用运行时 Map；
3. 允许运行时查询返回 `{field, rule}` 或 `{key, value}` 规则行数组；
4. 不同时支持 `desensitizeFields` 和 `policies`，避免优先级和冲突规则。

### 5.2 兼容输入

原有输入保持不变：

```json
{
  "targetData": {
    "__type__": "leftValue",
    "value": "filterNode"
  },
  "desensitizeFields": {
    "__type__": "list-as-map",
    "value": [
      { "key": "phone", "value": "phone" },
      { "key": "idCard", "value": "id_card" }
    ]
  }
}
```

运行时 Map：

```json
{
  "targetData": {
    "__type__": "leftValue",
    "value": "filterNode"
  },
  "desensitizeFields": {
    "__type__": "variable",
    "value": "desensitizeRuleMap"
  }
}
```

运行时规则行数组仍使用同一个参数名：

```json
[
  { "field": "phone", "rule": "phone" },
  { "field": "idCard", "rule": "id_card" },
  { "field": "email", "rule": "email" }
]
```

### 5.3 执行边界

- 保留 `targetData` 的 `leftValue` 语义；
- 保留现有八种固定规则：`chinese_name/id_card/phone/address/email/bank_card/account/password`；
- 空规则配置和空目标数据保持原有成功语义；
- 单行缺字段或值为 `null` 保持跳过语义，不新增“全局未出现即失败”的破坏性规则；
- 未知规则、空字段名、重复规则行和非法目标形态在修改目标前失败；
- 全部规则和目标行预检查通过后才统一覆盖；
- 不增加原值副本，不在日志和异常中输出 `targetData`；
- 不承诺 JVM 物理内存擦除，也不清除节点执行前已经存在的别名；
- hash、tokenize、encrypt 等密钥型保护继续由后续独立安全设计处理。

## 6. `check`：在原参数下增强规则来源

### 6.1 保留行为

继续保留：

- `targetData`；
- `checkRules`；
- `ruleRefTableMate`；
- `appendResult=false`、`appendMsg=false`；
- `resultFieldName`、`msgFieldName`；
- 节点数据集默认返回不通过明细；
- 启用追加参数时原地标注目标数据。

P1 不引入 `platformRules`、`metadataTableIds`、`rules` 和 `resultMode` 来替换上述参数。

### 6.2 兼容增强

`checkRules` 已经是数组并支持 typed value。P1 在数组项内区分两种模式：

- 平台规则引用：保留 `{checkField, ruleId, params}`；
- 完整输入规则：新增 `{ruleKey, ruleName, checkField, ruleFormula, params, faultMessage}`。

完整规则可以来自项目表查询结果，但仍复用受限 `VariableFormula`，不允许 Java、反射、文件、
网络或进程调用。两种模式不得在同一数组项内混用。

### 6.3 必须修复

- 平台 `ruleId` 只能读取当前租户和 `system` 公共规则；
- `system` 当前租户只能读取 `system`；
- 规则、字段、公式和参数在修改目标前完成校验；
- 业务不通过仍是失败明细，不变成系统异常；
- 规则执行异常不能留下部分标注；
- 明细和异常不得插入未脱敏的完整记录值。

## 7. `query`：修复边界，不重写成熟查询契约

### 7.1 保留行为

- `queryType=get` 返回对象或 `null`；
- `queryType=list` 返回列表，`isReturnPageInfo=true` 时返回 `PageQueryResult`；
- 保留 `queryParams` 中已有的分页参数兼容读取；
- 顶层 `pageNo/pageSize/sort/order` 存在时优先；
- 保留 `isAppendRequestParams` 的已有行为；
- 保留内置 `desensitize`；显式 `desensitize` 节点可以用于更灵活的出口脱敏，但不替换老能力；
- `withChildrenDeep` 默认仍为 1。

### 7.2 P1 工作

- 固定对象、列表、`PageQueryResult` 三种已有输出；
- 修复空记录、空字典映射和元数据不存在时的边界；
- `isReturnPageInfo=false` 时避免不必要的 count；
- 顶层参数优先，老 `queryParams` 回退有回归测试；
- 保持数据范围过滤和资源授权；
- 增加 `relations` 精确关系路径模式，例如 `items`、`items.details`；
- `withChildrenDeep` 与 `relations` 同时配置时在访问数据库前返回冲突错误；
- 先校验路径存在、权限和循环，再按既有 MetaObjectService 关系加载；
- `queryType=list` 继续禁止级联，避免批量列表隐式放大查询。

## 8. `update`：只修复明确缺陷

### 8.1 保留行为

- 保留 `new/update/delete/merge/softDelete/updateWithVersion`；
- 保留 `withChildrenDeep`，省略时仍按旧默认值 1；
- 保留流程事务和数据范围检查；
- 增加 `relations` 精确关系路径模式，与 `withChildrenDeep` 互斥；
- `relations=[]` 只处理根对象；路径不存在、无权限或循环在写入前失败；
- 不把元数据对象更新改造成大数据批写工具。

### 8.2 P1 工作

- 单对象输入仍输出对象，数组输入输出完整数组；
- 所有对象处理后只发布一次，不能只留下最后一条；
- 数据库生成主键写回 `MetaColumn.propertyName`；
- 根对象和级联子对象分别验证主键回填；
- 无当前用户时扩展参数使用空 Map；
- `updateWithVersion` 使用数据库原子条件更新，0 行明确返回版本冲突；
- 任一级联失败继续服从 DDE 流程事务，不把错误对象混进数据集。

## 9. `sqlQuery`：以分页为基础提供可编排批读取

### 9.1 保留模式

1. 普通列表；
2. `firstRowAsObject=true` 的对象或 `null`；
3. `isPaging=true` 的当前页列表；
4. `isReturnPageInfo=true` 的 `PageQueryResult`；
5. `offlineFile=true` 的现有文件输出；
6. `queryParams`、`isAppendRequestParams` 和 `extraFilters` 的兼容行为。

### 9.2 批读取协议

- `isPaging=true` 时 `pageNo` 是批次序号，`pageSize` 是批大小；
- `isReturnPageInfo=false` 返回当前页数组，避免批流程反复解包；
- 每批返回数量等于 `pageSize` 时递增 `pageNo`，小于时结束；
- SQL 必须由调用方提供稳定排序，动态变化数据应使用业务键游标或离线文件；
- 不宣传 offset 分页为一致性快照，也不增加另一套 `batchNo/batchSize` envelope。

### 9.3 P1 工作

- 固定上述输出并补互斥参数校验；
- 分页参数顶层优先，兼容旧参数来源；
- SQL 值继续使用命名参数；
- `extraFilters` 只能通过结构化字段和命名值生成，不能接受任意 SQL 片段；
- 在 JDBC 驱动和连接池实际支持的位置应用 fetch size、查询超时和 deadline；
- Statement、ResultSet 和离线文件资源必须可靠关闭；
- 文档要求批读取使用稳定排序，但不在运行时重写用户 SQL或虚假保证一致性快照；
- 新增可选 `fetchSize`、`limit`、`timeoutSeconds`，未配置时保持当前默认；
- `limit` 到达时停止读取并将截断状态写入既有 `ResponseData`/诊断字段，硬限额超出则失败；
- 校验 `firstRowAsObject/offlineFile/isPaging/isReturnPageInfo` 互斥组合；
- 保留现有 `extraFilters` 输入，但限制为结构化字段和命名值，禁止任意 SQL 片段。

## 10. `sqlWrite`：保留 `saveAsWhole` 的批写增强

### 10.1 保留行为

- 保留 `insert/update/merge/insertIgnore`；
- 保留 `saveAsWhole=false` 的逐行提交和行级结果字段；
- 保留 `saveAsWhole=true` 的整体批写路径；
- 保留 `resultTag/resultMsgTag` 参数名和默认值；
- 保留缺省 1000 行内部分批；
- `saveAsWhole` 继续作为旧配置入口；新增参数存在时必须显式解析冲突，不静默覆盖旧值；
- 未配置新参数时：`saveAsWhole=true` 推导 `transactionMode=flow,errorPolicy=stop`，
  `saveAsWhole=false` 保持逐行提交和继续处理。

### 10.2 P1 工作

- 内部迭代可以使用 List，但节点输出保持原输入对象/数组形态；
- 批量和逐行生成主键都写回原记录；
- 修复重复读取 generated keys 和键数量不一致；
- 批执行前完成当前批字段映射与类型校验；
- 字段只能来自 `MetaTable/fieldMap` 白名单，值继续使用参数绑定；
- 错误消息不得包含完整数据行；
- `batchSize` 可选，默认 1000，限制合理上限；内部批次不再依赖硬编码常量；
- `transactionMode=flow|batch` 和 `errorPolicy=stop|continue` 只影响显式新配置；
- `flow + continue` 非法；`batch + continue` 在批边界回滚失败批并继续；
- 当前批全部字段映射和类型校验成功后再执行 JDBC batch；
- merge 的 N+1 优化必须先验证数据库方言，不能用不可靠的通用 upsert 改变旧语义；
- 单对象输入输出仍是对象，数组输入输出仍是完整数组；批统计继续进入 ResponseData，不包业务数据。

## 11. `compare/stat/map/toTree`：保留原模式的能力增强

### 11.1 `compare`

- 两个单对象 Map 的旧模式保持不变；
- 集合模式使用 `keyFields` 对齐记录，支持 `compareFields`、数值 `tolerance` 和 `maxDetails`；
- 输出仍为比较结果数据集，包含 `summary/missing/extra/changed`，不增加统一 envelope；
- 超过明细上限明确截断或失败，不序列化完整敏感记录；
- 不注册 `datasetCompare` 或 `schemaCompare`。

### 11.2 `stat`

- 未配置 `profile` 时完全走现有统计路径；
- 显式 `profile` 时增加 count/null/blank/distinct/min/max/mean/quantile/length/value sample；
- profile 采样和分位数算法必须有上限和版本字段，不把普通统计结果改成 profile envelope；
- 只有 stat profile 无法满足真实流式、类型推断或离线需求时才评估独立节点。

### 11.3 `map`

- 保留 fieldMap 的表达式映射和输出形态；
- 增加少量受限 normalize 函数及可引用规则数据集；
- 转换错误可按旧异常语义失败，或在显式错误字段配置时记录安全的字段级错误；
- 不允许脚本、网络、文件或任意代码进入 normalize。

### 11.4 `toTree/sortAsTree`

- 保留父子表达式、森林和扁平深度优先语义；
- 增加最大深度、最大节点数和环检测；
- 超限按 `DataOptContext` 硬限额失败，环和孤儿节点提供不含敏感值的诊断；
- 不把树算子改造成通用图遍历节点。

## 12. 实施顺序

### P1-A：兼容性基线

1. 为六个节点建立旧参数、默认值、输出形态回归用例；
2. 记录 Java、Gateway、fixture、AI 模板和帮助文档的字段集合；
3. 将破坏性提案从阶段一移除或标记为后续版本化候选。

### P1-B：`sqlQuery/sqlWrite` 批处理主线

1. 先固定分页批读取、JDBC batch、事务和错误边界；
2. 保留 `saveAsWhole`，新增参数只做显式 opt-in；
3. 修复单对象/数组输入同形输出和 generated keys 回填；
4. 增加 1K、10K、100K 行吞吐与内存基线。

### P1-C：`desensitize`

1. 保留 `desensitizeFields`；
2. 增加同名参数的 variable Map 和规则行数组解析；
3. 保留旧 Map 行为；
4. 在修改前完成规则和目标形态预检查；
5. 同步 Gateway setter、fixture、AI 摘要和帮助文档；
6. 验证旧配置无需修改即可运行。

### P1-D：`check`

1. 修复当前租户加 `system` 的执行查询；
2. 保留 `checkRules/ruleRefTableMate`；
3. 在 `checkRules` 内增加完整输入规则形式；
4. 保留失败明细和追加字段的旧默认语义；
5. 验证错误前无部分标注。

### P1-E：`query/update`

1. 先补回归测试，再修复明确边界；
2. 不删除 query 内置脱敏和请求参数兼容；
3. 不修改两节点的级联默认值；
4. 实现 `relations` 精确关系路径并校验互斥；
5. 修复 update 输入同形输出、主键和版本更新。

### P1-F：`compare/stat/map/toTree`

1. 先补单对象/普通统计/普通映射/森林模式回归；
2. 再分别加入集合比较、profile、normalize、深度/环/节点上限；
3. 每个组件独立更新 Gateway、fixture 和帮助文档。

### P1-G：同步和收尾

每个算子分别同步并验证：

1. 后端实现与测试；
2. `packages/schema/contracts/gateway/nodes/*.ts`；
3. `packages/schema/contracts/gateway/fixtures/nodeCallParams/*.json`；
4. `document/ai-prompt/template/optNodeList.json`；
5. Gateway 静态校验；
6. 正式帮助文档；
7. 同一 JVM/机器上的 P0 性能基线。

## 12. 验收标准

### 12.1 兼容性

- P1 前的 fixture 和典型老流程无需改参数名即可执行；
- 省略新增可选参数时，默认值和输出形态不变；
- Gateway 仍能读取并编辑旧配置；
- 未出现 `policies`、`platformRules`、`metadataTableIds` 等替代性参数；
- `transactionMode/errorPolicy/batchSize` 只作为 sqlWrite 的显式可选增强，不能替换 `saveAsWhole`；
- 未删除 `desensitizeFields`、`checkRules`、`ruleRefTableMate`、`desensitize`、
  `isAppendRequestParams`、`withChildrenDeep` 或 `saveAsWhole`。

### 12.2 正确性和安全

- `check` 不能跨租户执行规则；
- `check/desensitize` 失败不留下部分原地修改；
- 日志和异常不包含脱敏目标、完整失败行、密钥或 SQL 参数值；
- `update/sqlWrite` 的单对象和数组输出保持输入形态；
- 生成主键回填数量和记录映射正确；
- 分页结果只使用 `objList/pageDesc`；
- 数据、状态和事务结果互不冒充。

### 12.3 性能

- 单节点同步 API P95 相对 P0 基线增幅原则上不超过 5%；
- 10K/100K 循环和 1000 节点流程保持 P0 阈值；
- 100 并发无线程、连接或上下文泄漏；
- 未启用 `maxBytes` 时不新增完整业务数据序列化；
- 日志明细和临时内存不随执行次数线性增长。

## 13. 阶段一完成定义

当且仅当以下条件全部满足，P1 才完成：

1. 六个算子的成熟参数名、默认值和旧输入语义均保留；
2. `desensitizeFields` 在不改名的情况下支持运行时 Map 和规则行数组；
3. `checkRules` 在保留旧规则引用的同时支持项目输入规则；
4. `check` 的规则读取满足当前租户与 `system` 边界；
5. `sqlQuery/sqlWrite` 支持分页批读取、JDBC batch、主键回填和明确事务/错误边界；
6. `query/update` 同时支持互斥的 `withChildrenDeep` 和 `relations`；
7. `compare/stat/map/toTree` 在保留旧模式的同时完成集合比较、profile、normalize 和树边界增强；
8. `query/sqlQuery` 的已有对象、列表、分页和文件输出稳定；
9. `update/sqlWrite` 保持输入形态并可靠回填主键；
10. `saveAsWhole` 和既有逐行结果语义得到保留和测试；
11. 所有原地修改算子在可预见错误发生前不发布部分修改；
12. Gateway、fixture、AI 摘要、帮助文档和后端字段一致；
13. 后端测试、Gateway/schema 测试、编译和性能门禁通过；
14. Locode 核心没有新增治理业务表、治理领域 PO 或统一结果 envelope。
