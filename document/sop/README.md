# 计划驱动的 SOP 与持续开发

所属领域：sop。状态：第一期实现、自动化及本地入口/资源验证完成，TestOnt02 使用试点进行中，完整真实模型验收尚未结束。文档更新：2026-10-15。实现状态与现场覆盖分别记录，不将定向测试等同于长期模型验收。

第一期有两个核心目标：根据开发意向、规模、行业、熟悉度、具体风险和需求确定程度，形成可裁剪计划并由 ShenBi 提供帮助；指定计划后，在 IDE 保持运行时持续处理多个小批次，刷新或中断后恢复原会话。关闭页面后继续工作现在及以后都不是需求。

开发者统一从文件树创建、过滤、阅读和修改普通 Markdown 计划，`docType=plan`，同一应用可以有多份。总体计划和局部计划用正文中的实际文档 ID 或链接按需关联，没有新增父计划字段或强制应用默认计划。独立“开发计划进度”工作台、命令和正文 JSON 进度合同已从活跃实现移除。

MD 保存目标、稳定任务/核对编号、可读进展、风险、问题和证据引用。浏览器 IndexedDB 保留完整内部 `BatchProgress`、原操作回执及 `pendingPlanSync`。工件保存且独立读回后，将真实执行观测同步到计划的 Markdown 执行进展区；计划失败只恢复计划同步，不重放工件。正文声明不产生机器通过证据。

阅读：[架构](Description/architecture.md)、[计划与执行契约](Description/contracts.md)、[实现与维护](Description/development.md)、[裁剪实践](Description/practices.md)、[验收范围](Description/testing.md)。工作状态统一在 [backlog](backlog.md)，本次试点的问题、用户反馈及修复验证成果持续维护在其中的 [TestOnt02 清单](backlog.md#testont02-试点问题与改进清单)。本期方案和执行记录见 [实施计划](process/01-sop-phase-one-plan.md)。

真源：[应用 workspace](../application/README.md)、[ShenBi 工件链路](../shenbi/Description/artifact-lifecycle.md)、[恢复合同](../shenbi/Description/contracts.md)、[计划指导 Skill](../../locode-www/skills/locode/references/sop-plan-guidance.md)、[分发模板](../../locode-www/skills/locode/assets/plan-template.md)。产品不从 document 加载模板或运行合同。
