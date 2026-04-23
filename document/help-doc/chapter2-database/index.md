# 第二章 数据库设计

本章介绍 Locode 低代码平台的数据库表结构设计、元数据管理以及表结构发布机制。平台采用**设计时与运行时分离**的架构：表结构设计数据保存在 `F_TABLE_STRUCT` 表中，发布后生成运行时元数据保存在 `f_meta_table`、`f_meta_column`、`f_meta_relation` 表中，供 ORM 框架和数据权限模块使用。

## 章节目录

| 章节 | 文件 | 说明 |
|------|------|------|
| 2.1 | [表结构设计概述](./2.1-table-design.md) | 应用模块中表结构设计的 `tableDesignJson` 格式规范，包括表节点、关联关系、字段类型映射 |
| 2.2 | [元数据管理](./2.2-metadata.md) | 运行时元数据的完整结构：MetaTable、MetaColumn、MetaRelation 实体的字段属性与业务逻辑 |
| 2.3 | [表结构发布](./2.3-table-publish.md) | 表结构从设计到发布的完整流程：状态流转、DDL 生成、关联关系同步 |

## 核心概念

- **TableStruct**（`F_TABLE_STRUCT`）：设计时的表结构实体，存储表基本信息与字段定义的 JSON 数据。
- **MetaTable**（`f_meta_table`）：运行时元数据实体，由 TableStruct 发布后生成，供平台 ORM 和通用查询使用。
- **MetaColumn**（`f_meta_column`）：字段级元数据，包含类型映射、引用关系、校验规则、脱敏配置等。
- **MetaRelation**（`f_meta_relation`）：表间关联关系元数据，记录父表主键与子表外键的列映射。
