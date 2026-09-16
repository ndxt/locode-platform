# 阶段 3/4 治理组合模板（项目级）

> 这些是可复制的 DDE flow JSON、项目库表和验收样例，不是 Locode 平台内置算子或表协议。
>
> 对应执行方案：[阶段3-4联合实施方案与计划](../../process/DataMiddlePlatform/阶段3-4联合实施方案与计划.md)。

> 当前状态（2026-08-13，含 P0/P1-4/P1-5/P1-6 闭合）：Stage34 专项 **23 集成 + 6 单元**（M3.0 入口
> 6/6、M3.1 边界 4/4（含 10K 分片闭合）、M3.2 血缘 3/3 集成 + 6/6 单元、M3.3 查询 5/5、M4.1 质量
> 5/5）、platform-core 全量 **595/595**、timed-task-agent **12/12**、agent 状态机 **6/6**、manifest
> 零漂移。10K 分片（5×2K 白名单精确覆盖）已于 2026-08-13 闭合，`maxObjects=2000` 硬上限不变。
> 生产权限、API/nodeGraph/可靠字段级血缘、真实 notice 和部署仍是条件项。

## 1. 使用前先看判定边界

本目录把“阶段 3/4 能力目标”拆成可验证的组合模板。模板通过 `databaseId` 访问项目库/被治理库，通过 `sqlWrite` 写项目表；不写 Locode 主库 `f_meta_*` 或 `f_dde_job_run`。

| 能力 | 本目录提供的模板 | 当前可承诺的范围 | 不应从模板推断的能力 |
| --- | --- | --- | --- |
| `metadataSync` | 表目录、列目录、索引、关系、问题、快照、退休差集分层同步 | 当前 fixture 范围的有界 `schemaInspect` 扫描、完整性发布门、幂等 upsert；第二 catalog、最小权限、1K/2K 对象边界和 10K 分片（5×2K）均已有通过基线；只有完整扫描可退休缺失对象 | 无界全实例同步、生产权限撤销、业务语义自动生成 |
| `lineageCollect` | SQL 定义表级采集和 source×target 规范化 flow | 7 条矩阵、5 条稳定表级边、warning/重跑 | `apiId/nodeGraph` 自动遍历、字段级 100% 精确映射 |
| `lineageQuery` | 上游/下游递归查询 | MySQL 8+、有界深度/路径/行数 | 跨方言通用 SQL、无限图遍历 |
| `impactAnalyze` | 反向影响链查询 | 与 `lineageQuery` 同一表模型和 CTE 约束 | 独立平台图数据库或图形页面 |
| `qualityJob` | 有界规则页批、问题明细、逐规则报告、告警和通用错误门 | `check + sqlWrite(issue/result) + results:error`，当前 fixture 两页/幂等通过 | 真实 notice 故障、实际质量 API 全链路、任意大数据流式质量、exactly-once |

如果项目必须满足表中“不应推断”的能力，请按执行方案第 8 节启动新算子门禁，不要修改模板文字来掩盖缺口。

## 2. 目录结构

```text
阶段3-4治理组合模板/
├── README.md
├── flows/
│   ├── metadata-sync-table.json       # schemaInspect → 表目录
│   ├── metadata-sync-column.json      # 嵌套 cycle → 列目录
│   ├── metadata-sync-index.json       # 索引与索引列
│   ├── metadata-sync-relation.json    # 外键关系
│   ├── metadata-scan-issues.json      # 扫描问题明细
│   ├── metadata-snapshot.json         # 不可变结构快照
│   ├── metadata-retire-diff.json      # 仅完整扫描退休差集
│   ├── lineage-collect-sql.json       # SQL 定义 → 表级摘要
│   ├── lineage-collect-sql-normalized.json # source×target 规范化边
│   ├── lineage-query-upstream.json    # MySQL 8 上游 CTE
│   ├── impact-analyze-downstream.json  # MySQL 8 下游影响 CTE
│   ├── quality-job-bounded.json       # 有界问题明细/告警骨架
│   ├── quality-report-merge.json      # 逐规则/零失败报告
│   ├── quality-abort-gate.json        # 既有 results:error 门
│   └── quality-job-large-baseline.json # 有界资源专项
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
mvn -o -f locode-platform-core/pom.xml \
  -Dtest=Stage34CompositionIntegrationTest,Stage34LineageCompositionIntegrationTest,Stage34LineageQueryIntegrationTest,Stage34QualityCompositionIntegrationTest test -q
```

该命令需要真实 MySQL 配置；Stage34 专项当前为 **23 集成 + 6 单元**（M3.1 6/6、M3.2 3/3 集成 +
6/6 单元、M3.3 5/5、M4.1 5/5），边界专项另 **4/4**（含已闭合的 10K 分片用例）；最新全量计数见
《阶段3-4联合实施方案与计划》0.2 节（platform-core 595/595）。

### 3.1 当前适配器的运行时约定

- `centit-persistence` 会把 Java `boolean` 持久化成 `T/F`。本目录的项目表选择数值路线：`total_known`、`truncated`、`nullable` 等 TINYINT 字段在 flow 中先用 `if(value, 1, 0)` 转成 `0/1`，并在真实库核对；若项目需要 `T/F`，请把列改为 `CHAR(1)`/`VARCHAR(1)`，不要混用。
- 当前 `FieldType` 对数据库 `TINYINT`（类型名含 `INT`）映射为整数；若项目元数据把列声明成 `BOOLEAN`，则会走 `T/F` 字符路线，必须按上一条改列类型或调整协议。
- 当前 JDBC JSON 结果将下划线列名转成驼峰属性（例如 `rule_id → ruleId`、`check_field → checkField`、`sql_text → sqlText`）。规则表中的 `check_field` 必须填写业务页运行时字段名（fixture 用 `orderId`），或先用 `map` 明确转换。
- `map.fieldMap` 中的常量使用带引号的公式（如 `'CURRENT'`）；在行映射中引用另一个数据集使用 `__.` 根路径（如 `__.runContext.qualityRunId`）。分支边的比较条件使用原始公式（如 `scanRecord.status == 'SUCCEEDED'`），不要把比较式包成 `${...}` 字符串。
- MySQL 递归 flow 用节点参数 `sqlQuery.limit` 施加 `maxRows`；不要把字符串命名参数直接放进 SQL `LIMIT`。其他方言必须另建模板并重新验收。

## 4. 模板使用说明

### 4.1 元数据

先执行 `metadata-sync-table.json`，再执行 `metadata-sync-column.json`；索引、外键、问题和快照
分别使用 `metadata-sync-index.json`、`metadata-sync-relation.json`、`metadata-scan-issues.json`
和 `metadata-snapshot.json`；`metadata-retire-diff.json` 只在完整扫描后计算退休差集。
M3.1 原专项已验证 6/6，边界专项另验证 3/3：完整/部分扫描、问题明细、复合索引列顺序、FK、脱敏
SHA-256 快照、同一运行 ID 重跑和完整扫描退休均通过。`schemaInspect` 的
`flattenDetails=true` 才附加有界的 `indexSummaries`、`indexColumns`、`foreignKeyRelations`、
`detailIssues`；默认 `false` 保持旧输出。`maxFlatDetails` 超限时标记 `flatTruncated`，不能
发布当前目录。MySQL 中 database 是 catalog，未使用 schema 过滤时传 JSON `null`，不要把字面量
`"null"` 当作 schema。当前路线是 C0 组合 + 既有 `schemaInspect`/表达式/`sqlWrite` 的通用增强，
不研发或注册 `metadataSync` 领域算子。生产权限撤销与第二真实项目仍需后续验收（10K 分片已于
2026-08-13 闭合），详见 [M3.1 证据](./evidence/m3.1-metadata.md) 与 [退休差集证据](./evidence/m3.1-retire.md)。

对象键必须由 `databaseId/catalog/schema/objectType/name` 的稳定组合生成；由于复合索引长度限制，正式项目推荐保存该规范化路径的 SHA-256（64 字符）作为 `object_key`，另存展示路径。模板示例使用包含 `databaseId` 的可读路径，适用于长度已校验的样例；正式项目仍应改为 hash，跨 catalog 同名表不能只用物理表名作为主键；业务注释、责任人和敏感等级放独立项目表，技术同步不得覆盖。

`metadata-retire-diff.json` 展示物理删除的 `RETIRED` 路径：项目用当前目录与本次完整扫描做显式差集，
再用受控 `sqlWrite` 更新。不得在截断/部分扫描时批量退休对象，也不得把该项目 SQL 外推为无界平台同步。

### 4.2 SQL 血缘

`lineage-collect-sql.json` 保存 JSON 摘要；`lineage-collect-sql-normalized.json` 已用 7 条 SQL
矩阵验证逐源×目标展开，产生 5 条 64 位稳定键规范化边并验证重跑幂等。规范化表级边可供递归
查询；字段映射仍只能发布可证明结果，不能把表级通过写成字段级完成。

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

`quality-report-merge.json` 为零失败规则补报告行并按业务键 merge，`checkedRows` 通过绑定参数传入且必须来自项目受控的非负数值；`quality-abort-gate.json`
在报告落库后用既有 `results:error` 返回非成功结果。已验证 `hasErrors=true`，并由 agent 6/6
状态机证据证明非成功结果进入 FAILED/RETRY，CANCELLED 不冒充 FAILED。问题/报告与错误门宜拆成
独立提交边界，避免回滚策略撤销治理事实。`dmp_quality_result` 与 `dmp_quality_issue` 不可混用。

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

候选设计见 [联合实施方案第 8 节](../../process/DataMiddlePlatform/阶段3-4联合实施方案与计划.md#8-新算子候选仅条件立项)：优先中性 `lineageCollect`、通用 `assert`，再评估 `ruleSetEvaluate`。新类型必须完成后端/Gateway/fixture/AI/skill/manifest 四源同步。
