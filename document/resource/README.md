# 数据资源与元数据

数据服务、数据库ER、共享表草稿、物理发布、元数据、字典/规则/权限表达式及资源事务统一归本领域。读取顺序为 [架构](Description/architecture.md) → [合同](Description/contracts.md) → 对应专题。

| 专题 | 文档 |
| --- | --- |
| 共享草稿/元数据/物理库与Diff | [三方比对](Description/schema-comparison.md) |
| 字段生成/引用/字典/系统选择器 | [元数据行为](Description/metadata-behavior.md) |
| 逻辑删除、版本控制 | [表配置](Description/table-flags.md) |
| 人员/机构权限表达式 | [独立DSL](Description/permission-expressions.md) |
| 事务、连接池与提交结果 | [事务](Description/transactions.md) |
| 修改与验证 | [开发](Description/development.md)、[测试](Description/testing.md)、[遗留](backlog.md) |

操作步骤可从[资源配置](../app-development/resources.md)或[数据库设计](../app-development/database.md)开始。实现见[资源后端](../../locode-platform-core/src/main/java/net/locode/platform/resource/)与 [ER 编辑器](../../locode-www/packages/editor-plugins/database-er/)。资源关联与文档身份由[应用工作区](../application/README.md)维护。

## 设计决定与验证记录

| 要追溯的行为 | 对应记录 |
| --- | --- |
| 三方状态如何定义，哪些颜色、分组和错误提示做过现场走查 | [原始需求](process/sync-table-state.md) · [首轮方案与结果](process/table-structure-state-plan.md) · [状态配色现场验收](process/table-structure-state-live-acceptance-20261024.md) · [问题面板审核](process/table-design-problems-review-20261024.md) |
| 已保存设计如何更新来源，物理表缺失或移除成员时如何处理 | [来源快照刷新](process/table-design-source-refresh-20261029.md) · [缺表发布与移除设计表](process/table-missing-publish-removal-20261029.md) |
| 数据库发布失败、内置 H2 创建中断或目录未刷新 | [发布错误与批次处理](process/table-publication-feedback-2026-10-30.md) · [H2 重试与目录刷新](process/local-h2-design-recovery-20261106.md) |
