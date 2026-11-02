# 业务本体

导航更新日期：2026-10-28。现行合同的核验范围见各文档；历史来源由 Git b9177d40d 追溯。阅读顺序：架构→对应合同→开发测试→必要遗留。

本体仅作为 ShenBi Agent 的结构化需求输入和辅助记账，不是应用约束或授权策略。未完成正文、缺失引用和未评审状态不阻断普通保存、Agent 输入或应用导入导出；JSON 的未知字段、空值、历史和辅助评审原值保留。共享 `@shenbi/schema/ontology` 提供可选诊断，真实工件关联按需核对。后端保留原生应用/模块/用户权限、真实文件与分组身份、项目 generation 及修订 CAS；评审只作辅助记录。当前职责、接口与验收以以下合同为准。

- [业务本体与 Agent 生成](Description/architecture.md)
- [本体定义、存储与发布](Description/contracts.md)
- [模型技术检查、评审与发布](Description/review-and-publication.md)
- [本体诊断合同](Description/diagnostics.md)
- [本体维护、绑定与生成](Description/development.md)
- [本体阶段验收与收益边界](Description/evaluation.md)
- [本体验证与复验](Description/testing.md)
- [本体使用与恢复](Description/operations.md)
- [唯一遗留工作](backlog.md)

机器资产归代码。相关：[资源](../resource/README.md)、[页面](../page/README.md)、[应用](../application/README.md)、[神笔](../shenbi/README.md)、[MCP](../mcp/README.md)。
