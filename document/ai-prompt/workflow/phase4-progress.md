# Phase 4 进展日志（DAO、定时任务、数据完整性、性能）

> 路线图见 [`phase3-6-refactoring-roadmap.md`](./phase3-6-refactoring-roadmap.md) §4。依赖 Phase 3 拆分到位（已完成）。
>
> 统一约定：Facade 模式 + 每步 install core + 跑 background-apis 集成测试（6/6）验证后 commit。

## Phase 4 项评估

| # | 项 | 能否纯代码推进 | 工作量 | 风险 | 状态 |
| --- | --- | --- | --- | --- | --- |
| 1 | UserTaskListDao 重构（481 行重复 SQL） | ✅ | 大 | 中高（SQL 语义 + 4 方言 + 无专门测试） | 待做 |
| 2 | 多库统计时间表达式集成测试 | ❌ 需多 DB | 大 | 环境依赖 | 待后续（需环境） |
| 3 | FlowInstanceCleanupService（删除策略抽取） | ✅ | 极小 | 极低 | ✅ 完成 |
| 4 | 定时任务可靠性（5.10：抢占/幂等/outbox/重试） | △ | 大 | 高（并发 + 事务） | 待设计文档 |
| 5 | 索引评审（4 组） | ❌ 需 DB | 中 | 需查询分析 | 待后续（需环境） |
| 6 | 并发写乐观锁/重试（含集群发布） | △ | 大 | 高（集群） | 待后续（需集群） |
| 7 | 高频列表/统计 explain + 基准 | ❌ 需数据/DB | 大 | 环境依赖 | 待后续（需环境） |

本次会话推进顺序：3（热身）→ 1（DAO 重构）。4 先出设计文档。2/5/6/7 需实际 DB/集群环境，列清单待后续。

## 项3 FlowInstanceCleanupService ✅

cleanupFlowInstance（11 行级联删除：按 flowInstId 清 7 张依赖表 + 主表）抽到 FlowInstanceCleanupService。

- **新建**：`FlowInstanceCleanupService` + `FlowInstanceCleanupServiceImpl`（注入 8 个 DAO：flowEvent/Warning/Variable/Organize/WorkTeam/Stage/nodeInstance/flowInstance）
- **FlowInstManagerImpl**：注入 flowInstanceCleanupService，cleanupFlowInstance 改 Facade 委派（2 处调用：deleteFlowInstance 内 + 另一处），删 private 实现 + 清理迁移后 unused 的 flowEventDao/flowWarningDao field
- **验证**：core install OK + 集成测试 6/6 通过
