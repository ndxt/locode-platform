# 数据范围权限增强 — 后续 session 接力提示词

> 把本文件作为新 session 的开场上下文：可直接粘贴全文，或在新 session 里说"读 `document/dde/data-scope-power/next-session-handoff.md` 并继续"。
> 本文件自洽，但实现前务必核对当前代码（结论性陈述以代码为准）。

---

## 你的任务

接手 locode 平台"数据范围权限"（基于 `F_OPT_DATA_SCOPE` 的动态行级/列级过滤）的后续增强工作。P0 已落地，下一步是 default-deny 方案讨论或 P1 实现。**开工前先与用户确认本次要做哪一项**，不要自行决定范围。

## 当前进度（P0 已完成，已合入 master）

- **算子覆盖**：`RunSqlOperation` / `WriteSqlOperation` / `MetadataQueryOperation.get` 三处缺口已接入数据范围；`QuerySqlOperation` / `MetadataQuery.list` / `MetadataUpdate` 改用统一工具。
- **统一注入工具 `DataScopePowerUtil`**（`locode-platform-core/.../dde/utils/`）：5 个方法（`resolveDataScopeFilter` / `translateSqlWithDataScope` / `translateSqlWithResolvedScope`[batch 快照复用] / `translateTableFilterWithDataScope` / `checkObjectInDataScope`）。
- **bug 修复**：`userUnits` 映射（`DataScopePowerManagerImpl:71` `getUserCode`→`getUnitCode`）；`DataPowerFilter:214` 注释矛盾（"取交集"→"取并集"）。
- **`OptDataScope` PO** 全字段 `@Column` 与 DDL 对齐（`FILTER_CONDITION varchar(1024) NOT NULL` 等）。
- **三条设计边界**已沉淀进 `03-recommended-design.md §1.1` + `README.md §4`。

## 核心设计约束：三条边界（务必遵守，不可违背）

这是对齐 locode"**研发平台不约束业务表结构、不内置业务逻辑**"定位的核心约束，详见 `03 §1.1`：

1. **预设是"可选糖"，不是义务——约束的是业务语义前提，不是表结构。**
   预设（本人/本部门/…）底层编译为 `filterCondition`，不要求表有特定名字的列，只需在 `MetaTable` 元数据声明 `ownerField`/`deptField` 映射（指向表里**已存在的任意列**，不改表）。未声明映射的表不暴露预设按钮，直接走**条件表达式**（如按项目类别/金额控权）。预设与表达式分层并存，平台不假定任何表必须有归属人/部门字段。

2. **列级权限只动"查询结果"，不动"表结构"——复用现成脱敏钩子做结果集后处理。**
   复用 `MetadataQueryOperation` 已有的结果集后处理钩子（`:158` list / `:197` get，调用 `DesensitizeOptUtils.desensitize(data, table.fetchDesensitizeOpt())`）：`HIDDEN` 删 key、`DESENSITIZE` 复用脱敏、`READONLY` 写时拦截。脱敏规则配在 `MetaTable` 元数据（非表结构）。**现状不足**：该钩子是算子级全局开关（`desensitize=true`），不区分角色；列级权限只补"按角色分发策略"这一层。对标 Salesforce FLS / ServiceNow ACL / Apache Ranger——主流产品无一改表结构。

3. **平台权限作用域 = "平台经手并理解语义的查询"，即元数据驱动算子。**
   自动权限只对 `MetadataQuery` / `MetadataUpdate` 全自动生效；原生 SQL（`RunSql`/`QuerySql`）P0 已接锚点但仍需开发者手写 `{table alias}` 锚点 / select 条件片段；跨表 join、动态业务逻辑走 api 分支（业务自负，与官方 `doc.json`"复杂控制只能 api 手动实现"一致）。**这不是缺陷，是正确分工。**

## 下一步工作选项（与用户确认后选一）

### A. P0 剩余：default-deny `dataScopePolicy` 开关（当前暂缓）
用户决定暂不实施，待讨论清楚再动。需先与用户敲定：**配置粒度**（API 级 / MetaTable 级）、**默认值**（保持 OPTIONAL 兼容）、**REQUIRED 迁移策略**（避免破坏现有依赖"未配置=全量"的 API）。`03 §4.2` 有伪代码。

### B. P1 — 业务化（让业务人员能用）
1. 预设编译器 `PresetScopeCompiler` + `F_OPT_DATA_SCOPE` 增字段 `SCOPE_TYPE/SCOPE_PRESET/SCOPE_PARAMS/TARGET_TABLE`（`03 §3.1`/`§4.3`）；预设编译为 filterCondition，走现有执行路径。
2. 列级权限 `F_META_FIELD_POWER` + `FieldPowerEnforcer`（`03 §3.2`/`§4.5`），合并现有 desensitize，按角色分发策略。
3. 配置期校验 `OptScopeValidator`（`03 §4.6`）。
4. 模拟测试 API `/dde/optScope/simulate`（`03 §4.7`）。
5. 前端配置面板（预设选择 + 表达式编辑器 + 预览）——属编辑器侧，按平台边界纳入对应插件。

### C. P2 — 声明式（自动覆盖，降低管理成本）
`MetaTable.ownerField` 声明；MetaTable 声明式自动注入（免锚点，配合 `sqlAnalyze` 识别主表）；`F_ROLE_TABLE_SCOPE` 粗粒度绑定；`OPT_SCOPE_CODES` 关联表演进。

## 关键文件索引

| 角色 | 路径 |
| --- | --- |
| 统一注入工具 | `locode-platform-core/src/main/java/net/locode/platform/dde/utils/DataScopePowerUtil.java` |
| 数据范围 Manager（接口/实现） | `dde/service/DataScopePowerManager.java`、`dde/service/impl/DataScopePowerManagerImpl.java` |
| 过滤器内核 | `dde/model/DataPowerFilter.java`（translateQuery / translateQueryFilter / checkObject） |
| 数据算子 | `dde/engine/bizopt/data/` 下 `MetadataQueryOperation` / `MetadataUpdateOperation` / `QuerySqlOperation` / `RunSqlOperation` / `WriteSqlOperation` |
| PO | `dde/po/OptDataScope.java` |
| 设计文档 | `document/dde/data-scope-power/`：README（总览+决策）、01（现状+局限）、02（竞品对标）、03（推荐设计+路线图） |
| 表达式权威语法 | `document/dde/docs-from-dde/doc.json`（"参数驱动SQL语句"、"数据范围权限"节） |

## 工作红线（来自项目 memory，务必遵守）

- **不自动 commit**：改完先告知用户，等明确说"提交/commit"后再 git commit。
- **直接提交 master**：项目未上线，无冲突变更直接提交 master，不建多分支（除非会导致项目无法运行）。
- **改前端接口须同步前端**：后端改 REST/DTO 契约要在同一变更集同步改前端。
- **改签名同步改注释**：改 Java 方法签名必须同步更新 javadoc/`@param`/`@return`。
- **Java 编译/测试用 JDK17**：`/Library/Java/JavaVirtualMachines/jdk-17.0.8.jdk`（不用 GraalVM21）。
- **用中文回答**。
- 相关 memory：`data-scope-power-design.md`（设计+进度）、`no-auto-commit.md`、`commit-directly-to-master.md`、`workflow-frontend-contract-sync.md`、`keep-comments-in-sync-with-signature.md`、`test-requires-standard-jdk.md`。

## 接手第一步

1. 读 `README.md` + `03-recommended-design.md §1.1`（三条边界）+ 本目录 `task_history.md`（讨论记录）。
2. 与用户确认本次做 A / B / C 哪一项。
3. 动手前核对相关代码现状（memory 记录可能滞后于代码）。
