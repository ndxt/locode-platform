# Locode 外部开发 MCP

外部开发客户端使用 `@locode2/mcp` 的 stdio 服务，按用户和应用权限调用 Java 原生资源与工件服务。IDE 内 ShenBi 通过浏览器工具注册表使用共享领域实现。业务用户在应用内使用的查询、导航和办理能力见[业务助手](../business-assistant/README.md)。[MCP 架构与四种调用链路](Description/architecture.md)

| 想做什么 | 阅读入口 |
| --- | --- |
| 外部 Agent 怎样编修全局领域知识？ | [领域中心授权与工具](../domain-knowledge/Description/operations.md) |
| 连接、配置凭据、发现工具与 Skills | [开发和配置](Description/development.md)、[可安装的 MCP 包](../../locode-www/packages/locode-mcp/README.md)、[Skills 包](../../locode-www/packages/locode-skills/README.md) |
| 核对工具参数、工件暂存与提交、未知写入和原操作回执 | [输入与提交合同](Description/contracts.md)、[共享实现](../../locode-www/vendor/claude-lib/packages/locode-mcp/README.md) |
| 保存项目 Git、发布版本、创建或恢复单文件版本 | [版本工具合同](Description/contracts.md#项目-git-与单文件版本) |
| 核对实际运行范围或选择下一步开发 | [验证方法与记录](Description/testing.md)、[遗留工作](backlog.md) |

2026 年 11 月采用本地分发。以下记录分别说明每个成品修复了什么、哪些端点做过真实只读复核，以及哪些操作仅由隔离测试覆盖。连接中的客户端使用其实际启动的版本。

- [5.0.1，迁移问题 001–004](process/migration-issues-20261106.md) · [5.0.2，005–008](process/migration-issues-20261107.md)
- [5.0.3，009–011，含二进制附件与导出](process/migration-issues-009-011.md) · [5.0.4，012–013，含流程模块准入与原生节点编码](process/migration-issues-012-013.md)
