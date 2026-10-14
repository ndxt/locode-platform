# 工作流业务接入示例

更新日期：2026-10-14。唯一执行资源：[core workflow/business-integration](../../../locode-platform-core/src/test/resources/workflow/business-integration/)。

业务库三表biz_flow_task/biz_flow_info/biz_flow_opt_log用nodeInstId/flowInstId对账。todo-sync-demo取viewFlow(lastUpdateNode)，merge upsert、孤儿活动待办置F，保留扩展字段；flow-info-sync-demo保存业务摘要；flow-opt-log-demo追加流水；submit-approve-demo传结果/意见/nextApprover。

业务DDE写入后流程提交再对账，跨库不承诺原子性；失败核实业务/节点真实状态。权限覆盖业务API/办理任务，按钮显隐不当授权。TodoSyncFlowDemoTest/FlowBizInfoSyncDemoTest/FlowOptLogDemoTest与OntologyStage5IntegrationTest共享上述资源。

[specification](workflow-specification.json)/[example](workflow-example.json)仅阅读；审批见 [approval](../Description/approval.md)、跳转见 [business-integration](../Description/business-integration.md)。
