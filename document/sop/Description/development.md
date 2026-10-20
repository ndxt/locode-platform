# SOP 实现与维护

所属领域：sop。更新：2026-10-20。当前收敛工作见 [实施计划](../process/01-sop-phase-one-plan.md)，唯一状态入口为 [backlog](../backlog.md)。

本轮已合并至 `363e58878`，完成活动加载、规定重建/依赖安装及本机Skills同步；原会话恢复与保全的限定结果见 [testing](testing.md#本轮活动加载与保全2026-10-20363e58878)，保留首次维护中止及缓存/本地revision差异，不写全库字节相等，也不以加载代替模型效率或全部业务验收。已删除机器 Markdown 需求解析/ID 分配和模型可调用的停止控制，普通进度记录与技术存储不再结束运行。当前完整委托持续推进，旧账本仅在相关目标需要时查阅，不控制无关新请求。

## 维护职责

| 能力           | 真源                                                                                                                                                                         | 维护要求                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 裁剪与自主选择 | [指导](../../../locode-www/skills/locode/references/sop-plan-guidance.md)、[模板](../../../locode-www/skills/locode/assets/plan-template.md)                                 | 普通 MD，按实际工作删减；没有固定阶段政策/编号门槛                            |
| 计划创建       | [editor core](../../../locode-www/packages/editor-core/src/create-editor.ts)、[runtimeHost](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts) | 保留显式 plan 类型、真实 ID、expectedAbsent、原生保存和读回                   |
| 普通文档读写   | workspace/VFS 与 [artifactService](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.ts)                                                         | Read/Edit/保存/原生读回，保留 CAS、人工正文和未知操作语义                     |
| 连续开发与恢复 | [Max core](../../../locode-www/vendor/claude-lib/packages/core/src/runtime)、[Mini](../../../locode-www/packages/agent-pi/src/runtime.ts)、原会话宿主                        | 延续现有模型/工具循环、会话历史、内部执行记录、权限和真实校验；不依赖计划绑定 |
| 领域交付与验证 | [业务指引](../../../locode-www/skills/locode/references/business-delivery-workflow.md)、领域 Skills                                                                          | 开发、审核、测试与进度更新按明确委托执行，实际结果与 MD 表述分开              |

移除专用计划读/暂存/验收工具、绑定与按计划自动换会话、任务意图摘要/机器映射、MD 自动投影和写账本后的双保存协调。所有活跃 caller、工具描述、资源测试和合同一起替换，不保留别名/备用入口。同时删除机器 Markdown 需求解析/ID 分配及模型可调用的停止入口。普通文档创建、真实目标检查与依赖、权限/CAS 和原生验收保留；技术存储 checkpoint 只是内部持久化，不构成可调用停止工具。

## 现有数据保护

不修改活动试点正文/账本/输入队列，不清除未知原操作，不重放业务，不从 MD 重建执行事实。保留旧 pending 的实际操作身份和窄目标保护；结果通过原生操作事实处理，不能靠 SOP 状态或全局继续前扫描制造通过。

数据库目标仍以当前应用原生候选和明确会话确认核实际 ID，权限等待后、真正写前的校验保留。普通计划只是任务输入，不能替代真实目标授权或版本。

## 检查与交付

资源真源在 locode-www/skills，产品不从 document 读取合同。内容检查、资源/调用方回归、受影响包类型/构建和 browser/export 边界按实际范围执行；命令和限制见 [testing](testing.md)，不能以旧结果填新简化通过。

本轮仅在隔离工作区实施；合并/活动加载需要安全窗口并遵守根 AGENTS 的重建、依赖安装和恢复核验。用户草稿及最新实际会话、文档和业务验收事实均须保留。经理M统计已有用户真实确认验收，具体边界见 testing；不据此推定全部业务完成，不重复发修复或自动续跑。

后台 worker、服务器检查点服务、过程引擎、阶段状态机、计划绑定和自动机器进度区不列为后续欠项。领域平台和业务试点问题分别维护，避免为了 SOP 形式扩建系统。
