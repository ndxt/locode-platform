# dde 遗留工作

更新日期：2026-10-21。来源基线 b9177d40d。只表示列出的范围；已完成/退役/门禁未触发项不复活为开放任务。

## DDE-01 · 生产JobRun部署

- 类型/状态：待验收。
- 目标/当前事实：代码与专库组合完成，生产DDL/API+agent部署证据未闭合。
- 未完成原因/重开条件：DBA确认p8迁移及部署单元；JobController/JobRunPoller。
- 下一步/代码入口：DBA确认p8迁移及部署单元；JobController/JobRunPoller。
- 验收标准：submit→消费→终态→下游、租户/dedupe/cancel/rerun/runId和100K索引全部有回执。
- 来源/恢复：Git b9177d40d的document/dde/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/dde/process/DataMiddlePlatform/阶段2-验收报告.md`。

## DDE-02 · 真实渠道与第二项目

- 类型/状态：等待外部条件。
- 目标/当前事实：模拟/同库fixture不能替代ES/notice和独立业务项目。
- 未完成原因/重开条件：提供ES/真实通知/第二项目，按同版本跑治理模板。
- 下一步/代码入口：提供ES/真实通知/第二项目，按同版本跑治理模板。
- 验收标准：runId日志和notice失败契约独立验收；第二项目同类失败才触发新算子C2门禁。
- 来源/恢复：Git b9177d40d的document/dde/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/dde/process/DataMiddlePlatform/阶段4后下一步行动计划.md`。

## DDE-03 · RETRY重启消费

- 类型/状态：待验收。
- 目标/当前事实：RETRY持久化和progress复制已有，重启到期消费E2E证据未闭合。
- 未完成原因/重开条件：扩展Stage2CrossProcessE2EIntegrationTest双执行器+专库模式。
- 下一步/代码入口：扩展Stage2CrossProcessE2EIntegrationTest双执行器+专库模式。
- 验收标准：失败→RETRY PENDING→重建agent→到期RUNNING→终态，不重复活动且progress保留。
- 来源/恢复：Git b9177d40d的document/dde/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/dde/process/DataMiddlePlatform/M0.8-M0.9-续作交接.md`。

## DDE-04 · PG/Oracle与API图读取

- 类型/状态：等待外部条件。
- 目标/当前事实：递归模板主要MySQL，API图安全读取需保护设计。
- 未完成原因/重开条件：可用方言专库/受保护API图方案后补环深度行数空起点。
- 下一步/代码入口：可用方言专库/受保护API图方案后补环深度行数空起点。
- 验收标准：每方言独立证据，图权限/租户/节点上限均安全。
- 来源/恢复：Git b9177d40d的document/dde/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/dde/process/DataMiddlePlatform/阶段3-4联合实施方案与计划.md`。

## DDE-05 · 字段权限与TOCTOU

- 类型/状态：暂缓研究。
- 目标/当前事实：行权限两阶段/机构表达式/预设/保存编译已完成；列权限未落地，写旧行至更新窄窗口为已接受边界。
- 未完成原因/重开条件：真实需求触发后评审列读写及旧行同事务锁；DataPowerFilter/WriteSqlOperation。
- 下一步/代码入口：真实需求触发后评审列读写及旧行同事务锁；DataPowerFilter/WriteSqlOperation。
- 验收标准：读投影/写白名单/角色并集不扩大权限，并发写不能逃逸旧行条件。
- 来源/恢复：Git b9177d40d的document/dde/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/dde/process/data-scope-power/10-phase2-org-expression-plan.md`。

## DDE-06 · 跨进程rerun与DAG规模（条件候选）

- 类型/状态：暂缓研究。
- 当前事实：同JVM rerun锁已存在；跨API/agent的活动检查至创建窄窗口仍依业务幂等，DAG触发全扫且配置负责无环，跨租户依赖WARN跳过。
- 原因/重开：真实多控制进程或规模瓶颈出现后再立项，不默认扩成多agent架构。
- 下一步/代码入口：JobOrchestrationServiceImpl.createRerunIfNoActive与agent.triggerDownstream，评估活动唯一约束/受保护无环配置验证。
- 验收：双进程并发rerun不产生重复活动实例；大DAG不漏触发，租户循环边界有明确拒绝/告警合同。
- 来源：b9177d40d的作业编排分析；当前jobs.md第7节。未知作业结果先回读，不能盲重跑。

## DDE-07 · assignment 的 property 模式

- 当前事实：2026-10-21 核对 `AssignmentOperation`，property 分支调用的 `setProperty` 实际删除属性，未使用已求值的 data，与“属性赋值”的描述不符。
- 当前处理：Skills 和阅读示例改用 assign 加已有目标的字段路径；本轮未改该运行分支，也未执行真实业务请求。
- 后续范围：如需继续支持此模式，只修正既有属性赋值语义并补相应算子测试，不增加状态或恢复机制。
