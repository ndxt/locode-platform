# 工作流与审批

工作流引擎按已发布定义创建流程和节点实例，结合机构、角色和当前任务处理审批。使用者可从[工作流操作指南](../app-development/workflow.md)进入设计与办理；扩展平台时按任务查原生合同。

| 要解决的问题 | 阅读入口 |
| --- | --- |
| 定义、发布或恢复流程，核对实例状态 | [引擎架构](Description/architecture.md) · [定义与状态合同](Description/contracts.md) · [可靠性与生命周期](Description/operations.md) |
| 设计并行、逐层或动态审批 | [审批模式、拒绝路由与并发规则](Description/approval.md) · [三类审批宏的实际业务验收](process/2026-11-03-approval-macro-ui-acceptance.md) |
| 绑定办理页、传参、同步业务待办和日志 | [业务页面与待办接入](Description/business-integration.md) · [交互节点设置实施记录](process/2026-11-04-interactive-node-business-settings.md) · [业务示例与夹具](examples/README.md) |
| 在 Gateway 调用流程或扩展引擎 | [工作流节点参数](Description/node-reference.md) · [开发步骤](Description/development.md) · [DDE](../dde/README.md) |
| 排开发或验收计划 | [已验证的范围](Description/testing.md) · [功能缺口、条件候选和待验收项](backlog.md) |

审批宏的现场结论限定于记录中的项目、单据和路径。办理页变量求值、完成回调等接入缺口由 WF-03 跟踪。
