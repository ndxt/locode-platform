# 02 统一权限模型与 Agent 授权边界

> 对应架构文档（[architecture.md](./architecture.md)）§10 细化项 2。
> 目标：盘点平台现有权限层，明确每一类 Agent 工具的**授权输入**与**审计输出**，
> 为"Agent 最小权限上下文"提供可核对的基线。
> 事实来源：`framework/certification`、`dde`、`workflow` 包代码、
> `document/dde/process/data-scope-power`、`document/workflow/Description/workflow-engine-overview.md`、
> `locode-mcp` 工具定义。标注【待核实】的条目为推断、待代码复核。

## 1. 现有权限层盘点（七层）

| # | 层 | 机制 | 位置 |
| --- | --- | --- | --- |
| 1 | Web 入口授权 | `@CertificateFilter(topUnit, groupRole, projectId)` 切面，从控制器参数解析表达式校验租户成员/管理员/项目经理/开发者 | `framework/certification/CertificateFilterAspect` |
| 2 | 服务断言 | `SecurityMetadata.isTenantUser` / `assertAdminOrDeveloper` 等编程式断言 | `framework/certification/SecurityMetadata` |
| 3 | 应用-资源绑定 | `ApplicationResources` 记录资源类型与 R/W 关联，决定应用可用资源 | `application/po/ApplicationResources` |
| 4 | DDE 操作权限 | `RolePower`：角色 × API 的操作授权 | `dde/po/RolePower` |
| 5 | DDE 数据范围（行权限） | `OptDataScope` + `OPT_SCOPE_CODES` 绑定；opt-in 语义（未配置放开、配置无效 fail-close）；strict 锚点注入；保存时编译校验 | `dde/po/OptDataScope`、`DataScopePowerManagerImpl`、`DataScopeExpressionValidator` |
| 6 | 工作流 DDE 组件租户防护 | `WorkflowDdeTenantGuard`：topUnit 取自服务端配置（请求参数无法伪造）、实体断言、统一前置 | `dde/engine/bizopt/workflow/` |
| 7 | 服务层最终边界 | `requireTopUnit` / `applyTrustTenant` 强制覆盖；QueryCondition 白名单净化 | 各 Service impl |

关键架构原则（工作流重构评审确立，已推广）：**Controller 的 Web 权限与 DDE 的业务
角色权限是两套机制，Service 层是租户隔离与状态不变式的最终边界。**

## 2. Agent 工具授权矩阵

Agent 触达平台能力的三个入口（外部 MCP、浏览器内 Runtime、DDE 工具描述）最终都
汇聚到同一后端 HTTP 接口，因此授权与审计可以在后端统一定义。按风险分级：

| 工具类别 | 示例 | 授权输入（最小上下文） | 审计输出 |
| --- | --- | --- | --- |
| 只读上下文 | `context_get`、`skill_list/read`、`db__list_resources`、`file_read/search` | 登录用户 + 租户成员 | 可只记访问日志 |
| 只读诊断 | `artifact__diff`、`artifact__validate`、`test__validate_*`、菜单/流程校验 | 登录用户 + 应用开发者 | 校验结果可入证据库（SOP gateEvidence） |
| 测试执行 | `test__run_saved_test_cases`、`gateway__run` | 开发者 + 目标 API 的调用权限（RolePower + 数据范围照常生效） | CallApiLog（correlationId 贯穿） |
| 暂存 | `artifact__stage`、`menu__stage` | 开发者 | 暂存记录（差异 + 操作人） |
| 提交（写草稿） | `artifact__commit`、`menu__commit`、`db__save_draft_table_columns` | 开发者；提交前应已 validate+diff | OperationLog + 版本/哈希 |
| 发布（真实副作用） | `db__publish_table`（DDL 落库）、DDE 发布、流程发布 | 开发者/管理员；**必须人工确认**（架构原则：发布是一等生命周期） | OperationLog + 发布日志（TablePublishLog / 流程版本） |
| 业务执行 | `db__insert/update/delete_table_rows`、`jobSubmit`、工作流提交 | 开发者 + 目标 API/表的数据范围照常生效 | CallApiLog / JobRun / 流程操作日志 |

现状判断：

- 权限**执行**已由七层兜底（Agent 不可能绕过 Service 层租户边界和数据范围）；
- 缺口在**授权语义的显式汇总**：哪类工具要求什么角色、什么确认，目前散落在各
  工具实现与 skill 文档约定中，没有一份服务端可查询的"工具授权登记表"；
- 【待核实】MCP commit 类工具的人工确认目前主要靠客户端交互，服务端没有
  "未经确认的提交不可生效"的强制状态位。

## 3. 建议交付物

1. **工具授权登记表**（先文档后表）：每个 Agent 工具一行——名称、风险分级、授权输入、
   是否需要人工确认、审计类别。作为 05 工具治理方案的输入；第一版可作为本文附录
   由人工维护，后端化时并入工具注册表。
2. **发布类操作的服务端确认语义**：发布类工具（publish）要求请求携带确认令牌
   （前端确认动作签发），服务端校验后才执行——把"提示词不具备授权能力"落成
   服务端不变式。
3. **Agent 审计视图**：按会话/correlationId 聚合 OperationLog + CallApiLog +
   暂存/提交记录，回答"这个 Agent 会话做了什么"（SOP 过程审计与 pm 工作日志
   都消费它）。

## 4. 与相关体系的关系

- **SOP**：门禁检查器 `dataScopeConfigured` 查询本模型第 5 层；过程实例本身需要
  授权边界（谁能为项目选过程、谁能豁免门禁——建议：项目经理角色）；
- **本体层**：本体 Policy（动作级策略）未来应与本模型第 4/5 层对齐，避免两套
  权限语义；ontology 计划已明确"所有权限判断在服务端完成"；
- **数据范围权限**：字段权限（D10 待裁决）落地后本矩阵增加"字段读/写策略"维度。
