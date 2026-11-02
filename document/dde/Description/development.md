# DDE 组件开发

所属领域：dde。状态：当前实现与契约。更新日期：2026-11-02。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

## 1. 组件边界与分层

1. DDE Operation 只负责：读取节点参数、校验运行上下文、调用业务 Manager、把结果写入 `BizModel`，以及返回 `ResponseData`。
2. 可复用的业务查询能力定义在 `service/*Manager` 接口及其 `service/impl/*ManagerImpl` 实现中。
3. SQL、数据库方言、参数驱动查询和分页由 `dao` 负责。Operation 不直接拼 SQL，也不直接注入 DAO。
4. 新组件实现 `BizOperation`，使用显式 Spring bean 名：
   `@Service("{type}Operation")`。
5. 同一领域的组件统一在对应 Register 中通过 `BizOptFlow.registerOperation(type, operation)` 注册，不新增平行注册机制。
   有 Spring 注入或容器生命周期依赖的组件，使用现有 `@Autowired` / `@Qualifier` 注入的 Bean 注册，不能另用 `new` 绕过初始化；没有这些依赖的组件仍可直接创建。

## 2. 命名与文件映射

一个 Gateway/DDE 组件同时存在下列稳定标识：

| 位置 | 规则 | 示例 |
| --- | --- | --- |
| DDE 运行类型 | lowerCamelCase | `flowQuery` |
| Java 类 | PascalCase + `Operation` | `FlowQueryOperation` |
| Spring bean | 运行类型 + `Operation` | `flowQueryOperation` |
| Gateway `nodeType`/`kind` | kebab-case | `flow-query` |
| Gateway `componentType` | `Gateway.` + PascalCase | `Gateway.FlowQuery` |
| 调用参数 fixture | lowerCamelCase JSON | `flowQuery.json` |
| 节点配置 | kebab-case TypeScript | `flow-query.ts` |

新增 Gateway contract 时必须同步：`shared.ts` 的组件类型、`nodes/index.ts` 的 import/export、
`gatewayNodeContracts` 列表和 `gatewayFocusedProps` 映射。

## 3. Operation 参数与返回约定

1. 在 `runOpt(...)` 开始处创建 `BizModelJSONTransform`。
2. 标量参数使用 `OptNodeParamUtil.getStringParam/getNumberParam/getBooleanParam`；列表和映射使用
   `getStringListParam/getMapParam`，以支持常量、模板和变量形式。
3. 复杂查询条件统一放在 `queryParams` 的 `list-as-map` 中；组件行为、分页和排序等控制参数保持顶层字段。
4. 必填字段为空时返回 `ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, ...)`，
   错误文本使用现有 `MessageSource` 的 `error.701.field_is_blank`。
5. 枚举值不合法时使用 `dde.614.parameter_not_correct`。
6. 查询结果写入 `bizModel.putDataSet(bizOptNode.getId(), result)`；成功响应使用
   `BizOptUtil.createResponseSuccessData(rowCount)`。
7. 列表组件默认返回 JSON 数组；`isReturnPageInfo=true` 时返回 `PageQueryResult`。统计组件返回分组后的 JSON 数组，未分组时也保持单行数组结构。
8. 分页参数默认 `pageNo=1`、`pageSize=20`；排序字段必须经过白名单映射，禁止把前端字符串直接拼入 SQL。

## 4. 租户隔离

1. 涉及租户数据的查询必须从 `DataOptContext.fetchTopUnit()` 获取当前运行 API 的租户，不能使用节点配置或 `queryParams` 提供的 `topUnit`。
2. `topUnit` 为空时立即返回字段校验错误，不能退化为无租户条件查询。
3. 写入底层查询参数时必须无条件覆盖：`queryParams.put("topUnit", topUnit)`，防止调用者构造跨租户条件。
4. 流程节点本身没有 `TOP_UNIT` 字段时，必须关联 `f_flow_instance`，通过流程实例的 `TOP_UNIT` 过滤。
5. 所有列表查询和统计查询都必须在同一 SQL 查询内包含租户条件；禁止先查全量再在 Java 内过滤。

### 4.1 数据范围（租户内）收紧

租户隔离只保证"不出租户"；个人/机构维度的数据还必须收紧查询范围，防止误配置的 API 泄露全租户数据：

1. 个人维度查询（待办/已办/委托等）必须在组件入口校验 `userCode` 必填（参照 `TaskListOperation` 的 `validateUserCode`）。
2. 机构维度查询必须要求 `unitCode` 或 `userCode` 至少其一，不允许无过滤条件的全量列表。
3. 前端契约（`nodes/*.ts` 与 `nodeCallParams/*.json`）必须同步标注必填性，避免编排者踩坑。

### 4.2 DAO 命名 SQL 参数惯例（重要）

`ParamsDrivenSQL.translateQuery` **只收集条件段 `[ :param | ... ]` 中的命名参数**；写在无条件段
（如 `where a.TOP_UNIT = :topUnit`）的命名参数不会被绑定——SQL 中残留 `:param` 导致查询恒为空且
通常不报错。所有 DAO 的过滤 SQL 必须写成条件段形式：

```
-- 正确（全库惯例）
" where 1=1 [ :topUnit| and a.TOP_UNIT = :topUnit] [ :flowCode| and a.FLOW_CODE = :flowCode] ..."
-- 错误：无条件段参数不会被绑定
" where a.TOP_UNIT = :topUnit [ :flowCode| ...]"
```

历史教训：`FLOW_STATS_FILTER_SQL` / `NODE_INSTANCE_FILTER_SQL` 曾因此导致流程统计与节点列表
查询在真实库上恒为空（单测 mock DAO 掩盖了该问题，真实库集成测试才发现）。

### 4.3 组件行为一致性检查表（代码评审用）

- [ ] 参数校验失败统一返回 `ResponseData` 错误（`error.701` 字段空 / `dde.614` 参数不合法），**不抛异常**——抛异常会触发 DDE 引擎的节点重试逻辑，行为分叉。
- [ ] 未产生业务结果时返回 `success(0)` 并如实反映条数，不返回 `success(1)`。
- [ ] 错误消息一律走 i18n（`I18nSupport` / `messageSource`），禁止硬编码中文文案。
- [ ] 多写操作（循环写库）注意事务边界：逐条独立事务失败即部分提交，幂等操作可接受并在 javadoc 说明，非幂等操作需收敛为单事务。
- [ ] 大批量 ID 过滤必须分批（参照 `TaskManagerOperation.MOVE_TASK_BATCH_SIZE`），禁止一次性加载全量数据拼巨型 IN 子句。
- [ ] 不分页的查询结果不要用 `PageQueryResult` 包装（totalRows 失真）。

## 5. 工作流查询组件契约

### 5.1 `FlowQueryOperation`

- DDE 类型：`flowQuery`
- `queryType`：`flow`（流程实例）或 `node`（流程节点实例/待办）
- 公共控制参数：`queryParams`、`sortField`、`sortOrder`、`pageNo`、`pageSize`、`isReturnPageInfo`
- 时间条件统一使用 `beginTime`、`endTime`，均作用于数据的 `CREATE_TIME`，边界为闭区间。

允许的主要查询条件如下，底层可以继续接受实体已有的安全等值字段：

| 范围 | 条件 |
| --- | --- |
| 公共流程条件 | `flowInstId`、`flowCode`、`flowOptId`、`flowOptName`、`flowOptTag`、`applicationId`、`moduleId`、`beginTime`、`endTime` |
| 流程实例 | `instState`、`unitCode`、`userCode`、`isSubInst`、`timerStatus` |
| 流程节点 | `nodeInstId`、`nodeId`、`nodeCode`、`nodeName`、`nodeState`、`nodeOptTag`、`stageCode`、`unitCode`、`userCode`、`roleType`、`roleCode`、`taskAssigned`、`timerStatus` |

节点查询必须联结流程实例和节点定义，返回节点实例字段以及流程业务、应用和节点代码/名称，确保列表可直接用于待办/监控页面。

### 5.2 `FlowStatsOperation`

- DDE 类型：`flowStats`
- `statsType`：`flow`（流程实例数量）或 `node`（流程节点实例/待办数量）
- 过滤条件复用 `FlowQueryOperation.queryParams` 的语义。
- `groupBy` 是分组字段列表；空列表表示当前租户及过滤条件下的总数。
- 每行统计值字段统一命名为 `total`。

分组字段必须通过白名单映射：

| 分组字段 | 含义 | 可用范围 |
| --- | --- | --- |
| `flowCode` | 流程/业务类型 | flow、node |
| `flowOptTag` | 业务标签 | flow、node |
| `applicationId` | 应用 | flow、node |
| `moduleId` | 业务模块 | flow、node |
| `unitCode` | 所属/办理部门 | flow、node |
| `state` | 状态，映射为 `INST_STATE` 或 `NODE_STATE` | flow、node |
| `nodeCode`、`nodeName` | 节点 | node |
| `createYear` | 创建年份 | flow、node |
| `createMonth` | 创建年月 | flow、node |
| `createDay` | 创建日期 | flow、node |

时间分组由 DAO 根据当前数据库方言生成表达式；返回值分别使用 `YYYY`、`YYYY-MM`、`YYYY-MM-DD` 语义。
非法分组字段必须在 Operation 调用 DAO 前返回参数错误，不能落入动态 SQL。

## 6. DAO 查询规则

1. 优先使用 `QueryUtils.translateQuery` 的参数驱动 SQL和 `DatabaseOptUtils` 的命名参数接口。
2. 所有用户值通过命名参数绑定；只允许白名单中的列、排序和分组表达式参与 SQL 结构拼接。
3. 模糊查询使用参数驱动语法 `:(like)`，时间使用 `:(DATETIME)`。
4. 节点查询的固定联结关系为：
   `f_flow_node_instance` → `f_flow_instance` → `f_flow_node_info`。
5. 数据库差异通过 `DatabaseOptUtils.doGetDBType(this)` 和 `DBType` 分支处理，不能假定单一数据库。
6. DAO 查询方法标注 `@Transactional`，并返回 `JSONArray`；Manager 只做稳定接口转发。

## 7. Gateway 配置规则

1. 节点能力、参数和租户约束由 Gateway contract 维护；AI 节点引用由合同生成，不维护独立的手写描述清单。
2. `fixtures/nodeCallParams/{type}.json` 是后端调用参数示例，字段名必须与 Operation 实际读取字段完全一致。
3. `nodes/{kind}.ts` 显式声明所有 props，不引入另一套描述 DSL。
4. 查询条件使用 `mapTableProp`；分页数字使用带 `typedValueSetter` 的 `numberProp`；枚举使用 `enumProp`；分组字段使用结构化字符串列表 setter。
5. 条件字段通过 `dependsOn` 控制显隐时，规则写在 contract 中，不写死在 Gateway UI。
6. contract 的 props 至少覆盖 fixture 中全部 `callParams` 字段，并通过 schema package 的 fixture 对齐测试。

## 8. 参数变更同步清单

修改既有组件（新增/调整 `callParams` 参数、改变默认值或行为）时，后端注册、Gateway contract 和可执行 fixture 三个来源必须在**同一变更集**内保持一致，再同步派生产物和相关说明：

| # | 位置 | 何时必须改 | 同步内容 |
| --- | --- | --- | --- |
| 1 | Java Operation 类（`bizopt/**/{Type}Operation.java`）及对应 Register | 总是 | `runOpt` 读取参数的逻辑、类 javadoc 参数说明块，以及新增或删除组件时的注册关系 |
| 2 | `locode-www/packages/schema/contracts/gateway/nodes/{kind}.ts` | 总是 | `propEntry` props：类型、默认值、`dependsOn` 显隐条件、说明文案 |
| 3 | `locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams/{type}.json` | 总是 | `callParams` 字段说明；字段名必须与 Operation 实际读取字段完全一致（§7 条 2） |
| 4 | `locode-www/packages/schema/contracts/gateway/operator-manifest.json` | 注册、contract 或 fixture 变化 | 运行 `pnpm dde:operators:manifest` 生成三源清单，再运行 `pnpm dde:operators:check` 核对 |
| 5 | `locode-www/skills/locode-api/references/nodes/` | contract 变化 | 从合同生成节点引用和索引，移除不再对应合同的旧引用，见 §8.2 |
| 6 | `locode-www/skills/locode/scripts/document-validation.mjs` | 影响文档校验的合同变化 | 运行 `pnpm --filter @locode2/skills validation:generate`，不手改打包后的校验器 |
| 7 | `locode-www/packages/locode-skills/dist/` | Skill 分发或发布 | 重跑 `node packages/locode-skills/scripts/prepare-package.mjs` 重建（产物不入库，本地/发布用） |
| 8 | `document/dde/Description/` 对应专题及 Skill 手写使用指导 | 行为或使用方式变化 | 更新当前能力和调用示例；参数真源仍为合同，手写指导不放进生成引用目录 |

新增组件除上表外，还须满足 §2 的命名与文件映射（`shared.ts` 组件类型、`nodes/index.ts` import/export、`gatewayNodeContracts` 列表、`gatewayFocusedProps` 映射）。

### 8.1 默认值一致性

同一个参数的默认值在所有位置必须完全一致，任何一处调整都要整组核对：

1. Java：`OptNodeParamUtil.getXxxParam(..., "param", defaultValue)` 的缺省实参；
2. 契约：`nodes/{kind}.ts` 中 prop 的 `default`；
3. 文案：fixture JSON、生成的 Skill 节点引用和相关使用指导中"默认 X"的描述文字。

历史教训：`objWrite` 的 `addTypeAttr` 在 Java 中缺省实参为 `true`，而契约与全部文档均写"默认 false"，四处不一致长期未被发现。

### 8.2 Skill 节点引用的生成方式

`skills/locode-api/scripts/generate-api-node-refs.mjs` 从 Gateway contracts 生成节点 Markdown 和索引，写入当前合同内容后删除不再对应合同的旧引用。该目录只保存生成内容，使用说明和配方保存在生成目录之外。

在 `locode-www/` 下运行 `node skills/locode-api/scripts/generate-api-node-refs.mjs`，并核对 diff。需要先审阅生成结果时，可用 `--output-dir <临时目录>` 输出独立结果；不要手工修改生成引用来掩盖合同差异。

`pnpm skills:check-contracts` 在独立临时目录生成预期引用，逐文件比较正文和路径，拒绝缺失、内容漂移及多余引用；它同时核验便携文档校验器与 Schema 源一致。分发或发布 Skill 时再重建 `locode-skills/dist`，并执行 §9 条 3 的检查。

## 9. 验证要求

1. 后端至少执行 `mvn -f locode-platform-core/pom.xml -am -DskipTests compile`（或根工程等价命令）。
2. 前端至少执行 schema package 的测试和类型检查；JSON 文件需做解析校验。
3. 涉及 skill 同步时，在 `locode-www/` 下执行 `pnpm skills:check`（skills 包完整性）与
   `pnpm skills:check-contracts`（Skill 生成引用内容、路径及校验器与契约一致性，内部执行
   `scripts/check-locode-skill-contract-drift.mjs`）。
4. 执行 `git diff --check`，不得引入尾随空格或冲突标记。
5. 后端测试框架为 JUnit 5 + Mockito（`spring-boot-starter-test`，`locode-platform-core`
   已有 230+ 测试类）；新增查询组件应补充单元测试，多租户隔离等连库场景以
   `@Tag("middle-platform")` 集成测试覆盖（按 `-Pmiddle-platform-tests` 执行）。
