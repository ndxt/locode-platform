# 跨领域改动怎样验证

根据改动实际经过的入口确定验证范围。单个领域的测试命令与现有用例由各领域维护，构建与服务启动步骤见[工程约定](../../../AGENTS.md)和[环境与启停](../../operations/Description/operations.md)。

| 改动经过哪里 | 验证时取得什么证据 | 继续阅读 |
| --- | --- | --- |
| IDE → workspace → 原生草稿 | 核对真实文件身份、修订、远端正文和同步回执；发生冲突时核对已保存内容与本地工作副本。 | [文件同步](workspace-file-sync.md) · [应用验证](../../application/README.md) |
| 外部 MCP → 工件 → 发布 | 先核对暂存差异与原操作回执，再按页面、API、流程或表的合同验证发布效果。 | [MCP 验证](../../mcp/README.md) · [工件生命周期](artifact-lifecycle.md) |
| 业务入口 → 服务 → 数据 | 用相应角色执行真实操作并核对业务终态、无权场景和原生回读。沙箱与正式环境分别记录。 | [权限分层](permission-model.md) · [业务助手](../../business-assistant/README.md) |
| 导入、恢复及副作用 | 明确源、目标应用、依赖版本和未选对象，比较实际恢复内容，并保留结果未知的原回执。 | [引用与发布依赖](cross-artifact-dependencies.md) · [应用领域](../../application/README.md) |

文档整理的检查另有记录。[2026-11-10 全目录复核](../process/documentation-review-20261110.md)记录本次覆盖与限制，[2026-10-14 历史整理](../process/documentation-review-20261014.md)记录当时的迁移、测试和未验证范围。
