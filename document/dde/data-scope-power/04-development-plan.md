# 04 · 两阶段开发计划与第一阶段实施步骤

> 状态：**v0.6，第一阶段已按简化契约实施完成（2026-08-17）；本文 P1-0～P1-6 详细批次为历史执行稿，实际交付见下方"实际实施记录"**
> 更新日期：2026-08-16（原稿）；2026-08-17（简化实施）
> 第一阶段目标：优先修复明确错误和安全缺陷，完成行级数据范围权限闭环
> 第二阶段目标：可选的列级权限完善；是否启动由用户在第一阶段验收后另行决定
> ~~最高约束：第一阶段允许为完整实现行级权限修改 Locode 平台表结构……~~ → **2026-08-17 裁决：零 DDL**。`DB-GATE-01`（ROW_SCOPE_CONFIG）已 REJECTED，实际实施未修改任何表结构
> 产品原则：数据范围权限是业务按需启用的可选能力；业务/API 完全未配置时放开访问，平台不得默认强制启用或根据业务表特征自行推断
> 跨仓范围：原生 SQL 严格注入需要同步修改 `/Users/codefan/projects/centit/centit-persistence/centit-database`；其 `jdk21` 分支仅供 Locode 使用，两仓统一使用 Java 17，可以同步重构 API

## 0. 实际实施记录（2026-08-17，权威）

用户四点裁定（详见 06/07）否决了行策略结构化配置后，第一阶段按以下**简化批次**实施完成，取代下文 P1-0～P1-6 的原始规划：

| 批次 | 内容 | 结果 |
| --- | --- | --- |
| 批次 1 | 回滚 codex 过度设计架构（五态决策机、写守卫体系、LegacyResolver、AccessSubject、ROW_SCOPE_CONFIG 相关代码）；centit-persistence StrictSql 全保留（javadoc 中性化） | 完成 |
| 批次 2 | 后端简化重做：两态决策 + strict 注入（表不匹配跳过/编译失败拒绝/锚点门禁/MERGE 拒绝）、主体补齐（dataScopeRoleCodes）、写保护简化版 USING（旧行/新行）、GET 缓存禁用、22 个新单元测试 | 完成 |
| 批次 3 | 前端同步：授权界面三态（all/scopes 多选/none）+ 数据范围选项加载（GET /dde/optScope/application）+ 保存 scope code 存在性校验（assertWritableScope）+ 原子同步 REST | 完成 |
| 批次 4 | 文档：08 配置存储格式规范（人 + AI 双读者）、09 跨仓边界论证、06/07/README/05/03/task_history 修订 | 完成 |
| 批次 5 | 验证：两仓编译（JDK17）、centit-database 测试、locode 数据范围测试、前端构建与 vitest | 完成（im 插件与 synced-vfs 存在既有失败，与本次改动无关） |

与原规划的差异（按裁决）：

- **零 DDL**：`DB-GATE-01` 关闭为 REJECTED，`F_ROLE_POWER` 未新增 `ROW_SCOPE_CONFIG` 列；
- **无五态决策机**：两态（filters 空→放开；非空→strict fail-close）；
- **无逐表写守卫**：update/delete 校验数据库旧行（批量取回 + checkObject），insert/merge 校验新行；级联子表继承主表；
- **无 AccessSubject 五类枚举 / rowSecurity JSON 配置面**：`DataOptContext.dataScopeRoleCodes` 一个字段承载显式主体角色；
- **RunSql 不收缩到仅 DELETE**：SELECT/UPDATE/DELETE/WITH 均允许锚点注入，仅 MERGE 拒绝。

规范契约见 [08-data-scope-config-spec.md](08-data-scope-config-spec.md)；边界见 [09-cross-repo-boundary.md](09-cross-repo-boundary.md)。

---

以下为 2026-08-16 原始执行稿（历史存档，其中涉及结构变更的批次已被裁决取代）：

本文取代此前按 S0–S6 直接实施的顺序。原 S0、S1、S2、S3、S5 中与行权限有关的内容重新编入第一阶段；原 S4 和其他字段权限内容只作为第二阶段候选，不得混入第一阶段。

## 1. 两个产品阶段

| 产品阶段 | 范围 | 是否本轮实施 | 数据库结构原则 |
| --- | --- | --- | --- |
| 第一阶段：行权限 v1.5 | 明确缺陷修复；行级策略解析、合并、SQL 注入、查询、写入、级联、主体、缓存和配置闭环 | 是，按 P1-0～P1-6 逐批实施 | 不以“零 DDL”为目标；确有必要可以修改，但必须先通过 `DB-GATE` |
| 第二阶段：列权限 | READ 明文/脱敏/隐藏、CREATE、UPDATE、列策略管理与前端矩阵 | 否；第一阶段结束后另行决定 | 预计需要新的字段权限元数据，启动前单独设计和确认 |

第一阶段追求的是“行权限正确且完整”，优先复用现有结构只是降低成本的手段，不能为了避免 DDL 而保留已知错误、失败开放路径或不可解释的权限结果。

## 2. 第一阶段范围

### 2.1 必须交付

1. 修复 [01-current-state.md](01-current-state.md) 已核实的行权限问题：
   - R01：UPDATE/DELETE 未校验可信旧行；
   - R02：FULL 与多角色合并错误；
   - R03：N/A、无效表达式和部分编译失败开放；
   - R04：关系/级联只保护根表；
   - R05：匿名、内部调用、API Client、JOB 等主体可能绕过；
   - R06：原生 SQL 缷点缺失、部分覆盖和底层无诊断；
   - R07：受保护 API 缓存没有可靠权限失效条件；
   - R09：permission 前端显示后端不会执行的伪预设；
   - R10 中与行策略校验、解释和安全日志有关的基础能力。
2. 保留通用条件表达式能力，不要求业务表固定存在 owner、部门或类别字段。
3. 元数据查询、元数据写入、参数驱动查询、通用运行 SQL、批量写入五类关系型路径执行一致的行权限语义。
4. 原生 SQL 使用可验证的显式锚点，不尝试自动重写任意 SQL。
5. 对 SELECT、INSERT、UPDATE、DELETE、MERGE 建立可信的读取和写入校验语义。
6. 完全未配置时明确放开；一旦业务配置了行权限，配置错误、变量缺失、列无法定位、SQL 锚点不完整等情况必须产生明确状态和原因码，不得静默放行。
7. 提供与第一阶段相称的配置校验、基础 explain、结构化安全日志和影响扫描；这些能力优先复用现有存储，必要 DDL 仍执行 `DB-GATE`。

### 2.2 第一阶段明确不做

- 不新建或启用角色列权限；
- 不实现 `READ = PLAIN/MASKED/HIDDEN`、`CREATE = ALLOW/DENY`、`UPDATE = ALLOW/DENY` 矩阵；
- 不创建 `F_META_FIELD_POWER`，不开发列权限管理 API 和列矩阵 UI；
- 不做行列联动、单元格级安全或基于权限的动态列投影；
- 不新增仅为第二阶段服务的字段权限缓存、审计或迁移结构；
- 不扩展到 ES、Redis、HTTP、OPA/Cedar、记录共享、临时授权和审批。

现有 `MetaTable` / `MetaColumn` 全局访问类型和脱敏能力继续保持原行为；修复它们的独立缺陷可以另立任务，但不得借第一阶段引入新的“按角色列权限”模型。

## 3. `DB-GATE`：Locode 平台结构变更确认门禁

### 3.1 哪些操作必须暂停并确认

下列任一操作在实际修改前必须提交专项提案，并等待用户明确确认：

- 新建、删除或重命名 Locode 平台表；
- 新增、删除、重命名或改变平台表字段类型、长度、默认值、可空性；
- 新增、删除或改变主键、唯一约束、外键、检查约束和索引；
- 修改 `document/sql/` 中平台初始化/升级结构，或测试 `schema.sql` 中对应的平台正式结构；
- 为新模型回填、转换、删除 `F_OPT_DATA_SCOPE`、`F_ROLE_POWER.OPT_SCOPE_CODES` 等存量数据；
- 将原来保存在 JSON/现有字段中的数据迁移到新的持久化结构。

以下操作本身不触发 `DB-GATE`：

- Java、TypeScript、测试和文档修改；
- `centit-persistence` 中纯代码、API 和测试依赖修改；
- 只读数据库审计 SQL；
- 集成测试创建并清理隔离的业务 fixture 表，且不改变 Locode 平台正式 schema；
- 在现有 JSON 字段中增加配置项，但必须先证明其发布、复制、导入导出和回读链路不会丢失。

### 3.2 提案必须包含

每次 `DB-GATE` 提案至少给出：

1. 要解决的行权限能力或缺陷，以及不用 DDL 为什么不能完整解决；
2. 表、列、索引和约束的完整 DDL 草案；
3. PO/DAO/API/前端影响；
4. 存量数据规模审计、迁移和校验 SQL；
5. 幂等执行、失败回退和新旧代码切换顺序；
6. 不修改结构的替代方案及其功能、安全、复杂度代价；
7. 测试方案和验收条件。

### 3.3 状态流转

```text
发现结构需求
  → 只读核实和提案
  → DB-GATE: WAITING_USER_CONFIRMATION
  → 用户确认
  → 编写幂等迁移与测试
  → 实施并提交验证证据
```

在 `WAITING_USER_CONFIRMATION` 状态，可以继续不依赖该结构的代码和测试工作，但不得提前修改任何正式 schema、初始化脚本或相关持久化数据。

## 4. 第一阶段统一语义

下列是第一阶段实现和测试使用的基础契约；若代码核实发现必须改变，将先更新文档并说明影响。

### 4.1 决策状态

运行时不得再用 `null` 同时表示多种含义。行权限决定至少区分：

| 状态 | 含义 | 是否可执行 |
| --- | --- | --- |
| `FULL` | 有效角色显式拥有当前 API 的全量行权限 | 是，不附加普通许可过滤；仍受强制约束 |
| `FILTERED` | 存在可执行的行谓词 | 是，必须完整注入/校验 |
| `DENY` | 权限计算明确拒绝 | 是，执行安全 FALSE 或在访问前拒绝 |
| `NOT_CONFIGURED` | 业务/API 确实没有配置行范围权限 | 是，直接放开访问 |
| `INVALID` | 配置、变量、字段、表达式、目标或锚点无效 | 否；拒绝且给出稳定原因码 |

`NOT_APPLICABLE` 只能作为单条策略针对其他目标表的编译结果，不能直接等同于最终 FULL。最终是否允许必须由当前表/API 的模式和其他适用策略共同决定。

数据范围权限采用 opt-in 语义：平台默认不要求任何业务配置。`REQUIRED` 不是平台默认值，只能由业务设计者对具体节点/目标显式开启；未显式开启且没有任何行权限配置时，查询和写入均保持原业务访问结果。`NOT_CONFIGURED` 与 `INVALID` 必须严格区分，前者放开，后者拒绝。

### 4.2 角色和范围合并

- 只有当前主体拥有且实际授予当前 API 操作权限的角色参与计算；
- 当前 v1 绑定中，同一角色的多个 scope 使用 OR；多个有效角色也使用 OR；
- 任一有效角色的 `OPT_SCOPE_CODES` 为显式 `all` 或按现有数据契约表示 FULL 时，该角色贡献 FULL；
- 空绑定、没有绑定、显式 FULL 和无效 scope code 必须分别识别；
- 引用不存在的 scope、空/非法表达式不能被当作 FULL；
- 如果后续引入表级基线、API 级细化或强制约束，需要新的持久化表达能力时，先进入 `DB-GATE`。

### 4.3 读取和写入

| 动作 | 第一阶段语义 |
| --- | --- |
| SELECT | `USING(currentRow)`，尽量谓词下推；get 返回前仍做兜底校验 |
| INSERT | `WITH CHECK(finalNewRow)` |
| UPDATE | `USING(dbOldRow) AND WITH CHECK(finalNewRow)` |
| DELETE | `USING(dbOldRow)` |
| MERGE | 已存在记录按 UPDATE；不存在记录按 INSERT |

`finalNewRow` 是数据库旧行、请求 patch、`fieldMap`、类型转换、服务端默认值/自动值合并后的最终候选行，不能直接使用不可信请求 Map 代替。

### 4.4 SQL、关系和主体

- 原生 SELECT/DELETE 的受保护表必须使用严格 required 锚点；复杂动态 SQL 无法证明完整覆盖时拒绝；
- INSERT/UPDATE/MERGE 不能仅凭 WHERE 锚点宣称完成 `WITH CHECK`，必须走结构化写入或显式写守卫；
- 只有业务显式配置行权限的目标才执行逐表决策；在受保护的关系访问中，根表、父引用和子集合默认逐表决策，第一阶段不引入隐式父权限继承；完全未配置行权限的关系访问保持放开；
- USER、ANONYMOUS、API_CLIENT、JOB 和内部调用必须有明确主体来源；缺主体不能再自动解释为“不需要行权限”；
- 第一阶段先停用受保护 API 的共享结果缓存；只有证明主体指纹和权限失效完整后才考虑恢复。

## 5. 第一阶段实施批次

每个批次独立开发、测试和记录证据。前一批次门禁未通过，不进入依赖它的下一批次；不相互依赖的测试准备可以并行完成。

| 批次 | 目标 | 是否可能触发 `DB-GATE` | 当前状态 |
| --- | --- | --- | --- |
| P1-0 | 冻结基线、调用点、语义测试和结构必要性结论 | 只分析，不实施 DDL | 进行中 |
| P1-1 | 显式决策内核：FULL、多角色、N/A/INVALID、主体 | 可能；先尝试复用现有模型 | 待开始 |
| P1-2 | `centit-database` strict 注入内核与 Locode 适配 | 否 | 待开始 |
| P1-3 | SELECT/get/关系读取闭环和原生读 SQL 门禁 | 可能涉及模式/目标持久化 | 待开始 |
| P1-4 | INSERT/UPDATE/DELETE/MERGE 可信写入闭环 | 通常不需要；若需动作策略持久化则触发 | 待开始 |
| P1-5 | 配置校验、permission 行权限 UI、缓存和基础 explain/log | 可能涉及策略/审计持久化 | 待开始 |
| P1-6 | 全链路回归、迁移/影响报告、性能与阶段验收 | 仅执行已确认迁移 | 待开始 |

### 5.1 P1-0：基线与契约冻结

工作项：

1. 建立 API → 节点 → 表 → 动作 → SQL 锚点 → 关系 → 缓存 → 主体的调用点清单；
2. 把 R01～R07、R09 的攻击/错误场景转换为测试用例清单；
3. 为 FULL、多角色 OR、无绑定、无效 scope、N/A、缺变量、空集合编写纯契约测试；
4. 为 USING/WITH CHECK 建立 SELECT/INSERT/UPDATE/DELETE/MERGE 真值表；
5. 盘点 `F_OPT_DATA_SCOPE`、`F_ROLE_POWER.OPT_SCOPE_CODES` 能否承载第一阶段完整语义；
6. 判断显式启用标志、表目标、动作和强制约束是否必须持久化；如需要新结构，只形成 `DB-GATE` 提案；平台不设置默认 REQUIRED；
7. 记录 Locode 与 `centit-persistence` 分支、commit、Java 17 和依赖坐标基线。

产物：

- `document/dde/data-scope-power/06-phase1-baseline.md`；
- 行权限单元/集成测试骨架；
- 若有必要，独立的数据库结构提案，但此批次不实施 DDL。

验收门禁：

- 已知问题都有可重复场景和预期安全结果；
- 所有生产调用点均已归类，没有把“已调用工具”误当作“已安全闭环”；
- 明确第一阶段所需结构是“无需修改”还是“等待用户确认的具体 DDL”；
- 不改变生产运行行为，不修改平台正式表结构。

### 5.2 P1-1：显式行权限决策内核

主要改造：

- `RolePowerDao` 返回完整角色/API 绑定事实，不再过滤空值或提前压平角色；
- `OptDataScopeDao` 同时返回 scope code 和表达式，检测缺失引用；
- `DataScopePowerManager` / Impl 返回显式 `DataScopeDecision`，保留参与角色、状态、过滤条件和 reason code；
- `DataScopePowerUtil` 不再用 `null` 表示 FULL/无主体/无配置/错误；
- `DataPowerFilter` 单条结果区分 MATCH、NO_MATCH、NOT_APPLICABLE、INVALID；全部 N/A 或任一必需错误不能失败开放；
- 统一解析 USER、匿名、API Client、JOB、内部调用主体；不允许请求参数伪造主体；
- 注册稳定的用户、机构、岗位变量；空集合按安全 FALSE 编译。

核心测试：

- FULL；FILTER A；FILTER A + B；FULL + FILTER；无角色绑定；空绑定；`all`；不存在 scope；
- 有效角色与无关角色；增加一个有效角色不会缩小已有许可；
- 表不匹配、字段不存在、变量缺失、空集合、表达式异常；
- HTTP、内部调用、匿名、API Client、JOB 和缺主体。

验收门禁：决策真值表全部通过；运行链不再依赖 `null=全量`；INVALID 有稳定原因且不能执行。

### 5.3 P1-2：跨仓 strict SQL 注入

`centit-persistence/centit-database`：

- 为 `ParamsDrivenSQL` 建立最终 strict API，输入显式 FULL/FILTERED/DENY 和有稳定 ID 的谓词组合；
- 结果区分 READY/INVALID，并返回逐 filter、逐锚点覆盖和 reason code；
- 任何必需策略部分编译、缺锚点、别名歧义或畸形语法都不返回可执行半成品；
- 使用有序表引用，支持同表自连接的独立别名，不再由 `Map<table, alias>` 丢失引用；
- 参数按 anchor/filter 使用确定性命名空间，检测碰撞而非 `putAll` 覆盖；
- 空 Collection/Object[] 的 IN 编译为安全 FALSE；
- 增加 Java 17 + JUnit 5 自动化测试，不用 `main()` 输出代替断言。

Locode：

- 新增 strict 适配层，把 `DataScopeDecision` 转成底层输入；
- `QuerySqlOperation` / `RunSqlOperation` 的受保护路径只接受 READY 且 required 锚点完整覆盖；
- 迁移全部参数驱动 SQL 调用点，并对预期输出变化加断言；
- 两仓分别提交并记录成对 commit、依赖坐标及实际 jar/hash。

验收门禁：底层负向矩阵、Locode clean compile 和受保护 SQL 集成测试通过；无参数碰撞、半成品 SQL 或 required 部分成功。

### 5.4 P1-3：读取与关系闭环

- `MetadataQueryOperation.list`：完全未配置时保持原查询；显式配置后按目标表编译并下推 USING，INVALID 拒绝；
- `MetadataQueryOperation.get`：先保护根对象，加载引用/子集合时对每个实际目标表独立过滤；
- `MetaObjectServiceImpl.fetchObjectReference(s)` / `fetchObjectRelations(...)` 接收或调用逐表读取守卫；
- `QuerySqlOperation`：SELECT 只允许经过完整 strict 锚点覆盖的受保护表；
- `RunSqlOperation`：按语句类型区分 SELECT/DELETE 和不具备完整写守卫的语句；
- 发布校验复用与运行时相同的 SQL/锚点分析结果，避免“发布能过、运行拒绝”或相反。

必须覆盖：单表、JOIN、自连接、子查询、关系树、INNER JOIN、OUTER JOIN 可空侧、缺锚点、错误 query block、分页和 count。

验收门禁：受保护访问的根对象、父引用和子集合均无越权行；显式 REQUIRED 目标缺完整决定时拒绝；完全未配置行权限的 API 继续放开且行为没有意外变化。

### 5.5 P1-4：可信写入闭环

新增统一 `DataWriteGuard`，并按动作接入：

- `MetadataUpdateOperation`：先解析表和动作；UPDATE/DELETE 在同一事务读取数据库旧行；
- `WriteSqlOperation`：先完成 `fieldMap` 和类型转换，再根据主键/唯一键批量读取旧行并构造最终新行；
- `MetaObjectService` / Impl：提供同连接事务下的批量旧行读取和必要锁能力；
- `RunSqlOperation`：不能证明 USING/WITH CHECK 的原生写 SQL 在受保护模式下拒绝，或要求显式可审计守卫；
- 级联写入先建立完整关系写计划，再逐表、逐动作校验；
- 整批原子模式中一条拒绝则全部回滚；显式分批模式准确报告已提交批次。

攻击测试：

- 使用范围内 owner + 范围外主键更新/删除；
- patch 不携带范围字段；
- 范围内旧行迁出、范围外旧行迁入；
- INSERT、UPDATE、DELETE、MERGE existing/non-existing；
- 外部字段名与数据库列名不同；
- 级联子记录、批量中单条拒绝、并发修改。

验收门禁：所有动作符合 USING/WITH CHECK；不可信请求字段不能决定旧行权限；事务和批次结果可证明。

### 5.6 P1-5：配置、前端、缓存和基础治理

- `OptScopeController` 保存/更新时校验表达式语法、变量、目标表/列和可编译性；
- API 发布时校验受保护节点、目标表、动作、required 锚点、关系目标和不支持的 SQL；
- permission 插件先禁用后端未接通的 `org / org-and-children / self / custom`；完成真实编译与回读后才能逐项启用；
- FULL 使用明确语义，不再由前端把 `all` 编码成空字符串；
- 行权限保存原子完成，保存成功后完整回读并校验版本/结果；
- 受保护 API 暂停共享结果缓存；若恢复缓存，必须先证明主体与权限变化能够可靠失效；
- 基础 explain 返回状态、参与角色、scope code、目标和 reason，不读取或返回业务行；
- 结构化日志记录主体类型、API、表、动作、决定和 reason，不记录完整谓词参数或业务数据。

验收门禁：前端不能保存伪配置；非法策略发布前失败；刷新后配置一致；撤权后不能命中旧的无权限版本缓存；日志足以解释一次允许/拒绝且不泄密。

### 5.7 P1-6：全链路验收

- Locode Java 17 clean compile；显式 `-DskipTests=false` 运行相关单元和 MySQL 集成测试；
- `centit-database` Java 17 strict 单元测试与本地安装通过；
- permission 插件 Vitest、type-check 和必要 E2E 通过；
- 对现有 API 扫描：主体、表、动作、关系、SQL 锚点、缓存和范围配置都有结论；
- 对 10k/100k 代表性数据验证谓词下推、旧行批量读取和关系查询性能；
- 所有经确认的迁移脚本完成幂等、回填、孤儿引用、索引和回退演练；
- 生成第一阶段实现报告，列出已修复问题、兼容变化、剩余限制和第二阶段是否值得启动。

第一阶段完成定义：R01～R07、R09 的行权限路径有自动化证据；五类关系型算子和所有主体执行一致的显式决定；不存在已知失败开放路径；所有实际平台结构变更均有用户确认记录。

## 6. 主要代码落点

| 范围 | 主要文件/目录 |
| --- | --- |
| 决策与表达式 | `dde/service/DataScopePowerManager.java`、`service/impl/DataScopePowerManagerImpl.java`、`model/DataPowerFilter.java`、`utils/DataScopePowerUtil.java` |
| 绑定和范围读取 | `dde/dao/RolePowerDao.java`、`OptDataScopeDao.java`、`po/RolePower.java`、`OptDataScope.java` |
| 查询和写入 | `MetadataQueryOperation.java`、`MetadataUpdateOperation.java`、`QuerySqlOperation.java`、`RunSqlOperation.java`、`WriteSqlOperation.java` |
| 关系和旧行 | `MetaObjectService.java`、`MetaObjectServiceImpl.java`、`MetaRelationPathUtil.java` |
| 主体、调用和缓存 | `DataOptContext.java`、`RunOptApiImpl.java`、HTTP/debug/job/internal 调用入口 |
| 管理与发布 | `OptScopeController.java`、`OptApiInfoManagerImpl.java`、草稿发布链 |
| 现代前端 | `locode-www/packages/editor-plugins/permission` |
| 跨仓 SQL 内核 | `/Users/codefan/projects/centit/centit-persistence/centit-database/.../ParamsDrivenSQL.java`、`SqlStatementAnalyzer.java`、`SqlAnalysisResult.java`、`QueryAndNamedParams.java` |

实际改造前仍以当时代码搜索为准；本表不是要求机械新增所有建议类。

## 7. 测试层级和命令

至少包含：

1. 纯单元测试：决策真值表、表达式状态、主体解析、SQL strict 结果；
2. DAO 测试：完整绑定事实、FULL、空值、孤儿 scope；
3. 真实 MySQL 集成测试：list/get/insert/update/delete/merge、关系、批量和事务；
4. REST/发布测试：非法配置、未授权管理接口、原子保存；
5. 前端 Vitest/type-check：DTO、保存、回读、错误；
6. 性能门禁：谓词下推、旧行批量读取、关系加载和缓存停用影响。

Locode 根 POM 默认 `skipTests=true`，验证时必须显式使用：

```bash
mvn -f locode-platform-core/pom.xml -DskipTests=false -Dtest=<相关测试类> test
```

跨仓联调顺序：构建并本地安装 `centit-database` 及必要父模块 → 核对 Locode 解析 jar/hash → clean compile Locode 相关模块 → 运行两仓测试。

## 8. 批次交付纪律

- 每个批次先写/补安全负向测试，再改生产代码；
- 每个批次只提交其范围内文件，不混入用户工作区中的其他改动；
- 未经用户明确要求不提交或推送 Git；
- 每个批次结束更新本文件“当前状态”和执行报告；
- 发现数据库结构需求立即执行 `DB-GATE`，不能以代码已经写了一半为由跳过确认；
- 发现计划与真实代码不符时，先给出证据并更新计划，再继续实现；
- 第一阶段验收完成不自动启动第二阶段。

## 9. 第二阶段候选（暂不实施）

只有用户明确决定启动后才制定详细计划，候选范围包括：

- `F_META_FIELD_POWER` 或经重新评审后的字段权限持久化模型；
- READ 明文/脱敏/隐藏，CREATE 和 UPDATE 分离；
- 与 `MetaColumn.ACCESS_TYPE`、`SENSITIVE_TYPE` 的强制上限合并；
- SELECT 投影、结果兜底、CREATE/UPDATE 字段写守卫；
- 缓存、日志、explain、simulate 和响应契约的列级安全；
- permission 插件列矩阵和版本化保存。

第二阶段可能不实施；第一阶段不得为了未来列权限提前创建大量字段权限表。
