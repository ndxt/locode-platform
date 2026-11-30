# 定义、启动和办理工作流

所属指南：应用研发。状态：当前指南。更新日期与代码核验：2026-10-14。
规范：[workflow](../workflow/README.md)。代码真源：[workflow后端](../../locode-platform-core/src/main/java/net/locode/platform/workflow)、[Gateway工作流节点](../../locode-www/packages/schema/contracts/gateway/nodes)。

1. 明确业务记录身份、流程所属应用/模块、启动人与办理角色/机构规则，以及需要展示的页面参数和PageBinding。
2. 在流程设计器定义节点、转移条件、处理人表达式、分支/汇聚、子流程/多实例及超时。执行字段与editorLayout几何分开，节点ID和版本不能从旧截图猜测。
3. 保存草稿并回读，校验可达、分支/汇聚、办理角色和参数。发布形成正式版本后，再从真实可启动定义查询选择版本。
4. 用current create-flow/submit-flow或页面集成入口启动/办理；查询返回不提供授权，新建还会重验正式版本、启用状态和归属。不能复用版本N的节点ID去启动版本0或N+1。
5. 用本人待办/实例视图展示已授权记录，业务页面提交与后台流转同一身份。FlowInstanceView只读展示不授予办理权限。
6. 验证真实角色、正常/拒绝/回退、并行/多实例、委托/超时和已有实例版本恢复；具体状态值、操作参数和迁移合同只维护于workflow/contracts。

Gateway 设计器里的 `create-flow` 和 `submit-flow` 分别对应 DDE 运行类型 `createFlow` 和 `submitFlow`。[创建流程](../../locode-www/packages/schema/contracts/gateway/nodes/create-flow.ts)与[提交流程](../../locode-www/packages/schema/contracts/gateway/nodes/submit-flow.ts)定义调用参数；流程定义、版本和实例状态按[工作流合同](../workflow/Description/contracts.md)核对。

打开办理页前先核对绑定的页面及参数来源。页面变量来源 `var` 的求值和完成后的 `onComplete` 联动尚待交付。需要这些行为的场景，先对照[现行页面绑定](../workflow/Description/business-integration.md)与[WF-03](../workflow/backlog.md#wf-03--页面变量及完成联动)确定方案。

运维操作需要明确目标实例、原因、权限、幂等/恢复条件与回执，不能为了演示盲目挂起、终止或迁移真实实例。读取失败、无权与空待办区别展示；未知写入回执先只读核查，不重复办理。通用服务部署见 [operations](../operations/README.md)。
