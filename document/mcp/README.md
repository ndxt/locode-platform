# Locode 外部开发 MCP

所属领域：mcp。状态：当前实现。文档更新：2026-11-05；项目 Git 与文件版本见当前工具合同，历史测试结论保留各自日期。

Locode MCP 为外部 Codex/Claude Code/OpenCode 提供 stdio 开发工具，调用Java原生资源与工件服务。浏览器ShenBi RuntimeTool共享领域实现，传输和会话仍分开；应用内[业务助手](../business-assistant/README.md)不要求外部MCP提供Bubble业务工具。

按[架构](Description/architecture.md) → [输入/回执/恢复合同](Description/contracts.md) → [开发和配置](Description/development.md) → [验证](Description/testing.md)阅读。项目 Git 保存、版本发布、原回执查询及单文件版本采用[当前工具合同](Description/contracts.md#项目-git-与单文件版本)；[入口分析](process/git-version-entry-analysis.md)保留已采纳方案的原讨论。未交付开发项统一收录在[backlog](backlog.md)。

唯一代码说明：[shared MCP](../../locode-www/vendor/claude-lib/packages/locode-mcp/README.md)、[公开MCP](../../locode-www/packages/locode-mcp/README.md)、[Skills分发](../../locode-www/packages/locode-skills/README.md)。后端业务MCP元数据合同归[DDE](../dde/README.md)，ShenBi编排/需求分母归[开发助手](../shenbi/README.md)。旧过程原字节从`b9177d40d:document/mcp/<原路径>`检索。
