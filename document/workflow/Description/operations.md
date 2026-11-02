# 工作流可靠性与生命周期

所属领域：workflow。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

correlationId从WorkflowExecutionContext贯穿业务/DDE/定时入口；提交有条件更新和终态守卫，发布有数据库行锁。超时失败保留到期状态下轮重扫，warning计数限次（默认5）后进入D死信，deadLetters/resetTimer用于管理处置；SLA字段未混入重试次数。

终态事件TTL与实例标记归档已实现。默认查询/已办/统计排除归档，includeArchived显式查档；归档不自动删ES轨迹，实例物理清理默认关闭。ES TTL与真删除仍待保留期决策，见 [遗留](../backlog.md)。事件认领防重复消费，仍不宣称大规模分片/Exactly-Once。

死信重开前核对节点/业务副作用/warning/correlationId和外部状态，再resetTimer。业务待办按 nodeInstId merge upsert；仅在完整快照对账成功时将缺席活动行置关闭态，时间窗增量不因缺席关闭；不先删后插抹扩展字段。完整性合同见 [业务接入](business-integration.md#6-业务待办同步的完整性合同)。DDL由运维显式执行，文档不触发建库/迁移。
