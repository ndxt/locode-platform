# Agent、Skills 与 MCP 的开发维护

所属领域：shenbi。状态：现行维护规则；团队责任/常态巡检为候选，见[遗留](../backlog.md)。更新日期/代码核验：2026-10-14；基线 `b9177d40d`。

## 唯一真源

| 内容 | 所有者 | 同步更新 |
| --- | --- | --- |
| 仓库/包工作约束 | 最近作用域 AGENTS.md | 不把包局部约束升为全仓限制 |
| 引擎/会话/能力协议 | agent-runtime、agent-pi 与 vendor/core 的源码和 README | 编辑器消费者与实际支持矩阵 |
| Skill 触发/工作流 | `locode-www/skills/<name>/SKILL.md` | references 路由、分发 manifest、校验与 owning contract |
| 领域细节 | Skill references 或各领域正式文档 | 不复制工具完整 JSON Schema 或源码全集 |
| 生成型参考 | contract/generator | 从上游重生、运行漂移检查，不只手改生成输出 |
| MCP 输入输出 | locode-mcp definitions/types/handler/tests | Browser、公开包和受影响 Skills |
| 安装/认证/版本 | 公开 MCP/Skills 包 README | 配置弹窗、doctor、目标客户端 smoke |
| 跨包导航 | 本领域 README/架构 | 包 README 留具体用法，不形成平行总览 |

文件结构采用 SKILL.md + 按需 references/scripts/assets/agents 元数据。正文先回答触发/不触发、所需输入、最短流程、输出与验证、限制及失败恢复；长字段表和示例不塞回入口。

## 修改流程

先找到 owning code 与当前合同，修改类型/实现/测试，同批更新所有活跃调用方、Skills 与引用。未上线项目替换合同时移除旧实现，不专为历史兼容增加别名、备用路径或重复资源。领域资源进入代码，document 只链接；完成任务后收编过程与真实遗留，不新增 archive。

核心 Runtime 保持 browser-safe，不引入 node:*、文件 provider 或 UI 私有实现。工具只依赖 ToolServices/ToolExecutionContext，不注入 RuntimeContainer。UI 消费公开协议/API；新增通用能力先定义 service/provider adapter，再分别实现 Node/Browser。

变更前读[前端指导](../../../locode-www/AGENTS.md)与[vendor 指导](../../../locode-www/vendor/claude-lib/AGENTS.md)。用现有确定性回归证明机制，再按需要做真实模型/业务验收；文本、类型、构建与实际行为结果分别报告。

## 校验命令

在 locode-www：`pnpm skills:check`、`node skills/locode/scripts/validate-skill-content.mjs skills`、`pnpm --filter @locode2/skills test`。组件/Gateway/Flow contract 改动再运行 `pnpm skills:check-contracts`，算子四源同步另执行 `pnpm dde:operators:check`。

在 vendor/claude-lib：拥有包的 `pnpm ... check/test`，跨公开入口另做 `check:browser`、构建与 `test:exports`。MCP 入口改动检查内部 `@local/claude-code-agent-locode-mcp` 与公开 `@locode2/mcp`；client 配置检查 `apps/preview/src/locode/codex-mcp-setup.ts` 及测试。重建与测试不要并跑会清理的 dist。

现有测试目录链接[验证](testing.md)；不能用 skipTests 打包当测试通过。同步后重启按根 AGENTS 的 core强制install/backend强制package/frontend frozen install，登录页先刷新 saved token 恢复；普通文档清理不用重启当前服务。

## 分发与治理边界

仓库 Skills 真源是 `locode-www/skills`。外部安装目录由 `@locode2/skills` 管理；浏览器 `skill://` 与 stdio `locode://skills/` 读取同一 bundle。添加 MCP 配置或运行 serve 不等于安装原生 Skills，未安装时通过资源/skill_read 取后备内容。不要把本机安装副本、dist 或发布镜像当提交源。

安装更新按公开包正式流程验证 doctor/目标客户端；本机源码构建、服务已部署、npm已分发是三个事实。2026-10-14增量未重发npm。文档治理 DRI、各Skill/工具域Owner与定期巡检机制尚需团队落实；当前没有凭本文代行发布或额外审批的规则。
