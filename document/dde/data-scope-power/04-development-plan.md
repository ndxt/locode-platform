# 04 · 开发计划：阶段、改造点与验收门禁

> 状态：v0.4 计划稿，须先完成 [05-decision-checklist.md](05-decision-checklist.md) 的裁决
> 更新日期：2026-08-16
> 原则：安全修复先于新功能；每阶段可独立验证和回退；后端 REST/DTO 变更与现代前端在同一交付中闭环。
> 注意：本文件列的是预计落点，开发时仍需以当时代码为准，不把类名清单当作强制新增所有类。
> 跨仓范围：原生 SQL 严格注入需要同步修改 `/Users/codefan/projects/centit/centit-persistence/centit-database`；其 `jdk21` 分支仅供 Locode 使用，两仓统一以 Java 17 开发，可直接重构参数驱动 API 并在同一批次迁移 Locode 调用点。

## 1. 总体顺序

| 阶段 | 目标 | 是否改变生产权限结果 | 前置裁决 |
| --- | --- | --- | --- |
| S0 | 冻结语义与基线测试 | 否 | D01–D12 |
| S1 | 修复现有 v1 安全缺口 | 是，修复越权路径 | D01、D03–D08、D11 |
| S2 | 建立行策略 v2 和双读 | 先影子、后灰度 | D02–D06、D10–D12 |
| S3 | 预设、校验、解释和前端闭环 | 是，启用后影响新配置 | D06、D09、D12 |
| S4 | 字段权限闭环 | 是 | D07、D08、D10 |
| S5 | REQUIRED 灰度与治理 | 是，逐表收紧 | D04、D11、D12 |
| S6 | 高级能力 | 按独立方案 | 另行确认 |

不建议把 S1–S5 合并成一个大版本。推荐每阶段完成代码、测试、迁移演练、文档和验收后再进入下一阶段。

## 2. 通用工程要求

### 2.1 数据库变更

- 新增幂等 MySQL 升级脚本到 `document/sql/`，并同步维护平台初始化库来源；若项目支持其他数据库，按方言提供等价脚本或由元数据发布器生成；
- 所有新表包含主键、租户/应用查询所需索引、修改人、修改时间和版本字段；
- 外键是否物理创建遵循平台现有规范，但服务层必须验证所有引用；
- 先加表/列、双读/回填，再切换读取，最后才允许删除 legacy；不得在首个版本直接删除 `OPT_SCOPE_CODES` 或 `FILTER_CONDITION`；
- 每份脚本提供重复执行、回填数量、孤儿引用、索引和回退验证 SQL。
- 建表前审计 `APPLICATION_ID/TABLE_ID/OPT_API_ID/ROLE_CODE` 是否满足当前代码假定的全局唯一；若任一部署库存在跨租户重复，所有相关联合唯一键显式加入 `TOP_UNIT`，不得靠服务层过滤掩盖数据库冲突。

### 2.2 测试层级

当前 `locode-platform-core` 已配置 `spring-boot-starter-test` 和 Surefire，也存在真实 MySQL DDE 集成测试，不能沿用旧文档“没有测试框架”的假设。每阶段至少包含：

1. 纯单元测试：合并真值表、表达式编译、主体指纹、字段合并；
2. DAO/迁移集成测试：约束、双读优先级、版本递增；
3. DDE 算子真实 MySQL 集成测试：list/get/insert/update/delete/merge、批量和事务；
4. REST/权限测试：未授权管理接口、乐观锁冲突、原子保存；
5. 前端 Vitest：DTO 映射、回读、错误与版本冲突；
6. 必要的 preview/shell E2E：配置—保存—刷新—解释完整链路；
7. 性能门禁：谓词下推计划、批量旧行读取、缓存与 10k/100k 数据量样本。

`centit-persistence` 当前没有 JUnit/Mockito 测试依赖，`src/test` 是 `main()` 型工具。S1 开发严格 API 时应先在 `centit-database/pom.xml` 增加与该仓 Java 17 基线兼容的 JUnit 5 测试依赖和 Surefire 配置，测试只依赖纯算法，不连接数据库。不能用手工 main 输出替代安全回归断言。

### 2.3 发布与回退

- 每阶段带 feature flag/模式开关，不依赖回滚数据库列来恢复；
- 影子计算只写指标和摘要，不改变生产结果；
- 权限变更失败时应维持旧版本有效配置，不能留下半写状态；
- 安全故障优先通过切回已验证的旧读取版本或资源模式处置，禁止把 REQUIRED 自动降为 OPTIONAL；降级必须是管理员的显式审计操作。

### 2.4 跨仓开发基线

- `centit-persistence` 的 `jdk21` 分支是 Locode 专用分支，分支名不代表运行时或编译基线；该分支与 Locode 均统一使用 Java 17。根 POM 原来的 `maven.compiler.source/target=1.8` 是错误配置，现已更正为 17；实现不得使用 Java 21 专属 class-file 或 API；
- Locode 尚未真实上线，且没有该分支的其他项目消费者，因此本次不承担外部二进制兼容、源码兼容、旧版本发布或生产回退要求；
- `ParamsDrivenSQL`、`IFilterTranslate`、`SqlAnalysisResult` 及相关类型可以直接做破坏性重构，并同步修改 Locode 的全部调用点，不要求长期并行维护 legacy + strict 两套公共 API；
- 旧重载、旧 Map getter 等接口仅在降低同一批次内部迁移风险确有价值时临时保留；所有调用点迁移完成后即可删除，不把保留旧接口作为验收条件；
- 两仓按同一个开发批次联调：先构建并本地安装 `centit-database` 及必要父/依赖模块，再核对 Locode 解析到的 jar/hash，随后编译并测试 Locode adaptor/core 及相关模块；
- 两仓仍分别提交，并记录成对的 commit ID、依赖坐标和实际 jar/hash 以便复现；无需为本次改造设计独立兼容发布流程、固定 release 或依赖旧 API 的跨仓回退路径；
- 无需版本兼容不等于允许功能回归。严格注入的安全负向测试必须完整保留，Locode 现有非权限参数驱动 SQL 的行为变化也必须有明确预期和自动化断言。

## 3. S0：裁决冻结与测试基线

### 3.1 工作项

| 编号 | 工作 | 产物 |
| --- | --- | --- |
| S0-01 | 按 D01–D12 逐项确认 | 更新 `05-decision-checklist.md` 状态和最终选择 |
| S0-02 | 把同角色双层 AND、有效角色 OR、FULL、强制 AND 写成机器可读测试矩阵 | `DataAccessDecisionEngineTest` 初始契约测试 |
| S0-03 | 建立 USING/WITH CHECK 动作矩阵 | `DataWriteGuard` 契约测试骨架 |
| S0-04 | 固化现有漏洞复现测试 | 伪造归属字段、多角色 FULL、全部 N/A、无主体、级联泄露、缓存撤权用例 |
| S0-05 | 扫描所有 DDE API 的算子、表、SQL 锚点、级联、缓存和调用主体 | 只读基线报告 |
| S0-06 | 明确 legacy 数据规模和异常分布 | `OPT_SCOPE_CODES` 空/all/无效/孤儿范围统计 |
| S0-07 | 固化跨仓最终注入契约 | AND/OR 谓词树、过滤状态、锚点结果、reason code、参数命名和调用点迁移清单 |

### 3.2 主要文件

- 现有测试入口：`locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/data/`；
- SQL 分析测试：`.../dde/engine/bizopt/hub/SqlStatementAnalyzerTest.java`；
- 底层实现入口：`centit-persistence/centit-database/.../ParamsDrivenSQL.java`、`SqlStatementAnalyzer.java`、`SqlAnalysisResult.java`、`QueryAndNamedParams.java`；
- 可新增只读扫描器于 `dde/service` / `dde/service/impl`，但 S0 不改变运行结果；
- 扫描报告输出只包含元数据和计数，不导出业务数据。

### 3.3 验收门禁

- D01–D12 均为“已确认”，没有“暂按推荐但未决定”的底层语义；
- 每个已核实漏洞都有先失败的自动化测试；
- 扫描能列出 API → 节点 → 表 → 动作 → 锚点 → 缓存 → 主体类型；
- 最终注入契约明确区分 COMPILED/NOT_APPLICABLE/INVALID 和 FULL/FILTERED/DENY，且已列清 Locode 的现有参数驱动 SQL 调用点及预期迁移结果；
- 未修改生产授权路径。

## 4. S1：现有安全基线修复

S1 不先做漂亮的配置 UI，而是让现有 v1 不再沿已知路径失败开放。

### 4.1 S1-A：统一主体与显式决策

新增/调整：

- `dde/model/security/AccessSubject.java`、`SubjectType.java`；
- `dde/service/AccessSubjectResolver.java` 及实现；
- `DataOptContext` 增加只读主体入口，不再由算子自行判断 `getCurrentUser()`；
- HTTP、匿名、API Client、`RunOptApiImpl.directCallApi`、`callApiForJob` 明确构造主体；
- `DataScopePowerUtil` 临时返回 `LegacyDataScopeDecision`，至少区分 FULL/FILTERED/DENY/INVALID。

兼容处理：USER 仍由现有 `UserInfo` 构造；JOB 使用配置的服务账号/角色。无法构造主体且命中受保护路径时拒绝。

测试：四种主体、伪造请求用户/机构、缺主体、任务账号撤权、内部调用显式传递。

### 4.2 S1-B：修复 FULL、多角色与失败开放

调整：

- `RolePowerDao` 新增读取完整角色 API 绑定的方法，保留空值事实；
- `DataScopePowerManager` / `DataScopePowerManagerImpl` 不再仅返回 `List<String>`；
- `DataPowerFilter.checkObject(...)` 不再把所有 N/A 视为允许；新代码使用明确编译结果，legacy 方法只作兼容；
- `DataScopePowerUtil` 对无匹配、表达式无效、目标不一致分别返回 reasonCode；
- 过渡期把 legacy 空/`all` 按 D03 确认结果转为显式 FULL 解析，但记录迁移告警。

测试矩阵：

| 角色组合 | 期望 |
| --- | --- |
| FULL | FULL |
| FILTER A | A |
| FILTER A + FILTER B | A OR B |
| FULL + FILTER A | FULL |
| 无绑定 | OPTIONAL 兼容告警 / REQUIRED 拒绝 |
| 目标不匹配、缺变量、字段不存在 | INVALID，拒绝 |

另测跨角色：只有授予当前 API 的角色参与；同角色表级 P1 + API 级 P2 为 `P1 AND P2`；不同有效角色的结果为 OR；增加有效角色不能缩小已有结果；API 强制约束对所有角色最终结果生效。

### 4.3 S1-C：`centit-database` 严格注入内核

在 `centit-persistence` 的 `jdk21` 分支直接建立最终 strict API，并在同一开发批次同步迁移 Locode。预计改造：

- `ParamsDrivenSQL`：将带稳定 filter ID、AND/OR 谓词树、必需标志、显式 FULL/FILTERED/DENY 输入的严格翻译入口作为最终 API；可直接调整或替换现有 `translateQuery*`，不要求保留旧重载；
- 新增 `FilterTranslationResult`、`AnchorInjectionReport`、`ParamsDrivenTranslationResult`、`TableAliasRef` 和诊断枚举/POJO；实现保持 Java 17 兼容；
- 翻译整体状态严格区分 `READY` 与 `INVALID`：显式 DENY 可以是 READY 的可执行 FALSE；缺决策/部分编译/畸形语法为 INVALID 且不得返回半成品 SQL；
- `SqlStatementAnalyzer` / `SqlAnalysisResult`：抽取可被发布期和运行时共用的严格锚点解析；最终表示使用有序表引用、query block 和 clause 位置，可直接替换旧 Map 模型，并同步调整 `IFilterTranslate` 与全部调用者；
- strict 决策按 `anchorIndex + queryBlockId + 规范表/别名 + 同表出现序号` 定位，发布产物保存 SQL artifact hash 和锚点清单；不能用原始文本/表名作唯一键；一张表的一次别名出现对应一个 required 锚点，多表单锚点不进入 strict v2；
- 参数合并器：为每个 anchor/filter 生成确定性命名空间，检测重名，不再依赖 `putAll` 覆盖；
- 空集合 IN 编译为 FALSE；未闭合/空锚点、未知列、缺变量、重复别名和部分失败产生稳定 reason code；
- `centit-database/pom.xml` 增加真实单元测试支持，覆盖最终 strict API 的安全负向用例和现有非权限参数 SQL 的功能回归。

底层测试矩阵：

1. 单条成功、单条未知列、单条缺变量；
2. 多 filter 全成功、部分成功/部分失败、必需强制条件失败；
3. required 锚点无决策、显式 FULL、显式 DENY；
4. AND/OR 嵌套括号、同表自连接（每个别名单独锚点）、多表单锚点 strict 拒绝、多锚点、重复参数别名；
5. 空 Collection/Object[] 的 IN、普通非空 IN；
6. 空/未闭合 `{}` 和 `[]`、缺别名、不可定位锚点，以及锚点出现在 JOIN ON/HAVING/投影/排序/注释/字符串中的负向用例；
7. INNER JOIN 多表独立锚点，以及 LEFT/RIGHT/FULL OUTER JOIN 可空侧顶层 WHERE 注入必须拒绝/要求受控派生表；
8. 方法二 `[...]` 改变 FROM/JOIN/WHERE/目标表的多变体，无法证明全变体覆盖时拒绝；
9. SELECT/DELETE 可支持边界；UPDATE/INSERT/MERGE 明确返回需要写守卫，不能误报 WITH CHECK 已完成；
10. Locode 的全部参数驱动 SQL 调用点均已迁移；预期的 SQL/参数输出变化有明确断言，现有非权限参数 SQL 不存在意外回归。

随后在 Locode 新增 `StrictSqlInjectionAdapter`：把 `DataAccessDecision` 转换为底层严格输入，只接受 `status=READY` 且每个 required 锚点覆盖完整的结果；`QuerySqlOperation` / `RunSqlOperation` 只在 feature flag 和受保护资源下切 strict。OPTIONAL 的“完全未配置”可按 D04 兼容，但任何已配置策略 INVALID/部分编译仍拒绝。

### 4.4 S1-D：可信写入守卫

新增 `DataWriteGuard` 和可信数据访问接口，调整：

- `MetadataUpdateOperation`：先取得 `MetaTable`，按动作分别校验，不能在 `updateType` 分支前统一检查请求 Map；
- `WriteSqlOperation`：先应用 `fieldMap` 和类型转换，再按 insert/update/merge 取旧行/构造最终行；
- `MetaObjectService` / `MetaObjectServiceImpl`：提供同连接事务下的批量主键/唯一键旧行读取与必要的 `FOR UPDATE` 能力；
- `RunSqlOperation`：区分 SELECT/DELETE 旧行锚点与 UPDATE/INSERT 完整写安全能力；不满足 REQUIRED 时发布/运行拒绝。

必须覆盖：

- 只提交范围内 owner + 范围外主键的攻击；
- patch 未携带 owner 时使用旧值构造最终行；
- 把范围内旧行迁移到范围外新行；
- 把范围外旧行改成范围内新行；
- insert、delete、merge(existing/non-existing)；
- fieldMap 外部名/数据库名不同；
- 批量中一条拒绝的原子回滚和显式分批提交语义；
- 并发更新与版本/锁。

### 4.5 S1-E：级联门禁

短期改造位置：

- `MetadataQueryOperation` 在加载关系前解析根表和关系目标；
- `MetaObjectServiceImpl.fetchObjectReference(s)`、`fetchObjectRelations(...)` 支持传入按表解析的读取守卫，或上移到安全包装服务；
- `MetadataUpdateOperation` 在进入 `save/update/delete...WithChildren` 前建立完整关系写计划；
- `MetaRelationPathUtil` 扩展安全验证结果。

在逐表下推实现完成前，REQUIRED 关系表缺决策必须拒绝。不得继续“先加载全部子对象，再只检查根对象”。

### 4.6 S1-F：缓存和前端止血

- `RunOptApiImpl.notNeedBuf(...)` 增加安全判定：访问受保护资源的 API 暂停共享结果缓存；
- 增加 `DataSecurityCachePolicy`，避免算子散落判断；
- permission 插件中未接通的 `org / org-and-children / self / custom` 暂时禁用或标注不可保存；
- `all` 在前端也不能继续编码为空字符串作为新 FULL 配置；旧数据只读展示为“待迁移”。

前端落点：

- `locode-www/packages/editor-plugins/permission/src/types.ts`；
- `permission-commands.ts`；
- `components/role/RoleApiDataPermissionTab.tsx`；
- `role-host-commands.ts` 及相应 Vitest。

### 4.7 S1 验收门禁

- S0 的安全复现测试全部转绿；
- UPDATE/DELETE 无法通过伪造请求字段绕过；
- 无主体、N/A、编译错误不会静默全量；
- required 锚点不能接受部分编译；INVALID 无可执行半成品；同表自连接、参数重名和空 IN 均有确定结果；
- 关系数据不再只保护根对象；
- 受保护 API 不命中不带权限版本的共享缓存；
- 前端不能保存后端不会执行的伪预设；
- 显式使用 `-DskipTests=false` 运行 `mvn -f locode-platform-core/pom.xml test`（根 POM 默认 `skipTests=true`），并通过 permission 插件 test/type-check；
- `centit-database` 最终 strict API 单元测试、跨仓本地安装和 Locode clean compile 通过，并记录成对 commit ID、实际依赖坐标和 jar/hash；
- 对存量 OPTIONAL 兼容变化生成影响报告后再上线。

## 5. S2：行策略 v2、规范绑定与双读

### 5.1 数据库迁移

新增脚本建议（`p9` 仅为当前序列下的暂定编号，实施前先检查 `document/sql` 是否已被其他变更占用）：

```text
document/sql/p9_create_data_security_v2.sql
document/sql/p9_migrate_legacy_data_scope.sql
document/sql/p9_verify_data_security_v2.sql
```

执行内容：

1. 创建 `F_TABLE_DATA_SECURITY`，保存应用 × 表的安全模式和 owner/unit 映射，不直接扩展全局 `F_META_TABLE`；
2. 创建 `F_API_DATA_SECURITY`；
3. 保持 `F_OPT_DATA_SCOPE` 不变，新建 `F_DATA_SCOPE_POLICY` 和不可变的 `F_DATA_SCOPE_POLICY_REVISION`；
4. 创建 `F_DATA_SCOPE_BINDING`；
5. 创建 `F_META_FIELD_POWER`（S2 只准备表结构，S4 才启用运行时字段权限）和 `F_DATA_SECURITY_VERSION`；
6. 仅把能证明目标表和语义的 legacy 数据复制为 v2 草稿；其余进入报告，不猜测，不修改 v1 原记录；
7. `F_API_DATA_SECURITY` 按单一 ACTION_TYPE 建行，建立唯一约束和按角色/API/表/动作的查询索引。

### 5.2 后端领域模型

建议新增包 `net.locode.platform.dde.security` 或沿现有 DDE 分层放置：

- PO：`TableDataSecurity`、`ApiDataSecurity`、`DataScopePolicy`、`DataScopePolicyRevision`、`DataScopeBinding`、`DataSecurityVersion`；`MetaTable` 和 v1 `OptDataScope` 保持兼容；
- DAO：对应 DAO 和一次查询完整决策输入的聚合 SQL；
- DTO：`DataPolicyDto`、`DataScopeBindingDto`、`ApiDataTargetDto`、`DataSecurityTableDto`；
- Manager：`DataAccessPolicyManager` / `DataAccessPolicyManagerImpl`；
- Engine：`DataAccessDecisionEngine`、`DataAccessDecision`、`DecisionReason`；
- 兼容：`LegacyDataScopeAdapter`、`DataScopeMigrationScanner`。

`DataScopePowerManager` 旧接口暂保留给未迁移调用者，但五类算子切到新决策接口。不要让旧 `List<String>` 再成为新代码的安全事实源。

### 5.3 双读和影子计算

- feature flag：`data-security-v2-read=off|shadow|on`；
- shadow：v1 决定生产结果，v2 只记录 FULL/FILTERED/DENY 是否一致及谓词摘要；
- on：存在 v2 绑定时只用 v2；不存在时 OPTIONAL 才允许 legacy fallback；
- 每次 fallback 计数，按 API/表/角色聚合；
- 影子日志不包含完整谓词参数或业务数据。

### 5.4 管理 API（第一批）

新增 `DataSecurityController`（按项目惯例选择 `@Controller + @WrapUpResponseBody`），先提供：

- 表配置 GET/PUT；
- API 目标 GET/PUT；
- 策略 CRUD/validate/enable；
- 角色绑定 GET/PUT；
- 迁移报告 GET。

所有写接口：校验 topUnit/application/module 权限、`expectedVersion`、引用目标、组合类型和 FULL 约束；同一次保存和 `F_DATA_SECURITY_VERSION` 递增在同一事务。

### 5.5 S2 测试与门禁

- 幂等迁移连续执行两次，表/索引和数据不重复；
- v1 空/all、单范围、多范围、孤儿范围、无效表达式的迁移分类准确；
- 对可证明的 legacy 读取授权验证 `聚合表基线 AND API 细化 == 原 API 权限`；写授权不被错误自动升级；
- 策略 revision 启用后不可修改，切换 revision 与安全版本递增原子完成；nullable 绑定唯一键在数据库层真实生效；
- v2 优先级和 legacy fallback 符合设计；
- 同角色表/API 双层 AND、有效角色 OR、强制 AND 的真值表全覆盖；
- 并发管理保存只有一个 expectedVersion 成功；
- 影子计算在代表性 API 上观察一个约定周期，差异全部可解释；
- 默认仍不批量开启 REQUIRED。

## 6. S3：预设、校验、解释、模拟与前端闭环

### 6.1 后端

新增：

- `ScopeVariableRegistry`：变量名、类型、适用主体；
- `PresetScopeCompiler`：SELF/MY_UNITS/MY_UNITS_AND_DESCENDANTS/SPECIFIED_UNITS；
- `OptScopeValidator` / `ScopeExpressionCompiler`：列、变量、语法、方言 dry compile；
- `DataSecurityPublishValidator`：DDE 节点目标、动作、required 锚点、关系和缓存检查；
- `StrictSqlInjectionAdapter`：将决策送入底层 strict API，并把锚点覆盖报告映射为 explain/audit；
- `DataAccessExplainService`：组合树和 reasonCode；
- `DataAccessSimulationService`：受权主体模拟、count 和脱敏样例。

调整：

- `OptApiDraft` / `OptApiInfo` 发布链增加安全校验；
- `SqlAnalyzeOperation` 和增强后的 `SqlStatementAnalyzer` 严格锚点结果复用于 required 锚点门禁；发布 dry-run 与运行时不得使用两套解析语义；
- `OptApiInfoManagerImpl` 不再只返回范围摘要，改由正式 DTO 接口完整回读。

### 6.2 前端

在 permission 插件同一交付中：

- 用后端 DTO 替换 `PermissionDataScopeMode` 到逗号字符串的编码；
- 加载真实表目标、表级模式、语义列映射和可用预设；
- 行权限编辑区显示表级基线与 API 细化；
- 保存前调用 validate，错误定位到表/动作/策略；
- 保存后强制回读并比对版本；
- explain 展示角色许可 OR、强制 AND 和 FULL 来源；
- simulate 默认只展示计数，样例受限、脱敏；
- 加入版本冲突、网络失败、后端部分失败（应原子）的测试。

若应用表安全配置放入数据库设计插件，应同时检查 `database-er`/admin 元数据界面，不把相同字段维护逻辑复制到多个插件；最终入口由 D09 确认。

### 6.3 S3 验收门禁

- 表未映射 owner/unit 列时，相应预设不可选择；
- 多机构用户按 D06 语义得到稳定集合；空集合编译 FALSE；
- 不合法变量、列、函数和 SQL 片段在启用/发布前被拒绝；
- REQUIRED 原生 SQL 缺锚点不能发布；
- REQUIRED 原生 SQL 的任一必需策略无法编译、锚点部分覆盖或别名歧义时不能发布；
- 前端保存、刷新、再次进入的内容完全一致；
- 模拟他人需要额外权限，样例不泄露隐藏/明文字段；
- S1 临时禁用的预设只有在端到端契约完成后才解除。

## 7. S4：字段权限

### 7.1 数据库与后端

- 创建 `F_META_FIELD_POWER` 及查询索引和唯一约束；
- 新增 `MetaFieldPower` PO/DAO、`FieldPowerManager` / Impl、DTO；
- 新增 `FieldAccessDecision`、`FieldPowerEnforcer`；
- `DataAccessDecisionEngine` 合并表/API 层、多个角色和 `MetaColumn` 全局上限；
- `MetadataQueryOperation` list/get 执行投影和返回兜底；
- 将现有节点 `desensitize` 开关改为只能额外收紧，不能关闭字段权限或 `SENSITIVE_TYPE` 要求的强制脱敏；
- `MetadataUpdateOperation`、`WriteSqlOperation` 执行 CREATE/UPDATE 字段检查；
- `RunOptApiImpl` 缓存只保存已经按主体完成字段决策的结果；
- DDE 发布校验下游节点和响应 schema 对隐藏字段的引用。

### 7.2 测试矩阵

| 场景 | 期望 |
| --- | --- |
| 角色 A PLAIN + 角色 B HIDDEN | 同层多角色为 PLAIN，但仍受全局上限 |
| 表层 PLAIN + API 层 MASKED | MASKED |
| `MetaColumn.ACCESS_TYPE=H` + 角色 PLAIN | HIDDEN |
| `SENSITIVE_TYPE` 强制脱敏 + 角色 PLAIN | MASKED |
| CREATE ALLOW + UPDATE DENY | 可新建、不可修改 |
| HIDDEN/MASKED 响应进入缓存 | 缓存中无越权明文 |
| JOIN/别名/表达式列无法追踪 | REQUIRED 字段模式拒绝发布 |

### 7.3 前端

- 增加列矩阵：READ（明文/脱敏/隐藏）、CREATE、UPDATE；
- 显示 `MetaColumn.ACCESS_TYPE/SENSITIVE_TYPE` 的不可突破上限；
- 支持 `*` 默认规则 + 单列覆盖；
- API 层显示相对表级是进一步限制，而非替换；
- 保存为正式 DTO，使用版本锁和完整回读。

### 7.4 S4 验收门禁

- list/get、缓存、日志、模拟均不泄露 HIDDEN 或应脱敏明文；
- 写入两个动作分别拦截，错误不回显旧敏感值；
- 所有 MetaColumn H/R/C/N 组合有测试；
- 下游契约破坏在发布期提示，不拖到运行时 NPE；
- 大结果集后处理和 SQL 投影性能达到确认阈值。

## 8. S5：REQUIRED 灰度、权限版本与审计

### 8.1 权限版本缓存

- 所有角色、用户角色、机构成员、机构层级、策略、绑定、字段权限、应用表安全配置和元数据上限变更递增 `F_DATA_SECURITY_VERSION`；
- `RunOptApiImpl.makeBizModelBufId(...)` 通过 `DataSecurityCacheKeyContributor` 加入主体指纹和版本；
- 先以 topUnit+application 粗粒度版本实现正确性，再评估细化；
- 测试撤权、机构调动、策略修改、字段隐藏后旧缓存不可命中。

### 8.2 审计和可观测性

- 扩展调用日志或新建安全决策审计表，记录第 03 章要求的元数据；
- 指标：OPTIONAL_NO_GRANT、LEGACY_FALLBACK、POLICY_INVALID、DENY reason、锚点缺失、决策耗时、缓存命中；
- 提供按租户/应用/API/表的迁移仪表数据；
- 告警阈值和保留期由 D12 确认。

### 8.3 逐表迁移步骤

对每张表按以下门禁执行：

1. 确认所有访问 API 和主体类型已发现；
2. 建立表级许可基线和必需的强制约束；
3. 所有原生 SQL 有 required 锚点/显式守卫，且 strict dry-run 报告为完整 FULL/FILTERED/DENY、无部分编译；
4. 所有级联目标都有策略；
5. 字段策略与响应契约已验证；
6. 关闭 legacy fallback，影子差异为零或已批准；
7. 在非生产回放代表性请求；
8. `OPTIONAL → REQUIRED`，观察告警和拒绝；
9. 通过后再迁下一批，不全局一刀切。

### 8.4 S5 验收门禁

- REQUIRED 表不存在无主体、无许可、legacy fallback 和缺锚点访问；
- 撤权在新版本请求上立即生效；
- 决策审计能解释一次 FULL/FILTERED/DENY，但不含敏感值；
- 迁移看板中 legacy fallback 归零后才允许移除旧读；
- 回退方案只能恢复上一版已验证策略，不能静默放宽为 OPTIONAL。

## 9. S6：高级能力（另立方案）

只有出现真实需求并另行评审后选择实施：

- `MetaRelation` 显式 `CONTROLLED_BY_PARENT` 及读/写/删继承；
- 标签/ABAC 与目录/模块层级策略；
- 单元格级行列联动；
- 记录共享、临时授权和审批；
- ES、Redis、HTTP 等 `DataSecurityAdapter`；
- 数据库原生 RLS 作为特定数据源的纵深防御，而非平台语义唯一来源。

每项都需单独给出执行语义、性能、缓存、审计和迁移方案，不能只新增枚举或字段。

## 10. 建议的首个开发批次

逐项确认完成后，第一个实际开发批次建议只包含：

```text
S0 契约测试
+ S1-A 主体
+ S1-B FULL/N/A 语义
+ S1-C centit-database strict 注入内核
+ S1-D MetadataUpdate 的旧行/新行校验
+ S1-F 受保护 API 缓存停用和前端伪预设止血
```

暂不在同一批次创建 v2 全部表或字段权限 UI。这样能先堵住已知越权路径，并用真实代码反馈验证底层决策，再进入 S2 数据模型迁移。

## 11. 完成定义

一个阶段只有同时满足下列条件才算完成：

- 数据库迁移可重复执行、有验证和回退说明；
- Java 编译、单元/集成测试、前端 type-check/test 通过；
- 安全不变量有负向测试，不只测正常路径；
- API 契约、前端回读和文档同步；
- 性能、缓存和审计有证据；
- 已知限制和未覆盖执行面明确；
- 用户确认该阶段验收结果后再进入下一阶段；
- 未经用户明确要求不提交 Git。
