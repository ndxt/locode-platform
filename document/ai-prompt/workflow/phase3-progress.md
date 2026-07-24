# Phase 3 拆分 Service 进展日志

> 本文档记录工作流 Phase 3（拆分 Service，让业务能力与事务边界一致）的逐步进展。
> 每完成一步追加一段。路线图见 [`phase3-6-refactoring-roadmap.md`](./phase3-6-refactoring-roadmap.md)。
>
> 统一约定：Facade 模式（旧 Manager/Engine 委派到新 Service，Controller/DDE 入口不变）；每步编译 + 29 个回归测试全过才提交。

---

## 3.0 测试保护网 ✅（commit `aebd0f4e`）

为 Phase 3 拆分建立回归保护网，29 个 Mockito 单元测试：

| 测试类 | 数量 | 覆盖 |
| --- | --- | --- |
| `WorkflowQueryConditionTest` / `WorkflowStatsConditionTest` / `WorkflowExecutionContextTest` | 7 | 不变式 1：topUnit 不可注入、查询字段映射、分组白名单 |
| `FlowTaskManagerImplTest` | 4 | 不变式 6：任务迁移计数/越权拒绝/空列表 |
| `FlowInstManagerImplTest` | 4 | 不变式 6：删除依赖清理（6 关联表） |
| `FlowDefineImplTest` | 8 | 不变式 6：发布字段完整复制、copy sourceId |
| （submitOpt 相关不变式 2/3/4） | — | Mockito 成本过高，留集成测试 |

**环境发现**：测试必须用**标准 JDK 17**（`/Library/Java/JavaVirtualMachines/jdk-17.0.8.jdk`），GraalVM 缺 `libinstrument` 会导致 Mockito byte-buddy-agent 初始化失败。已记入记忆 `test-requires-standard-jdk`，并把 `~/.zshrc` 默认 JAVA_HOME 设为标准 jdk17。

---

## 3.1 拆 FlowQueryService / FlowStatsService ✅（commit `46dac43d`）

从 `FlowInstManagerImpl` 拆出无状态查询/统计服务（Phase 2 已类型化的 4 个方法）：

- **新增**：`FlowQueryService` + `FlowStatsService`（接口 + 实现）
- **迁移方法**：`listFlowInstance` / `listFlowNodeInstances` → FlowQueryService；`statFlowInstances` / `statFlowNodeInstances` → FlowStatsService
- `FlowInstManagerImpl` 对应方法改 Facade 委派；删除未用的 `WorkflowQueryType` import
- **测试迁移**：查询/统计测试移到 `FlowQueryServiceImplTest` / `FlowStatsServiceImplTest`，`FlowInstManagerImplTest` 瘦身为删除测试
- **ViewProjection（`viewFlowInstance` 等流程图投影）**：实现较重（70+ 行密集状态计算），评估后**留到 3.4/3.5** 引擎拆分时一并处理

---

## 3.2 拆上下文服务（Variable/Team/Organize/Timer）✅（commit `9e7f1e2c`）

从 `FlowInstManagerImpl` 拆出 4 个上下文服务，共 29 个方法：

| 服务 | 方法数 | 说明 |
| --- | --- | --- |
| `FlowVariableService` | 7 | 流程/节点变量读写删 |
| `FlowTeamService` | 8 | 工作组分配/删除/查看 |
| `FlowOrganizeService` | 8 | 流程机构分配/删除/查看（4 个 assign 重载） |
| `FlowTimerService` | 6 | 流程/节点计时暂停/恢复 + 暂停列表 |

- `FlowInstManagerImpl` 注入 4 个 Service，29 方法改 Facade 委派
- 删除不再使用的 `StringBaseOpt` import
- **实现方式**：Variable 手工拆（建立模式）；Team/Organize/Timer 用 agent 读原文准确迁移方法体（避免手工臆造错误），Facade 委派统一改造
- **保留**：`flowWorkTeamDao`/`flowOrganizeDao` 仍由 `cleanupFlowInstance`/`listFlowInstDetailed` 直接使用（非本次目标方法）
- **Facade 行为**：`updateFlowInstanceTeamAndVar` 等内部方法调用 `assignFlowWorkTeam`/`saveFlowNodeVariable` 现在走 Facade（转发到新 Service），签名不变、行为等价

---

## 下一步：3.3 拆 FlowTaskManagerImpl

从 `FlowTaskManagerImpl` 拆 `FlowTaskQueryService`（待办/已办查询）/ `FlowTaskDelegationService`（委托 CRUD）/ `FlowTaskTransferService`（任务迁移）。同样 Facade 模式。

---

## Phase 3 后续概览（路线图）

- **3.4** 抽引擎纯策略：Routing / AssigneeResolver / NodeFactory（高风险，需测试兜底）
- **3.5** 迁移 Execution 命令，`FlowEngine` 作 Facade
- **3.6** FlowScriptRunTime 函数注册表 + 5.15 脚本错误语义收尾
- ViewProjection（`viewFlowInstance`）随 3.4/3.5 一并拆
