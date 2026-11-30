# 工作流业务接入示例

待办同步专题更新/代码核验：2026-10-24；其他内容保留 2026-10-14 的核验范围。唯一执行资源：[core workflow/business-integration](../../../locode-platform-core/src/test/resources/workflow/business-integration/)。

业务库三表 biz_flow_task/biz_flow_info/biz_flow_opt_log 用 nodeInstId/flowInstId 对账：

- `todo-sync-demo.json` 是全量对账：`viewFlow(nodeList)` 完整取得目标实例节点后 merge upsert，再按 `SYNC_BATCH` 将本地缺席活动待办置 F；来源失败不写入、不做缺席关闭，保留业务扩展字段。
- `todo-increment-sync-demo.json` 是增量更新：`viewFlow(lastUpdateNode,timeSpan)` 仅 upsert 返回行的明确状态，绝不因行在时间窗口中缺席而关闭。空增量不改旧活动行；窗口外遗漏由独立全量对账补偿。
- `flow-info-sync-demo.json` 保存业务摘要，`flow-opt-log-demo.json` 追加流水，`submit-approve-demo.json` 传结果/意见/nextApprover。

不能把更大的 timeSpan 当作完整快照证明。上述是后端 `type/callParams` 执行资源，不可原样作为编辑器 `kind/config` 的 `.api.json`。完整接入边界见 [待办同步合同](../Description/business-integration.md#6-业务待办同步的完整性合同)。

业务DDE写入后流程提交再对账，跨库不承诺原子性；失败核实业务/节点真实状态。权限覆盖业务API/办理任务，按钮显隐不当授权。TodoSyncFlowDemoTest/FlowBizInfoSyncDemoTest/FlowOptLogDemoTest与OntologyStage5IntegrationTest共享上述资源。

[字段说明样本](workflow-specification.json)和[请假流程样例](workflow-example.json)用于识别工作流正文中的节点、连线与属性。样本中夹有中文注释值和当时的设想，采用到真实应用前请按[定义合同](../Description/contracts.md)核对字段，按[审批合同](../Description/approval.md)核对策略。
