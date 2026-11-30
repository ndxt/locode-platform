# ShenBi 开发助手

开发者在 IDE 中与 ShenBi 讨论需求、设计或修改表、接口、页面和流程，并按实际任务验证结果。Max 和 Mini 共用 Locode 领域工具与 Skills，各自维护模型执行循环。开发计划可以作为普通 Markdown 编辑，用户明确委托后，助手可在 IDE 打开期间沿原会话连续开发。[运行时架构](Description/architecture.md) · [计划与委托](../app-development/sop/README.md)

| 我想了解什么 | 阅读入口 |
| --- | --- |
| 两种引擎分别承担什么，为什么同一会话要用原引擎恢复 | [宿主、共享适配和执行循环](Description/architecture.md)、[任务、证据、委派与恢复合同](Description/contracts.md) |
| 开发聊天记录存在哪，刷新、切换账号或引擎后如何恢复 | [IDE 开发会话的保存与恢复](Description/contracts.md#ide-开发会话的保存与恢复) |
| 助手怎样读取需求、本体、项目文件和可用工具 | [渐进读取与上下文](Description/context.md) |
| 工件保存、正式发布以及读回分别说明什么 | [生成与修改工件](Description/artifact-lifecycle.md)、[外部 MCP 的提交回执](../mcp/Description/contracts.md) |
| 修改宿主、Skills 或共享领域工具从哪里入手 | [开发入口](Description/development.md)、[领域 Skills](../../locode-www/skills/AGENTS.md) |
| 哪些场景做过真实验证，哪些结论只来自样本 | [验证记录](Description/testing.md)、[专用子代理评测](Description/evaluation.md) |

## 改进与规划

10 月复核已实施第一批七项改动及后续 N01–N04。复杂任务的自主交付、同等质量下的效率收益和不同环境的覆盖仍需分别取证。规划从[领域待办](backlog.md)进入；其中 N05 是终态卡展示已有工具观测的候选，N08 是对拒绝路由的统一核验扩展，N06 与 N07 分别需要新业务样本和使用开销测量。[原需求再复核与候选条件](process/promote/reassessment-20261026.md)

回溯该轮决策时，可从[原始问题](process/promote/original-request.md)进入[改进方案](process/promote/README.md)，再按需要查看[已实施的工作](process/promote/progress.md)、[按目标验收](process/promote/acceptance-plan.md)、[实际评测](process/promote/evaluation.md)及[未通过项的复核](process/promote/acceptance-issues.md)。这些记录保留了各轮的初态、失败和限定结果。

代码入口为[引擎中立协议](../../locode-www/packages/agent-runtime/README.md)、[Mini](../../locode-www/packages/agent-pi/README.md)、[Max](../../locode-www/vendor/claude-lib/packages/core/src/runtime/ClaudeCodeRuntime.ts)和[IDE Bridge](../../locode-www/vendor/claude-lib/packages/locode-bridge/README.md)。应用用户在已发布业务中查询或办理的入口见[业务助手](../business-assistant/README.md)。
