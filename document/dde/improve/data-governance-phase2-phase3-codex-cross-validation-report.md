# 数据治理算子阶段 2、阶段 3 Codex 交叉验证报告

> 验证日期：2026-08-04
> 验证范围：阶段 2（三个通用原语）、阶段 3（组合模板和示例项目）
> 对照文档：`data-governance-operators-revised-implementation-plan.md`、`dde-governance-capability-gap-analysis.md`、`dde-operator-current-state-analysis.md`、`data-governance-implementation-review-report.md`
> 验证方式：文档复核、当前工作区代码静态核对、注册表/manifest 核对、定向 Maven 测试、阶段 3 交付物盘点

## 1. 执行结论

当前不能把阶段 2、阶段 3整体标记为“全部完成”。

| 阶段 | 当前结论 | 说明 |
| --- | --- | --- |
| 阶段 2：`schemaInspect` / `sqlAnalyze` / `recordMatch` | 代码和协议同步基本完成，但验收未完成 | 三个后端算子、注册、Gateway contract、fixture、AI 节点清单和 manifest 已落地；`recordMatch` 仍有候选爆炸和输出契约问题，`schemaInspect` 与 `sqlAnalyze` 的资源边界、参数语义和测试覆盖不足 |
| 阶段 3：组合模板和示例项目 | 未完成，当前是设计级交付 | 目前只有 README 中的建表片段和文字流程，没有可执行的 `.api.json`、Gateway fixture、SQL 模板文件、组合流程测试或运行结果 |
| 治理领域 PO | **符合设计，非缺陷** | 不引入 `DataAsset`、`DataQualityIssue`、`MasterRecord` 等治理 PO 是本方案明确的非目标；治理业务表应由项目数据库保存 |

因此，当前状态更准确的表述是：

> 阶段 2 的“实现骨架和跨源同步”基本完成，仍处于问题修复和验收阶段；阶段 3 的“方案设计”完成，但“可复制、可执行、可验证的组合产品化”尚未完成。

## 2. 架构边界判断

计划明确要求：平台不内置数据治理领域模型，治理业务数据由项目数据库或项目服务保存，DDE 只提供通用计算、访问、文件、流程和资源原语。

因此，以下结论是正向结果，不应列为问题：

- 未发现 `DataAsset`、`DataQualityIssue`、`MasterRecord` 等平台治理 PO；
- 未发现 `gateway-governance` 专用节点分类；
- 阶段 3 的示例表使用项目自定义表名，而不是平台固定的 `dg_*` 表；
- `sqlWrite`、`query`、`update`、`http` 和工作流节点负责项目数据落库和业务流程，不由新原语内部建立治理状态。

这部分符合实施计划的非目标和“平台不内置治理领域模型”的设计原则，不需要补建治理 PO。

## 3. 已确认完成的工作

### 3.1 阶段 2 的基础代码与注册

当前已存在：

- `SchemaInspectOperation`；
- `SqlAnalyzeOperation`；
- `RecordMatchOperation`；
- 后端 `ADataOperationRegister` / `ALogicOperationRegister` 注册；
- Gateway contract、节点导出和节点列表；
- 三个 `nodeCallParams` fixture；
- `document/ai-prompt/template/optNodeList.json` 描述；
- `dde-operator-manifest.json` 及 manifest 校验脚本。

直接执行 manifest 脚本得到：

```text
backend=85
controls=7
runtime=92
gatewayContracts=93
fixtures=92
prompt=92
DDE operator manifest is up to date.
```

这说明“算子名称集合、注册存在性、Gateway 文件、fixture 文件和提示词条目”的同步已基本闭合。需要注意，当前 manifest 主要验证名称和文件集合，不等同于完整验证每个参数的语义、默认值和输出契约。

### 3.2 已完成的阶段 1 收尾修复

当前 HEAD 中已看到以下此前审查问题的修复：

- `check` 改为单遍规则执行，并修复累计布尔值误判；
- `toTree` 输出限额按总节点数校验，而不是只按根节点数；
- `compare/stat/map/toTree/sortAsTree` 增加输入限额；
- `stat profile` 增加 `maxFields`；
- `schemaInspect` 增加逐对象错误明细和 summary；
- `recordMatch` 增加 `blockingFields` 和阻断索引；
- 增加 manifest alignment 测试；
- `check` 的平台规则读取增加租户 SQL 限定。

这些修复是已完成工作，但不代表阶段 2、阶段 3的最终退出门槛已经满足。

## 4. 阶段 2 详细核查

### 4.1 `recordMatch`：当前最大阻塞项

计划要求 `recordMatch` 具备阻断、候选限制、稳定标识、可解释原因和敏感数据边界。

当前实现只有在传入 `blockingFields` 时才建立右侧数据集索引。未配置阻断字段时，代码退化为每个左记录遍历全部右记录：

- 复杂度仍为 `O(L × R)`；
- `maxCandidatesPerLeft` 只在完成全部评分后排序和截断；
- 默认 `DataOptExecutionLimits` 的 `maxCandidates` 是无限制；
- 没有算子级的候选对硬上限；
- 没有基于 top-K 的早停或字段分数上界剪枝；
- 大数据量时可能长时间占用 CPU 和内存，违反阶段 2 的“有限资源”退出门槛。

此外，当前输出仍有契约缺口：

- 输出使用 `leftIndex/rightIndex`，没有稳定业务标识提取；
- 只输出 `candidateStatus=hit`，没有拒绝候选、拒绝原因和缺字段原因；
- 输出包含完整 `left/right` 记录，没有敏感字段受控比较或输出策略；
- `threshold` 未严格限制在 0～1；
- `weight` 未校验为非负有限数，权重和为 0 时会静默得到 0 分；
- 未知算法在 `RecordSimilarity` 中退化为 exact，容易隐藏配置错误；
- 没有在匹配循环中持续检查取消和 deadline。

因此，`recordMatch` 不能仅凭“已增加 blockingFields”判定完成。当前应判定为“主要功能已实现，但安全和性能契约未闭合”。

### 4.2 `schemaInspect`：基础能力完成，资源边界仍需补齐

当前实现已经具备：

- JDBC `DatabaseMetaData` 只读探查；
- 表/视图、列、主键、外键和索引采集；
- `maxObjects` 上限；
- 单对象明细异常进入 `summary.inaccessibleObjects`；
- 输出 dialect、返回数量、截断标记和耗时。

仍存在以下偏差：

- `databaseId` 资源读取没有看到算子级租户、应用绑定和资源类型校验；
- 计划提出方言适配器，当前主要依赖通用 JDBC 元数据接口；
- 没有分页或离线文件输出；
- 没有字段数、索引数、约束数等更细粒度上限；
- 计划中的中性结构模型提到 `objects/columns/indexes/constraints/relations`，当前主要返回嵌套的 `tables`；
- 截断时 `objectTotal` 实际是已返回数量，不是真实对象总数；
- 没有专门的 `SchemaInspectOperation` 级测试，也没有真实数据库验证。

这部分不属于治理 PO 缺失问题，而是资源访问、输出模型和验收覆盖问题。

### 4.3 `sqlAnalyze`：实现质量较好，参数契约和测试不完整

当前实现的优点：

- 纯计算，不建立数据库连接；
- SQL 文本有 256KB 硬上限；
- 支持参数驱动 SQL 的增强语法展开；
- 返回 statement/source/target/column/condition/aggregate/warnings 等信息；
- 解析失败时可以返回 warnings，不主动伪造血缘；
- SQL 调试日志使用脱敏文本。

仍需处理：

- Gateway contract 提供了 `dialect`，后端没有真正读取、验证或输出；
- 计划提到的默认 schema 参数没有落地；
- 当前测试主要覆盖底层 `SqlStatementAnalyzer`，没有覆盖 `SqlAnalyzeOperation` 的完整参数解析、输出发布和日志行为；
- CTE、嵌套子查询、`update-from`、`merge`、`delete` 和损坏 SQL 的安全测试不完整；
- parser 能力边界和版本没有通过 Locode 侧契约测试固定下来。

因此，`sqlAnalyze` 可以作为阶段 2 中优先保留的实现，但仍不能称为“验收闭合”。

## 5. 阶段 3 详细核查

阶段 3 计划要求提供五类组合：目录、质量、标准、血缘、匹配，并且每个 Demo 至少替换一次业务表名和字段模型，最终使用项目自定义表模型运行。

当前目录 `document/dde/improve/phase3-examples` 只有一个 README。README 自身把交付标记为“设计级示例”，并明确真实数据库运行待后续处理。因此，阶段 3尚未形成可执行交付物。

### 5.1 目录 Demo

当前流程写成：

```text
schemaInspect → map → sqlWrite → query/page
```

但 `schemaInspect` 返回的是包含 `tables` 数组的对象，`map` 必须显式指定 `data=schemaInspect.tables`。同时需要明确 `fieldMap`、`tableId`、写入字段和分页查询参数。当前内容属于流程意图，不是可直接导入的 DDE API。

### 5.2 质量 Demo

当前流程使用 `filter(__check_passed=false)`，但 `check` 默认追加的是 `__check_rule_result`。另外，`check` 节点输出是失败明细列表，而不是完整的带标注源数据集；写入 `project_issue` 前还需要把 `rowIndex/ruleId/errorMsg` 映射为项目表要求的 `issue_id/biz_key/fault_message`。

因此当前质量 Demo 缺少关键的 dataset 引用和字段装配步骤。

### 5.3 标准 Demo

`join` 需要明确 `data`、`data2` 和 `primaryKeyMap`。示例只写了“源码 → 标准码”，没有完整节点参数，也没有定义未匹配、多匹配和冲突的输出结构。`sqlWrite/http` 前还需要明确标准化结果的数据集和目标字段。

### 5.4 血缘 Demo

示例把项目 SQL 定义列表直接连接到 `sqlAnalyze`。但 `sqlAnalyze` 的输入是单条 SQL 文本，需要通过循环、逐行调用或项目侧批处理逐条分析。分析结果中的 `sourceTables/targetTables` 也不能直接由一个普通 `map` 自动展开为多条血缘边，通常需要额外的循环或项目侧处理。

### 5.5 匹配 Demo

`recordMatch` 输出 `{matched, summary, ...}` 对象，而 `sqlWrite(match_candidate)` 需要的是 `matched` 数组；输出字段也是 `leftIndex/rightIndex/fieldScores`，与项目表的 `left_key/right_key/field_scores/status` 不一致。当前示例缺少 `map(recordMatch.matched)` 和稳定业务键映射。

同时，该 Demo 没有配置 `blockingFields`，在当前实现下可能退化为全笛卡尔匹配。

## 6. 验证命令和结果

### 6.1 已通过

定向 Maven 测试：

```text
RecordSimilarityTest                  7 项通过
SqlStatementAnalyzerTest              9 项通过
DdeOperatorSafetyContractTest       14 项通过
合计                                  30 项通过
```

manifest 脚本检查通过，当前统计为：

```text
backend=85, controls=7, runtime=92,
gatewayContracts=93, fixtures=92, prompt=92
```

### 6.2 当前环境未能完成的验证

- `pnpm dde:operators:check` 无法启动，因为当前 Node.js 为 14.17.1，而 pnpm 要求至少 18.12；直接运行 Node manifest 脚本本身通过；
- 全量 Maven 测试中的真实 MySQL 集成测试无法连接外部数据库，Socket 连接被当前环境限制，不能据此完成真实数据库验收；
- 没有阶段 2 三个新原语的完整真实数据库/性能验收；
- 没有阶段 3 五类组合流程的执行记录。

已有真实数据库报告主要覆盖 `sqlWrite/sqlQuery/relations` 的阶段 1 及相关基础门禁，不能替代阶段 2 三个新原语和阶段 3五类组合流程的验收。

## 7. 收尾工作总计划

收尾工作建议分为四批，顺序是“先阻塞问题，再契约和测试，最后组合产品化”。在前一批未通过退出门槛前，不进入后一批的正式承诺。

### 批次 A：阶段 2 安全与性能阻塞修复

目标：让三个新原语满足有限资源、可解释错误和安全边界。

#### A1. `recordMatch` 契约重构

建议变更：

1. 明确无 `blockingFields` 时的策略：大输入直接拒绝，或必须显式提供 `maxCandidatePairs`；
2. 增加候选对硬上限，区分 `candidateExamined`、`candidateEmitted`、`candidateDiscarded`；
3. 使用阻断索引、top-K、early-exit，避免先构造全部候选再排序；
4. 输出稳定业务标识，例如由 `leftKeyField/rightKeyField` 指定，禁止只依赖数组下标；
5. 增加 `candidateStatus` 的 `hit/rejected/missing-field/truncated` 等状态和原因字段；
6. 对 `threshold`、`weight`、算法名称和字段配置做严格校验；
7. 增加敏感字段策略：只接受脱敏/哈希/受控比较输入，或支持显式字段输出白名单；
8. 在匹配循环中检查 deadline 和 cancellation token；
9. 保留算法版本、归一化版本和阻断配置摘要，但不写原始敏感值日志。

验收标准：

- 10K×10K 无阻断输入不会进入无界计算；
- 候选数超过硬上限时可预测地失败或明确截断；
- 输出不依赖数组下标作为唯一业务标识；
- 阈值、权重、未知算法和 malformed 配置均有明确错误；
- 敏感字段不出普通日志，测试能证明。

#### A2. `schemaInspect` 资源和输出边界

建议变更：

1. 校验资源存在、资源类型为数据库，并复用当前租户/应用资源授权；
2. 明确 `databaseId` 与计划中的 `serviceId` 命名，选择兼容别名或统一文档；
3. 增加对象分页、离线文件或更细粒度的字段/索引/关系上限；
4. 固定中性输出模型，明确 `objects/columns/indexes/constraints/relations` 与嵌套 `tables` 的兼容关系；
5. 明确截断时 `objectTotal` 的含义，不能把 returned 当作 total；
6. 对不同数据库方言建立至少两套真实元数据 fixture；
7. 逐对象错误继续执行、无权限对象、连接失败和超时都要有测试。

验收标准：

- 跨租户或未绑定资源不可读取；
- 单个对象失败不会丢弃其他对象；
- 输出字段和阶段 3 map 模板可以稳定对接；
- 大对象和宽表不会无界占用内存。

#### A3. `sqlAnalyze` 参数和 parser 契约

建议变更：

1. 明确 `dialect` 是实际影响解析，还是仅作为结果元数据；如果不实现，应从 contract 删除或改成明确的 hint；
2. 增加 `defaultSchema`（如果确实需要）并固定其作用范围；
3. 增加 CTE、嵌套子查询、`insert-select`、`update-from`、`merge`、`delete`、解析失败和 `*` 字段场景；
4. 测试 `translatedSampleSql`、参数名、异常文本和 SQL 脱敏日志；
5. 固定 parser 能力版本，避免底层依赖升级后血缘语义悄然变化。

验收标准：

- 不可解析时不伪造源表、目标表和字段引用；
- 不连接数据库、不执行 SQL；
- SQL 文本、参数值和异常日志均受长度和敏感信息控制。

### 批次 B：阶段 2 完整测试和发布门禁

目标：把“代码存在”变成“可验收”。

需要新增或补齐：

- `SchemaInspectOperation` 单元测试：空库、表/视图、复合主键、外键、索引、权限异常、系统 schema、截断和输出上限；
- `SqlAnalyzeOperation` 级测试：完整参数解析、输出发布、warnings、日志和超长 SQL；
- `RecordMatchOperation` 级测试：阻断、无阻断大输入、阈值边界、权重异常、稳定 ID、拒绝原因、敏感字段、取消和超时；
- 至少两个非治理场景的匹配数据集测试；
- 同一 JVM/机器上的 P95、CPU、内存、候选上限和并发测试；
- Gateway/schema 测试不仅校验名称，还校验关键参数和默认值的一致性。

阶段 2 退出条件：

1. 三个原语没有治理 PO 或治理专用状态；
2. 三个原语都有硬资源上限、错误明细和敏感数据边界；
3. 后端、Gateway、fixture、AI 文档和 manifest 无名称及关键参数漂移；
4. 定向测试、真实数据库测试和性能门禁全部有可复现记录。

### 批次 C：阶段 3 可执行 Demo 交付

目标：把 README 流程变成可以复制和运行的项目级样例。

建议目录结构：

```text
document/dde/improve/phase3-examples/
├── README.md
├── sql/
│   ├── directory-demo.sql
│   ├── quality-demo.sql
│   ├── standard-demo.sql
│   ├── lineage-demo.sql
│   └── matching-demo.sql
├── flows/
│   ├── directory-demo.api.json
│   ├── quality-demo.api.json
│   ├── standard-demo.api.json
│   ├── lineage-demo.api.json
│   └── matching-demo.api.json
├── fixtures/
│   ├── directory-input.json
│   ├── quality-input.json
│   ├── standard-input.json
│   ├── lineage-input.json
│   └── matching-input.json
└── tests/
    ├── phase3-flow-contract.md
    └── phase3-acceptance-matrix.md
```

每个 Demo 必须明确：

- 输入数据集名称和类型；
- 每个节点的完整 `callParams`；
- 项目表的真实字段映射；
- `query/sqlQuery/map/filter/check/join/sqlWrite` 的数据引用关系；
- 失败、空数据、部分成功和重复运行语义；
- 是否需要 cycle、分页、离线文件或人工确认；
- 运行后应产生的项目表记录。

五个 Demo 的最小修正要求：

| Demo | 必须补齐 |
| --- | --- |
| 目录 | `schemaInspect.tables` 到 `map.data` 的引用、字段展平和项目表写入映射 |
| 质量 | `check` 标注字段、失败明细到 `project_issue` 的 map、运行批次和重复执行策略 |
| 标准 | `join` 的 `data/data2/primaryKeyMap`、未匹配/多匹配处理、标准化输出表 |
| 血缘 | SQL 定义逐条分析机制、source/target 展平、血缘边去重和循环图处理 |
| 匹配 | `recordMatch.matched` 展平、稳定业务键映射、blockingFields、人工确认状态回写 |

### 批次 D：阶段 3 真实运行和交付确认

目标：满足实施计划中的“至少五类示例流程使用项目自定义表模型运行”和“每个原语至少两个非治理场景复用”。

验收方法：

1. 使用至少两套不同的业务表字段模型运行每个适用 Demo；
2. 至少提供三类非治理复用场景：
   - `schemaInspect`：迁移前结构盘点、数据源文档化；
   - `sqlAnalyze`：API 文档生成、查询影响评估；
   - `recordMatch`：通讯录去重、商品 SKU 或订单候选匹配；
3. 记录每个流程的输入、输出、节点数量、执行耗时和失败行为；
4. 验证项目表可以替换，算子代码无需修改；
5. 验证重复运行的幂等策略和人工确认边界；
6. 将运行记录、测试命令和环境说明写入 `phase3-acceptance-matrix.md`。

阶段 3 退出条件：

- 五类 Demo 均有可执行流程文件；
- 五类 Demo 均有项目 SQL/表结构模板；
- 至少五类流程实际运行成功；
- 每个新原语至少有两个非治理使用场景证据；
- Gateway/AI 生成的节点数量和关键参数可追溯；
- 没有新增平台治理 PO 或平台治理状态。

## 8. 建议的时间和依赖顺序

| 顺序 | 工作包 | 依赖 | 完成标志 |
| --- | --- | --- | --- |
| 1 | `recordMatch` 资源和输出契约修复 | 无 | 候选上限、稳定 ID、拒绝原因和敏感策略测试通过 |
| 2 | `schemaInspect` 资源授权和输出模型 | 资源权限接口确认 | 两种数据库元数据测试通过 |
| 3 | `sqlAnalyze` 参数/解析契约 | parser 能力确认 | CTE/merge/失败解析测试通过 |
| 4 | 三原语 Operation 级测试 | 1～3 | 阶段 2 定向测试稳定通过 |
| 5 | 五类 Demo 文件化 | 阶段 2契约稳定 | 五个 `.api.json` 和五份 SQL 模板可导入/执行 |
| 6 | Demo 真实运行 | 测试数据库、资源和项目表 | 五类流程有运行记录 |
| 7 | 最终门禁和文档收口 | 1～6 | 计划、todolist、验收报告状态一致 |

不建议在阶段 2 的 `recordMatch` 资源边界未闭合前继续扩展 `dataProfile`、`graphTraverse`、`policyEvaluate` 或 `streamConsume`。

## 9. 文档状态收口建议

当前文档存在状态表述不完全一致的情况：

- `todolist.md` 有“阶段 2/3 交付物就绪”的表述；
- 阶段 3 README 明确是设计级示例；
- 实施计划仍把真实验收和性能门禁列为阶段性退出条件；
- 真实数据库验收报告主要覆盖阶段 1 的 SQL、relations 和性能门禁。

建议最终统一为：

```text
阶段 2：实现和四源同步完成；性能、安全、Operation 级测试验收中
阶段 3：组合方案和建表草案完成；可执行流程、真实运行和复用证据待完成
治理 PO：明确不引入，符合架构边界
```

在批次 B、C、D 完成前，不建议在计划、todolist 或提交说明中使用“阶段 2/3 全部完成”“阶段 2/3 验收通过”等表述。

## 10. 最终判定

1. 治理 PO 不存在是正确设计，不需要补建。
2. 阶段 2 的代码和跨源同步已有较大完成度，但 `recordMatch` 的无阻断笛卡尔计算、输出契约和安全边界仍是阻塞问题。
3. `schemaInspect` 和 `sqlAnalyze` 需要补齐资源/参数边界和 Operation 级测试。
4. 阶段 3目前只有设计级 README，五类 Demo 尚未形成可执行、可验证交付物。
5. 当前最合理的状态是“阶段 2 收尾验收中，阶段 3 工程化实施未完成”，而不是“阶段 2、阶段 3全部完成”。

## 11. 证据索引

| 证据 | 文件 |
| --- | --- |
| 阶段 2、阶段 3退出门槛和完成定义 | [`data-governance-operators-revised-implementation-plan.md`](./data-governance-operators-revised-implementation-plan.md) |
| 三原语差距和最小契约 | [`dde-governance-capability-gap-analysis.md`](./dde-governance-capability-gap-analysis.md) |
| 当前 DDE 算子、资源和执行约束 | [`dde-operator-current-state-analysis.md`](./dde-operator-current-state-analysis.md) |
| 前一轮实施审查和历史问题 | [`data-governance-implementation-review-report.md`](./data-governance-implementation-review-report.md) |
| 阶段 3 当前设计级示例 | [`phase3-examples/README.md`](./phase3-examples/README.md) |
| 当前 manifest | [`dde-operator-manifest.json`](./dde-operator-manifest.json) |

本报告只新增了本文件，没有修改阶段 2、阶段 3的实现代码。验证期间工作区还存在其他用户/并发修改，本报告没有覆盖、撤销或合并这些修改。
