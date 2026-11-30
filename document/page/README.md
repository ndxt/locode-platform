# 页面描述、动作与运行

所属领域：page。状态：当前实现导航。更新日期与代码核验：2026-10-14。

页面领域包括PageSchema、组件/上下文合同、ActionChain、PC/移动/React页、设计态与运行态以及原生草稿/发布。宿主插件装配和保存会话见 [frontend](../frontend/README.md)，API/Gateway见 [dde](../dde/README.md)，独立流程实例与审批见 [workflow](../workflow/README.md)。

开发应用先读[页面操作指南](../app-development/pages.md)。维护页面模型或引擎时按以下顺序阅读。[架构](Description/architecture.md) → [合同](Description/contracts.md) → [开发](Description/development.md) → [测试](Description/testing.md)。[审批样例回执](examples/approval-sample.md)记录指定应用中的工件身份与业务数据源缺口。规划时分开看 PAGE-01（应用缺真实表与授权映射）和 PAGE-02（平台 ActionChain 双向代码视图，暂缓研究）。[页面待办](backlog.md)

代码入口：[schema](../../locode-www/packages/schema/README.md)、[engine](../../locode-www/packages/engine/README.md)、[page-canvas](../../locode-www/packages/editor-plugins/page-canvas)、[logic-flow](../../locode-www/packages/editor-plugins/logic-flow)、[react-page](../../locode-www/packages/editor-plugins/react-page)、[PageController](../../locode-platform-core/src/main/java/net/locode/platform/page/controller/PageController.java)。
