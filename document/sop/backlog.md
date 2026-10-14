# SOP 唯一遗留工作

更新日期：2026-10-14。状态：第一期实现、自动化及本地入口/资源验证完成，真实模型验收与试点待完成。方案/执行及本轮测试结果在 [实施计划](process/01-sop-phase-one-plan.md)，当前合同在 [contracts](Description/contracts.md)。不将历史隔离测试或构建自动视为新流程现场验收。

## SOP-01 第一期集成与真实持续开发验收

类型/状态：待验收。当前事实：普通MD模板/六因素指导、plan read/stage、root计划绑定、IndexedDB完整batch与pendingPlanSync、原会话索引和Web Locks保护已实现；旧工作台/命令/JSON计划合同已移除。

已完成范围：本地Node Agent构建/更新，IDE入口及真实Skill/模板读取，Browser-stdio定向协议、公开导出、确定性故障及并发恢复回归。未完成范围：Max/Mini各自真实模型多批及实际业务刷新/中断恢复、长期运行最终结果；其它环境发布未在本次执行。本文件不预填长期压力通过。

下一步：固定真实计划/任务与当前授权小切片，按 [testing](Description/testing.md)核工件及MD两次保存、未知只读原receipt、手工修改、重复send和原会话继续。先确定性故障注入，再实际Browser/模型；不重放历史业务。

验收：至少两到三批、两个实际相关领域，逐批真实保存/读回/verify后持续推进；MD失败只补同步；无双派发/unknown重放；身份/原engine/session保持，暂停由用户继续恢复。背景/任务变更冲突可评审，原证据/pending不删除。

代码：[计划服务](../../locode-www/vendor/claude-lib/packages/locode-mcp/src/businessProgressService.ts)、[本地绑定](../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeBusinessProgressStore.ts)、[runtimeHost](../../locode-www/vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts)、[Skill](../../locode-www/skills/locode/SKILL.md)。

## SOP-02 双核心试点与内容维护

类型/状态：待试点。当前事实：指导模板及恢复机制已有实现，没有两个自然迭代的净收益证据；owner、试点条件和成本记录待安排。

下一步：选择真实模块/存量迭代，同时使用裁剪指导和连续开发，记录指导/MD维护/失败返工/续接/模型环境成本。总体关联仅正文ID/链接，独立局部计划允许；无本体/跳过建议仍可专业开发。

验收：两个迭代无新增严重遗漏/权限问题，维护负担可接受，实际成本/收益可解释。未取得指标不判净收益，采纳率和勾选数不评分；无改善先缩提示或停止扩展。

## 明确边界

关闭页面后的后台续跑现在及以后均不需要；不建设worker、服务器checkpoint、过程元模型/门禁/设计器或第二个证据中心。父计划typed元数据、强制应用默认计划及跨设备所有权不属于本期实际合同。多计划重合对象沿native CAS，不宣称全局对象锁。

旧S0–S4及3–4.5人周估计不再适用；历史说明可从Git `b9177d40d`检索，无兼容入口/双格式。原用户正文、执行账本及原未知操作继续保存；新格式不自动关闭ShenBi历史样例和真实恢复覆盖遗留。
