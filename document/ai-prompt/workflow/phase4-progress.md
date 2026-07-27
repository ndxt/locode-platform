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

## 项1 UserTaskListDao 重构 —— 方案就绪（待执行）

### 重复模式（4 个非方言方法 listUserStaticTask / listUserGrantorTask / listUserDynamicTask / listUnitTask）

- **select 列投影**（~30 列）几乎逐字相同，仅 `USER_CODE` 来源（`b.USER_CODE` vs `g.GRANTEE`）、`AUTH_DESC`（'引擎分配' vs '权限委托'）、`GRANTOR` 来源有差异。
- **from join**：都是 `f_flow_node_instance b join f_flow_instance a join f_flow_node_info c`，仅 Grantor 多一个 `f_role_relegate g`。
- **where 可选条件块**（~20 个 `[ :xxx| and ...]`）几乎逐字重复（flowInstId/flowOptTag/stageArr/topUnit/unitCode/beginTime/.../notNodeCode_in）。

### 重构策略

- 抽 3 个常量：select 投影 / from join / where 过滤块；4 方法只拼差异（USER_CODE/AUTH_DESC/GRANTOR/额外 join/特定 where）。
- 方言方法 `listUserCompletedTask` 保留原样（已是常量拼接 + 4 方言 + 视图 fallback，独立）。
- 目标：**SQL 字节级一致（语义零变化）**，风险仅在拼接错（少逗号/列名），靠测试兜底。

### 测试保护网（必须先补）

- **schema.sql 补 `V_FLOW_INST_STATE` 视图**（H2 支持 group_concat，弥补方言能力）：
  ```sql
  create view V_FLOW_INST_STATE as select aa.FLOW_INST_ID, group_concat(DISTINCT bb.Node_Name) as node_name
      from f_flow_node_instance cc join f_flow_instance aa on (aa.FLOW_INST_ID = cc.FLOW_INST_ID)
      join f_flow_node_info bb on (cc.NODE_ID = bb.NODE_ID)
      group by aa.FLOW_INST_ID;
  ```
  → `listUserCompletedTask` 在 H2 下走 default 分支（`V_FLOW_INST_STATE` 视图），方言方法也可 H2 测试。
- 补 `UserTaskListDaoIntegrationTest`（H2，构造流程+节点+任务数据，覆盖 5 个 list 方法的查询结果）。

### 执行步骤（下会话）

1. schema.sql 加 `V_FLOW_INST_STATE` 视图。
2. 写 `UserTaskListDaoIntegrationTest`（5 方法查询断言）。
3. 抽 3 常量重构 4 非方言方法（SQL 字节级保持一致）。
4. H2 测试 + core install + 集成测试 6/6 + commit。
