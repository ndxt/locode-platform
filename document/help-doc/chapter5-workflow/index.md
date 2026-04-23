# 第五章 工作流引擎

工作流引擎是 Locode 低代码平台的核心业务编排模块，负责流程的定义、发布、运行和全生命周期管理。工作流引擎支持多种节点类型（人工审批、自动执行、分支路由、并行汇聚、子流程等），提供完整的流程运行时控制能力，包括实例创建、节点提交、分支流转、超时预警、回退撤回、加签知会、任务委托等功能。

## 章节目录

| 序号 | 章节 | 说明 |
|------|------|------|
| 5.1 | [工作流概述与数据结构](./5.1-workflow-overview.md) | 流程定义的完整JSON格式、节点类型（A/C/D/R/E/S/F）及其子类型、流转规则、时间约束体系、汇聚策略、完整示例 |
| 5.2 | [流程定义与发布](./5.2-flow-define.md) | 流程草稿管理、版本机制、发布流程、禁用启用、回收站操作、流程复制、角色查询 |
| 5.3 | [流程运行与任务管理](./5.3-flow-engine.md) | 创建实例、提交节点、预览下一步、分支与并行执行、加签与知会、任务委托与迁移、流程变量 |
| 5.4 | [流程管理与运维](./5.4-flow-admin.md) | 实例与节点状态管理、暂停激活终止、定时器操作、组织变更、工作组与角色分配、版本迁移、操作日志 |
| 5.5 | [流程 API 组件（OptFlow 工作流节点）](./5.5-optflow-workflow-nodes.md) | OptFlow 中 9 个工作流节点的 callParams 详解：createFlow、submitFlow、taskList、taskManager、flowRuntime、flowStatus、flowDispatch、flowScript、viewFlow |

## 模块关系概述

四个子章节构成工作流引擎的完整知识体系：

- **工作流概述与数据结构**（5.1）：定义流程的数据模型基础。包括流程定义JSON的完整格式、各种节点类型的属性和行为、流转条件表达式、时间约束机制、汇聚策略。这是理解后续章节中所有操作的数据基础。
- **流程定义与发布**（5.2）：建立在5.1的数据结构之上，说明如何通过API管理流程定义的全生命周期。包括草稿保存、版本发布、版本管理、流程复制和角色查询。流程定义是工作流运行的蓝本。
- **流程运行与任务管理**（5.3）：在已发布的流程定义基础上，说明运行时引擎如何创建和驱动流程实例。包括实例创建、节点提交、分支评估、并行执行、加签知会、任务委托等运行时操作。FlowEngine 和 FlowTaskManager 是核心接口。
- **流程管理与运维**（5.4）：覆盖流程实例和节点实例的管理操作。包括状态管理（暂停/激活/终止）、定时器控制、组织变更、工作组和角色分配、流程变量管理、版本迁移、操作日志审计等运维能力。FlowInstManager 是核心接口。
- **流程 API 组件**（5.5）：在 OptFlow 业务操作流中直接调用工作流引擎的 9 个组件节点。包括创建/提交流程（createFlow/submitFlow）、待办查询（taskList）、任务委托转移（taskManager）、运行时数据维护（flowRuntime）、状态管理（flowStatus）、调度操作（flowDispatch）、流程脚本（flowScript）和流程预览（viewFlow）。

## 相关代码位置

- 流程定义接口：`locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowDefine.java`
- 流程运行接口：`locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowEngine.java`
- 流程实例管理接口：`locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowInstManager.java`
- 任务管理接口：`locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowTaskManager.java`
- 实体类（PO）：`locode-platform-core/src/main/java/net/locode/platform/workflow/po/`
- 数据访问层（DAO）：`locode-platform-core/src/main/java/net/locode/platform/workflow/dao/`
- 服务层（impl）：`locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/`
- OptFlow 工作流组件：`locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/`
- 组件注册：`AWorkflowOperationRegister.java`（注册 9 个工作流节点到 OptFlow 引擎）
- 控制器：`locode-platform-core/src/main/java/net/locode/platform/workflow/controller/`
- 流程规范定义：`locode-www/packages/schema/contracts/workflow-contracts.ts`
