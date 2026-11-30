# workflow 遗留工作

更新日期：2026-11-12。来源基线 b9177d40d；新增问题标注发现日期。只表示列出的范围；已完成/退役/门禁未触发项不复活为开放任务。

各项保留原 Git 基线和记录位置供追溯。实际复验须使用条目所指的版本、环境与工件；遇到未知写入结果先回读原回执。

## WF-01 · 子流程与流程阶段超时

- 类型/状态：待验收。
- 目标/当前事实：子流程模型/父子回调已有，无系统E2E；节点重试不覆盖其它计时对象。
- 下一步/代码入口：扩展FlowExecution/TimedTask隔离H2测试。
- 验收标准：子创建执行→父回调→变量回传，流程/阶段失败至死信可恢复。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/Description/workflow-engine-overview.md §§5.3,7.1`。

## WF-02 · ES TTL与物理清理

- 类型/状态：暂缓研究。
- 目标/当前事实：数据库TTL/实例归档完成，ES TTL及物理清理关闭范围未执行。
- 下一步/代码入口：业务确认保留期后评ES ILM或deleteByTime定时化。
- 验收标准：查档一致、活跃或未终态父子不删除，过程可审计。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/process/workflow-reliability-plan.md R-D3`。

## WF-03 · 页面变量及完成联动

- 类型/状态：待交付。
- 目标/当前事实：PageBinding和任务跳转落地，var求值/onComplete未完成。
- 下一步/代码入口：明确流程变量读取授权和完成回调；PageBindingSupport/页面运行态。
- 验收标准：真实任务变量正确、完成刷新语义明确、跨租户拒绝。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/Description/workflow-engine-form-enhance.md Phase3`。

## WF-04 · 待办/监控体验

- 类型/状态：暂缓研究。
- 目标/当前事实：后端与业务三表可自建，平台内置统一待办及看板未交付。
- 下一步/代码入口：产品明确需求后复用page/taskList业务投影。
- 验收标准：待办已办我发起委托和权限分页独立验证。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/process/workflow-performance-plan.md P2`。

## WF-05 · 通知模板与通用任务扩展

- 类型/状态：暂缓研究。
- 目标/当前事实：已有结果通知、催办、前加签和审批自由链（F）后加签。F 模式下同意时可指定 `nextApprover` 转交下一审批人，拒绝时忽略该参数。[审批规则](Description/approval.md) · [审批判定测试](../../locode-platform-core/src/test/java/net/locode/platform/workflow/service/impl/FlowApproveServiceImplTest.java)
- 重开条件与入口：待有具体通知渠道或通用转办需求时，再评估 `flowNotify`、通知模板及独立于 F 审批链的转办操作。入口为 FlowDispatch 和通知 SPI。
- 验收标准：真实模板与渠道、回退转办不重复副作用、角色隔离。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/Description/workflow-engine-overview.md §7.2`。

## WF-06 · DSL/投影/分片

- 类型/状态：暂缓研究。
- 目标/当前事实：受控switch/warn/事件认领已有，注册表/UserTask收敛/分片未实施。
- 下一步/代码入口：运行负载或函数扩展需求触发，先量explain/P95/扫描成本。
- 验收标准：错误语义明确、重负载不过扫且无重复消费。
- 精确来源：基线 `b9177d40d` 的 `document/workflow/process/engine-refactor/workflow-cross-validation-and-improvement-plan.md R4/R5`。

## WF-07 · 流程模块字段错误提示

- 已完成（2026-11-12）。2026-11-04 的整包测试发现 `moduleId` 诊断已产生，流程属性面板漏显了错误。字段回归、TestOnt01 中的普通保存与重开，以及后台草稿回读均已通过。[验收记录](Description/testing.md#wf-07-流程模块字段提示2026-11-12)
- 空值时选择框显示“请选择所属业务模块”，下方显示共享校验返回的原因。选择业务模块会更新草稿的 `attrs.moduleId`，由同一校验链刷新字段提示。[流程属性面板](../../locode-www/packages/editor-plugins/workflow/src/flow/FlowConfigPanel.tsx) · [字段回归](../../locode-www/packages/editor-plugins/workflow/src/flow/FlowValidationFields.test.tsx)
