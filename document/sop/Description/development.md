# SOP 第一期开发布线与维护

所属领域：sop。状态：第一期实现已接线，待集成验收。更新/代码核验：2026-10-15。目标合同见 [contracts](contracts.md)，过程与最终测试结果见 [执行计划](../process/01-sop-phase-one-plan.md)，未完成工作见 [backlog](../backlog.md)。

## 当前实现与所有者

| 能力                  | 代码真源                                                                                                                                                                                                                                             | 维护规则                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 可裁剪指导与计划模板  | [sop-plan-guidance](../../../locode-www/skills/locode/references/sop-plan-guidance.md)、[模板](../../../locode-www/skills/locode/assets/plan-template.md)                                                                                            | 六因素裁剪，按需建议，可跳过；专业细节不复制                                        |
| 文件树新建普通 plan   | [create-editor](../../../locode-www/packages/editor-core/src/create-editor.ts)                                                                                                                                                                       | docType=plan，多计划与目录保持，T01/核对 ID 示例，不提前猜业务                      |
| MD 任务/核对解析      | [planMarkdown](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/planMarkdown.ts)                                                                                                                                                        | 稳定 ID/依赖/诊断，进度声明不产生通过证据                                           |
| 计划读取与暂存        | [businessProgressService](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/businessProgressService.ts)、[definitions](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts)                                 | 公开名称 plan read/stage，共用 artifact CAS/receipt，无旧JSON合同                   |
| 本地绑定/同步/所有权  | [locodeBusinessProgressStore](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeBusinessProgressStore.ts)、[runtimeHost](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts)                       | 单 bind_plan action；先存真实 batch，pendingPlanSync，原会话/engine/owner/Web Locks |
| MD 来源与本地验收分配 | [TodoWrite](../../../locode-www/vendor/claude-lib/packages/core/src/tools/todo/createTodoWriteTool.ts)                                                                                                                                               | 真实 source/task/check ID，requirementAllocations 不进 MD，源/目标独立验证          |
| 入口与分发            | [Bridge 插件](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/plugin.tsx)、[宿主](../../../locode-www/apps/preview/src/preview-plugin-registry.tsx)、[Skills manifest](../../../locode-www/packages/locode-skills/src/manifest.mjs) | 文件树唯一用户入口，旧工作台/命令/活跃caller同步移除                                |

文件中的类名 BusinessProgress 延续内部投影职责，不表示仍有原 JSON 计划产品。普通计划正文自由读写；自动观测只更新指定 Markdown 执行进展区。可选总体关联在正文 ID/链接中表达，本期未加后端父字段/默认总体设置。

应用/模块规划请求先路由 locode 与 sop-plan-guidance，再按用户选择加载本体Skill。Browser新增计划走 `mcp__locode_plan_host__create_plan(path,source,expectedAbsent:true)`，显式创建plan并核实际ID/type/readback；普通Write的新MD默认requirement。创建拒绝已有路径且不改型，pending保存继续原ID/Outbox，不为补证另建。已有plan保留read/stage，创建计划不等于绑定或实施授权。选定已评审草稿与published discovery按各自合同使用，不把发布推广为所有生成的前置条件。

## 开发与持续运行规则

读取指定计划和当前基线后，显式选择任务，绑定根会话，分别登记完整 batch/scopes/真实验收分配。SOP 意向、规模、行业、熟悉度、风险、需求确定性只影响有用建议和核对，不设过程强制门禁。本体和完整章程不是前提。

专业工作仍遵循领域 validate/diff/stage/commit、独立原生读回与 verify。结果在本地先持久，计划后保存；正常批完成接下一批，不调用停止型 checkpoint。实际未决、授权、用户停止和引擎策略独立生效。

本地投影失败保留 pendingPlanSync 并提示，不能成为聊天、记账或无关工具的写前门槛；unknown 只读原 operation，仅保护原目标和真实依赖，不能为刷新补证重放工件。新 source 使用最新读基线，dirty 人工内容保护沿用宿主。所选任务意图或背景变化提示重读审阅，按用户当前指令处理受影响工作，不使整个会话或无关工作停摆；没有自动删除历史分母、撤销真实写入或全局多计划工件锁。

## 验证与分发

先运行 owning TypeScript、确定性回归和 browser-safe/export 检查，具体范围按 [testing](testing.md)。Skills 在 locode-www 执行 skills:check、内容验证与 owning 测试；资源真源只在代码中，document 不作产品输入。

服务部署按 [运行维护](../../operations/README.md)与根 AGENTS 工作流；构建、包分发、当前浏览器集成和真实模型验收分别报告。遇登录页先刷新 saved token，刷新后核接口身份；不以首页 HTTP200 为唯一证据。

第一期实现范围不含后台 worker、服务器 checkpoint、复杂过程实例/Schema、GateChecker、过程图或新审批服务。不为兼容旧方案保留双读写/别名/备用入口；已有用户正文、真实执行账本及原 pending/receipt 不因移除工作台而删除。

## 试点与投入

历史 S0–S4 与 3–4.5 人周预算不适用当前范围。后续按实际集成、模型/浏览器覆盖、提示维护和失败返工成本安排，不预支收益。真实试点至少两个迭代同时观察裁剪指导和连续开发；无改善先缩提示，不为了方法形式增加过程系统。
