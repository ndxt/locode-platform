# Phase 4 进展日志（DAO、定时任务、数据完整性、性能）

> 路线图见 [`phase3-6-refactoring-roadmap.md`](./phase3-6-refactoring-roadmap.md) §4。依赖 Phase 3 拆分到位（已完成）。
>
> 统一约定：Facade 模式 + 每步 install core + 跑 background-apis 集成测试（6/6）验证后 commit。

## Phase 4 项评估

| # | 项 | 能否纯代码推进 | 工作量 | 风险 | 状态 |
| --- | --- | --- | --- | --- | --- |
| 1 | UserTaskListDao 重构（481 行重复 SQL） | ✅ | 大 | 中高（SQL 语义 + 4 方言 + 无专门测试） | ✅ 完成 |
| 2 | 多库统计时间表达式集成测试 | ❌ 需多 DB | 大 | 环境依赖 | 待后续（需环境） |
| 3 | FlowInstanceCleanupService（删除策略抽取） | ✅ | 极小 | 极低 | ✅ 完成 |
| 4 | 定时任务可靠性（5.10：抢占/幂等/outbox/重试） | △ | 大 | 高（并发 + 事务） | 锁机制跳过（属功能）；明显 bug 已修 |
| 5 | 索引评审（4 组） | ❌ 需 DB | 中 | 需查询分析 | 待后续（需环境） |
| 6 | 并发写乐观锁/重试（含集群发布） | △ | 大 | 高（集群） | 待后续（需集群） |
| 7 | 高频列表/统计 explain + 基准 | ❌ 需数据/DB | 大 | 环境依赖 | 待后续（需环境） |

本次会话推进顺序：3（热身）→ 1（DAO 重构）→ 4（仅修明显 bug，锁机制跳过）。2/5/6/7 需实际 DB/集群环境，列清单待后续。

## 重构范围裁定（2026-07-27）

用户明确："这次重构目的是优化代码结构，不新增功能"。据此对 Phase 4 剩余项裁定：
- **项4 锁机制部分（抢占/幂等/outbox/重试/死信）跳过** —— 属改变运行时行为的可靠性工程，归后续功能/可靠性单独推进。
- **项6（乐观锁/重试）同理跳过**。
- **项4 仅修 FlowTimedTaskImpl 的明显代码 bug**（见下节），不改成功路径行为、不加锁。

## 项3 FlowInstanceCleanupService ✅

cleanupFlowInstance（11 行级联删除：按 flowInstId 清 7 张依赖表 + 主表）抽到 FlowInstanceCleanupService。

- **新建**：`FlowInstanceCleanupService` + `FlowInstanceCleanupServiceImpl`（注入 8 个 DAO：flowEvent/Warning/Variable/Organize/WorkTeam/Stage/nodeInstance/flowInstance）
- **FlowInstManagerImpl**：注入 flowInstanceCleanupService，cleanupFlowInstance 改 Facade 委派（2 处调用：deleteFlowInstance 内 + 另一处），删 private 实现 + 清理迁移后 unused 的 flowEventDao/flowWarningDao field
- **验证**：core install OK + 集成测试 6/6 通过

## 项1 UserTaskListDao 重构 ✅ 完成

### 执行结果

- **schema.sql**：末尾加 `V_FLOW_INST_STATE` 视图（H2 group_concat，等价 MySQL 方言常量），使 `listUserCompletedTask` 的 default 分支可在 H2 下走视图 fallback。
- **测试保护网**：新建 `UserTaskListDaoIntegrationTest`（H2，10 个用例），覆盖 5 个 list 方法 + 2 个 union 方法（`listUserStaticAndGrantorTask`/`listUserAllTask`）。先在重构前代码上跑通（绿），重构后再跑保持绿。断言聚焦：投影列→UserTask 字段映射（含 Grantor 3 个差异列 USER_CODE/AUTH_DESC/GRANTOR）+ 关键 where 过滤（userCode/grantor/dynamic unit+role/unitCode splitforin/completed last_updator）+ union 胶水。
- **抽取的共享片段**（`UserTaskListDao`）：
  - `taskSelectColumns(userCodeExpr, authDescExpr, grantorExpr)` —— 37 列投影 helper，3 个差异列参数化。
  - `TASK_FROM_JOIN` —— 4 方法共用的 `b join a join c`。
  - `TASK_INSTANCE_FILTERS` —— static/grantor/dynamic 共用的 7 个前置过滤（flowInstId/flowInstIds_in/flowOptTag/stageArr_in/flowOptName/appIds_in/nodeInstId）。
  - `COMMON_TASK_FILTERS` —— 4 方法共用的 16 个尾部过滤（时间/租户/应用/模块/操作/流程/阶段/节点名/节点代码族）。
  - `TASK_SELECT_ASSIGNED` / `UNIT_CODE_NULL_OR_EQUALS_FILTER` / `GRANTOR_ROLE_RELEGATE_JOIN` —— 投影/机构过滤/委托 join 复用。
- **4 非方言方法**（static/grantor/dynamic/unit）改为「共享片段 + 方法特定差异（prologue + userCode/grantor/creatorCode/unitCode）」拼接；方言方法 `listUserCompletedTask` 保留原样。
- **语义等价性核对**：逐方法比对 `[ :param|` token 集合新旧一致（static 26 / grantor 27 / dynamic 24 / unit 17），投影列与别名一致。AND 条件顺序/空白归一化（语义无关）。
- **验证**：core install OK + background-apis 集成测试 17/17 通过（原 7 + 新 10）。

### 发现的既有行为（非本次重构引入，待单独评估）

`listUserAllTask` 不像 `listUserDynamicTask` 那样内部调 `appendDynamicQueryParams`，动态分支的 `userUnitCode{i}`/`userStation{i}` 参数须由调用方注入，否则动态分支因参数缺失（被当作 NULL）而不匹配。重构未改变此行为（动态 SQL 语义不变，已由 `listUserDynamicTask` 用例佐证）。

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

### 历史执行步骤（已全部完成）

1. ✅ schema.sql 加 `V_FLOW_INST_STATE` 视图。
2. ✅ 写 `UserTaskListDaoIntegrationTest`（实际扩展到 5 list + 2 union，共 10 用例）。
3. ✅ 抽共享片段重构 4 非方言方法（SQL 语义零变化；token 集合逐方法核对一致）。
4. ✅ H2 测试 10/10 + core install + 集成测试 17/17。等用户确认后 commit。

## 项4 定时任务 —— 明显 bug 修复（锁机制跳过）

### 现状（agent 调研 + 代码审查）

- 触发：`background-apis` 的 `@Scheduled(cron)` + `flow-enabled` 开关（**默认 true**），`locode-timed-task-agent` 不涉及。并发防护 = 配置级人工指定单实例，技术层零保证。
- `doFlowTimerJob` 8 个 step 已用 `runTimerStep` 步骤级隔离；`runEventTask`/`doTimerSyncNodeEvent` 已有**单项** try/catch。
- 外部副作用：`notificationCenter.sendMessage`（3 处预警，NotificationCenter 吞异常不抛）、`runOptApi.directCallApi`（3 处超时调 DDE，会抛）、`flowEngine.submitOpt`（自动提交，会抛）。
- 无分布式锁依赖、无 outbox 表、无 spring-retry。

### 修复的明显 bug（不改成功路径、不加锁）

1. **三个 expire 方法单项处理缺 try/catch**（`doNodeExpiredOpt`/`doFlowExpiredOpt`/`doStageExpiredOpt`）：`flowEngine.submitOpt`、`runOptApi.directCallApi` 抛异常会**中断整批** + 失败记录 `timerStatus` 未置位 → 下次重复 list、**重复触发 submitOpt/API**。与同文件 `runEventTask`/`doTimerSyncNodeEvent` 单项隔离模式不一致。
   - 修复：for 体包 try/catch，失败记日志后**仍置 `timerStatus='E'`**（避免重复触发，与 `doTimerSyncNodeEvent` 失败置 EXCEED 一致）。
2. **流程/阶段定义未判空 NPE**（`doFlowAlertWarning`/`doFlowExpiredOpt`/`doStageExpiredOpt`）：取定义后直接 `.getExpireOpt()`，数据异常时 NPE。与 `doNodeAlertWarning`/`doStageAlertWarning`/`doNodeExpiredOpt` 判空不一致。
   - 修复：补 `if (flowInfo == null) continue;` / `if (stageInfo == null) continue;`。

### 测试

- 新建 `FlowTimedTaskImplTest`（core Mockito，2 用例）：① `doNodeExpiredOpt` 两条 SUBMIT 记录 submitOpt 均抛异常 → 整批不中断 + 两条都置 `E`；② `doFlowExpiredOpt` 流程定义为空 → 不 NPE、跳过、不触发 API。
- 验证：core test 2/2 + background-apis 集成 17/17（无回归）。

### 明确不做（本次范围外）

- 多实例抢占（DB 锁/ShedLock/Redis 锁）、outbox 表 + 异步投递、重试退避 + 死信队列、幂等键 CAS 翻转、`FlowTimedTaskImpl` 单条记录事务边界——均属改变运行时行为的可靠性工程，归后续单独推进（见路线图 §4 项4 原始描述）。

## P2/P3/P4 结构清理（再次分析后补充，2026-07-27）

再次细读三文档 + 代码核实后，在"纯结构/纯代码、不改成功路径行为"前提下补做三项小修：

### P2 §5.13 分页参数边界兜底

- 核实：centit `PageDesc` 框架**完全不兜底**（`setPageSize/setPageNo` 直接赋值，0/负/`MAX_VALUE` 照收），`FlowQueryServiceImpl` 入口无校验。
- 修复：`FlowQueryServiceImpl.sanitizePageDesc(PageDesc)` —— `pageNo<1` 且≠-1 → 1；`pageSize<1` 且≠-1 → 20；`pageSize>1000` → 1000；保留 `-1`（`createNotPaging` 不分页标记）和合法值（零变化）。直接修正入参对象以保证 DAO 回写的 `totalRows` 仍落到调用方。
- 测试：`FlowQueryServiceImplTest` 加 6 用例（合法不变/0 兜底/超大封顶/-1 保留/负 pageNo 兜底/null 不抛）。

### P3 FlowTimedTaskImpl FlowWarning 构建去重

- 6 个预警/expire 方法各自 `new FlowWarning() + setX + saveNewObject`（~9 行 × 6 = 54 行重复）。
- 修复：抽 `saveFlowWarning(warningType, objType, flowInstId, nodeInstId, moduleId, stageCode, message, sendUsers)` 私有 helper，6 处替换。**字段精确复刻**（含 `doNodeAlertWarning` 不设 moduleId、`doStageExpiredOpt` flowInstId 取自 stageInst 等差异），保证行为零变化。
- 整体骨架（查列表/取定义/副作用分派）因 node/stage/flow 三级差异大、不动。
- 测试：`FlowTimedTaskImplTest` 加 ArgumentCaptor 用例，验证 END_FLOW 分支 FlowWarning 字段（E/N/fi1/ni1/mod1/stageCode=null/system）。

### P4 @Transactional 冗余注解清理

- 核实：`FlowEngineImpl` 类级 `@Transactional`(38) 已覆盖全部 public 方法；`submitOpt`(291) 又叠加方法级 `@Transactional`，纯冗余（`createInstance` 无此冗余）。`FlowExecutionServiceImpl` 类级注解是 Execution 事务边界、不能删。
- 修复：删 `FlowEngineImpl.submitOpt` 方法级 `@Transactional`，行为零变化（PROPAGATION_REQUIRED 同事务）。
- 验证：submitOpt 事务由集成测试（CreateFlowInstance/SubmitOpt）覆盖。

### P5 取消（非真 bug）

- agent 调研称 `runEventTask` 行354/373 重复查询 flowInst —— 经核为**不同条件分支**（354 在 try 内 hasOptEvent=true 分支、373 在 else hasOptEvent=false 分支），用途不同，非重复查询，不改。

### 验证

core 单测：`FlowTimedTaskImplTest` 3/3 + `FlowQueryServiceImplTest` 9/9；background-apis 集成 17/17（无回归）。
