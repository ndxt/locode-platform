# 工作流 Phase 3-6 重构路线图

> 编写日期：2026-07-24
>
> 基线：`5b8e0149`（Phase 2 完成）
>
> 关联：[`workflow-engine-code-review-and-refactoring-plan.md`](./workflow-engine-code-review-and-refactoring-plan.md) §9.4-9.6、§12.4
>
> 状态：**待确认，确认后逐步执行**。

## 1. 背景与当前状态

- Phase 0/1：P0/P1 缺陷已关闭（5.1~5.5、5.7、5.9、5.14、5.15 主体；5.4 迁移事务已补）。
- Phase 2：命令与查询契约统一已完成——`createInstance`/`submitOpt` 改 `(options, context)`，查询/统计类型化，4 处写命令 JSONObject 已改强类型 DTO。
- **尚未触碰**：`FlowEngineImpl`（2190 行）、`FlowInstManagerImpl`（1504 行）、`FlowInstManager`（65 方法）、`UserTaskListDao`（481 行）的结构性拆分；定时任务事务边界；冗余 API 删除；命名/可观测性收尾。
- **最大风险**：工作流领域**没有任何自动化测试**（计划 §10 已指出）。这是 Phase 3 拆分的高风险根源。

## 2. 总体原则

1. **测试先行**：Phase 3 每个子阶段动手前，先有对应路径的回归测试（至少是不变式测试）。无测试不拆核心 Service。
2. **Facade 渐进**：拆出的新 Service 先由旧 Manager/Engine 委派（Facade），**Controller 和 DDE 入口在 Phase 3 全程不变**；Facade 方法留到 Phase 5 统一审计后再删。
3. **一次一个 Service**：每拆一个 Service 独立成一次变更集，编译+测试+手动回归通过后再拆下一个。
4. **不重写**：迁移方法体，不改业务语义；发现语义问题记录到清单，单独修复，不夹带在重构里。
5. **不改外部契约**：REST URL、DDE 节点 type、DTO 字段在 Phase 3 保持不变；契约变更统一留到确认后。

## 3. Phase 3：拆分 Service（细化，下一步重点）

目标：让业务能力与事务边界一致；`FlowEngineImpl`/`FlowInstManagerImpl`/`FlowTaskManagerImpl` 从"万能类"瘦身为 Facade。

### 3.0 前置：补最小测试保护网（必须先做）

为计划 §10 的 7 条核心不变式建立测试，作为后续拆分的回归基准：

1. 一个执行上下文只能访问同一 `topUnit`；
2. 节点→流程→应用→租户归属一致；
3. 完成/终止流程不能再次提交普通节点；
4. 同一节点有效提交只成功一次；
5. 委托须启用、有效期内、同租户才生效；
6. 删除/迁移/发布要么完整成功要么完整回滚；
7. 查询与统计在相同过滤下总量一致。

测试形态待决策（见 §8 决策点 1），建议至少覆盖：发布字段完整复制、任务迁移计数/回滚、委托生效、删除依赖清理、提交并发。

### 3.1 拆无状态查询/统计/视图（最低风险，推荐起步）

从 `FlowInstManagerImpl` 抽出（Phase 2 已类型化，迁移成本低）：

- `FlowQueryService`：`listFlowInstance`/`listFlowNodeInstances`（及 detailed/nodeList 等只读列表）
- `FlowStatsService`：`statFlowInstances`/`statFlowNodeInstances`
- `FlowViewProjectionService`：`viewFlowInstance`、流程图投影

`FlowInstManager` 对应方法保留为 Facade，委派到新 Service。DAO 依赖随之迁移。

### 3.2 拆上下文服务（变量/团队/机构/计时）

- `FlowVariableService`、`FlowTeamService`、`FlowOrganizeService`、`FlowTimerService`

注意：`FlowEngineController` 的 13 处 JSONObject 写命令（变量/团队/机构/节点运维）属此层，在拆对应 Service 时一并类型化（Phase 2 任务 6 的剩余部分）。

### 3.3 拆任务服务

从 `FlowTaskManagerImpl` 拆 `FlowTaskQueryService`/`FlowTaskDelegationService`/`FlowTaskTransferService`。委托（5.3 已修）和迁移（5.4 已修+事务）能力随之归位。

### 3.4 抽引擎纯策略（高风险，需充分测试）

从 `FlowEngineImpl` 抽 `FlowRoutingService`（条件计算/下一节点/并行汇聚）、`FlowAssigneeResolver`（静态/动态/委托/机构角色解析）、`FlowNodeFactory`（普通/游离/加签/子流程节点）。这些是核心，必须有 3.0 的不变式测试兜底。

### 3.5 迁移 Execution 命令

`FlowEngineImpl` 剩余的创建/提交/回退/撤回归 `FlowExecutionService`，`FlowEngine` 接口作 Facade。

### 3.6 FlowScriptRunTime 函数注册表

改用 `WorkflowScriptFunction` 注册表 + 受限 Context；完成 5.15 剩余（参数 null/对象不存在错误语义）。计划归 Phase 3，可与 3.4 并行或之后。

**Phase 3 验收**：三个 Impl 不再包含被拆能力；新 Service 的 DAO 依赖与职责匹配；Facade 行为与旧实现一致（回归测试通过）。

## 4. Phase 4：DAO、定时任务、数据完整性、性能

依赖 Phase 3 拆分到位。范围：

1. 抽 `UserTaskListDao` 共享字段投影/join/过滤模型（消除 481 行重复 SQL）；
2. 多数据库（MySQL/PG/Oracle/达梦/SQLServer/H2）统计时间表达式集成测试；
3. 删除策略抽 `FlowInstanceCleanupService`（Phase 1 已验证）；
4. 定时任务：抢占状态、幂等键、单项事务、重试/死信、outbox（计划 5.10 完整解法）；
5. 索引评审（`TOP_UNIT+CREATE_TIME` 等 4 组）；
6. 并发写路径乐观锁/唯一约束重试（含 5.6 集群并发发布，随集群部署）；
7. 高频列表/统计 explain + 基准，禁止"全量查询后 Java 过滤"。

**验收**：跨库语义一致；定时任务可重试不重复副作用；查询达性能基线。

## 5. Phase 5：调用审计和删除冗余

每个候选必须走：Java 全仓搜索 → 前端/DDE fixture/脚本搜索 → 外部使用确认 → 调用方迁移 → 删除后测试。顺序：先删内部重复实现 → 再删 Service Facade 方法（Phase 3 留下的）→ 最后考虑 REST/DDE 公共入口。

候选清单见计划 §8（四组 `list*ForMap`、Query/Stats Facade、委托查询三入口、`moveUserTaskTo` 重载、`countFlowInstances` vs `statFlowInstances` 等）。

## 6. Phase 6：命名、文档、可观测性收尾

- `ViewFlowController` → `FlowViewController`（按收益决定，需同步 bean/路由/反射/前端）；
- 状态码/计时器/委托/脚本函数文档；
- 统一 `traceId`/`flowInstId`/`nodeInstId`/`topUnit` 结构化日志；
- 清理过时注释/旧表名/已完成 TODO；
- 租户与验证要求纳入代码评审检查表。

## 7. 风险与回滚

- **风险集中点**：Phase 3.4（引擎策略）和 3.5（Execution）触及流程运行核心，出错影响所有流程。
- **回滚策略**：每个子阶段独立提交；Facade 模式使单阶段可回退（恢复 Manager 直接实现）。3.4/3.5 前必须 3.0 测试就绪。
- **不动语义**：重构期发现的业务 bug 记录到清单，单独修复，不混入重构提交。

## 8. 待确认决策点

1. **测试策略（最关键）**：3.0 保护网做到什么程度？
   - (a) 最小：只补 7 条不变式中的 3-4 条核心（发布/迁移/委托/删除），用 Mockito Service 层测试；
   - (b) 推荐：补全部 7 条不变式 + 关键路径 Service 测试（Mockito）；
   - (c) 最稳：再加 DAO 集成测试（H2/Testcontainers），但需搭测试数据库环境，工作量最大。
2. **Phase 3 起步范围**：先做 3.0（测试）+ 3.1（无状态查询，最低风险），还是一个更大的子阶段？
3. **Facade 保留策略**：Phase 3 全程保留 Facade（Controller/DDE 不变），Phase 5 统一删？确认。
4. **节奏**：每个子阶段（3.1/3.2/...）独立提交 + 你确认后再下一个？确认。
5. **Phase 4-6 细化时机**：现在只给框架（本文），等 Phase 3 推进到尾声再细化 Phase 4？还是现在就要 Phase 4 详细方案？

我建议：决策 1 选 (b)、决策 2 从 3.0+3.1 起步、决策 3 全程 Facade、决策 4 每子阶段确认、决策 5 暂留框架。
