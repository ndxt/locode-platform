# 阶段 3/4 治理组合模板（项目级）

> 这些是可复制的 DDE flow JSON、项目库表和验收样例，不是 Locode 平台内置算子或表协议。
>
> 对应执行方案：[阶段3-4联合实施方案与计划](../../DataMiddlePlatform/阶段3-4联合实施方案与计划.md)。

> 当前状态：组合模板代码和 `Stage34CompositionIntegrationTest` 的 2 个真实 MySQL 子场景已通过；这只覆盖表/列目录、SQL 表级采集、递归去环和质量问题明细。快照/问题明细、逐规则报告、JobRun abort、性能和 API/nodeGraph 血缘仍是条件项，不能据此宣称五项目标全部完成。

## 1. 使用前先看判定边界

本目录把“阶段 3/4 能力目标”拆成可验证的组合模板。模板通过 `databaseId` 访问项目库/被治理库，通过 `sqlWrite` 写项目表；不写 Locode 主库 `f_meta_*` 或 `f_dde_job_run`。

| 能力 | 本目录提供的模板 | 当前可承诺的范围 | 不应从模板推断的能力 |
| --- | --- | --- | --- |
| `metadataSync` | 表目录、列目录分层同步（索引/关系按同一模式扩展） | 有界 `schemaInspect` 扫描、完整性发布门、幂等 upsert | 一次调用无界全实例同步、业务语义自动生成 |
| `lineageCollect` | SQL 定义表级采集 | `sqlAnalyze` 表级 source/target/warning | `apiId/nodeGraph` 自动遍历、字段级 100% 精确映射 |
| `lineageQuery` | 上游/下游递归查询 | MySQL 8+、有界深度/路径/行数 | 跨方言通用 SQL、无限图遍历 |
| `impactAnalyze` | 反向影响链查询 | 与 `lineageQuery` 同一表模型和 CTE 约束 | 独立平台图数据库或图形页面 |
| `qualityJob` | 有界规则页批、问题明细、告警；报告由项目侧汇总 merge | `check + sqlWrite(issue) + notice`，`stat`/报告写入按项目规则补齐 | 隐式 branch 熔断、任意大数据流式质量、exactly-once |

如果项目必须满足表中“不应推断”的能力，请按执行方案第 8 节启动新算子门禁，不要修改模板文字来掩盖缺口。

## 2. 目录结构

```text
阶段3-4治理组合模板/
├── README.md
├── flows/
│   ├── metadata-sync-table.json       # schemaInspect → 表目录
│   ├── metadata-sync-column.json      # 嵌套 cycle → 列目录
│   ├── lineage-collect-sql.json       # SQL 定义 → 表级边
│   ├── lineage-query-upstream.json    # MySQL 8 上游 CTE
│   ├── impact-analyze-downstream.json  # MySQL 8 下游影响 CTE
│   └── quality-job-bounded.json       # 有界问题明细/告警骨架
├── fixtures/stage3-4-input.json
├── fixtures/stage3-4-fixture.sql  # 可重复装载的 MySQL 脱敏夹具
├── sql/stage3-4-project-tables.sql   # 含 dmp_quality_issue 明细表
└── 验收矩阵.md
```

flow 中的 `{{...}}` 是导入项目时替换的占位符；不能把真实 URL、账号、密码或平台表 ID 提交到模板。

## 3. 通用安装与执行步骤

1. 在项目应用库（或显式配置的治理库）执行 [`sql/stage3-4-project-tables.sql`](./sql/stage3-4-project-tables.sql)，再按需在专用测试库执行 [`fixtures/stage3-4-fixture.sql`](./fixtures/stage3-4-fixture.sql)。首次建表/注册由项目迁移完成，不能依靠 `sqlWrite` 自己创建自己要写的表；fixture 中的 `{{businessDatabaseId}}` 等占位符必须先替换。
2. 将元数据、血缘、质量项目表注册为 DataService；源库/被治理库另注册为 DataService。模板中的 `{{projectDatabaseId}}`、`{{sourceDatabaseId}}`、`{{...TableId}}` 按项目替换。
3. 在作业 API 中配置阶段 0/2 的 `taskType=T`、businessDate、重试和告警；流程开头用 `jobContext` 取得 `runId/businessDate`，但业务快照/规则/血缘/质量事实仍写项目表。
4. 所有 `sqlQuery` 使用稳定排序、命名参数和显式 `pageSize`、单一有效的 `limit`/页批上限及 `timeoutSeconds`；不要把 SQL `LIMIT`、节点 `limit` 和调用方页批上限无说明地叠加。`validatedBusinessQuery` 必须来自服务端保存且经过标识符/语句白名单校验的项目配置，不能直接拼接用户原值。所有 `sqlWrite` 使用稳定业务键、`merge` 或项目定义的幂等策略。
5. 用专用 MySQL 和脱敏 fixture 运行 [验收矩阵](./验收矩阵.md)；真实库不可用时标记为环境证据缺失，不能用 mock 改写为通过。

本目录当前专项测试命令为：

```bash
mvn -o -f locode-platform-core/pom.xml -Dtest=Stage34CompositionIntegrationTest test -q
```

该命令需要真实 MySQL 配置；最近一次结果为 2/2 通过。

### 3.1 当前适配器的运行时约定

- `centit-persistence` 会把 Java `boolean` 持久化成 `T/F`。本目录的项目表选择数值路线：`total_known`、`truncated`、`nullable` 等 TINYINT 字段在 flow 中先用 `if(value, 1, 0)` 转成 `0/1`，并在真实库核对；若项目需要 `T/F`，请把列改为 `CHAR(1)`/`VARCHAR(1)`，不要混用。
- 当前 `FieldType` 对数据库 `TINYINT`（类型名含 `INT`）映射为整数；若项目元数据把列声明成 `BOOLEAN`，则会走 `T/F` 字符路线，必须按上一条改列类型或调整协议。
- 当前 JDBC JSON 结果将下划线列名转成驼峰属性（例如 `rule_id → ruleId`、`check_field → checkField`、`sql_text → sqlText`）。规则表中的 `check_field` 必须填写业务页运行时字段名（fixture 用 `orderId`），或先用 `map` 明确转换。
- `map.fieldMap` 中的常量使用带引号的公式（如 `'CURRENT'`）；在行映射中引用另一个数据集使用 `__.` 根路径（如 `__.runContext.qualityRunId`）。分支边的比较条件使用原始公式（如 `scanRecord.status == 'SUCCEEDED'`），不要把比较式包成 `${...}` 字符串。
- MySQL 递归 flow 用节点参数 `sqlQuery.limit` 施加 `maxRows`；不要把字符串命名参数直接放进 SQL `LIMIT`。其他方言必须另建模板并重新验收。

## 4. 模板使用说明

### 4.1 元数据

先执行 `metadata-sync-table.json`，再执行 `metadata-sync-column.json`；索引/外键使用同样的 `tableLoop → detailLoop → map → sqlWrite` 模式扩展。模板内置完整性发布门：只有 `schemaInspect.summary.totalKnown=true`、`truncated=false`、无不可访问对象且无明细截断时，才 merge 当前目录；否则只写 scan run，并返回 `PARTIAL/SKIPPED` 状态。MySQL 中 database 是 catalog，未使用 schema 过滤时传 JSON `null`，不要把字面量 `"null"` 当作 schema。`schemaInspect.summary.inaccessibleObjects` 的逐对象问题明细、`truncatedDetails` 的逐类明细以及不可变快照 JSON/hash 仍需由 M3.1 项目子 flow 持久化；当前 flow 的 `inaccessible_count` 只是审计摘要，在问题明细子 flow 验收前，不得把 `metadataSync` 宣称为完整历史快照能力。

对象键必须由 `databaseId/catalog/schema/objectType/name` 的稳定组合生成；由于复合索引长度限制，正式项目推荐保存该规范化路径的 SHA-256（64 字符）作为 `object_key`，另存展示路径。模板示例使用包含 `databaseId` 的可读路径，适用于长度已校验的样例；正式项目仍应改为 hash，跨 catalog 同名表不能只用物理表名作为主键；业务注释、责任人和敏感等级放独立项目表，技术同步不得覆盖。

当前目录 flow 只展示“发现并 upsert 当前对象”的正向路径；物理删除的 `RETIRED` 标记必须由项目用上一份完整目录与本次完整扫描做显式差集，再用受控 `sqlWrite` 更新，不能在截断/部分扫描时批量退休对象。

### 4.2 SQL 血缘

`lineage-collect-sql.json` 读取项目 `dmp_sql_definition`（可按项目改名），逐条执行 `sqlAnalyze`，把 source/target/columns/warnings 写入 JSON 摘要字段。摘要行不填可递归查询的单个 `source_object/target_object`；若需要一条源表×目标表一行，必须另做嵌套 `cycle` 展开并通过 fixture 验证，规范化行才可供两个递归查询模板消费。未经验证可先保存 JSON，并在边上标 `evidence_type=SQL_ANALYSIS_ARRAY`，不能声称已完成规范化字段血缘。

`sqlAnalyze` 返回 warning 时保留采集运行记录；不可解析 SQL 不生成猜测边。`*`、复杂表达式和 CTE 的列级映射默认为 UNKNOWN。

数组摘要必须设置最大 source/target/column 数和字符串字节上限；超限写 `truncated/warning`，不能让 JSON 字符串无界膨胀到项目列或 `BizModel`。

### 4.3 递归查询与影响分析

两个查询模板只使用项目 `dmp_lineage_edge`，不依赖平台图数据库。`lineage-query-upstream.json` 的 CTE 连接源→目标或目标→源；`impact-analyze-downstream.json` 以变更对象为起点，返回受影响对象和深度，并把非空结果交给 `stat` 汇总。模板是单次有界读取；超过 `maxRows` 时，项目应另行采用 keyset/页批模板，不把 offset 结果伪装成一致性快照。项目必须替换 `{{startObject}}` 等命名参数，并在 SQL/调用方校验路径长度、最大深度和行数限制；空结果的计数应由项目显式补零，不能把 `stat` 对空数组的原样返回误读为一行 `0`。

MySQL 8+ 是已选首期方言。PostgreSQL/Oracle 等必须有单独 SQL 和同样的环/深度测试。

### 4.4 质量报告

`quality-job-bounded.json` 是“有界页批 + 问题明细 + 告警”骨架；规则读取受正数 `maxRules` 限制，业务页受正数 `maxRowsPerPage` 限制（项目应保证它不小于 `pageSize`，否则分页总数会按未知处理）；问题明细写 `dmp_quality_issue`，逐规则汇总写 `dmp_quality_result` 必须由项目按页累计（或另一个项目 flow 完成）：

```text
sqlQuery(规则/业务页)
  → defineData(JSON loop，生成 checkRules 对象数组)
  → check(失败明细)
  → sqlWrite(dmp_quality_issue)
  → notice(alert)
  → 项目侧 stat/merge(dmp_quality_result)
```

项目要按 `target_object` 选择规则，为零失败规则补报告行，为多页运行使用 `merge` 累计，保存 `jobRunId/businessDate`。问题明细键至少包含 `qualityRunId/ruleId/pageNo/rowIndex`，更稳妥的是加入项目业务主键；不能只使用页内 `rowIndex`。严格 `failAction=abort` 必须通过 JobRun 真实链路验收；`results(error)`、无匹配 branch 边和 `cancel` 不得作为无说明的替代品。`dmp_quality_result` 与 `dmp_quality_issue` 不可混用，否则同一规则的多条问题会互相覆盖。

`rule_formula` 只能来自项目受控规则表；保存和执行前都要做字段白名单、长度和危险函数校验。不能把终端用户输入直接写进公式，也不能把 `validatedBusinessQuery` 当作任意 SQL 入口。`alertContent` 只允许脱敏的运行 ID、规则 ID、计数和链接，不得插入失败行原文。

## 5. 性能、事务与安全红线

- `schemaInspect` 的 `maxObjects/maxDetailsPerObject` 是硬边界；截断不是成功同步，模板的发布门必须保留。
- `cycle` 默认最多 10000 次；对象/列/规则数必须在项目配置中另设上限。
- 不把所有分页历史累积在 `BizModel`；批写使用 `sqlWrite.batchSize` 和明确事务/错误策略。
- 目标库写入成功而项目水位/报告更新失败时，不宣称跨库原子；项目运行表必须能发现并补偿。
- SQL 值全部命名参数；表名/列名只能来自项目白名单，不能由用户原值拼接。递归 CTE 的 `maxDepth/maxRows`、路径长度和起点对象也必须做上限/白名单校验。
- 日志只保留脱敏的 SQL、规则 ID、对象 ID 和有界 warning；不记录凭据、参数原值或完整敏感行。
- 平台 `f_meta_*` 刷新只能走受保护的 `MetaDataManager` 路径；普通 DDE 节点不获得平台库写权限。

## 6. 何时停止组合并立项

满足以下任一条件并有至少两个真实项目证据时，停止继续堆叠模板：

- `apiId/nodeGraph` 血缘无法安全读取/遍历，或字段级边必须可证明而 `sqlAnalyze` 无法提供；
- 规则集必须一次遍历输出逐规则精确统计，组合在 P95、内存或取消门禁失败；
- 质量 abort 只能靠隐式分支/取消，无法让 JobRun 正确进入 FAILED 并阻断下游。

候选设计见 [联合实施方案第 8 节](../../DataMiddlePlatform/阶段3-4联合实施方案与计划.md#8-组合不足时的新算子方案与开发计划)：优先中性 `lineageCollect`、通用 `assert`，再评估 `ruleSetEvaluate`。新类型必须完成后端/Gateway/fixture/AI/skill/manifest 四源同步。
