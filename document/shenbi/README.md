# ShenBi 开发助手

所属领域：shenbi。范围：编辑器开发 Agent、任务账本、上下文、Skills 与委派。状态：第一批源码与按目标必要验收已收口；复杂任务自主生成及效率收益保持覆盖限制。架构入口更新/核验：2026-10-26 工作区；历史清理基线 `b9177d40d`。

ShenBi 帮助开发者从需求形成表、页面、API 与工作流，支持已有工件修改、校验、草稿保存、发布核对和后续验收。Max 与 Mini 共用领域工具与 Skills；应用用户的办理入口见[业务助手](../business-assistant/README.md)，外部 stdio 接入见[MCP](../mcp/README.md)。

普通研发计划与 [SOP 指导](../sop/README.md)使用常规文档读写；开发者明确委托后沿原会话持续研发、审核、测试及按节点更新进度，不要求计划绑定或自动机器进度同步。其它能力与历史覆盖限制仍以对应文档为准。

| 阅读任务                                     | 文档                                                                                                                      |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 运行时组成、两引擎与能力边界                 | [架构](Description/architecture.md)                                                                                       |
| 当前任务、真实目标检查与会话恢复             | [契约](Description/contracts.md)                                                                                          |
| 按需检索、上下文投影与计量                   | [上下文](Description/context.md)                                                                                          |
| 多工件身份、写前检查、stage/commit           | [工件开发链路](Description/artifact-lifecycle.md)                                                                         |
| 修改代码、Skills、工具及文档                 | [开发与维护](Description/development.md)                                                                                  |
| 分层测试、第一/第二轮验收范围                | [验证](Description/testing.md)                                                                                            |
| API 专用子代理、1/2/3 并发及冻结反例         | [评测](Description/evaluation.md)                                                                                         |
| 本轮能力复核、Harness 对照、排序与第一批进度 | [改进方案](process/promote/README.md)、[按目标验收](process/promote/acceptance-plan.md)、[实施进度](process/promote/progress.md)、[评测记录](process/promote/evaluation.md) |
| 2026-10-26 原需求再复核、当前缺陷与后续候选 | [后续建议及批准范围](process/promote/reassessment-20261026.md)、[逐项实施](process/promote/progress.md#原需求再复核后的实施2026-10-26) |
| 未交付、待验、外部条件及恢复身份             | [唯一遗留工作](backlog.md)                                                                                                |
| 约束必要性、已删门槛与保留边界               | [约束简化审计](process/promote/constraint-simplification.md)                                                              |
| 集中验收未通过问题、原因分析与复验条件       | [独立验收问题清单](process/promote/acceptance-issues.md)                                                                   |

代码入口：[中立契约](../../locode-www/packages/agent-runtime/README.md)、[Mini](../../locode-www/packages/agent-pi/README.md)、[编辑器插件](../../locode-www/packages/editor-plugins/agent/README.md)、[共享 Runtime](../../locode-www/vendor/claude-lib/packages/core/src/runtime/ClaudeCodeRuntime.ts)、[Locode Bridge](../../locode-www/vendor/claude-lib/packages/locode-bridge/README.md)、[Skills](../../locode-www/skills/AGENTS.md)。页面/API/流程/数据库格式分别查[页面](../page/README.md)、[DDE](../dde/README.md)、[工作流](../workflow/README.md)、[资源](../resource/README.md)，不在助手文档内维护第二套格式。

旧过程报告通过 `git show b9177d40d:document/shenbi/process/<原路径>` 检索。正式文档保存当前知识、分母与必要恢复信息，不常驻历史网络回执、截图全集和 ZIP。冻结可复验输入另归代码测试资源。
