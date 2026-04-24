# 第一章 数据资源配置

数据资源配置是 Locode 低代码平台的基础模块，负责管理平台运行所需的外部资源、数据标准、校验规则和权限表达式。本章涵盖以下四个子章节：

## 章节目录

| 序号 | 章节 | 说明 |
|------|------|------|
| 1.1 | [数据库与服务](./1.1-database-service.md) | 外部资源的统一配置与管理，包括数据库连接、HTTP 服务、Redis、ElasticSearch、Kafka、RabbitMQ 等 |
| 1.2 | [数据字典](./1.2-data-dictionary.md) | 数据字典的设计与使用，支持树形结构、多语言、分类管理 |
| 1.3 | [校验规则](./1.3-check-rule.md) | 数据校验表达式的语法规范、内置函数体系及与元数据字段的关联 |
| 1.4 | [权限表达式](./1.4-role-formula.md) | 权限表达式的完整语法，包括机构过滤、角色匹配、层级运算和组合逻辑 |

## 模块关系概述

四个子模块在平台中协同工作，构成数据资源层的基础：

- **数据库与服务**（DataService）：作为最底层的基础设施配置，为元数据表（MetaTable）提供数据库连接信息。`MetaTable.serviceId` 字段直接引用 `DataService.serviceId`，建立表结构与数据库资源的关联。
- **数据字典**（DataDictionary）：为元数据字段（MetaColumn）提供标准化取值范围。当 `MetaColumn.referenceType = "1"` 时，`referenceData` 字段指定数据字典的 `catalogCode`，用于字段值的下拉选择和数据校验。
- **校验规则**（DataCheckRule）：为元数据字段提供数据验证能力。`MetaColumn.checkRuleId` 引用具体的校验规则，`MetaColumn.checkRuleParams`（JSONObject 类型）提供规则运行时所需的参数映射。
- **权限表达式**（RoleFormula）：在工作流节点配置中使用。节点的 `unitExp`（机构表达式）和 `powerExp`（权限表达式）字段通过权限表达式语法定义流程参与人范围。

## 相关代码位置

- 实体类（PO）：`locode-platform-core/src/main/java/net/locode/platform/resource/po/`
- 数据访问层（DAO）：`locode-platform-core/src/main/java/net/locode/platform/resource/dao/`
- 服务层（Manager）：`locode-platform-core/src/main/java/net/locode/platform/resource/service/`
- 控制器（Controller）：`locode-platform-core/src/main/java/net/locode/platform/resource/controller/`
- 校验工具：`locode-platform-core/src/main/java/net/locode/platform/resource/utils/DataCheckResult.java`
- 内置函数定义：`locode-ai-support/src/main/resources/prompt/funcDesc.md`
- 权限表达式语法：`locode-ai-support/src/main/resources/prompt/roleFormula.md`
