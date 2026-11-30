# 业务本体

当一份需求涉及多个业务对象、关系或状态变化时，开发者可以在 IDE 中用 `.ontology.json` 建模，通过逻辑图与业务人员核对术语、动作和来源。ShenBi 开发助手可以读取模型草稿，结合需求生成表、页面、API 或流程草稿。本体是 Locode AI 版已实现的可选设计工件。已有明确需求的开发任务也可以直接进入相应工件的设计。[业务本体与 Agent 生成](Description/architecture.md)

草稿可以边讨论边保存和使用。诊断与辅助评审按需开展，本体发布时记录模型快照和依赖。页面、API 和流程各自发布，由原生引擎按实际权限执行。后端已有影响分析接口，MCP 与编辑器 Agent 的影响分析入口尚未接入。相关开发候选见[未实现事项](../unimplemented.md)，需求规格到验收的研究见[研发方法](../methods/README.md)。

## 按任务阅读

| 你要做的事 | 阅读入口 |
| --- | --- |
| 编辑模型、绑定工件、使用模型生成草稿 | [维护、绑定与生成](Description/development.md) |
| 核对文件身份、存储、版本、导入与恢复 | [定义、存储与发布合同](Description/contracts.md) · [使用与恢复](Description/operations.md) |
| 理解诊断结果、评审回执或发布快照 | [诊断合同](Description/diagnostics.md) · [技术检查、评审与发布](Description/review-and-publication.md) |
| 判断哪些场景已经验证、哪些仍待验证 | [阶段验收与收益边界](Description/evaluation.md) · [复验入口](Description/testing.md) · [遗留工作](backlog.md) |
| 查找实际实现 | [编辑器插件](../../locode-www/packages/editor-plugins/ontology/src/plugin.tsx) · [共享 Schema](../../locode-www/packages/schema/contracts/ontology/ontology-schema-v1.json) · [后端控制器](../../locode-platform-core/src/main/java/net/locode/platform/ontology/controller/OntologyDefineController.java) |

相关领域：[资源](../resource/README.md)、[页面](../page/README.md)、[应用](../application/README.md)、[ShenBi 开发助手](../shenbi/README.md)、[外部 MCP](../mcp/README.md)。
