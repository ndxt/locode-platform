# 业务本体

导航更新日期：2026-10-23。现行合同的核验范围见各文档；历史来源由 Git b9177d40d 追溯。阅读顺序：架构→对应合同→开发测试→必要遗留。

本体服务于结构化需求分析、需求确认与实现跟踪。正文校验统一在 `@shenbi/schema/ontology`，由编辑器、ShenBi 与 Skill CLI 共用；真实工件关联按需核对，复用 workspace 清单、VFS 正文缓存和同步机制。后端负责存储、权限、修订与评审内容一致性，不再维护 Java 正文校验副本。现有模型和关联原值保留，未绑定实现不告警。当前职责、接口与验收以以下合同为准。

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
