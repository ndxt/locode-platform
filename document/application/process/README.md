# 应用领域过程记录

本目录保存方案权衡、评审清单、实施过程、现场诊断及测试验收记录。保留原时间、范围、证据和限制；其中的旧建议、代码行号及“当前/待实现”措辞只描述记录时点，不构成现行规范、操作授权或全量验收结论。

最终规范与说明从[应用领域入口](../README.md)进入，未完成事项统一维护在 [backlog](../backlog.md)。整理过程文档时提取仍有效规则到 `Description/`，修复双向链接；不为归档重新执行、重放或删除历史操作，也不把过程记录中的临时清理授权作为长期操作规则。

| 主题 | 过程记录 |
| --- | --- |
| 版本与内容交换整改 | [代价评估、差异与整改计划](version-exchange-remediation-plan.md) |
| 导入阻塞处理 | [65 项完整评审与决定](import-blockers-review.md) |
| 版本验证 | [各次测试、部署及验收](version-validation-records.md) |
| Git 保存、发布与恢复 | [2026-11-04 新基线保存、Tag 恢复及原草稿恢复验收](git-version-acceptance-2026-11-04.md) |
| Git 破坏后恢复 | [2026-11-04 修改、删除、新增后的开发提交与正式 Tag 恢复验收](git-destructive-restore-2026-11-04.md) |
| Git 配置文件命名 | [2026-11-04 配置归档按原生 ID 命名及夹具整理](git-config-id-paths-2026-11-04.md) |
| Git 紧凑归档目录 | [2026-11-04 角色、配置与资源聚合及导入导出同步](git-compact-archive-2026-11-04.md) |
| 工作台独立页签 | [自动检查及浏览器验收边界](version-workbench-pages-validation.md) |
| 工作台页签纠正 | [单击临时、双击固定及界面验证](version-workbench-preview-tabs-validation.md) |
| 工作台与两次模块导入 | [2026-10-29 浏览器验收及目标绑定对比](version-workbench-import-ui-acceptance-2026-10-29.md) |
| 导入预检与交互简化 | [2026-10-29 自动更新、批量确认、核验提示及分页复验](import-review-ux-2026-10-29.md) |
| 导入保留项分类 | [2026-10-29 三类统计、对象原因及回执明细验收](import-retention-summary-2026-10-29.md) |
| 导入内表结构发布 | [2026-10-30 批量发布候选方案（暂不实施）](import-schema-publication-plan-2026-10-30.md) |
| 目标表适配与导入续办 | [2026-10-30 已发布目标结构核验、页签状态及下一步反馈](import-target-adaptation-2026-10-30.md) |
| 角色、字典与引用提示 | [2026-10-30 角色处理、字典创建及租户内置条目合并](import-reference-resolution-2026-10-30.md) |
| 导入映射与发布优化 | [2026-11-01 来源身份持久化、选择恢复、分阶段加载及自动发布](import-optimization-2026-11-01.md) |
| 版本合同整理 | [合同评审与历史核对](version-contract-review-notes.md) |
| 写入入口治理 | [写边界盘点与接线评审](version-write-boundaries-review.md) |
| 访问与运行 | [配置方案、实施步骤与验收](access-and-runtime-plan.md) |
| 业务日志 | [旧机制分析与修正清单](business-logs-review.md) |
| 版本运行维护 | [部署、凭据与一次性环境操作说明](application-operations-notes.md) |
| 工作区恢复 | [同步修复与验证说明](sync-recovery-validation.md) |
| 文件冲突处理 | [2026-11-01 单人编辑状态、两种选择与数据库画布回写修正](file-conflict-resolution-2026-11-01.md) |
| 各类文件保存一致性 | [2026-11-02 共用保存确认、恢复及旧状态回写核对](file-save-consistency-2026-11-02.md) |
| 遗留事项整理 | [整理前条目、关闭事实和恢复线索](application-backlog-review.md) |

同一主题的新记录应说明来源基线、实际执行范围和未执行项。测试计数、环境、操作 ID、原始失败与成功回执应记录在这里；`Description/testing.md` 只维护可复用方法和覆盖要求。
