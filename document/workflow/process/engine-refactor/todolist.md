# 工作流引擎优化

## 工作流引擎现在分析

locode-platform-core/src/main/java/net/locode/platform/workflow 中时locode平台内置的，自研的面向政府企业办公业务流程的工作流引擎。主要特点如下：
1.  流程引擎设计的目标是将业务和流程的逻辑分离，虽然流程大多数情况下用于审批流程，但是也有用于业务流的情况，所以没有针对审批流做优化。
比如：没有特定的会签、加签、并签、串签等等；而这些能力都是通过流程的分支和路由来实现，这样流程引擎功能强大了，但是用于常用的审批流反而不够方便（虽然都可以做到）。
2. locode-platform-core/src/main/java/net/locode/platform/workflow/controller 中的工作流接口，主要用于流程的定义、发布、实例的管理、监控与调试。
3. 流程引擎的运行是通过dde引擎（业务逻辑编排引擎）中的组件调用的，dde引擎中工作流组件位于locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow目录中
4. 工作流相关的前端页面（主要是 流程的定义、发布、实例的管理、监控与调试）位于 locode-www/packages/editor-plugins/workflow 目录下

## 工作流引擎优化方向

1. 先分析工作流引擎，从产品的目标（用于企业政府的业务流程，不限于审批流程）出发，对流程引擎提出进行优化。
2. 分析前后端相关的程序，对后端接口进行匹配，并列举出哪些接口是无效的或者不需要（没有被使用的），哪些接口是重复冗余的（多个接口功能相同），哪些接口是必须的但是没有的。
3. 对后端接口现在分成 流程定义（flow/define）、流程与模块的数据交换定义（/flow/module）、执行（/flow/engine）、管理（/flow/manager）、任务管理（/flow/task）、查看统计（/flow/view）
分析现在这类中的接口划分是否合理，和 2 中的工作结合，分析哪些接口是不需要的重复的
4. 分析dde引擎工作流组件，分析现有的工作流组件是否完毕，还需要做哪些增强

## 工作开展步骤
请仔细分析上面提到的项目代码，必要时可以分析本项目的全部相关代码，整理出一个优化和改进的建议，存放到document/ai-prompt/workflow目录中，
文档以markdown的格式存储，需要包括详细的计划，等我确定后，再执行。


## 工作流组件增强
目录locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow中是现有的工作流相关的组件， 现在需要添加两个组件
### 一、 流程查询组件 FlowQueryOperation
操作功能包括：
1. 根据条件：时间段、应用、业务、状态 等等条件 查询流程实例列表（注意不能垮租户查询，topUnit为必须的参数）
2. 根据条件：时间段、应用、业务、节点、状态 等等条件 查询流程节点（待办）列表（注意不能垮租户查询，topUnit为必须的参数）
### 二、 流程统计组件 FlowStatsOperation
操作功能包括：
1. 根据条件：时间段、应用、业务、状态 等等条件 统计流程实例数量（注意不能垮租户查询，topUnit为必须的参数）
2. 根据条件：时间段、应用、业务、节点、状态 等等条件 统计流程节点数量（待办）数量（注意不能垮租户查询，topUnit为必须的参数）
统计可以按照 业务、时间段（年月日）、节点、状态、应用、部门 等分组

### 需要同步修改
1. 组件的列表文件； 在 locode-www/packages/editor-plugins/gateway/optNodeList.json中添加，组件的概要信息供AI agent读取
2. 组件的定义文件； 在目录 locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams中，一个组件一个json文件
3. 组件的前端配置文件； 在目录 locode-www/packages/schema/contracts/gateway/nodes 中，一个组件一个ts文件


## 对现有的工作流引擎相关代码进行分析

工作流引擎相关的代码在 locode-platform-core/src/main/java/net/locode/platform/workflow

1. locode-platform-core/src/main/java/net/locode/platform/workflow/controller 中暴露的接口主要用于 开发（绘制流程）、维护、管理 与调试
2. 运行时对工作流进行的调用主要通过 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow中的组件完成
3. 流程引擎的核心代码 locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl 在这个目录下
——————
请仔细分析上面的代码，从功能划分的结构性、合理性 和 编码的规范行、逻辑的完整性 等等方面来分析；发现问题、提出改进的建议、优化代码，删除冗余代码。
使得，代码结构更合理、更简洁、更好理解、更好维护。并给出详细的计划。

将分析的结果和建议以markdown的格式写入到document/ai-prompt/workflow目录中。
——————

现在控制器的接口是这样分类的
1. 流程和模块数据交换定义 FlowModuleController.java
2. 流程定义 FlowDefineController.java
3. 流程的执行引擎 FlowEngineController.java
4. 流程管理 FlowManagerController.java
5. 流程任务管理 FlowTaskController.java
6. 流程（状态）查看统计 FlowViewController.java
——————

补充的信息：
 DDE中的组件调用 流程接口 不需要考虑权限的问题，因为 dde生成的api接口有另一套业务角色权限管理机制

文档 document/ai-prompt/workflow/workflow-engine-code-review-and-refactoring-plan.md 中的
 5. 问题清单 中的 P0 P1
和后面的 9. 分阶段实施计划 中的 Phase 0 Phase 1 是什么关系

————
请给出各个阶段的计划实施步骤，我确认后在一步一步的执行
——————

现在 正在做 document/ai-prompt/workflow/workflow-engine-code-review-and-refactoring-plan.md 中的 Phase 2：统一命令和查询契约（重构起点）相关的工作。
前面用codex做的，做了一半没有token了，现在用claude来做。我有一下几个问题： 

codex在 locode-platform-core/src/main/java/net/locode/platform/workflow/commons 中添加了许多 *Command 类，请分析一下是否有必要；是不是将代码农的更复杂了。
尤其是这些类有的还组合了 FlowOptParamOptions 子类。
我们分析一下 locode-platform-core/src/main/java/net/locode/platform/workflow/controller/FlowManagerController.java 中的代码
```java
   @Operation(summary = "流程实例检索查询")
    @GetMapping
    @WrapUpResponseBody
    public PageQueryResult<Object> listFlowInstances(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.put("topUnit", applicationInfo.getTopUnit());
        WorkflowExecutionContext executionContext = WorkflowExecutionContext.builder()
            .topUnit(applicationInfo.getTopUnit())
            .applicationId(applicationInfo.getApplicationId())
            .operator(SessionDataUtils.getSessionUser(request))
            .locale(WebOptUtils.getCurrentLocale(request))
            .loginInfo(SessionDataUtils.getSessionLoginInfo(request))
            .build();
        WorkflowQueryCondition condition = WorkflowQueryCondition.fromMap(searchColumn);
        condition.applyContext(executionContext);
        JSONArray listObjects = flowInstManager.listFlowInstance(condition, pageDesc);
        return PageQueryResult.createJSONArrayResult(listObjects, pageDesc);
    }

```

WorkflowExecutionContext executionContext  创建出来，在WorkflowQueryCondition condition 只用到两个属性，为什么不直接 给condition的两个属性赋值

————————————
上面只是举一个例子，请认真分析 workflow-engine-code-review-and-refactoring-plan.md 中的 Phase 2 的工作，并分析现在做了一半的代码修改（可以用git做比较获得修改的内容）
来判断现在的修改方案是否正确，是否有符合要求的更合理的方案，请重新制定好方案后，等我确认再进行下一步开发工作

————
locode-platform-core/src/main/java/net/locode/platform/workflow/commons/TaskTransferCommand.java 和
locode-platform-core/src/main/java/net/locode/platform/workflow/dto/TaskMove.java 有什么区别？
这两个类是不是可以用一个就可以了，



## 7. 待确认决策点 

请确认以下五点，确认后按 §6 顺序执行：

1. **回退策略**：采用 §6.1 的"备份 + stash + 回退到 `9bfea59f` + 重新核查"路径
   （推荐，最干净），还是改为"不回退、在工作区精准拆除 Command 壳、保留 P0/P1 修复"
   （省事但易残留）？——**推荐前者**。
2. **补缺口顺序与范围**：§6.2 的 B1–B5 是否全部在本轮完成？还是仅做安全/正确性相关的
   B1（5.12）、B2（5.4），其余随 Phase 2-3 推进？——**推荐 B1–B5 全做**，因为它们都是
   进入 Phase 2 重构的前置条件。
3. **写命令契约形态**：`createInstance(options, context)` 两参数（推荐），还是保留单参数
   `options`、context 由 Service 内部从其他渠道获取？
4. **`TaskMove` 增强 vs 新 DTO**：合并进 `TaskMove`（推荐，少一个类），还是另建一个
   纯迁移 DTO？
5. **文档与提交节奏**：按记忆约定，代码改完先告知、不自动 commit；每个阶段（A/B/C/D）
   完成后分别汇报，是否在每个阶段结束各产出一次提交（由你确认后提交）？
6. **`TaskMove` 新增字段语义**：`allApplications` 默认 `false`（按当前应用过滤）、其余过滤
   字段（`flowCode`/`flowOptId`/`flowOptTag`/`flowInstId`）可选——前端现状就是不传这些字段，
   按此默认语义前端无需改动。确认按此默认语义？

———————— 我的确认：
1.  采用 §6.1 的"备份 + stash + 回退到 `9bfea59f` + 重新核查"路径 （推荐，最干净）
2.  §6.2 的 B1–B5 全做
3.  **写命令契约形态**：`createInstance(options, context)` 两参数（推荐）
4.  合并进 `TaskMove`（推荐，少一个类）
5.  在每个阶段结束各产出一次提交，由我确认后提交
6.  确认按此默认语义

---
好的，我们再次复核document/ai-prompt/workflow/workflow-engine-code-review-and-refactoring-plan.md中的 Phase 2的工作，是否已经全部做完？

现在来规划一下 document/ai-prompt/workflow/workflow-engine-code-review-and-refactoring-plan.md 中的 Phase 3、4、5、6的工作，
请制定一个可行的计划，然后我们再逐步执行


——————
我添加了 H2数据库依赖    
<dependency>
<groupId>com.h2database</groupId>
<artifactId>h2</artifactId>
<version>${h2.version}</version>
</dependency>

文件 document/createTables.sql 为数据库创建表的脚本（MySql版本）
文件 document/initData.sql 是数据库数据初始化脚本（MySql版本）

请在 3.4/3.5 前先补 submitOpt 的集成测试（需测试数据库 H2/Testcontainers），并补关键路径的 Service 测试；

然后继续执行 3.4/3.5/3.6 等相关工作

- **3.4** 抽引擎纯策略：Routing / AssigneeResolver / NodeFactory（高风险，需测试兜底）
- **3.5** 迁移 Execution 命令，`FlowEngine` 作 Facade
- **3.6** FlowScriptRunTime 函数注册表 + 5.15 脚本错误语义收尾
- ViewProjection（`viewFlowInstance`）随 3.4/3.5 一并拆

-------
阅读 document/ai-prompt/workflow/workflow-engine-code-review-and-refactoring-plan.md
document/ai-prompt/workflow/phase2-contract-unification-redo-plan.md
document/ai-prompt/workflow/phase3-4-5-engine-refactor-plan.md
document/ai-prompt/workflow/phase3-6-refactoring-roadmap.md
document/ai-prompt/workflow/phase3-progress.md
document/ai-prompt/workflow/phase4-progress.md
document/ai-prompt/workflow/phase5-progress.md
等文档和locode-platform-core/src/main/java/net/locode/platform/workflow/service中的代码

再次审视工作流引擎个模块的功能划分
原来的 FlowEngine、FlowInstManager 等都用 Facade 模式重构了，然后controller和 dde的workflow相关的组件还是调用FlowEngine、FlowInstManager
是不是增加了逻辑复杂度，让它们直接调用 对应的具体模块不是更直接更好吗？ 我想删除 FlowEngine、FlowInstManager等旧服务中仅仅起中转作用的代码，
让模块代码更加简洁
**注意：继续保持controller 和 dde中的组件的接口不变**

将处理的结果以markdown的格式记录在document/ai-prompt/workflow中

-----
不急跳过Phase4 的工作，请再次分析 document/ai-prompt/workflow/workflow-engine-code-review-and-refactoring-plan.md 、document/ai-prompt/workflow/phase3-6-refactoring-roadmap.md 和 document/ai-prompt/workflow/phase4-progress.md
文件，看看Phase4 还有哪些工作可以做？

——————
最后我们来做一个总结，分析一下 document/ai-prompt/workflow/workflow-engine-code-review-and-refactoring-plan.md 中重构的的目标是否达到
并列举locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl中所有的服务中的 方法个数、方法内容、服务的方法是否和名称相符、是否还有facade模式代码，
并将总结的结果以markdown的格式写入到document/ai-prompt/workflow目录中

——————

分析 locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl中的所有的类。用列表的形式统计
1. 各个类的中的方法数量
2. 各个类的代码行数
3. 各个类在工作流引擎中的作用，它们的具体作用是什么

这个目录中一共是29个类，是从旧版本的10个类中拆分出来的，我想分析一下现在这样的划分是否合理，是否凌乱，一些在流程的引擎中起相近作用的类是否可以合并，从而更好理解，也更好维护。

locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow 目录中11个和工作流引擎相关的组件，是从另一个角度对工作流引擎的划分，可供参考

分析结果用markdown格式记录在 document/ai-prompt/workflow 目录中


B. 三组合并方案

┌───────────────────────┬────────────┬───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│          组           │    结论    │                                                                                               关键理由                                                                                                │
├───────────────────────┼────────────┼───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ 组1 Cleanup →         │ ✅ 合并    │ 49行/1方法，事务一致（类级写），唯一调用方就是 Lifecycle，降级为 private                                                                                                                              │
│ Lifecycle             │            │                                                                                                                                                                                                       │
├───────────────────────┼────────────┼───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ 组2 Stats → Query     │ ✅ 合并    │ 同源只读、DAO 完全重叠、零新增依赖，调用方仅 1 个 bizopt，收益最直接                                                                                                                       ┤           │
├───────────────────────┼────────────┼───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ 组3 View + Projection │ ⚠️         │ Projection 的 viewFlowInstance 是 232 行/嵌套 5 层的流程图着色算法，View 是直观数据组装——职责正交（算状态 vs 取数据）、输出契约不同（Map vs JSONArray）。§5.4 本就没把 Projection                     │
│                       │ 建议保留   │ 列入碎片化。合并会让 View 变 363 行"小上帝类"                                                                                                                                                         │
└───────────────────────┴────────────┴───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘

组3 我认同 agent 的判断（保留拆分更合理），但你说"想合并"——如果你坚持，可走折中（FlowViewServiceImpl implements FlowViewService, FlowDiagramProjectionService，删 ProjectionImpl 但保留两个接口），不过收益甚微。

# 交叉验证 以及进一步提升

阅读 document/ai-prompt/workflow/workflow-engine-refactoring-review-summary.md 以及
document/ai-prompt/workflow/ 目录中其他 workflow*.md 文档
同时对比 locode-platform-core/src/main/java/net/locode/platform/workflow 
和 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow 中的代码

深入分析和发现代码中的问题， 并比对 workflow-engine-refactoring-review-summary 提到的遗留的问题，
整理出工作流引擎相关代码的的进一步完善和改进计划？

# 执行任务内容
请执行 workflow-cross-validation-and-improvement-plan.md 文档中的以下内容：

- R1 全部内容 
- R2 全部内容 
- R3 中除了 R3-1 以外的内容 
- R4 中只做 R4-2、R4-3
- R5 中只做 R5-1、R5-4
- R6 全部内容

根据这个内容 分步执行       
