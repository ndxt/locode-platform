# 应用内业务助手

业务用户可以在页内 AgentBubble 或内置助手工作区说明目标，查询数据、看图表、带参数打开正式页面，或核对办理卡后提交。助手从目标应用已发布的页面和当前用户有权调用的 API 发现能力，正式业务读写由 Java 按当前身份处理。[运行架构与授权范围](Description/architecture.md) · [助手工作区](../application/Description/access-and-runtime.md#业务助手框架试用版)

| 想查什么 | 阅读入口 |
| --- | --- |
| 一条消息怎样执行、目录何时刷新、助手有哪些技能，何时优先打开办理页 | [AgentBubble 执行流程图与九项技能](Description/execution-flow.md) |
| 下一轮先改什么，谁负责，如何验收连续问数和一次办理 | [业务助手改进方案与实施计划](process/capability-plan.md) |
| 页面导航、参数如何预填、哪些操作会产生业务写入 | [交互、提交与回执合同](Description/contracts.md) |
| 在当前页签改筛选，或根据业务问题找报表、开页查询并回答 | [工作区页面查询](Description/contracts.md#工作区页面查询) · [页面作者如何声明查询](../page/Description/contracts.md#供业务助手执行的页面查询) · [阶段复盘](process/page-interaction-plan.md#2026-11-20-阶段复盘) |
| 页面能打开但查不到数据，或助手缺参数、选错对象 | [开发定位](Description/development.md)、[已发布 API 元数据](../dde/Description/api-metadata.md) |
| 会话与业务事项如何保留、按什么范围恢复 | [会话与事项](Description/architecture.md#会话与事项)、[IM 私人会话合同](../im/Description/contracts.md) |
| 哪些真实业务场景已有结果，哪些仍要联调 | [验证范围](Description/testing.md)、[领域待办](backlog.md) |

商机修订 393 已用 codefan 按原题复验。助手找到「部门商机统计」并回答开发一部 2026 年总额 10,110,000 元，在原页签改为 2025 年后回答 5,340,000 元，两年均与正式查询一致。[跨年答数、页签及验收范围](Description/testing.md#商机报表发布后的原页跨年续问)

BA02 原指定项目的入库办理页还需验证用户改值、保存和回读。查询和已填写办理卡的撤权、本人待办导航、第二应用的拒绝与成功办理均有独立记录。[领域待办](backlog.md)

开发者与 ShenBi 在 IDE 设计、修改和发布工件。群消息与通知归 IM，业务助手的办理卡保存在私人会话。[开发助手](../shenbi/README.md) · [IM](../im/README.md) · [实现与排查入口](Description/development.md)
