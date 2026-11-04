# workflow 遗留工作

更新日期：2026-11-04。来源基线 b9177d40d；新增问题标注发现日期。只表示列出的范围；已完成/退役/门禁未触发项不复活为开放任务。

## WF-01 · 子流程与流程阶段超时

- 类型/状态：待验收。
- 目标/当前事实：子流程模型/父子回调已有，无系统E2E；节点重试不覆盖其它计时对象。
- 未完成原因/重开条件：扩展FlowExecution/TimedTask隔离H2测试。
- 下一步/代码入口：扩展FlowExecution/TimedTask隔离H2测试。
- 验收标准：子创建执行→父回调→变量回传，流程/阶段失败至死信可恢复。
- 来源/恢复：Git b9177d40d的document/workflow/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/Description/workflow-engine-overview.md §§5.3,7.1`。

## WF-02 · ES TTL与物理清理

- 类型/状态：暂缓研究。
- 目标/当前事实：数据库TTL/实例归档完成，ES TTL及物理清理关闭范围未执行。
- 未完成原因/重开条件：业务确认保留期后评ES ILM或deleteByTime定时化。
- 下一步/代码入口：业务确认保留期后评ES ILM或deleteByTime定时化。
- 验收标准：查档一致、活跃或未终态父子不删除，过程可审计。
- 来源/恢复：Git b9177d40d的document/workflow/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/process/workflow-reliability-plan.md R-D3`。

## WF-03 · 页面变量及完成联动

- 类型/状态：待交付。
- 目标/当前事实：PageBinding和任务跳转落地，var求值/onComplete未完成。
- 未完成原因/重开条件：明确流程变量读取授权和完成回调；PageBindingSupport/页面运行态。
- 下一步/代码入口：明确流程变量读取授权和完成回调；PageBindingSupport/页面运行态。
- 验收标准：真实任务变量正确、完成刷新语义明确、跨租户拒绝。
- 来源/恢复：Git b9177d40d的document/workflow/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/Description/workflow-engine-form-enhance.md Phase3`。

## WF-04 · 待办/监控体验

- 类型/状态：暂缓研究。
- 目标/当前事实：后端与业务三表可自建，平台内置统一待办及看板未交付。
- 未完成原因/重开条件：产品明确需求后复用page/taskList业务投影。
- 下一步/代码入口：产品明确需求后复用page/taskList业务投影。
- 验收标准：待办已办我发起委托和权限分页独立验证。
- 来源/恢复：Git b9177d40d的document/workflow/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/process/workflow-performance-plan.md P2`。

## WF-05 · 通知模板与通用任务扩展

- 类型/状态：暂缓研究。
- 目标/当前事实：结果通知/urge已有，flowNotify/模板/通用转办和后置加签未交付。
- 未完成原因/重开条件：确定区别于审批F链的场景，FlowDispatch/通知SPI。
- 下一步/代码入口：确定区别于审批F链的场景，FlowDispatch/通知SPI。
- 验收标准：真实模板与渠道、回退转办不重复副作用、角色隔离。
- 来源/恢复：Git b9177d40d的document/workflow/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/Description/workflow-engine-overview.md §7.2`。

## WF-06 · DSL/投影/分片

- 类型/状态：暂缓研究。
- 目标/当前事实：受控switch/warn/事件认领已有，注册表/UserTask收敛/分片未实施。
- 未完成原因/重开条件：运行负载或函数扩展需求触发，先量explain/P95/扫描成本。
- 下一步/代码入口：运行负载或函数扩展需求触发，先量explain/P95/扫描成本。
- 验收标准：错误语义明确、重负载不过扫且无重复消费。
- 来源/恢复：Git b9177d40d的document/workflow/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/process/engine-refactor/workflow-cross-validation-and-improvement-plan.md R4/R5`。

## WF-07 · 流程模块字段错误提示

- 类型/状态：既有缺口，2026-11-04 整包测试发现，未纳入交互节点参数设置改动。
- 当前事实：共享验证要求 moduleId，但 FlowConfigPanel 的模块选择框没有传入对应 error；FlowValidationFields 的工作流属性错误显示用例因此失败，三处在本次修改前 HEAD 中已一致存在。
- 下一步/代码入口：沿用现有共享诊断为模块选择框接线，不增加独立校验或保存门禁；`FlowConfigPanel.tsx`、`FlowValidationFields.test.tsx`、`schema/validation/workflow.ts`。
- 验收标准：模块缺失时错误显示在模块字段下，普通保存行为保持，原测试通过。
