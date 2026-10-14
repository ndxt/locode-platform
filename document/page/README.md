# 页面描述、动作与运行

所属领域：page。状态：当前实现导航。更新日期与代码核验：2026-10-14。

页面领域包括PageSchema、组件/上下文合同、ActionChain、PC/移动/React页、设计态与运行态以及原生草稿/发布。宿主插件装配和保存会话见 [frontend](../frontend/README.md)，API/Gateway见 [dde](../dde/README.md)，独立流程实例与审批见 [workflow](../workflow/README.md)。

阅读顺序：[架构](Description/architecture.md) → [合同](Description/contracts.md) → [开发](Description/development.md) → [测试](Description/testing.md)。遗留只记录 [backlog](backlog.md)；[审批样例回执](examples/approval-sample.md)保留原工件身份和真实数据源缺口，不作为当前平台全范围验收。

代码入口：[schema](../../locode-www/packages/schema/README.md)、[engine](../../locode-www/packages/engine/README.md)、[page-canvas](../../locode-www/packages/editor-plugins/page-canvas)、[logic-flow](../../locode-www/packages/editor-plugins/logic-flow)、[react-page](../../locode-www/packages/editor-plugins/react-page)、[PageController](../../locode-platform-core/src/main/java/net/locode/platform/page/controller/PageController.java)。
