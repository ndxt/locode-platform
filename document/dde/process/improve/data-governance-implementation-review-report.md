# 数据治理算子提升方案：实施反省、验证与确认报告

> 状态：对 `data-governance-operators-revised-implementation-plan.md`（第三步实施计划）全部方案变更的逐项核查完成
> 日期：2026-08-03
> 范围：阶段 0（基线）、阶段 1（10 个高频算子增强）、阶段 2（3 个新原语）、Gateway/fixture/AI 四源同步、`DataOptContext` 简洁性反省
> 方法：6 路并行代码审查 + 关键结论人工复核（recordMatch 双重循环、SqlStatementAnalyzer 源码、DataOptContext）
> 改进原则：**性能 > 可靠（稳定） > 能力（功能） > 简洁（易理解、易维护）**
> 基准文档链：第一步现状分析 → P0 基线（phase0-*） → 第二步差距分析（目标） → phase1 详细方案 → 第三步实施计划

---

## 0. 执行摘要

### 0.1 总体完成度

| 阶段 | 代码完成度 | 关键状态 | 阻塞项 |
| --- | --- | --- | --- |
| 阶段 0 基线（manifest + 契约测试） | ~80% | manifest 计数已同步阶段 2（85/7/92/93/92/92，零漂移）；契约测试 6 类中 4 类扎实 | static-validation 未集成 manifest 对齐（计划 4.2 明文项）；2 类测试缺关键场景 |
| 阶段 1 数据类（check/desensitize/query/update） | ~80% | 契约保留好、query/update 质量高 | **check 正确性 BUG + 三遍循环**；check 租户 SQL 未限定 |
| 阶段 1 SQL 类（sqlQuery/sqlWrite） | ~90% | 资源管理/事务边界/主键回填全对，无阻塞 | 仅 P1 细节（totalRows 误判、正则过宽、错误消息长度） |
| 阶段 1 逻辑类（compare/stat/map/toTree/sortAsTree） | ~75% | 旧模式保留 + 新增能力落地，环检测算法正确 | **toTree 输出限额绕过**；5 算子普遍缺 checkInputRows；stat profile 缺 maxFields |
| 阶段 2 三原语（schemaInspect/sqlAnalyze/recordMatch） | 骨架完成，质量分化 | 四源同步 100%，无治理 PO，sqlAnalyze 实现质量最好 | **recordMatch 候选爆炸（最严重）**；schemaInspect 错误明细粗暴 |
| 四源同步 | 100% | 零漂移、分类全中性（gateway-analysis）、无 gateway-governance | 无 |

### 0.2 三个最关键结论

1. **计划的"代码实现"基本完成，但"可验收"尚未达成**：todolist 记录的"Maven 385 / Schema 3309 / Gateway 173 全过"属实，四源零漂移也属实；但本次深入审查发现 **6 项 P0 阻塞**（正确性 BUG、限额绕过、候选爆炸、OOM 风险），它们不会被现有测试捕获，必须在"真实数据库验收 + 性能门禁"之前修复。
2. **recordMatch 是唯一的"设计级"阻塞**：其余 P0 都是局部修复（几行代码），recordMatch 缺阻断字段是契约变更（新增参数 + 四源同步），需单独评审。
3. **sqlAnalyze 被低估**：源码核实后，它是三原语里实现质量最高的（六类语句全覆盖、真实履行"不伪造血缘"），仅 locode 侧测试覆盖窄。

### 0.3 下一步建议（详见第 7 节）

把 6 项 P0 + 关键 P1 合并为一次"收尾迭代"，顺序：**局部 P0（小改）→ recordMatch 阻断设计（+四源）→ 补阶段 0 测试闭环 → 真实库验收 → 性能门禁**。完成前不应宣称"P1/P2 全部验收通过"。

---

## 1. 验证范围与方法

### 1.1 核查对象

逐条对照第三步实施计划的方案点，核查实际代码（给 `file:line` 证据）：

- 阶段 0：`check-dde-operator-manifest.mjs`、`dde-operator-manifest.json`、6 类核心契约测试、`static-validation.test.ts`
- 阶段 1（10 节点）：`CheckRuleOperation` / `DesensitizeOperation` / `MetadataQueryOperation` / `MetadataUpdateOperation` / `QuerySqlOperation` / `WriteSqlOperation` / `ObjectCompareOperation` / `StatisticOperation` / `MapDataOperation` / `ToTreeOperation` / `SortAsTreeOperation` + `TreeRelationUtil`
- 阶段 2（3 原语）：`analysis/SchemaInspectOperation` / `analysis/SqlAnalyzeOperation` / `logic/RecordMatchOperation` + 底层 `centit-database` 的 `SqlStatementAnalyzer` / `SqlAnalysisResult` / locode 的 `RecordSimilarity`
- 四源：Gateway `contracts/gateway/nodes/*.ts` + `fixtures/nodeCallParams/*.json` + `optNodeList.json` + AI 参数文档
- `DataOptContext`（adaptor 契约类）简洁性反省

### 1.2 改进优先级约定

- **P0**：阻塞验收的正确性/安全/性能门禁问题（OOM、限额绕过、候选爆炸、数据质量 BUG）
- **P1**：影响可靠性或契约一致性的重要问题，强烈建议在验收前修
- **P2**：简洁性/可维护性/测试覆盖，可排后续迭代

---

## 2. 阶段 0：基线固化

### 2.1 manifest（✅ 基本完成）

- 脚本 `locode-www/scripts/check-dde-operator-manifest.mjs` 从 5 个来源提取（注册器 / 控制类型 / Gateway nodes / fixtures / optNodeList.json），版本化（`schemaVersion:1`），逐项标记 `concrete/control/backend/gateway/fixture/prompt`，9 类 drift 检测完备，不写时间戳/绝对路径 ✅
- 命令 `dde:operators:manifest` / `dde:operators:check` 在 `package.json:11-12` ✅
- **计数实测（已随阶段 2 同步）**：`backend=85, controls=7, runtime=92, gatewayContracts=93, fixtures=92, prompt=92`，9 个 drift 数组全空 ✅。todolist 记录的 `82/89` 是阶段 1 快照，当前已是 `85/92`。`gatewayContracts=93` 比 `runtime=92` 多 1，是历史遗留 `jumpCycle` 一后端类型对应双 Gateway contract（loop-break + loop-continue），与阶段 2 无关。
- ⚠️ **别名未显式输出**：脚本内部 `aliases` map（end→results、loop-*→cycle/finishCycle/jumpCycle）只在解析时用，manifest JSON 中无 `alias` 字段。计划 4.1 要求"别名被显式记录"，当前只能通过 entry 的 `type` vs `nodeType` 双字段反推。

### 2.2 契约测试 6 类覆盖

| # | 类别 | 测试类:行 | 判定 |
| --- | --- | --- | --- |
| 1 | 数据集与状态分离 | `BizModelExecutionContractTest:27,43,109` | ✅ |
| 2 | `__last_return`/`__last_error`/branch | `BizModelExecutionContractTest:17,59,75`；`BizOptFlowBranchTest` | ⚠️ branch 测试未在表达式中直接引用 `__last_return/__last_error` |
| 3 | exitWhenError/isExceptionAsError/commitPartial/rollbackOnError | `DataOptContextTransactionPolicyTest:12,27,36,46`；`BizOptFlowExceptionTest` | ✅ |
| 4 | 节点计数/错误计数/API 总日志 | `CallApiLogObservabilityContractTest:11,34,56`；`DataOptExecutionContractTest:79` | ✅ |
| 5 | 重试（无 retrySafe 不重试 + 活跃资源停止） | `BizOptFlowRetrySafetyTest:22,37`；`OptNodeRetrySafetyTest:12,19` | ⚠️→❌ **"活跃资源存在时停止重试"无测试**（`BizOptFlowImpl.java:661` 的 `hasActiveResources()` 检查未锁定） |
| 6 | 调试采样上限 + 敏感字段不出日志 | `DataSetDebugStringContractTest:15,28`；`SensitiveDataRedactorTest` | ⚠️ 两者未端到端串联；`DataSetOptUtil.java:293-295` 已接入 `SensitiveDataRedactor`，但测试注释自称"intentionally not asserted"——**能力已有，测试未锁定** |

### 2.3 Gateway 静态校验（❌ 未达标）

`locode-www/packages/schema/contracts/gateway/static-validation.test.ts`（167 行）4 个 it 仅覆盖图连通性（端口/handle/可达/loop 配对），**完全不引用 manifest，不校验 contract↔fixture↔manifest 对齐**。计划 4.2 明文要求"新增 manifest 与 contract/fixture 对齐检查"——缺失。当前对齐只靠独立脚本 `pnpm dde:operators:check`，未进入 vitest，也未进入 husky（`.husky/pre-commit` 仅 lint-staged）。

---

## 3. 阶段 1：基础契约与高频算子增强

### 3.1 数据类四算子

#### check（`CheckRuleOperation.java`）— 有 2 个 P0 + 1 个 P1

- ✅ 保留 `checkRules`/`ruleRefTableMate`/`appendResult`/`appendMsg` 及默认失败明细输出；同一数组支持平台规则 `{checkField,ruleId,params}` 与完整运行时规则 `{ruleKey,ruleName,checkField,ruleFormula,params,faultMessage}` 两种互斥项（`buildSpecs` L193-245，L205-208 检查混用）；先解析校验再应用标注；`safeErrorMessage`（L275-302）经 `replaceConcreteValue` + `SensitiveDataRedactor` 处理，不携带原值；未引入改名参数。
- ❌ **[P0 正确性] 第二遍累计判定 BUG**（L153-169）：`checkRule` 返回值被丢弃，用 `result.getResult()`（累计布尔，一旦 false 永不复位）判断追加 errorData。当一条记录违反规则 1 但通过规则 2/3 时，规则 2/3 也被误追加，且 errorMsg 指向规则 1。在"一条记录违反多条规则中的一部分"这个常见场景下，errorDataList 内容错误。
- ❌ **[P0 性能] 三遍循环**（L137-188）：同一规则集对同一数据执行 2-3 遍 `VariableFormula.calculate`（计数 / 生成 errorData / 应用标注）。10K 行×10 规则 = 200K-300K 次公式求值，违反第 1.3 节"不得把额外遍历放入正常热路径"。合并为单遍可同时修复上面的 BUG。
- ⚠️ **[P1 安全] 租户 SQL 未限定**（L116-117）：`listRulesByIds(ruleIds)` SQL 层不带 topUnit，查出所有租户的规则公式/参数到 JVM，再内存过滤（`isRuleVisibleToTenant` L247-256）。业务结果安全，但其他租户的规则公式被加载——差距分析 4.1 明确要求 SQL 层限定。

#### desensitize（`DesensitizeOperation.java`）— 实现良好

- ✅ 保留 `targetData`/`desensitizeFields`（未改名 policies）；支持旧 Map + 运行时 Map + `{field,rule}`/`{key,value}` 规则行数组（`resolveDesensitizeFields` L106-143）；未知规则/空字段名/重复行/非法目标形态在应用前失败（L69-85 + L98-101 失败关闭）；保留八种固定规则；不序列化目标数据；单行缺字段跳过。
- ⚠️ [P2 性能] 验证阶段（L90-96）执行了完整脱敏但丢弃结果，L69-85 已完成预检查，此处多余。
- ⚠️ [P2 简洁] L34 javadoc 错别字"脱密规则"→"脱敏规则"。

#### query（`MetadataQueryOperation.java`）— 实现良好

- ✅ 保留旧分页回退/内置 desensitize/`isAppendRequestParams`/`withChildrenDeep=1`；新增 `relations` 精确路径与 `withChildrenDeep` 互斥（L114-117，仅显式配置才报冲突）；`relations=[]` 只处理根对象；`queryType=list` 不级联（L121-123）；`MetaRelationPathUtil.validate` 在访问 DB 前校验路径存在/深度（MAX_SEGMENTS=16）/数量（MAX_PATHS=64）/循环。
- 未发现 P0/P1 问题。

#### update（`MetadataUpdateOperation.java`）— 实现良好

- ✅ 保留 `withChildrenDeep=1` + 六种 updateType；数组输入输出完整数组（L220 put 原 writeData）；根/子主键回填（`innerSaveObject` → `saveNewObjectAndFetchGeneratedKeys`，relationsConfigured 时 `mergeGeneratedValues` L214-217）；无用户时空 Map（L125-126）；`updateWithVersion` 走底层原子条件更新，0 行抛版本冲突异常；`relations` 互斥 + 写权限校验（L84-85）。
- ⚠️ [P2 简洁] L146-151 `copyForUpdate` 是必要局部拷贝（非全量深拷贝），开销与 relations 深度成正比，可接受。

### 3.2 SQL 批处理两算子（性能主线）— 实现质量高，无阻塞

#### sqlQuery（`QuerySqlOperation.java`，619 行）

- ✅ 4 模式 + 互斥校验（`validateOutputModes` L239-246）+ 结构化 extraFilters + 命名参数绑定 + `fetchSize/limit/timeoutSeconds`（上限 100000/86400，`resolveReadOptions` L258-269）+ 资源 try-with-resources（L389-510）+ `DdeJdbcTimeouts.apply` 与 deadline 取最小（L281-287）+ 只读 SQL 防护（`validateReadOnlySql` L210-237）。
- ⚠️ [P1 契约] **`isReturnPageInfo=true` 且 `limit<pageSize` 时 totalRows 误判**（L343-356）：limit 截断后 `resSize<pageSize` 被当作"最后一页"，`totalRows=(pn-1)*ps+resSize` 偏小。
- ⚠️ [P1 安全] `validateExtraFilters` 正则（L251）接受点号 `.`，但 `:name.with.dot` 在多数驱动命名参数中非法；且 `buildFilterSql(null,...)` 因 `ti==null` 不做字段白名单（L539-546），缺纵深防御。

#### sqlWrite（`WriteSqlOperation.java`，774 行）

- ✅ 四写类型 + `saveAsWhole` 推导（L201-235）+ `flow+continue` 非法 / `batch+continue` 批边界回滚（`runCommittedBatches` L301-328，已 commit 批不受失败批影响）+ 输入同形输出（L262 put 原 writeData）+ 主键回填 + 键数量校验（`fetchObjectsId` L409-424 同时查"超出"和"不足"）+ 字段白名单 + 参数绑定 + `batchSize` 默认 1000/上限 10000（L271-277）+ NetworkTimeoutScope 恢复（L243）。批量写入真正用 `addBatch/executeBatch`。
- ⚠️ [P1 可靠] 逐行错误消息写回（L651）`object.put(resultMsgTag, e.getMessage())` 直接落 SQLException 文本，可能暴露字段名，建议截断 + 用 SQLState/ErrorCode。
- ⚠️ [P2 简洁] L475/487/568/587/606/615 的 `locateFailingObject` 返回值被丢弃（死代码）。
- ⚠️ [P2 一致] 后端默认 writeType="merge"（L199）vs 前端 sql-write.ts default 'insert'。
- ℹ️ merge 的 N+1（`checkRowExists` L557）按规范保留（不用通用 upsert 改旧语义），待性能门禁实测。

**资源管理专项结论**：sqlQuery/sqlWrite 所有 Statement/ResultSet/Connection/generatedKeys 均正确 try-with-resources，无泄漏。唯一设计层缺口：sqlQuery 离线文件产出的 `FileDataSet`（不实现 AutoCloseable）将 FileInputStream 关闭责任转嫁给下游消费节点——非新引入，建议文档化"产出方不负责关闭"或让 FileDataSet 实现 AutoCloseable。

### 3.3 逻辑类五算子 — 有 3 个 P0

#### compare（`ObjectCompareOperation.java`）— 功能完整，缺输入限额

- ✅ 单对象旧模式保留；集合模式 `keyFields`/`compareFields`/`tolerance`/`maxDetails` 齐（L123-130）；输出 `summary/missing/extra/changed`，明细仅含 keyDetail/字段级差异不泄完整记录；超明细上限截断（L156/L178-180 + `truncated`）；未注册 datasetCompare/schemaCompare。
- ❌ [P0 限额] **缺 `checkInputRows`**（与同目录 Assignment/Check/Desensitize 形成对比），`maxInputRows` 被绕过。
- ⚠️ [P2 简洁] L55 javadoc `@return 统计结果`（应为"比较结果"）、L121 集合模式错误消息硬编码中文。

#### stat（`StatisticOperation.java`）— 功能完整，有 OOM 风险

- ✅ 未配 profile 走现有统计（L70-72）；显式 profile 增加 null/blank/distinct/长度/采样/分位数（L85-167）；采样与分位数有上限（maxRows/sampleSize/maxDistinct）+ `algorithmVersion="stat-profile-v1"`（L140）。
- ❌ [P0 限额] **缺 `checkInputRows`**。
- ❌ [P0 OOM] **profile 缺 `maxFields` 限制**：`List<Double> numeric` 每字段一份，宽表（F=1000）+ maxRows=1M 可达数 GB。建议默认 maxFields=100/上限 1000。

#### map（`MapDataOperation.java`）— 功能完整，缺限额 + 一项承诺未实现

- ✅ 保留 fieldMap；normalize 受限 8 种（trim/lower/upper/collapseWhitespace/nullIfBlank/string/number/coalesce，L128-194），无脚本/网络/文件/反射；支持 variable 引用规则数据集。
- ❌ [P0 限额] **缺 `checkInputRows`/`checkOutputRows`**（5 算子中保护最弱）。
- ⚠️ [P1 能力] 文档 11.3 承诺的"显式错误字段配置时记安全字段级错误"未实现（当前一律抛异常）。

#### toTree / sortAsTree（`ToTreeOperation`/`SortAsTreeOperation` + `TreeRelationUtil`）— 有限额绕过 P0

- ✅ 保留父子表达式/森林/扁平深度优先；`TreeRelationUtil` 环检测算法正确（三色标记 L64 `if(!stack.add(index))`）；maxDepth/maxNodes 默认从 `executionLimits.getMaxOutputRows` 推导（L54-58）；sortAsTree 的 `checkOutputForPublication(destDs, destDs.size())` 用 flat 列表 size（正确）。
- ❌ **[P0 限额绕过] toTree L67 `checkOutputForPublication(treeJSON, tree.roots().size())` 用根节点数而非总节点数**——1 根 + 100w 子节点的树，输出 row=1 绕过 `maxOutputRows`。sortAsTree 无此问题。
- ❌ [P0 限额] toTree/sortAsTree 在 `TreeRelationUtil.build` 前缺 `checkInputRows`。
- ⚠️ [P1 性能] **`TreeRelationUtil` L31-39 关系匹配 O(N²)**：双层循环每次 `relation.test` 调 `VariableFormula.calculate` 两次。N=10000 → 10⁸ 次求值。当 maxNodes<0 且未配 maxOutputRows 时无保护。短期建议 N 超阈值时强制要求显式 maxNodes 或字段直映射；中期对简单字段引用建 HashMap 索引（O(N)）。
- ⚠️ [P1 可解释] 环检测诊断无节点标识；孤儿节点（预期有父但找不到）被静默当根，与文档"环和孤儿提供诊断"不符。

---

## 4. 阶段 2：三个新原语

### 4.1 注册与四源（✅ 全部到位）

| 原语 | 后端注册 | Gateway contract | fixture | optNodeList | AI 参数 | 分类 |
| --- | --- | --- | --- | --- | --- | --- |
| schemaInspect | `ADataOperationRegister:87` | schema-inspect.ts | schemaInspect.json | ✅ | ✅ | gateway-analysis |
| sqlAnalyze | `ADataOperationRegister:86` | sql-analyze.ts | sqlAnalyze.json | ✅ | ✅ | gateway-analysis |
| recordMatch | `ALogicOperationRegister:59` | record-match.ts | recordMatch.json | ✅ | ✅ | gateway-analysis |

无 `gateway-governance` 残留。三个原语均无治理 PO（DataAsset/MasterRecord 等）。

### 4.2 sqlAnalyze（实现质量最好，源码核实纠正早期判断）

**本报告对早期"只能看 jar"判断的纠正**（基于 `centit-database` 源码核实）：

| 早期判断（jar 视角） | 源码核实结论 | 证据 |
| --- | --- | --- |
| CTE/子查询/merge 能力"未知" | **能力齐全**：SELECT/WITH(CTE)/INSERT/UPDATE/DELETE/MERGE 六类 + INSERT_SELECT/UPDATE_FROM 子类型 | `SqlStatementAnalyzer.analyze` L713-737、`detectStatementType` L740-759、`analyzeSelect` L762-788（含 `collectCteNames` L791-801）、`analyzeMerge` L872-901（into/using）、`extraTables` L278-298（子查询递归） |
| conditionColumns "粒度较粗、无表限定符" | **带表限定符**：只取 `alias.column` 形式 | `collectConditionColumns` L1009-1022，注释明确"独立列名不近似伪造" |
| "不伪造血缘"仅靠透传 | **真实履行**：遇 `*` 返回 null、异常 setParseSuccess(false)、独立列名不近似 | `splitSqlFieldNames` L468-470；`analyze` L733；L1009 注释 |
| 解析库版本未锁定 | 部分成立：分析器无版本常量（设计选择：纯算法无方言依赖），应通过**契约测试锁定能力边界** | — |

**实际缺口（仅测试层）**：
- ⚠️ [P1 测试] locode 侧 `SqlStatementAnalyzerTest` 仅 9 例（insert-select、update、expandOnly 等），**缺 CTE(WITH)、嵌套子查询、update-from、merge、delete 用例**；缺"传入乱码/截断 SQL 断言 parseSuccess=false + warnings 非空 + sourceTables 空"的显式血缘安全测试；缺字面量脱敏的 detailLog 断言。底层能力齐全但测试未锁定。
- ⚠️ [P2 能力] `translatedSampleSql`（L160-169）写入结果数据集，参数值会展开——业务输出合规，但若上游全量日志打印该数据集则有泄漏面。
- ✅ 纯计算不连库、SQL 经 `SensitiveDataRedactor.redactSql` 脱敏后写 detailLog、SQL 文本 256KB 上限硬失败，全部合规。

### 4.3 schemaInspect（错误明细粗暴 + 契约字段缺失）

- ✅ 纯只读 `DatabaseMetaData`，不写 MetaTable/治理表；`maxObjects` 上限（默认 200/硬上限 1000）；`safeMessage` 不泄露凭据（L238-244）；索引按 indexName 聚合（L209-235）。
- ❌ **[P0 契约] 错误明细粗暴**（L144-147 整体 try-catch）：单个 SQLException 直接 `makeErrorMessage` 返回，**所有结果全丢弃**，无 per-object 错误明细。违反差距分析 6.1"未知/无权限对象进入错误明细而不是静默丢失"。
- ❌ **[P0 契约] 缺 `summary` 字段**：输出仅 `{databaseCode, schema, tables[], tableCount, truncated}`（L148-150），无 `objectTotal/returned/dialect/elapsedMillis/inaccessibleObjects`。
- ⚠️ [P1 能力] 无分页参数、无离线文件模式；完全靠 JDBC 通用 API，无方言适配层（`SYSTEM_SCHEMAS` L59-61 硬编码混集 MySQL+PG，对 Oracle/SQLServer 不友好）。
- ⚠️ [P1 安全] `MetaDataCacheImpl.getDataService` 只按 serviceId 取缓存，无租户强制——schemaInspect 暴露表结构，攻击面比普通查询更大（非阶段 2 新引入，但放大了既有问题）。
- ⚠️ [P2 测试] **无任何 Operation 级测试**。

### 4.4 recordMatch（最严重阻塞 — 候选爆炸）

已亲自复核 `RecordMatchOperation.java:111-154` 确认：

- ❌ **[P0 性能/契约] 候选爆炸未解**：双重循环 O(L×R) 笛卡尔（L111-132），每对全字段打分（L122-127），`maxCandidatesPerLeft` 是**事后 `sort+subList` 截断**（L137-141），**无阻断字段、无事前阻断、无 early-exit**。L=R=10000 → 10⁸ 对评估。直接违反第 1.3 节"绝不 OOM"和差距分析 6.3 三条硬要求。
- ❌ **[P0 契约] 缺阻断字段**：差距分析 6.3 明确要求 `blockingFields`（阻断字段），实现完全缺失。
- ❌ **[P0 契约] 摘要缺字段**：缺 `elapsedMillis`、`candidateExamined`（实际评估对数）、阻断统计；`algorithmVersion="record-match-v1"`（L166）是**节点版本**而非 `RecordSimilarity` 算法版本/normalize 版本。
- ❌ **[P0 契约] 缺 rejectReason/candidateStatus**：输出仅 `leftIndex/rightIndex/fieldScores/totalScore`（L144-149），无命中拒绝原因、候选状态。
- ⚠️ [P1 可靠] `dedupeMode=true` 时未校验 leftData==rightData；每对建 `LinkedHashMap` 内存压力；无字段累加 early-exit（totalScore 上限可剪枝）。
- ⚠️ [P1 安全] "敏感字段只接受已脱敏"未实现（无字段标注/校验）。
- ✅ `RecordSimilarity` 5 种算法（exact/normalized/levenshtein/jaroWinkler/contains）实现正确、有单测；不写表/不生成黄金记录。

**recordMatch 是本次审查最严重的单项**：它是设计级变更（新增阻断字段参数 + 四源同步），不能靠几行代码修复。

---

## 5. 四源同步（✅ 100%，零漂移）

- 三新原语 + 十增强节点的后端注册 / Gateway contract / fixture / optNodeList / AI 参数描述全部齐备且对齐（contract props 与 fixture callParams keys 逐项核对一致）。
- `pnpm dde:operators:check` 实测通过，9 个 drift 数组全空，manifest 已更新到阶段 2 后的 85/92。
- 节点分类全中性（gateway-data/gateway-data-proc/gateway-analysis），`gateway-governance` 零出现。
- ⚠️ [P2 可靠] `dde:operators:check` 未接入 CI / pre-push hook，依赖手工执行。

---

## 6. DataOptContext 简洁性反省（adaptor 契约类）

`locode-platform-adaptor/.../dde/model/DataOptContext.java`（431 行）持有约 30 个实例字段，可归 8 组：

| 组 | 字段 | 数量 |
| --- | --- | --- |
| 运行配置 | runType, exitWhenError, transactionErrorPolicy, logLevel, breakStepNo | 5 |
| API 元数据 | callApiLog, debugId, optApiInfo | 3 |
| 运行标识 | runId, parentRunId | 2 |
| 截止时间 | deadlineEpochMillis | 1 |
| 契约对象 | executionLimits, cancellationToken, redactionPolicy | 3 |
| **累计统计 primitive** | nodeExecutionCount, nodeOutcomeCount, nodeSuccessCount, nodeErrorCount, nodeWarningCount, nodeSuccessPieces, nodeErrorPieces, warningPieces, currentNodeRetryAttempts, limitExceeded | **10** |
| **当前节点 attempt 状态** | currentInputCount, currentInputCountKnown, currentTruncated, currentTruncatedKnown, currentAlgorithmVersion, currentLimitCheckedOutput, currentLimitCheckedRows, currentLimitCheckedBytes, currentLimitCheckedBytesKnown, currentOutputSerializationCount, currentDetailLog | **11** |
| 调用栈/环境 | callStackData, locale | 2 |

### 6.1 凌乱确实存在

- 累计统计（10）和当前 attempt（11）共 21 个 primitive/状态字段**平铺在顶层**，读者难以分辨归属。
- `clearCurrentNodeState()`（L194-206）要逐字段重置 11 个，`resetExecutionStatistics()`（L297-309）重置 10 个——**每新增一个 attempt 字段都必须记得来这两处加一行，是已经发生过的遗漏风险**（`@Setter(AccessLevel.NONE)` 散落 11 处也说明这些本应是内部状态）。

### 6.2 改进空间（简洁层，P2，非必须）

- **抽取两个值对象**：`CumulativeExecutionStats`（封装 10 个累计 primitive + `recordNodeResult`/`reset`）和 `CurrentNodeAttempt`（封装 11 个当前字段 + `clear`/`record*`/`check*`）。DataOptContext 从 ~30 字段降到 ~12，职责清晰；`clearCurrentNodeState` 变成 `currentAttempt.reset()`，**不可能遗漏字段**。
- **性能影响可忽略**：字段访问变方法调用（JIT 内联），对象头 ~16B 每次 API 调用只创建一次。注意 `CurrentNodeAttempt` 若每节点 new 一个有微小 GC 压力，应 `reset()` 复用而非 new。
- **约束**：这是 adaptor 契约类，被 core 和（潜在的）第三方算子访问。但现状分析 3.1 明确 adaptor 目前实际只有平台自用，且这些统计字段外部主要通过方法（`checkOutputForPublication`/`recordCurrentInputCount`）交互、直接读字段少，Locode 未上线——**重构窗口存在**。建议作为后续重构候选，不挤占本次性能/可靠性修复。

### 6.3 两处具体性能点

- ⚠️ [P2 性能] `checkOutputForPublication`（L248-274）启用 maxBytes 时用 `JSON.toJSONBytes(output).length`——返回完整 byte[] 再取 length，对大对象是一次性大分配。虽有 `currentLimitCheckedOutput==output` 引用去重（同对象只序列化一次）且符合 1.3"显式启用 maxBytes 才序列化"，但第 1.3 节更推荐"可在超限时停止的 writer"。可用 streaming writer 超限即停。
- ℹ️ `getStepNo`/`plusStepNo`（L349-360）的 callApiLog 懒初始化可移到构造器，属次要。

**反省结论**：DataOptContext 凌乱真实存在、有明确的简洁性改进方向（抽取值对象），但属最低优先级（简洁层），符合"反省而非必须修改"的定位。本次不建议动它。

---

## 7. 改进建议汇总与下一步

### 7.1 P0 阻塞清单（验收前必须修，按严重度）

| # | 问题 | 位置 | 性质 | 修复规模 |
| --- | --- | --- | --- | --- |
| 1 | **recordMatch 候选爆炸**：无阻断字段，O(L×R) 笛卡尔事后截断 | `RecordMatchOperation:111-154` | 性能+契约 | **设计级**（加 blockingFields 参数 + 四源同步 + 摘要补 elapsed/candidateExamined/算法版本） |
| 2 | **check 正确性 BUG**：第二遍 result.getResult() 累计判定误追加 | `CheckRuleOperation:153-169` | 正确性 | 小（改用 checkRule 返回值） |
| 3 | **check 三遍循环**：2-3 遍公式求值 | `CheckRuleOperation:137-188` | 性能 | 中（合并单遍，同时修 #2） |
| 4 | **toTree 输出限额绕过**：传 roots().size() 而非总节点数 | `ToTreeOperation:67` | 安全/限额 | 极小（改参数） |
| 5 | **5 逻辑算子缺 checkInputRows**：compare/stat/map/toTree/sortAsTree | 各算子 objectToDataList 之后 | 限额/OOM | 小（参照 Assignment:63 模式） |
| 6 | **stat profile 缺 maxFields**：宽表+大 maxRows 可 OOM | `StatisticOperation:95-101` | OOM | 小（加参数+上限） |
| 7 | **schemaInspect 错误明细粗暴**：整体失败而非 per-object | `SchemaInspectOperation:144-147` | 契约 | 中（循环内 per-table try-catch + summary.inaccessibleObjects） |

### 7.2 P1 重要项（强烈建议验收前修）

- **可靠/安全**：check 租户 SQL 限定（`listRulesByIdsForExecution(ruleIds, topUnit)`）；recordMatch dedupeMode 校验 + 字段累加 early-exit + 算法版本常量；schemaInspect 分页/离线/租户强制；TreeRelationUtil O(N²) 默认保护 + 环检测诊断加节点标识 + 孤儿诊断；map 实现"显式错误字段配置"承诺。
- **契约一致性**：sqlQuery `isReturnPageInfo+limit<pageSize` totalRows 误判；sqlQuery extraFilters 正则收紧（去点号）；sqlWrite 逐行错误消息长度/SQLState 化。
- **阶段 0 闭环**：static-validation 集成 manifest 对齐检查（计划 4.2 明文项）；补"活跃资源停止重试"测试；补脱敏 e2e 测试（删过时注释）；CI/hook 接入 `dde:operators:check`。
- **测试**：sqlAnalyze 补 CTE/merge/delete/子查询/血缘安全用例（锁定已具备的能力边界）；recordMatch 补候选爆炸/阈值边界/拒绝原因用例；schemaInspect 补 Operation 级测试。

### 7.3 P2 简洁/可维护（后续迭代）

- DataOptContext 抽取 CumulativeExecutionStats + CurrentNodeAttempt 值对象；maxBytes 检查改 streaming writer。
- desensitize 去掉验证阶段冗余脱敏；check `replaceConcreteValue` 过度脱敏与黑名单误杀；ObjectCompare javadoc/国际化；sqlWrite 死代码清理与 writeType 默认值前后端对齐；manifest 别名显式记录 + 计数基线。
- manifest `gatewayContractSurplus` 字段说明 jumpCycle 双 contract。

### 7.4 下一步建议执行顺序

```
第一批（局部 P0，小改，1-2 人日）
  #2 #3 check 单遍重写（同时修 BUG+性能）
  #4 toTree 限额口径
  #5 5 算子补 checkInputRows
  #6 stat profile maxFields
  → 同步补对应回归测试

第二批（设计级 P0，需评审+四源同步，2-3 人日）
  #1 recordMatch 阻断字段设计（blockingFields + 事前阻断 + 摘要补全）
  #7 schemaInspect per-object 错误明细 + summary
  → 四源同步 + Operation 级测试

第三批（阶段 0 闭环 + P1，2 人日）
  static-validation 集成 manifest 对齐；补重试/脱敏 e2e；check 租户 SQL；sqlQuery/sqlWrite P1 细节

第四批（依赖真实环境，本轮承诺之外）
  真实数据库 1K/10K/100K 验收 → P95 性能门禁 → 并发/连接泄漏
```

### 7.5 总判定

- **方案设计阶段（计划第 13 节"完成定义"）**：基本达成——manifest 解决漂移、节点契约有测试、三原语无治理 PO、四源可自动校验、示例流程就绪。**但"完成定义"第 2/3 条（六个高频节点契约测试、三原语性能上限与错误明细已评审）存在 P0 缺口，未完全达成。**
- **P1 代码/契约实现**：完成（与计划第 14.1 节自评一致）。
- **P1 最终验收**：**未完成**（与计划第 14.3 节自评一致），且本次审查新增 7 项 P0，必须在真实库验收/性能门禁之前修复。
- **P2（三原语）**：骨架完成、四源同步、边界守住，但 **recordMatch 候选爆炸使其不应在当前状态下宣称"阶段 2 完成"**；schemaInspect 契约字段需补；sqlAnalyze 质量良好仅需补测试。

---

## 附录：关键文件索引

**阶段 0**：`locode-www/scripts/check-dde-operator-manifest.mjs`、`document/dde/improve/dde-operator-manifest.json`、`locode-www/packages/schema/contracts/gateway/static-validation.test.ts`、`locode-platform-core/src/test/java/net/locode/platform/dde/{model,po,utils}/*ContractTest.java`

**阶段 1**：`locode-platform-core/.../bizopt/{logic,data}/*Operation.java`、`TreeRelationUtil.java`

**阶段 2**：`locode-platform-core/.../bizopt/{analysis,logic}/{SchemaInspect,SqlAnalyze,RecordMatch}Operation.java`、`locode-platform-core/.../dde/utils/RecordSimilarity.java`、`centit-persistence/centit-database/.../utils/{SqlStatementAnalyzer,SqlAnalysisResult,ParamsDrivenSQL}.java`

**契约类**：`locode-platform-adaptor/.../dde/model/DataOptContext.java`
