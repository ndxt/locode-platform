# 工作流引擎可靠性专项方案（§5.4 ①②③④）

> 编写日期：2026-08-20。针对 `workflow-engine-overview.md` §5.4 复评出的四项最薄弱环节
> （①运行数据生命周期 ②并发提交正确性 ③超时回调重试/死信 ④提交链路 correlationId 贯穿）
> 的详细设计与执行计划。全部基于当前代码逐项评估（关键结论附证据），**待确认后分步执行**。
> 四项相互独立，可分别立项；预估总量 8-12 人日。

---

## 0. 现状评估结论速览（含一项对 §5.4 的修正）

| 项 | 评估结论 | 与 §5.4 原判断的差异 |
| --- | --- | --- |
| ① 数据生命周期 | 无任何归档/清理机制；已办列表/统计/实例详情强依赖历史数据；**四张大表无二级索引**；操作日志在 ES（异步尽力而为，已有手动 deleteByTime） | 判断成立，且比预想更严重（无索引导致级联清理在大表上全表扫） |
| ② 并发提交 | **主提交路径已有乐观防护**：`updateNodeInstWithStateCheck`（`WHERE NODE_STATE IN ('N','W','T')`，0 行抛 IncorrectNodeState，NodeInstanceDao.java:379-399）。真实缺口收窄为：两条旁路无条件更新 + 实例级 lost update + closeNode 的 W 态双触发 | **修正**：原"无乐观锁"判断过于悲观；工作量从"建机制"降为"补旁路" |
| ③ 超时重试 | 三处超时处理 `setTimerStatus("E")` 在 catch 之外无条件执行（FlowTimedTaskImpl:232/261/299），`saveFlowWarning` 在 try 内——失败既无重试也无任何记录，任务静默丢失 | 判断成立；**方案已修订为零 DDL**（原 'R' 状态+三表 RETRY_COUNT 列设计废弃——计时字段是 SLA 语义，重试计数混入属语义污染；改为失败保持 T 原状由 listExpire* 天然重扫 + warning 表追加记录计数，见 §3） |
| ④ correlationId | 生成端已齐（`WorkflowExecutionContext.build()` 自动生成；DDE 路径用 logId）；**OperationLog 已有 correlationId 字段且 ES 查询白名单就绪**——消费端只是没传参；缺口：定时任务未复用批次 ID、Inside 链路不透传 | 判断成立但工作量小于预期：**零 schema 改动**，纯传参改造 |

---

## 1. 方案一：运行数据生命周期（归档与清理）

### 1.1 目标与原则

- 终态实例（C/F，含其 8 张从属表数据）在保留期满后归档，控制 f_flow_instance / f_flow_node_instance 体量；
- 事件表终态行（S/F/E，无任何读方）独立短 TTL 清理（收益最直接、风险最低，先行）；
- ES 操作日志按保留期联动清理（复用既有 `ElkOptLogManagerImpl.deleteByTime`）；
- **归档方式采用"标记 + 查询分离"而非搬表**：不建归档库（第二数据源/双写/回查复杂度均不匹配当前团队规模），终态实例保留原表，加 `ARCHIVED` 标记位，归档后从常规查询中排除、需要时显式查档。

### 1.2 设计

**(a) 事件表 TTL 清理（第一批，独立可先行）**
- `f_flow_event_info` 终态行（OPT_STATE in S/F/E）且 OPT_TIME 早于保留期（默认 90 天）→ 直接物理删除；P 状态行避开 10 分钟认领窗口（只删 `OPT_TIME < now-1h` 的 P）。
- 新增 DAO：`FlowEventDao.deleteTerminalEventsBefore(Date)`（条件 DELETE，分批 limit）。

**(b) 实例归档（第二批，主体）**
- DDL：`f_flow_instance` 加列 `ARCHIVED varchar(1) default '0'`（或 char(1) 'T'/'F' 风格对齐 `f_flow_define.IS_DELETED` 先例）+ 索引 `(ARCHIVED, INST_STATE)`。
- 归档条件：`INST_STATE in ('C','F')` **且** `LAST_UPDATE_TIME < now - 保留期（默认 180 天）` **且** 非未归档子流程之父（`IS_SUB_INST='Y'` 的须父实例已归档或同批）**且** 不存在未终态子流程（`PRE_INST_ID` 反查）。
- 归档动作 = 置 `ARCHIVED='1'`（单条 UPDATE，不搬数据、不删从表——从表数据留在原表随主表标记一起被查询过滤）。
- **查询口径适配**（关键改动面，全部加 `ARCHIVED='0'` 或等价过滤）：
  1. `FLOW_INSTANCE_FILTER_SQL` / `NODE_INSTANCE_FILTER_SQL` 加 `[ :excludeArchived| ...]` 强制段——listFlowInstance/listFlowNodeInstances 默认排除归档；WorkflowQueryCondition 加 `includeArchived` 显式开关（管理端查档用）。
  2. 已办列表 `listUserCompleteTasks`（UserTaskListDao:61-81）：**默认排除归档**（已办默认查近期），`includeArchived` 开关透传——已办查档是低频诉求，接受口径变化。
  3. 统计 `statFlowInstances/statNodeInstances`：默认统计未归档（活跃时段口径），`includeArchived` 开关可含全量——文档明示口径。
  4. `queryNodeInstancesByType` C/A 分支、viewFlowNodes/viewFlowNodeState、listFlowInstDetailed：随主过滤联动。
  5. FlowLogQueryService（ES 按实例查）：实例被归档后详情页仍可查轨迹（ES 不联动删），仅在实例彻底删除时联动。
- **物理清理（可选第三批，谨慎）**：归档超过第二保留期（如 2 年）的实例经 `cleanupFlowInstance` 级联物理删除——复用 8 表依赖顺序，**必须先按附录 A 补齐 3 张表的 FLOW_INST_ID 索引**（f_flow_node_instance/f_flow_event_info/f_flow_runtime_warning 为单列主键、无二级索引；其余 4 张从表复合主键已以 FLOW_INST_ID 开头天然命中，f_flow_instance 主键即 FLOW_INST_ID），且按表分批（每批 100 实例）避免长事务。默认关闭（配置开关），首期只做标记归档。

**(c) ES 操作日志联动**
- 归档实例不删日志（保留轨迹）；物理删除实例时按 optTag=flowInstId 调 `ElkOptLogManagerImpl.deleteByTime` 类似接口（需补按 tag 删除或接受时间窗删除）。
- 日志独立 TTL（默认 365 天）走既有 REST 的定时化：Job 内调 `OperationLogWriter.deleteByTime`（接口已定义）。

**(d) 定时任务载体**
- 新建独立 Job（**不进 doFlowTimerJob**——其调度窗口为工作时间 8-19 点且多实例单点启用）：参照 `PlatformTimedTasks` 先例，`platform.timed-tasks.flow-archive-cron`（默认夜间 `0 30 2 * * *`）+ `flow-archive-retention-days`（180）/`flow-event-ttl-days`（90）配置；批处理带 correlationId 与限批（每轮 ≤500 实例 / ≤5000 事件行）。

### 1.3 改动清单

| 层 | 内容 |
| --- | --- |
| DDL | 附录 A：f_flow_instance 加 ARCHIVED 列 + 索引（D2）；3 表补 FLOW_INST_ID 索引（D1） |
| DAO | FlowEventDao.deleteTerminalEventsBefore；FlowInstanceDao.markArchived / listArchivableInstances（终态+期满+无未终态子流程）；两个 FILTER_SQL 加排除段 |
| Service | 新建 FlowArchiveService（选批→守卫→标记→记录，runTimerStep 式隔离） |
| 定时 | FlowArchiveScheduler（独立 cron + 配置项 + 单实例启用说明） |
| 查询适配 | WorkflowQueryCondition.includeArchived 开关；已办/统计/视图各查询点透传 |
| 前端 | 实例列表/已办增加"含归档"筛选开关（可选，REST 开关先行） |

### 1.4 测试与风险

- 测试：H2 集成（归档选批守卫：子流程父子约束/未期满不选/运行中不选；查询口径：归档后默认不可见+开关可见）；MySQL IT 跑索引与批删。
- 风险：①查询口径变化是**行为变更**（已办/统计默认少历史数据）——需在发布说明明示，用开关兜底；②归档标记列上线需 DDL 发布；③物理清理默认关闭，避免首期风险。

---

## 2. 方案二：并发提交正确性收口

### 2.1 目标

补齐主路径乐观防护（已存在）之外的三处缺口，消除"双流转/双结束"与实例级 lost update。

### 2.2 设计

**(a) 旁路更新改条件化**（FlowExecutionServiceImpl.submitOptInside）
- 临时插入节点路径（:388-390）与游离节点无后续路径（:400）：`nodeInstanceDao.updateObject(nodeInst)` → 复用 `updateNodeInstWithStateCheck`（语义一致：状态已变则 0 行抛 IncorrectNodeState）。
- `closeNodeInstanceInside`（置 F/B）：普通置状态幂等可接受，但 **W 态（等待子流程）分支的 `endInstance` 副作用需防重**——改为条件更新先行：新增 `closeNodeInstIfStateIn(nodeInst, states, targetState)` 返回行数，仅命中行才执行 endInstance 与后续（防两个汇聚并发关闭同一 W 节点触发双 endInstance）。
- `endFlowInstance`（流程置 C）：新增 `FlowInstanceDao.updateInstStateIfIn(flowInstId, expectStates, targetState)`——防并行分支同时判定流程终结导致双写（幂等但日志/结束节点重复生成）。

**(b) 实例级 lost update 缓解**
- 现状：并行分支两节点同时提交，各自基于旧 flowInst 快照，`flowInstanceDao.updateObject(flowInst)` 全字段覆盖。
- 评估：被覆盖字段限 lastUpdateTime/lastUpdator/flowOptName/flowOptTag/instState——前四者为低危（最终一致），instState 由 (a) 的条件化收口；**不加版本列**（DDL 成本与冲突重试复杂度不匹配风险等级），文档明示该取舍。

**(c) deleteFlowInstById 终态守卫**（顺带收口，Agent 评估发现）
- 现状无终态校验可删运行中实例（Lifecycle:243-257）；加 `checkIsInRunning` 拒绝（或强制参数确认），与归档守卫对齐。

### 2.3 改动清单与测试

- 改动：NodeInstanceDao.closeNodeInstIfStateIn / FlowInstanceDao.updateInstStateIfIn（两个条件 UPDATE）；FlowExecutionServiceImpl 三处调用切换；Lifecycle 删除守卫。
- 测试：并发用例（两线程同时 submitOpt 同一节点——一成功一抛 IncorrectNodeState；双汇聚并发关同一 W 节点——endInstance 仅一次）；既有 662 用例回归。

---

## 3. 方案三：超时回调重试与死信（零 DDL 修订版，2026-08-20）

> **修订说明**：原设计（TIMER_STATUS 扩展 'R' + 三表 RETRY_COUNT 列）经复审废弃——
> 计时字段体系（TIMER_STATUS/deadline_time/warning_time）是**人工节点办理时限（SLA）**
> 语义，重试计数属于"超时处理动作的执行追踪"，两者正交，不应混用；且 RETRY_COUNT
> 仅服务"expireOpt='A'/C 偶发失败重试"这一窄场景，三表加列代价与收益不匹配。
> 修订后**零 DDL、零 TIMER_STATUS 值域污染**。

### 3.1 目标

"调 DDE API"类超时动作失败不再静默丢失：自动重试（上限 5 次，常量）→ 超限进死信清单（可查询、可人工重触发）。

### 3.2 设计

- **重试机制 = 不置 E**：三处超时处理失败时**保持 TIMER_STATUS 原状（T/W）**——deadline 已过，
  三个 `listExpire*` 查询（扫 `TIMER_STATUS in ('T','W') and deadline_time < now`）下一轮**天然重扫**，
  零查询改动；成功（或不再命中 expireOpt）时按现行为置 E 止损。
- **重试计数 = f_flow_runtime_warning 追加记录**：每次失败写一条 `warningType='R'`
  （objType N/P/F 沿用；warningMsg 存"第 N 次重试失败：异常摘要"）；重试前按
  实例+节点+warningType='R' 计数即已重试次数；**上限常量 `MAX_EXPIRE_RETRY = 5`**
  （决策点 4：常量定义，间隔=下个调度周期约 10 分钟）。
- **死信**：计数 ≥ 上限时置 E + 写 `warningType='D'` 死信（完整异常信息）；查询走
  `listFlowWarning*`（按 objType+warningType 精确过滤，无破坏）+ `listDeadLetterWarnings`
  管理端入口；**人工重触发** = 管理端把 TIMER_STATUS 置回 'T'（warning 记录不清即保留轨迹，
  重触发后旧 'R' 记录不再计数——以置回时间为界，或重触发时写一条标记记录区分代次，
  实施时取简：重触发清当前死信状态并接受重新计数从历史记录累加，宁可保守少重试）。
- **成功路径**：置 E + 清计数的"清零"不再需要——E 即停止重扫，'R' 记录留作重试轨迹（可审计）。
- 三处字面量 `"E"` 统一改常量。

### 3.3 改动清单与测试

- 改动：FlowTimedTaskImpl 三处超时处理控制流（失败→写 'R' 记录+保持 T；计数≥5→置 E+写 'D'）；
  FlowWarningDao 加按实例+节点+类型计数与死信查询；管理端重触发端点（FlowManagerController 1 个）。
- 测试：失败→保持 T→下轮重扫→成功置 E 全链（mock runOptApi 前两次抛错第三次成功）；
  超限→E+死信记录；失败路径不产生 'W' 重复预警；前端无改动（无新状态值）。

---

## 4. 方案四：提交链路 correlationId 贯穿

### 4.1 目标

一次提交（REST/DDE/定时/调度）从入口到操作日志、递归流转、DDE 回调可经同一 correlationId 关联检索。

### 4.2 设计（零 schema 改动，纯传参）

- **定时任务复用批次 ID**：FlowTimedTaskImpl 三处 `WorkflowExecutionContext.builder()`（:215/:358/:401）补 `.correlationId(currentCorrelationId)`——批次与流转日志同 ID。
- **OperationLog 落 ID**：`FlowOptUtils.createActionLog` 两个重载加 correlation 参数（或 fluent `.correlation()`——OperationLog 已有该方法，:184-187）；调用点：FlowExecutionServiceImpl 创建（:247）/提交（:357）/调度（FlowNodeDispatchServiceImpl:400 等）从 options/context 取——**SubmitOptOptions/FlowOptParamOptions 增加 correlationId 传递字段**（由入口 `submitOpt/createInstance` 从 context 写入 options，Inside 链路无 context 也能取到）。
- **DDE 双向**：
  - 工作流→DDE（自动节点 CallDdeApi、超时 expireCallApi）：`directCallApi` 已建 DataOptContext 处塞 `callStackData.put("__correlation_id", id)`（setStackData 机制现成）；CallApiLog 复用 **runId** 承载（buildLogInfo:321 已写 runId，directCallApi 改为透传工作流 correlationId 作为 runId——不加新字段，查 CallApiLog.runId 即可关联）。
  - DDE→工作流已通（fromDataOptContext 用 logId）。
- **logger 补点**：FlowNodeDispatchServiceImpl 各调度入口、FlowEngineController 两入口 INFO 日志带 correlationId（排障快速过滤）。

### 4.3 改动清单与测试

- 改动：WorkflowExecutionContext（无改）、SubmitOptOptions/FlowOptParamOptions 加字段、createActionLog 加参（约 10 处调用点机械补参）、FlowTimedTaskImpl 三处、CallDdeApiImpl/expireCallApi 塞 stackData、directCallApi runId 透传、前端无改动。
- 测试：单测（options 携带→ActionLog 断言 correlation）；集成（提交一次→ES 日志按 correlationId 查到 createFlow/submitNode/自动节点 API 调用多条）。
- 注意：OperationLogCenter 是异步尽力而为（队列 1000 满丢弃）——贯穿解决"可关联"不解决"不丢"，文档明示。

---

## 5. 分步执行计划

> 顺序依据：先小后大、先行为不变后行为变更、DDL 合批。每步独立提交、独立可回滚。

| 批次 | 内容 | 工作量 | 依赖/风险 |
| --- | --- | --- | --- |
| **R-A** | 方案四全部（correlationId 贯穿：定时复用+ActionLog 落 ID+DDE runId 透传+日志补点） | ~1.5 人日 | 零 DDL、行为不变（仅增日志字段），风险最低 |
| **R-B** | 方案二全部（旁路条件化+W 防重+endFlow 条件化+删除终态守卫+并发测试） | ~2 人日 | 零 DDL；行为变化=非法并发从"双流转"变"第二个抛错"（正确性提升） |
| **R-C** | 方案三全部（**零 DDL 修订版**：失败保持 T 天然重扫 + warning 记录计数/死信 + 重触发端点） | ~2 人日 | 无 DDL；行为变化=失败可重试（原置 E 止损改为限次重试） |
| **R-D1** | 方案一第一批：3 表 FLOW_INST_ID 索引（附录 A·D1）+ 事件表 TTL 清理 Job | ~1.5 人日 | DDL（索引，在线执行）；清理行为保守（终态事件无读方） |
| **R-D2** | 方案一第二批：ARCHIVED 列+归档 Job+查询口径适配（含已办/统计开关） | ~3 人日 | DDL；**行为变更最大**（默认查询排除归档），需发布说明 |
| R-D3（可选） | 物理清理（默认关闭）+ ES 日志 TTL 定时化 | ~1 人日 | 高危，单独评审后启用 |

**建议执行序：R-A → R-B → R-C → R-D1 → R-D2**（R-C/R-D 的 DDL 可合一次发布）。

### 5.2 执行情况（2026-08-20）

| 批次 | 状态 | 提交 | 验证 |
| --- | --- | --- | --- |
| R-A correlationId 贯穿 | ✅ 完成 | `4cc22ee47` | core 663/663；入口写入断言用例 |
| R-B 并发提交收口 | ✅ 完成 | `4f04ee8b1` | core 667/667（+4 用例：主路径 0 行抛错/W 态防重两向/endFlow 防重） |
| **R-C 超时重试/死信** | ✅ 完成（零 DDL 修订版，`c3f463310`） | `c3f463310` | core 669/669（+2 用例）、apis 30/30 |
| R-D1 事件 TTL+索引 | ✅ 完成 | `79769ae16` | apis 28/28（H2：仅删过期终态行） |
| R-D2 实例归档 | ✅ 完成 | `1eef2dc3c` | core 667/667、apis 30/30（H2：选批四守卫+口径双向） |

**完工校验与缺口修复（2026-08-21）**：逐项代码核对发现 11 项遗留（L1-L11），其中 8 项已修复（L1-L6/L8/L10），3 项接受现状（L7 测试深度以 mock 等价用例兜底、L9 前置节点复位 0 行静默可接受、L11 属 R-D3 范围）：

| # | 问题 | 修复 |
| --- | --- | --- |
| L1 高 | 已办查询排除归档未生效（FlowTaskQueryCondition 白名单丢弃 excludeArchived，SQL 条件段死代码） | 白名单加 excludeArchived/includeArchived 两键 + FlowTaskQueryServiceImpl.listUserCompleteTasks 默认注入 excludeArchived（includeArchived=true 透传导通） |
| L2 高 | 归档实例可被 reStartFlow/resetFlowToThisNode 复活且 ARCHIVED 不复位（运行态从默认查询消失） | 两入口加 requireNotArchived 守卫（归档实例拒绝，提示先解除归档） |
| L3 高 | includeArchived 开关从 HTTP/DDE 不可达（fromMap 不解析） | WorkflowQueryCondition.fromMap 解析布尔键，管理端可显式传参查档 |
| L4 中 | deleteFlowInstByIds 批量删除绕过运行中守卫 | 循环内复用单条守卫（运行中抛错） |
| L5 中 | listFlowInstDetailed 与 queryNodeInstancesByType C/N/A 分支默认含归档 | 两处默认注入 excludeArchived（口径与主列表一致） |
| L6 中 | FlowOptParamOptions.copy() 不复制 correlationId——自动提交/子流程回提/多实例派生 options 日志断链 | copy() 补 setCorrelationId |
| L8 低 | 调度入口日志无 correlationId（方案 §4.2 承诺未做） | rollBackNode/reclaimNode/forceCommit 入口补 INFO 日志（调度无 context，记录 nodeInstId+operator） |
| L10 低 | FlowOptParamOptions @Schema 注解错位（workUserCode 失去注解） | 恢复注解位置 |

补 2 个集成用例（已办排除归档链路连通、归档实例重启拒绝）；core 672/672、apis 集成全绿。

**实施要点与偏差记录**：

- R-C（零 DDL 版）：三处失败路径保持 T + 写 'R' 记录（countRetryWarnings 计数、上限 5 常量 MAX_EXPIRE_RETRY），超限置 E+'D' 死信；死信清单 GET /flow/manager/deadLetters、重触发 POST /flow/manager/node/{id}/resetTimer（计时置回 T）；既有"失败置 E"用例语义随 R-C 更新。
- R-A：`CallDdeApi.runAutoOperator` 为透传 correlationId 增加 options 参数（接口签名变更，调用方两处+测试同步）；FlowTimedTaskImpl 三处 builder 复用批次 ID。
- R-B：实测落地为 (a) 两条旁路（临时插入/游离）复用 `updateNodeInstWithStateCheck` + 统一 `requireUpdated` 守卫；(b) `closeNodeInstanceInside` W 态先条件关闭（`closeNodeInstIfStateIn`）命中才触发子流程结束；(c) `endFlowInstance` 条件置 C（`updateInstStateIfIn`，N/P → C）0 行跳过；(d) `deleteFlowInstById` 运行中拒绝删除。既有 W 关闭用例适配条件更新路径。
- R-D1：`deleteTerminalEventsBefore`（终态 S/F/E + OPT_TIME 保留期，limit 分批）；保留期常量 `EVENT_TTL_DAYS=90`；独立夜间调度 `flow-data-cleanup-cron`（0 40 2），幂等多实例可并行；3 表 FLOW_INST_ID 索引三源同步（createTables.sql/schema.sql/线上 DDL 见附录 A.2）。
- R-D2：ARCHIVED 列三源同步；查询口径四处生效（实例列表 getFilterField / 节点与统计条件段 / 已办 SQL），条件统一容错 `ARCHIVED is null`（ORM 插入历史行该列为 null，选批同理放宽）；选批四守卫；**`not exists`+`limit` 组合经 `DatabaseOptUtils` 分页包装会失真（实测返回空），`listArchivableInstanceIds` 改走 `getJdbcTemplate` 直查**——后续同类复杂 SQL 注意此坑；归档调度 `flow-archive-cron`（0 50 2）；物理清理（R-D3）按决策 6 首期无执行入口。

## 5.1 决策点确认记录（2026-08-20）

七项全部确认：1 标记+查询分离；2/7 默认排除归档（开关兜底）；3 保留期 实例180/事件90/ES日志365 天——**常量定义不做配置**；4 **重试上限 5 次**（调整自默认 3），间隔=下个调度周期；5 不引入版本列；6 物理清理首期默认关闭。

## 6. 待确认决策点

1. **归档方式**：标记+查询分离（推荐，本方案）vs 搬归档表（第二数据源复杂度高）？
2. **已办/统计默认口径**：归档后默认不含归档数据（推荐，加 includeArchived 开关兜底）——接受此行为变更？
3. **保留期默认值**：实例 180 天 / 事件 90 天 / ES 日志 365 天——是否合适（可配置）？
4. **重试上限**：默认 3 次是否合适？重试间隔=下个调度周期（约 10 分钟）可接受？
5. **方案二不引入实例版本列**（条件化收口 instState 即可）——接受该取舍？
6. **物理清理（R-D3）**：首期是否默认关闭（推荐），待运行半年后评估再启用？
7. **R-D2 的已办列表归档口径**：默认排除（推荐）还是默认含归档？

---

## 附录 A：DDL 变更清单（全部表变更语句）

> 语法为 MySQL 8（与 `document/createTables.sql` 同风格）。**分三批发布**，每批独立、
> 均为在线 DDL（加列/加索引不锁表，MySQL 8 INSTANT/INPLACE）；发布后需同步更新
> `document/createTables.sql` 建表脚本（新部署环境）与 `locode-background-apis/src/test/
> resources/schema.sql`（H2 集成测试）。各批回滚语句附后。

### A.1 ~~批次 R-C：超时重试计数列~~ —— 已随零 DDL 修订删除（2026-08-20）

方案三改为零 DDL（重试计数落在 f_flow_runtime_warning 追加记录，见 §3.2），本批无表变更。

### A.2 批次 R-D1：从表 FLOW_INST_ID 索引（方案一物理清理与归档前置）

仅 3 张单列主键表缺 FLOW_INST_ID 索引；f_flow_variable/f_flow_organize/f_flow_work_team/
f_flow_stage 的复合主键已以 FLOW_INST_ID 开头（天然命中），f_flow_instance 主键即
FLOW_INST_ID——均**无需**新增：

```sql
-- 事件表（主键 FLOW_EVENT_ID；终态行 TTL 清理与级联删除均按 FLOW_INST_ID）
CREATE INDEX idx_flow_event_inst ON f_flow_event_info (FLOW_INST_ID);

-- 节点实例表（主键 NODE_INST_ID；级联删除按 FLOW_INST_ID）
CREATE INDEX idx_flow_node_inst ON f_flow_node_instance (FLOW_INST_ID);

-- 预警表（主键 WARNING_ID；死信查询与级联删除按 FLOW_INST_ID）
CREATE INDEX idx_flow_warning_inst ON f_flow_runtime_warning (FLOW_INST_ID);
```

回滚：`DROP INDEX idx_flow_event_inst ON f_flow_event_info;`（三表同理）。

### A.3 批次 R-D2：实例归档标记（方案一第二批）

```sql
-- 归档标记：'0'=在档（默认），'1'=已归档（常规查询默认排除，includeArchived 开关可查）
ALTER TABLE f_flow_instance
    ADD COLUMN ARCHIVED varchar(1) NOT NULL DEFAULT '0' COMMENT '归档标记：0=在档，1=已归档（默认查询排除）';

-- 口径过滤索引：常规列表查询 WHERE INST_STATE=? AND ARCHIVED='0'，
-- 归档选批查询 WHERE INST_STATE IN ('C','F') AND ARCHIVED='0' AND LAST_UPDATE_TIME<? 同样命中
CREATE INDEX idx_flow_inst_state_archived ON f_flow_instance (INST_STATE, ARCHIVED);
```

回滚：`DROP INDEX idx_flow_inst_state_archived ON f_flow_instance; ALTER TABLE f_flow_instance DROP COLUMN ARCHIVED;`（须先确认无归档数据或接受标记丢失）。

### A.4 不涉及 DDL 的项（明确排除，避免误判）

- 方案二（并发收口）：条件化 UPDATE 复用现有列，**无 DDL**（决策点 5：不引入版本列）。
- 方案四（correlationId）：OperationLog（ES）字段与查询白名单已就绪，DDE 侧复用
  CallApiLog.runId——**无 DDL**。
- 方案一 ES 日志 TTL：ES 索引生命周期非表变更（如需可另配 ILM，不在本清单）。
- `f_flow_event_info` / `f_flow_runtime_warning` 不加 TTL 列——清理以 OPT_TIME /
  WARNING_TIME 现有时间列判断。

### A.5 发布顺序与同步要求

| 批次 | DDL | 前置 | 同步 |
| --- | --- | --- | --- |
| R-C | ~~A.1 三列~~ 已删除（零 DDL 修订） | 无 | 无表变更 |
| R-D1 | A.2 三索引 | 无（可与 A.1 同一次发布） | 仅 DB（建表脚本可同步补 KEY 定义） |
| R-D2（✅ 已执行 1eef2dc3c） | A.3 一列一索引 | R-D1 索引已就绪 | 建表脚本 + FlowInstance PO 加字段（已完成） |
