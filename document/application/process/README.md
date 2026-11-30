# 应用领域过程记录

本目录保存方案权衡、评审清单、实施过程、现场诊断及测试验收记录。保留原时间、范围、证据和限制；其中的旧建议、代码行号及“当前/待实现”措辞只描述记录时点，不构成现行规范、操作授权或全量验收结论。

最终规范与说明从[应用领域入口](../README.md)进入，未完成事项统一维护在 [backlog](../backlog.md)。整理过程文档时提取仍有效规则到 `Description/`，修复双向链接；不为归档重新执行、重放或删除历史操作，也不把过程记录中的临时清理授权作为长期操作规则。

## 导入与内容交换

| 问题 | 决定与证据 |
| --- | --- |
| 为什么引入来源映射和执行边界 | [整改方案](version-exchange-remediation-plan.md) · [65 项导入阻塞评审](import-blockers-review.md) · [合同评审笔记](version-contract-review-notes.md) · [写入边界评审](version-write-boundaries-review.md) |
| 导入预检、绑定和保留项如何核验 | [两次导入与绑定对比](version-workbench-import-ui-acceptance-2026-10-29.md) · [预检与分页走查](import-review-ux-2026-10-29.md) · [保留项统计](import-retention-summary-2026-10-29.md) |
| 导入期间怎样适配目标表、角色与字典 | [目标表核验和续办](import-target-adaptation-2026-10-30.md) · [角色与字典引用](import-reference-resolution-2026-10-30.md) · [来源身份和自动发布改进](import-optimization-2026-11-01.md) |
| 导入页内是否直接执行批量 DDL | [历史候选方案](import-schema-publication-plan-2026-10-30.md)。现行操作由导入页打开对应表结构文档，用户在设计器中发布；决定见[应用待办 APP-10 说明](../backlog.md)。 |

2026-10-29 的截图、原始页面文本、绑定清单 JSON 与比较结果随当次验收保存。按[两次导入](assets/2026-10-29-import-acceptance/)、[保留项统计](assets/2026-10-29-import-retention/)和[预检与分页](assets/2026-10-29-import-review-ux/)查找，各组的场景、期望值与限制在上表对应报告中说明。

## Git、工作台与文件恢复

| 问题 | 决定与证据 |
| --- | --- |
| 恢复草稿或发布版本会改写哪些对象 | [新基线保存和 Tag 恢复](git-version-acceptance-2026-11-04.md) · [修改、删除、新增后的恢复](git-destructive-restore-2026-11-04.md) · [Git 运行维护记录](application-operations-notes.md) |
| 归档怎样存储配置和项目内容 | [配置文件按原生 ID 命名](git-config-id-paths-2026-11-04.md) · [紧凑归档目录](git-compact-archive-2026-11-04.md) · [各次版本验收与范围](version-validation-records.md) |
| 工作台页签、查看与保存冲突如何复验 | [工作台页面](version-workbench-pages-validation.md) · [临时和固定页签](version-workbench-preview-tabs-validation.md) · [同步恢复](sync-recovery-validation.md) · [文件冲突](file-conflict-resolution-2026-11-01.md) · [各类文件保存](file-save-consistency-2026-11-02.md) |

## 运行设置和历史状态

[业务助手框架设计与实施计划](framework-assistant-plan.md)保留模板更名、试用版实施取舍、带范围的验证记录和后续设计。配置框架或核对实际开页与补参行为，请查[运行说明](../Description/access-and-runtime.md#业务助手框架试用版)。

应用入口的设计与实测见[访问与运行](access-and-runtime-plan.md)，操作日志的旧机制与修正项见[日志评审](business-logs-review.md)。[整理前的遗留登记](application-backlog-review.md)保留当时未关闭项及恢复线索，下一步工作从[现行待办](../backlog.md)选取。

同一主题的新记录应说明来源基线、实际执行范围和未执行项。测试计数、环境、操作 ID、原始失败与成功回执应记录在这里；`Description/testing.md` 只维护可复用方法和覆盖要求。
