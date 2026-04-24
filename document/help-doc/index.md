# Locode 低代码研发平台 - 研发指南

## 目录

### [第一章 数据资源配置](./chapter1-resource/index.md)

| 章节 | 文件 | 说明 |
|------|------|------|
| 1.1 | [数据库与服务](./chapter1-resource/1.1-database-service.md) | 数据库连接、HTTP服务、Redis、ES、Kafka等外部资源的配置与管理 |
| 1.2 | [数据字典](./chapter1-resource/1.2-data-dictionary.md) | 数据字典的设计与使用，包括树形字典、多语言支持 |
| 1.3 | [校验规则](./chapter1-resource/1.3-check-rule.md) | 校验表达式的语法规范、内置函数参考 |
| 1.4 | [权限表达式](./chapter1-resource/1.4-role-formula.md) | 权限表达式的语法规范、机构表达式、组合运算 |

### [第二章 数据库设计](./chapter2-database/index.md)

| 章节 | 文件 | 说明 |
|------|------|------|
| 2.1 | [表结构设计概述](./chapter2-database/2.1-table-design.md) | 表结构设计的JSON格式、字段类型映射、关联关系定义 |
| 2.2 | [元数据管理](./chapter2-database/2.2-metadata.md) | 元数据表结构（MetaTable/MetaColumn）、字段属性、引用与校验规则 |
| 2.3 | [表结构发布](./chapter2-database/2.3-table-publish.md) | 表结构的发布流程、DDL生成、关联关系同步 |

### 第三章 页面配置（暂缓）

> 页面配置相关文档待后续补充。

### [第四章 API接口逻辑编排（OptFlow）](./chapter4-optflow/index.md)

| 章节 | 文件 | 说明 |
|------|------|------|
| 4.1 | [OptFlow概述与数据结构](./chapter4-optflow/4.1-optflow-overview.md) | 操作流的整体结构：节点与边的定义、执行引擎原理 |
| 4.2 | [节点参数提供方式（callParams）](./chapter4-optflow/4.2-call-params.md) | 9种参数类型（常量、模板、变量、JSON等）的详细规范 |
| 4.3 | [动态SQL语句](./chapter4-optflow/4.3-dynamic-sql.md) | 参数驱动SQL语法、条件片段、预处理指令 |
| 4.4 | [控制节点详解](./chapter4-optflow/4.4-control-nodes.md) | start、results、branch、cycle、jumpCycle、finishCycle、callModule |
| 4.5 | [数据服务节点](./chapter4-optflow/4.5-data-nodes.md) | 数据库操作（query、update、sqlQuery、sqlRun、sqlWrite、commit）+ 外部数据源（http、esQuery、esWrite、redisRead、redisWrite） |
| 4.6 | [数据处理节点](./chapter4-optflow/4.6-transform-nodes.md) | map、filter、append、assignment、check、stat、join、union、intersect、minus等 |
| 4.7 | [文件操作节点](./chapter4-optflow/4.8-file-nodes.md) | excelIn/Out、fileLoad/Save、report、toPdf、zip等 |
| 4.8 | [系统功能节点](./chapter4-optflow/4.9-system-nodes.md) | dictionary、notice、logWrite、serialNumber、userFilter等 |
| 4.9 | [工作流节点](./chapter5-workflow/5.5-optflow-workflow-nodes.md) | createFlow、submitFlow、taskList等（详见第五章5.5节） |

### [第五章 工作流引擎](./chapter5-workflow/index.md)

| 章节 | 文件 | 说明 |
|------|------|------|
| 5.1 | [工作流概述与数据结构](./chapter5-workflow/5.1-workflow-overview.md) | 流程定义JSON格式、节点类型、流转规则 |
| 5.2 | [流程定义与发布](./chapter5-workflow/5.2-flow-define.md) | 流程草稿保存、版本管理、发布流程 |
| 5.3 | [流程运行与任务管理](./chapter5-workflow/5.3-flow-engine.md) | 创建实例、提交节点、分支汇聚、待办查询、任务委托 |
| 5.4 | [流程管理与运维](./chapter5-workflow/5.4-flow-admin.md) | 暂停/激活/终止、回退/撤回、加签、版本迁移 |
| 5.5 | [流程 API 组件（OptFlow 工作流节点）](./chapter5-workflow/5.5-optflow-workflow-nodes.md) | OptFlow 中 9 个工作流节点的详细说明：createFlow、submitFlow、taskList、taskManager、flowRuntime、flowStatus、flowDispatch、flowScript、viewFlow |

---

## 附录

- [附录A：校验表达式内置函数参考](./appendix/appendix-a-embed-functions.md)
- [附录B：OptFlow节点完整清单](./appendix/appendix-b-node-list.md)
- [附录C：查询参数语义后缀参考](./appendix/appendix-c-query-param-suffix.md)
