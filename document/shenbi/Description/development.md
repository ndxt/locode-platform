# Agent、Skills 与 MCP 的开发维护

所属领域：shenbi。状态：现行维护规则；团队责任/常态巡检为候选，见[遗留](../backlog.md)。更新日期/代码核验：2026-10-15；历史基线 `b9177d40d`；本期计划实现核对同日工作区。

## 唯一真源

| 内容               | 所有者                                                 | 同步更新                                               |
| ------------------ | ------------------------------------------------------ | ------------------------------------------------------ |
| 仓库/包工作约束    | 最近作用域 AGENTS.md                                   | 不把包局部约束升为全仓限制                             |
| 引擎/会话/能力协议 | agent-runtime、agent-pi 与 vendor/core 的源码和 README | 编辑器消费者与实际支持矩阵                             |
| Skill 触发/工作流  | `locode-www/skills/<name>/SKILL.md`                    | references 路由、分发 manifest、校验与 owning contract |
| 领域细节           | Skill references 或各领域正式文档                      | 不复制工具完整 JSON Schema 或源码全集                  |
| 生成型参考         | contract/generator                                     | 从上游重生、运行漂移检查，不只手改生成输出             |
| MCP 输入输出       | locode-mcp definitions/types/handler/tests             | Browser、公开包和受影响 Skills                         |
| 安装/认证/版本     | 公开 MCP/Skills 包 README                              | 配置弹窗、doctor、目标客户端 smoke                     |
| 跨包导航           | 本领域 README/架构                                     | 包 README 留具体用法，不形成平行总览                   |

文件结构采用 SKILL.md + 按需 references/scripts/assets/agents 元数据。正文先回答触发/不触发、所需输入、最短流程、输出与验证、限制及失败恢复；长字段表和示例不塞回入口。

## 修改流程

先找到 owning code 与当前合同，修改类型/实现/测试，同批更新所有活跃调用方、Skills 与引用。未上线项目替换合同时移除旧实现，不专为历史兼容增加别名、备用路径或重复资源。领域资源进入代码，document 只链接；完成任务后收编过程与真实遗留，不新增 archive。

核心 Runtime 保持 browser-safe，不引入 node:\*、文件 provider 或 UI 私有实现。工具只依赖 ToolServices/ToolExecutionContext，不注入 RuntimeContainer。UI 消费公开协议/API；新增通用能力先定义 service/provider adapter，再分别实现 Node/Browser。

变更前读[前端指导](../../../locode-www/AGENTS.md)与[vendor 指导](../../../locode-www/vendor/claude-lib/AGENTS.md)。用现有确定性回归证明机制，再按需要做真实模型/业务验收；文本、类型、构建与实际行为结果分别报告。

## 校验命令

在 locode-www：`pnpm skills:check`、`node skills/locode/scripts/validate-skill-content.mjs skills`、`pnpm --filter @locode2/skills test`。组件/Gateway/Flow contract 改动再运行 `pnpm skills:check-contracts`，算子四源同步另执行 `pnpm dde:operators:check`。

在 vendor/claude-lib：拥有包的 `pnpm ... check/test`，跨公开入口另做 `check:browser`、构建与 `test:exports`。MCP 入口改动检查内部 `@local/claude-code-agent-locode-mcp` 与公开 `@locode2/mcp`；client 配置检查 `apps/preview/src/locode/codex-mcp-setup.ts` 及测试。重建与测试不要并跑会清理的 dist。

现有测试目录链接[验证](testing.md)；不能用 skipTests 打包当测试通过。同步后重启按根 AGENTS 的 core强制install/backend强制package/frontend frozen install，登录页先刷新 saved token 恢复；普通文档清理不用重启当前服务。

## 分发与治理边界

仓库 Skills 真源是 `locode-www/skills`。外部安装目录由 `@locode2/skills` 管理；浏览器 `skill://` 与 stdio `locode://skills/` 读取同一 bundle。添加 MCP 配置或运行 serve 不等于安装原生 Skills，未安装时通过资源/skill_read 取后备内容。不要把本机安装副本、dist 或发布镜像当提交源。

安装更新按公开包正式流程验证 doctor/目标客户端；本机源码构建、服务已部署、npm已分发是三个事实。2026-10-14增量未重发npm。文档治理 DRI、各Skill/工具域Owner与定期巡检机制尚需团队落实；当前没有凭本文代行发布或额外审批的规则。

## MD 计划指导与持续开发的维护

当前真源为 [SOP计划契约](../../sop/Description/contracts.md)和[维护入口](../../sop/Description/development.md)，一期实现已接线，集成/现场验收另核定。文件树普通MD plan是唯一入口；独立进度工作台/命令、正文JSON和旧活跃工具合同已移除。指导与持续开发是共同目标，MD承载意图/可读进展，内部BatchProgress保持结构化。可选总体引用只在正文实际ID/链接中表达，本期不新增父元数据/强制默认计划。

相关改动继续同批维护：

- Max/Mini 的公共会话/能力协议、batch 与停止/恢复语义；不把单引擎能力写成共有能力。
- Bridge单一plan_host bind_plan的bind/status/detach、owner/engine/session索引、Web Locks及本地pendingPlanSync；unknown先读原operation，不把本地恢复写成跨设备共享。
- 计划read/stage及artifact CAS/receipt调用方；自动投影只更新标记Markdown执行区，人工意图变化先核冲突；Browser-only绑定不公布成stdio工具。
- Browser-only create_plan的path/source/expectedAbsent与显式plan类型、真实ID/保存读回及原Outbox恢复；已有路径拒绝覆盖/改型，普通Write仍默认requirement，不按文件名推类型。
- TodoWrite普通MD requirementSource、选定requirementIds和本地requirementAllocations；源/目标分别verify，完整账本/pending不由正文重建。
- locode的sop-plan-guidance、durable-task/business-delivery、验收references/模板及分发检查；可跳过提醒，无强制本体/过程实例。
- SOP当前合同、ShenBi架构/遗留；[testing](testing.md)保留历史范围，本期[SOP矩阵](../../sop/Description/testing.md)与[执行记录](../../sop/process/01-sop-phase-one-plan.md)另记新结果。

正常小批持久化不中断send，真实checkpoint/用户停止/策略限制另处理；恢复由用户继续原会话。关闭页面后台续跑永久不在需求中，不加worker/checkpoint服务或旧格式兼容路径。定向测试、服务部署、真实模型长期运行与净收益分别报告，代码接线不自动证明全部验收。

规划请求（研发框架/方案/计划）在共享Skill指导与locode入口路由到SOP，选择本体仍保留该路线；纯本体局改不扩成完整项目。相关ontology入口区分选定草稿的评审/hash/revisions与published discovery，不加入通用发布硬门禁，也不绕过实际生成/发布工具的证据要求。
