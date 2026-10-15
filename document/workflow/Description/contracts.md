# 工作流定义、状态与入口

所属领域：workflow。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

代码真源：[workflow服务](../../../locode-platform-core/src/main/java/net/locode/platform/workflow/)、[DDE流程算子](../../../locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/)、[插件](../../../locode-www/packages/editor-plugins/workflow/)。

flowCode跨版本稳定，flowVersion=0是草稿、正数是发布定义；运行实例固定引用发布版本。发布经FlowInfoDao.lockFlowDraft数据库行锁串行化，单机synchronized已移除。flowInstId/nodeInstId不能从客户端声明直接当授权主体，Service保持最终租户/状态守卫。

A/C/D/R/E/S/F分别是开始/业务/自动/路由/同步/子流程/结束。路由支持分支/汇聚/并行/多实例/游离；V变量多实例已实现，旧“未使用”描述已清理。状态见 [架构](architecture.md)，审批参数/结果/意见见 [approval](approval.md)。管理状态修改遵循当前状态机，不是任意写入口。

PageBinding挂在业务节点optParam，URL传真实任务身份和业务主键；页面先调用业务API再提交流程。流程不承接业务表，业务侧三表对账见 [示例](../examples/README.md)。失败先核实真实业务与节点状态，不以重复提交代替恢复。

11类DDE流程入口字段/枚举真源 [Gateway fixtures](../../../locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams/)和Java Operation。taskList要求主体/租户，flowQuery/flowStats使用统一条件与白名单，viewFlow支持nodeList/flowGraph/lastUpdateNode及默认30m timeSpan。阅读模板见 [specification](../examples/workflow-specification.json)，不是运行真源。

待办任务的 `lastUpdateTime` 是当前节点更新时间，新节点尚未办理时可能为空。
`flowLastUpdateTime` 是流程实例最近更新时间，首次办理前使用流程创建时间；待办支持按该字段在数据库分页前排序。
行政审批办理列表的“更新时间”读取 `flowLastUpdateTime`，不再读取当前节点的更新时间。
