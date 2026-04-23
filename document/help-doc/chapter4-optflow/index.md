# 第四章 API接口逻辑编排（OptFlow）

API接口逻辑编排（OptFlow）是 Locode 低代码平台的核心运行引擎，负责将可视化编排的业务操作流（OptFlow）解析为可执行的运行时指令，协调数据在各操作节点之间的流转与处理。本章深入讲解 OptFlow 的架构原理、参数体系和动态SQL机制。

## 章节目录

| 序号 | 章节 | 说明 |
|------|------|------|
| 4.1 | [OptFlow概述与数据结构](./4.1-optflow-overview.md) | 操作流的执行引擎架构、节点与边的JSON结构、运行时数据模型、控制流（分支/循环/模块调用）的执行机制 |
| 4.2 | [节点参数提供方式（callParams）](./4.2-call-params.md) | 9种参数类型（常量、模板、变量、JSON字符串等）的完整规范、递归处理规则、运行时求值机制 |
| 4.3 | [动态SQL语句](./4.3-dynamic-sql.md) | 参数驱动SQL语法（ParamDriver SQL）、条件片段、预处理指令全表、与sqlQuery/sqlRun节点的集成方式 |

## 模块关系概述

三个子章节构成了 OptFlow 引擎的核心知识体系：

- **OptFlow概述与数据结构**（4.1）：定义了操作流的整体执行框架。包括 `BizOptFlowImpl` 执行引擎如何通过 `runModule()` 循环驱动节点逐步执行，`BizModel` 如何作为中央数据存储在节点之间传递数据，以及分支、循环、模块调用等控制流的工作原理。这是理解后续章节的基础。
- **节点参数提供方式**（4.2）：建立在4.1的数据模型之上，详细说明每个节点的 `callParams` 如何在运行时被解析为实际值。`callParams` 是节点与 `BizModel` 之间的桥梁 -- 通过它，节点可以引用其他节点的输出数据、请求参数、会话信息等。所有操作节点（包括数据库节点、文件节点、HTTP节点等）的参数都遵循这套规范。
- **动态SQL语句**（4.3）：在 callParams 的基础上，专门阐述 sqlQuery 和 sqlRun 节点中的 SQL 语句如何通过参数驱动机制实现动态拼接。条件片段语法和预处理指令使得 SQL 能够根据运行时参数自动调整查询条件。

## 相关代码位置

- 执行引擎：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java`
- API入口：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/RunOptApiImpl.java`
- 数据模型：`locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/`
  - `BizModel.java` -- 中央数据存储（bizData + stackData）
  - `DataOptStep.java` -- 步骤调度器（节点栈 + 拓扑排序）
  - `DataOptContext.java` -- 运行时上下文（调用参数、调试信息、日志级别）
  - `OptNode.java` -- 节点描述（参数解析核心，`fetchValue()` 方法）
  - `LinkEdge.java` -- 边描述
  - `DataOptResult.java` -- 执行结果封装
- 变量解析：`locode-platform-core/src/main/java/net/locode/platform/dde/utils/BizModelJSONTransform.java`
- SQL操作节点：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/QuerySqlOperation.java`
- SQL工具：`com.centit.support.database.utils.QueryUtils`（参数驱动SQL翻译引擎）
