# 工作流开发与扩展

所属领域：workflow。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

Controller负责会话授权/操作日志，Execution处理创建提交，NodeDispatch处理路由/节点生成，Lifecycle处理生命周期删除，RuntimeQuery/Query/View负责受限读及图投影，ApproveSupport/FlowApproveService叠加审批语义。旧FlowEngine/FlowInstManager/FlowTaskManager已删除。

改变量、办件角色或机构先核定ExecutionContext/Command与租户守卫。提交使用条件更新；关闭等待子流程节点和结束流程副作用只由状态更新获胜者执行。审批通过流程行锁、组状态当前读与兄弟条件关闭保证先到先得。

参数变更同步Java javadoc/Gateway合同/nodeCallParams/AI描述与manifest/locode-flow skill。新增分支前读 [审批](approval.md)、[页面桥接](business-integration.md)、[运行维护](operations.md)。DSL是受控函数分发，不扩大为任意脚本/原始SQL入口。

先受影响单元，再隔离H2/并发用例；真实MySQL用专库变量。子流程/流程阶段超时/重负载/通知各自取证，一个Mock不证明全范围。
