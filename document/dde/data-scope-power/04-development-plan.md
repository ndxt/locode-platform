# 04 · 开发计划：实施记录、DB-GATE 门禁与后续候选

> 状态：**v1.0——第一阶段（行权限简化契约）与第二阶段（机构表达式 + 保存时校验 + 预设模板）均实施完成（2026-08-17～18）。原 2026-08-16 的 P1-0～P1-6 详细批次规划已被简化裁决取代并全部执行完毕，按 2026-08-18 文档整理要求删除（历史结论见 task_history.md 与 git 历史）**
> 产品原则：数据范围权限是业务按需启用的可选能力；业务/API 完全未配置时放开访问，平台不得默认强制启用或根据业务表特征自行推断
> 跨仓范围：原生 SQL 严格注入位于 `/Users/codefan/projects/centit/centit-persistence/centit-database`；其 `jdk21` 分支仅供 Locode 使用，两仓统一使用 Java 17

## 0. 实施记录（权威）

### 0.1 第一阶段：行权限简化契约（2026-08-17，locode `c42dfd86e` + centit-persistence `674c266`）

用户四点裁定（详见 06/07）否决了行策略结构化配置后，第一阶段按以下**简化批次**实施完成：

| 批次 | 内容 | 结果 |
| --- | --- | --- |
| 批次 1 | 回滚 codex 过度设计架构（五态决策机、写守卫体系、LegacyResolver、AccessSubject、ROW_SCOPE_CONFIG 相关代码）；centit-persistence StrictSql 全保留（javadoc 中性化） | 完成 |
| 批次 2 | 后端简化重做：两态决策 + strict 注入（表不匹配跳过/编译失败拒绝/锚点门禁/MERGE 拒绝）、主体补齐（dataScopeRoleCodes）、写保护简化版 USING（旧行/新行）、GET 缓存禁用、22 个新单元测试 | 完成 |
| 批次 3 | 前端同步：授权界面三态（all/scopes 多选/none）+ 数据范围选项加载（GET /dde/optScope/application）+ 保存 scope code 存在性校验（assertWritableScope）+ 原子同步 REST | 完成 |
| 批次 4 | 文档：08 配置存储格式规范（人 + AI 双读者）、09 跨仓边界论证、06/07/README/05/03/task_history 修订 | 完成 |
| 批次 5 | 验证：两仓编译（JDK17）、centit-database 测试、locode 数据范围测试、前端构建与 vitest | 完成（im 插件与 synced-vfs 存在既有失败，与本次改动无关；后续已另行修复） |

关键差异（按裁决，相对原始规划）：

- **零 DDL**：`DB-GATE-01` 关闭为 REJECTED，`F_ROLE_POWER` 未新增 `ROW_SCOPE_CONFIG` 列；
- **无五态决策机**：两态（filters 空→放开；非空→strict fail-close）；
- **无逐表写守卫**：update/delete 校验数据库旧行（批量取回 + checkObject），insert/merge 校验新行；级联子表继承主表；
- **无 AccessSubject 五类枚举 / rowSecurity JSON 配置面**：`DataOptContext.dataScopeRoleCodes` 一个字段承载显式主体角色；
- **RunSql 不收缩到仅 DELETE**：SELECT/UPDATE/DELETE/WITH 均允许锚点注入，仅 MERGE 拒绝。

### 0.2 第二阶段：机构表达式 + 保存时校验 + 预设模板（2026-08-17～18）

执行计划与语法契约见 [10-phase2-org-expression-plan.md](10-phase2-org-expression-plan.md)（三项均勾选完成）。

| 项 | 内容 | 提交 |
| --- | --- | --- |
| 机构表达式接驳 | `{userUnits++}` 层级简写与 `{D(...):别名}` 完整 DSL（必须带别名）、集合占位符 in 圆括号内自动展开为列表参数（strict 空集→0=1）、checkObject 等值或式 | locode `7a4d3037e` + centit-persistence `b0d459e` |
| 保存时编译校验 | `OptDataScopeManagerImpl` create/update 首行挂 `DataScopeExpressionValidator`：基础检查 / `[表.字段]` 格式+元数据字段存在性 / 变量与机构表达式语法（复用 `validateUnitsExp`/`validateRolesExp`，数据性错误放行）/ dry-run 走 `translateQueryStrict`；失败抛 `DATA_VALIDATE_ERROR` | locode `966266b36` |
| 前端编辑界面 + 预设快捷模板 | permission 插件 `permission.dataScope` 视图（模块树 + 定义列表 + 增删改查）；编辑弹窗四预设（本人/本机构/本机构及下级/仅下级）生成推荐语法草稿 | locode `966266b36` |
| 校验消息国际化 | 22 个 `dde.611.datascope_*` key（中/英），MessageFormat 转义实测核对 | locode `5c2a31862` |

### 0.3 当前遗留（后续候选，未排期）

- **WriteSql 旧行校验 TOCTOU 窄窗口**：旧行取回与写入之间无锁，第一阶段接受（换取实现简单，详见 08 §7）；
- **explain / 模拟 API**：解释一次决策的角色/scope/原因（05 D12 部分），未实施；
- **字段（列级）权限**：03 文档第 9 节设计保留有效，进入前需确认 05 D10；
- **REQUIRED 灰度**：opt-in 语义下优先级降低，未启动。

规范契约见 [08-data-scope-config-spec.md](08-data-scope-config-spec.md)；跨仓边界见 [09-cross-repo-boundary.md](09-cross-repo-boundary.md)。

## 3. `DB-GATE`：Locode 平台结构变更确认门禁（仍然有效）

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

1. 要解决的数据权限能力或缺陷，以及不用 DDL 为什么不能完整解决；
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

## 6. 代码落点地图（已实施）

| 范围 | 主要文件/目录 |
| --- | --- |
| 决策与表达式 | `dde/service/DataScopePowerManager.java`、`service/impl/DataScopePowerManagerImpl.java`、`model/DataPowerFilter.java`、`utils/DataScopePowerUtil.java` |
| 保存时校验 | `dde/service/impl/DataScopeExpressionValidator.java`（四层规则） |
| 机构/用户表达式引擎 | `framework/userunitengine/SysUnitFilterEngine.java`（validateUnitsExp）、`SysUserFilterEngine.java`（validateRolesExp） |
| 绑定和范围读取 | `dde/dao/RolePowerDao.java`、`OptDataScopeDao.java`、`po/RolePower.java`、`OptDataScope.java` |
| 查询和写入 | `MetadataQueryOperation.java`、`MetadataUpdateOperation.java`、`QuerySqlOperation.java`、`RunSqlOperation.java`、`WriteSqlOperation.java` |
| 主体、调用和缓存 | `DataOptContext.java`（dataScopeRoleCodes）、`RunOptApiImpl.java`（notNeedBuf）、`DoApiController` |
| 管理 REST | `OptScopeController.java`、`RolePowerManagerImpl.java`（assertWritableScope、原子同步） |
| 现代前端 | `locode-www/packages/editor-plugins/permission`（`components/datascope/` 编辑与预设、`RoleApiDataPermissionTab` 三态授权） |
| 跨仓 SQL 内核 | `/Users/codefan/projects/centit/centit-persistence/centit-database/.../ParamsDrivenSQL.java`（translateQueryStrict）、`SqlStatementAnalyzer.java`、`SqlAnalysisResult.java` |

## 7. 测试层级和命令

已建立的测试基准：

1. 纯单元测试：两态决策、表达式编译、主体解析（`DataPowerFilterStrictTest`、`DataScopePowerUtilTest`、`DataScopePowerManagerImplTest`、`RolePowerManagerImplTest`）；
2. 保存时校验：`DataScopeExpressionValidatorTest`（25 用例）+ `OptDataScopeManagerImplTest`（2 用例）；
3. 真实 MySQL 集成：`DataScopeIntegrationTest`（五算子注入与写保护）；
4. 前端 Vitest/type-check：permission 插件（含预设生成单测）；
5. 跨仓：centit-database strict 单元测试（17 用例）。

Locode 根 POM 默认 `skipTests=true`，验证时必须显式使用：

```bash
mvn -f locode-platform-core/pom.xml -DskipTests=false -Dtest=<相关测试类> test
```

跨仓联调顺序：构建并本地安装 `centit-database` 及必要父模块 → 核对 Locode 解析 jar/hash → clean compile Locode 相关模块 → 运行两仓测试。

## 8. 交付纪律（仍然有效）

- 每个变更先写/补安全负向测试，再改生产代码；
- 每个变更只提交其范围内文件，不混入用户工作区中的其他改动；
- 未经用户明确要求不提交或推送 Git；
- 发现数据库结构需求立即执行 `DB-GATE`，不能以代码已经写了一半为由跳过确认；
- 发现计划与真实代码不符时，先给出证据并更新计划，再继续实现；
- 更改契约/规范涉及前端配置页面的，同一变更集内同步修改前端。
