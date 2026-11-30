# Locode 全局领域知识库

从 Locode 首页 `/home` 进入领域中心 `/specialty`。访客可匿名检索并浏览已发布知识，维护者可在网页或经授权的外部 MCP 客户端维护知识。项目人员可在版本发布页通过 ShenBi 整理、提交并查看知识申请。研发过程中，ShenBi 按开发人员本次要求检索公开条目，项目工件按原有权限保存。

每条知识以稳定的 `entryId` 检索和阅读当前公开正文。Git 同一路径的提交历史可供追踪变更。Elasticsearch 每个当前条目保留一份文档，五张领域表管理当前目录、编修与发行记录，受限证据单独归档。本机试点先完成了[当前条目切换](process/current-catalog-cutover-20261126.md)，随后使用已发布的 2,174 条知识[重建引用级检索索引](process/source-evidence-20261127.md#共享试点部署)。

## 功能与规则

| 阅读目的 | 文档 |
| --- | --- |
| 了解知识属于谁，怎样按分类和客户类型检索，以及谁可以直接发布 | [领域中心功能说明](Description/product.md) |
| 用 ShenBi 从项目文件或附件生成知识，继续编辑草稿并提交审核 | [项目操作步骤](Description/product.md#将项目知识提交审核) · [草稿与正式申请存在哪里](Description/domain-knowledge-storage.md#5-项目草稿与正式申请) |
| 判断哪些材料可以独立成条，怎样保留来源、处理重复项和核验覆盖范围 | [领域知识成条标准](Description/authoring-standard.md) |
| 查条目和来源卡的字段、类型、适用性、版本关系与完整样例 | [领域知识结构](Description/domain-knowledge-structure.md) |
| 查五表、公开 Git、受限归档和 ES 分别存什么，发行、撤回及恢复时以哪份记录为准 | [领域知识存储方案](Description/domain-knowledge-storage.md) |
| 查增量发布、全文检索与迁移的实现合同 | [容量整改详细方案](Description/catalog-persistence-design.md) · [五表结构、行数与留存规则](Description/relational-schema.md) · [专用索引 mapping](Description/elasticsearch-index.md) |
| 查三种更新方式的权限和成本，以及现行接口与二期项目投稿 | [更新入口与人工维护取舍](Description/domain-knowledge-design.md#领域中心的三种更新入口) · [详细设计](Description/domain-knowledge-design.md) |
| 配置 Git 和维护权限、连接外部 Agent，验证当前正文和公开依据，或排查发行中断 | [运行与授权](Description/operations.md) |

## 过程记录

两期的交付范围与验收条件见[分步实施计划](process/domain-knowledge-roadmap.md)。试点记录、项目入库结果及投入研究收录在[过程资料索引](process/README.md)。

长期有效的规则和功能说明维护在 `Description/`。阶段工作结束后可按需归档或清理 `process/` 中的资料，同步更新过程索引。
