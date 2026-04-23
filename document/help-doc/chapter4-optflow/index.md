# 第四章 API接口逻辑编排（OptFlow）

API接口逻辑编排（OptFlow）是 Locode 低代码平台的核心运行引擎，负责将可视化编排的业务操作流（OptFlow）解析为可执行的运行时指令，协调数据在各操作节点之间的流转与处理。本章深入讲解 OptFlow 的架构原理、参数体系和所有操作节点的使用方法。

## 章节目录

| 序号 | 章节 | 说明 |
|------|------|------|
| 4.1 | [OptFlow概述与数据结构](./4.1-optflow-overview.md) | 操作流的执行引擎架构、节点与边的JSON结构、运行时数据模型、控制流（分支/循环/模块调用）的执行机制 |
| 4.2 | [节点参数提供方式（callParams）](./4.2-call-params.md) | 9种参数类型（常量、模板、变量、JSON字符串等）的完整规范、递归处理规则、运行时求值机制 |
| 4.3 | [动态SQL语句](./4.3-dynamic-sql.md) | 参数驱动SQL语法（ParamDriver SQL）、条件片段、预处理指令全表、与sqlQuery/sqlRun节点的集成方式 |
| 4.4 | [控制节点详解](./4.4-control-nodes.md) | start、results、branch、cycle、jumpCycle、finishCycle、callModule |
| 4.5 | [数据服务节点](./4.5-data-nodes.md) | 数据库操作（query、update、sqlQuery、sqlRun、sqlWrite、commit）、外部数据源（http、esQuery、esWrite、redisRead、redisWrite） |
| 4.6 | [数据处理节点](./4.6-transform-nodes.md) | 数据转换与计算（map、filter、append、assignment、check、stat、join、union、intersect、minus、compare、sort、sortAsTree、toTree、crossTable、interLine、defineData、script、encrypt、decipher、signature、desensitize） |
| 4.7 | [文件操作节点](./4.8-file-nodes.md) | 文件读写与转换（excelIn/Out、fileLoad/Save、report、toPdf、zip、csvRead/Write、objRead/Write、sqliteIn/Out等） |
| 4.8 | [系统功能节点](./4.9-system-nodes.md) | 平台内置服务（dictionary、notice、logWrite、logQuery、serialNumber、sessionData、workCalendar、unitFilter、userFilter、userManager、unitManager、userRoleM、userUnitM、userRoleQ、userUnitQ） |
| 4.9 | [工作流节点](../chapter5-workflow/5.5-optflow-workflow-nodes.md) | 工作流引擎集成节点（createFlow、submitFlow、taskList、taskManager、flowRuntime、flowStatus、flowDispatch、flowScript、viewFlow），详见第五章5.5节 |

## 节点分类说明

节点分类与代码目录 `locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/` 一致：

| 代码目录 | 章节 | 节点数量 |
|----------|------|:--------:|
| （控制流，无独立目录） | 4.4 控制节点 | 7 |
| `bizopt/data/` | 4.5 数据服务节点 | 11 |
| `bizopt/logic/` | 4.6 数据处理节点 | 22 |
| `bizopt/file/` | 4.7 文件操作节点 | 22 |
| `bizopt/system/` | 4.8 系统功能节点 | 15 |
| `bizopt/workflow/` | 4.9 → 第五章 5.5 | 9 |

## 相关代码位置

- 执行引擎：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java`
- API入口：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/RunOptApiImpl.java`
- 数据模型：`locode-platform-adaptor/src/main/java/net/locode/platform/dde/model/`
- 数据服务节点：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/`
- 数据处理节点：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/`
- 文件操作节点：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/`
- 系统功能节点：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/`
- 工作流节点：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/`
- 变量解析：`locode-platform-core/src/main/java/net/locode/platform/dde/utils/BizModelJSONTransform.java`
- SQL工具：`com.centit.support.database.utils.QueryUtils`（参数驱动SQL翻译引擎）
