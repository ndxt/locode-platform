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

在 locode-www：`pnpm skills:check`、`node skills/locode/scripts/validate-skill-content.mjs skills`、`pnpm --filter @locode2/skills test`。组件/Gateway/Flow contract 改动再运行 `pnpm skills:check-contracts`，算子注册、合同与执行fixture对齐另执行 `pnpm dde:operators:check`；AI节点参考从合同生成，不再维护独立手写描述清单。

在 vendor/claude-lib：拥有包的 `pnpm ... check/test`，跨公开入口另做 `check:browser`、构建与 `test:exports`。MCP 入口改动检查内部 `@local/claude-code-agent-locode-mcp` 与公开 `@locode2/mcp`；client 配置检查 `apps/preview/src/locode/codex-mcp-setup.ts` 及测试。重建与测试不要并跑会清理的 dist。

现有测试目录链接[验证](testing.md)；不能用 skipTests 打包当测试通过。同步后重启按根 AGENTS 的 core强制install/backend强制package/frontend frozen install，登录页先刷新 saved token 恢复；普通文档清理不用重启当前服务。

## 分发与治理边界

仓库 Skills 真源是 `locode-www/skills`。外部安装目录由 `@locode2/skills` 管理；浏览器 `skill://` 与 stdio `locode://skills/` 读取同一 bundle。添加 MCP 配置或运行 serve 不等于安装原生 Skills，未安装时通过资源/skill_read 取后备内容。不要把本机安装副本、dist 或发布镜像当提交源。

流程业务接入变更需联动 `locode-flow` 的交互节点与审批引用、`locode-api` 的接入配方，以及 `locode-page` / `locode-react-page` 的页面入参指引；页面技能按需链接流程合同，不重复维护整套规则。办理页示例通过 `scripts/generate-approval-skill-examples.mts` 从脚手架生成，并用 `--check` 检查漂移。开发服务的技能正文可实时读取 canonical；Vite 清单更新不强制刷新正在运行的 Agent，已打开页面需在任务结束后安全刷新才能取得新清单，详见 [技能包说明](../../../locode-www/packages/locode-skills/README.md)。

本机受管理的11个Skill目录更新前，先完整备份并列出用户自定义差异，再用现有sync替换目录；不要手工覆盖未管理目录，也不新增清理模式。安装更新按公开包正式流程验证 doctor/目标客户端；本机源码构建、服务已部署、npm已分发是三个事实。2026-10-14增量未重发npm。文档治理 DRI、各Skill/工具域Owner与定期巡检机制尚需团队落实；当前没有凭本文代行发布或额外审批的规则。

## MD 计划指导与持续开发的维护

当前边界见 [SOP 合同](../../sop/Description/contracts.md)。普通 MD 写目标、分工、研发/审核/测试、进度与问题；开发者自行执行或明确委托 ShenBi。指导与持续开发保留，但不依赖计划绑定、任务意图摘要、机器编号映射、专用计划工具或自动投影/双保存。

相关改动继续维护同一现行合同：

- Max/Mini 公共会话、能力、停止/继续与现有执行记录；不将单引擎能力写为共有能力。
- 普通文件 Read/Edit/VFS 保存、原生 file_read、CAS/权限及原操作未知保护；不改历史账本、未消费输入或业务数据。
- Browser-only create_plan 的 path/source/expectedAbsent、显式 plan 类型和真实保存读回；已有路径拒绝覆盖/改型，普通 Write 仍默认 requirement。
- 领域验证及真实工件/依赖检查；MD 内容和编号不制造机器通过，也不要求将计划注册为验收目标。
- locode 的 SOP/durable/business/acceptance 资源与模板、活跃工具和相关测试；无绑定/自动进度 caller、别名或兼容执行路径。
- 当前文档和唯一 backlog 同步；[testing](testing.md) 保留历史覆盖，本轮范围取 [SOP 矩阵](../../sop/Description/testing.md)，结果见 [执行计划](../../sop/process/01-sop-phase-one-plan.md)。

明确委托后持续完成当前范围的研发、审核和测试，在约定节点更新普通 MD；普通进度记录不停止，不逐批等待继续或默认强制二次保存。机器需求解析/ID分配和模型停止入口同批从源码、提示词、Skills、导出与测试移除；技术持久化、真实目标 checks/dependencies 与原生验收保留。实际审核要求、权限、用户停止和引擎限制仍有效。恢复由用户继续原会话，不全量扫描或重绑，不建后台 worker/检查点服务。

应用/模块规划请求仍保留 locode/SOP 路由，选择本体时按实际草稿评审/hash/revisions 或 published 合同处理；纯本体局改不扩成完整项目。普通规划不设通用本体发布前置，也不绕过原生生成/发布的证据要求。

## 已有优化的维护入口

取消链、目录环拒绝、Skills 本体按需路由/DB工具名、读取错误分类、DB按需发现、同操作静态校验复用和无效循环脱困均已实现。后续已补齐选定单表的关系定向读取、已有正文的投影复用，具体边界见[上下文](context.md)。R07按用户决定保留可取消的持续重连，不实施累计断网上限；剩余发现开销先测量，Skills缓存和本体选定子集治理不在本批实施范围。当前进度见[改进进度](../process/promote/progress.md)，不沿用10/20的暂缓清单推断现状。

维护真实接口及相关回归：`client.ts` → per-invocation `LocodeArtifactService` → 普通工具/typed Page/API/成果核验；DB session state 共享 reviewed generation、poison 与 metadata epoch，所有 signal-bound pending 保留实例隔离；Stage/unknown 的原身份不变。新增 adapter 要履行取消合同，不能仅在等待前后检查，或以竞速结束已派发写入替代真实回执。

`toolLoopGuard.ts` 的语义投影只用于循环判断，原工具内容和存储历史不修改。继续按现有宿主生命周期释放 UI owner，严禁停止后另起 send、缓存取消错误污染其它调用，或将循环诊断当作业务验收。
