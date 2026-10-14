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

后端 `core/resource`，前端 `editor-plugins/database-er`；资源关联与文档身份见 [application](../application/README.md)，DDE数据范围见 [dde](../dde/README.md)。
