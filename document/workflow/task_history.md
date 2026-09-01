# 工作流现状终结

阅读 document/ai-prompt/workflow 中的文档
和 locode-platform-core/src/main/java/net/locode/platform/workflow 与 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow 中的代码
项目本身的背景文档参见 document/ai-prompt/model-design/architecture.md

对现在的工作流引擎 做一个总结， 内容包括：
- 功能：现有的能力
- 代码结构 与 实现方式（可以包括一些核心的细节）
- 和主流的工作流引擎对比的优缺点；关注一个重点： 现在我们的流程引擎和业务交互较弱（相对独立）如何在流程配置中控制业务（交互）逻辑（当前只有一个 F_FLOW_NODE_INFO.OPT_PARAM 字段)
- 遗留的问题 和 改进建议

将这个阶段性总结以markdown格式保存在 document/workflow 目录中， 作为我们下一步改进和优化工作流引擎的背景文档（供AI使用）
**注意：** 收集所有目录document/ai-prompt/workflow中所有有价值并且和代码一致的信息，后续这个目录中的文档将不再使用（可能会被删除），统一用现在生成的这个文档作为工作流引擎的背景材料。

## 专用测试数据库
数据专门用于测试，所以可以不用考虑数据污染的后果
```text
URL: jdbc:mysql://192.168.137.63:30308/test?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC
user: root
password: iIl1o0O
```

# 修复 R3-1 
我们现在先来修复 workflow-cross-validation-and-improvement-plan.md 中的 R3-1 巨型方法拆分的工作，为下一步工作做准备

| R3-1 | **submitToNextOptNode/submitToNextRouterNode 巨型方法拆分**：按"节点生成→角色解析→自动节点执行→子流程展开→汇聚判断"分段抽 private 步骤方法；这是当前包内最大结构债。前置：确认 FlowExecutionServiceImplTest 覆盖主路径，不足先补 | 高（核心流转），必须测试先行 |


# 如何做好 工作流引擎与页面编辑引擎 之间的衔接

文档 document/workflow/workflow-engine-overview.md 中 5. 与主流工作流引擎对比 有一个比较明显的弱项 “表单”，描述如下：
```text
表单
无概念（optCode 指页面 ID，约定式）
Camunda 内置表单引擎 / Flowable 可插拔
内置/外置
```
请再次阅读 document/ai-prompt/model-design/architecture.md ，了解locode平台中有一个 比较完善页面（page，包括表单）的编辑引擎。
我们设计的初衷是蒋页面引擎（包括表单）和工作流引擎相对独立，现在我们如何借助这个页面引擎来增强我们工作流引擎的表单能力，同时要保持它们的相对独立性。

请仔细阅读相关的文档和代码（包括相关的前端代码）来分析工作流表单的增强工作，并给出一个可行的方案。
方案用markdown格式保存在 document/workflow/workflow-engine-form-enhance.md 中，便于后续的改进和优化。


# 执行 Phase 1 工作
先提交文档，再执行 Phase 1 工作， 注意根据 optParam 定义的格式同时修改前端对应的配置页面，并完善相关的文档。

# 注意不要有重复的没有必要的代码

类 locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java 中 98~105 行
```java
        // 会话数据集：#{session.userCode} 等模板的取值来源（只读安全字段，系统调用无用户时不注入）
        UserInfo currentUser = dataOptContext.getCurrentUser();
        if (currentUser != null) {
            JSONObject session = new JSONObject();
            session.put("userCode", currentUser.getUserCode());
            session.put("userName", currentUser.getUserName());
            bizModel.putDataSet("session", session);
        }
```
为什么 要添加一个 "session" 数据集。会话数据集：#{session.userCode} 可以更改为 #{__session_user.userCode} 或者直接写成 __session_user.userCode
本来就支持，为什么有搞一个重复的数据集，这样还会让其他人感到困惑。

请修改这个问题，并且检查是否有类似的问题，同一个数据只能在唯一一个地方，并且有唯一的标识。

# 执行 Phase 2 工作

现在我们来执行 document/workflow/workflow-engine-form-enhance.md 中 Phase 2：契约化（结构化绑定 + 编辑器升级） 相关的研发工作

# 更新文档

根据 Phase 1 个 Phase 2的工作，更新 document/workflow/workflow-engine-overview.md 文档，同时分析 locode 工作流引擎 和其他主流的引擎相比 现在最薄弱嘴须改进的地方。

# 分步执行 5.4 当前最薄弱、最须改进的环节（2026-08-20 复评）

指定 5.4 当前最薄弱、最须改进的环节（2026-08-20 复评）中 1、2、3、4项的详细方案和执行计划，并评估对应的代码，文档化后供我参考，待我确认后再执行


# 确认决策点
现在确认 6. 待确认决策点 

1. 归档方式：标记+查询分离（推荐，本方案）
2. 已办/统计默认口径：归档后默认不含归档数据（推荐，加 includeArchived 开关兜底
3. 保留期默认值：实例 180 天 / 事件 90 天 / ES 日志 365 天 ，配置（定义常量即可）
4. 重试上限：默认 5 次, 重试间隔=下个调度周期（约 10 分钟, 用常量定义即可）
5. 方案二不引入实例版本列（条件化收口 instState 即可）
6. 物理清理（R-D3）：首期默认关闭（推荐）
7. R-D2 的已办列表归档口径：默认排除（推荐）


# 审视 三表 RETRY_COUNT 列 的意义
f_flow_node_instance f_flow_instance f_flow_stage
三个表中 添加 RETRY_COUNT 列 的意义是什么？在什么情况（场景）下会使用到这个列？

——————
另外提醒一下：这三个表中的 计时相关字段，是用于对人工节点提交时间的限制


# 代码规范性问题
1. locode-platform-core/src/main/java/net/locode/platform/workflow/controller/FlowManagerController.java
   FlowManagerController 不能直接注入 Dao 也不能直接调用 Dao进行持久化操作。 359～367 行的方法 resetNodeTimer

2. locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowTimedTaskImpl.java
中新增的三段异常处理 几乎一样，这样是不是不好维护，是否可以抽取出一个公共方法？

请检查其他代码，是否也有类似的问题

# 任务校验与探索

在分析已经完成的工作和代码，判断 document/workflow/workflow-reliability-plan.md 完成情况，是否还有遗留问题 ；
根据现在的实际情况 再次更新 document/workflow/workflow-engine-overview.md 文档中相关过期的内容，
同时分析 locode 工作流引擎（相比其他主流的引擎）现在最薄弱嘴须改进的地方。


# 审批场景易用性

针对下面的问题：

审批场景易用性——会签/或签/票决靠组合模拟，政企审批主场景体验差 │ 产品价值最大项，建议单独立项（§6.3 路线 A：审批模式封装）

帮我做一个专项改进方案，用markdown格式的文档保存在 document/workflow 目录中


# resetNodeTimer 的前端是否同步研发了
前面在 locode-platform-core/src/main/java/net/locode/platform/workflow/controller/FlowManagerController.java
  添加了 resetNodeTimer 方法 ，是否在前端对应的页面上同步添加了调用的"/flow/manager/node/{nodeInstId}/resetTimer"的连接。


# 继续完善方案 document/workflow/workflow-approve-mode-plan.md 
## 我对方案的评价（认同）如下：

1. 方案中  3.3 第三层：审批节点宏与策略（易用层）提到 用 "审批环节"宏（workflow 插件）方式增强 易用性 非常符合我的想法。
2. 3.1 第一层：审批结果语义（数据契约）和 3.2 第二层：汇聚结果感知（判定与主动收敛） 是在工作流中存放业务语义结果，虽然和我前面设计的方式不一致，但我也接受，这个应该是最好的折衷方式了。

## 类似的场景
在审批中还有一个常见的场景，是否可以用类似的方式解决： 

逐层审批，就是给出一个 有序的人员列表，然后逐个审批，有一个审核不通过就结束。
现在这个智能通过分支（循环） + 自动运行节点（通过脚本设置下一个人员）的方式来执行。

## 有一点疑问
节点类型中 汇聚节点是用来汇聚 并行分支或者多实例节点的， 前面设计的只是汇聚流程，没有判断业务逻辑，所以只有按照条数或者比例来汇聚，
最终节点需要 用单独节点（调用DDE的接口api）或者 流程脚本（自动运行节点）来根据规则判断的。 如果现在 用感知 审批结果的方式 来在流程中处理这个审批业务逻辑，
是否会是的工作流太复杂，这部分如果这样做我需要你给出一个详细的设计方案。
因为这部分 我没有想明白，是不是会设计一个 汇聚节点的结果（流程变量）来存储最终的结果。


# 文档结构重构

感觉 document/workflow/workflow-approve-mode-plan.md 文档的结构混乱。 它应该遵循以下的一个逻辑：

1. 目标，增强工作流引擎审批场景易用性
2. 典型的场景：
   a. 场景 多人会签（一票否决/一票通过主动收敛）
   b. 逐层审批
3. 现状调研与结论
   a. 现有的编排方式，如何实现上面的需求
   b. 主要存在的问题：业务变量和流程变量交互问题， 确实业务语义问题、配置问题等等
4. 总体设计
   a. 现状与基础（可服用的基地）
   b. 文档中的三层封装
5. 关键决策点 
6. 设施计划
7. 测试计划
————
请根据上面的建议重构一下 workflow-approve-mode-plan.md 文档， 使得文档更流畅并且更符合现有的项目状况，也便于后续分步实施


我们来考虑工作流引擎的另一个问题：

# 流程待办查询性能问题

现状的工作流引擎设计有一个致命的问题：
流程执行状态（包括节点状态、待办、人工节点的计时等等）是记录在平台数据库中的，而业务数据是记录在业务的数据库中的。
现在用户需要一个复杂的待办查询条件，它需要同时根据业务数据库中的业务数据和平台库中的工作流状态数据进行查询。

而现在 locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowTaskQueryServiceImpl.java
只能根据工作流状态数据进行查询， 然后在 DDE 中 通过 数据库查询业务数据 然后和业务数据对接。 在待办条目不多的时候是可行的，
但是当待办条目比较多的时候，就会非常慢。

我想让你查询互联网上其他主流的工作流引擎是怎么解决这个问题，针对我们工作流的现在提出改进方案。
将详细的方案（包括分析过程 与 主流工作流引擎的对比）保存在 document/workflow/workflow-performance-plan.md 中。

# 对性能方案的质疑

P2 平台侧待办快照表 方案中的 f_flow_task_view 表 几乎可以用 现有的 f_flow_instance 和 f_flow_node_instance 两个表连接而得到。其中 

BIZ_KEY（业务主键，等值/IN）  对应 f_flow_instance.FLOW_Opt_ID
BIZ_TYPE（业务类型） 对应 f_flow_instance.FLOW_Opt_TAG
BIZ_QUERY_JSON（其余过滤字段 JSON） 也可以部分对应到 对应 f_flow_instance.FLOW_Opt_TAG
BIZ_TITLE（展示标题） 对应 f_flow_instance.FLOW_Opt_NAME

BIZ_SNAPSHOT（展示快照 JSON，场景 B 免二次查库）： 这个没有

另外建立这个表 也不能保证能够满足所有 复杂业务统计与查询？

P3 相反这个我觉得是可行的：
每次创建流程 、 提交流程、 流程状态管理时。同步相应的流程待办。具体的步骤就有：
1.  业务侧建一个待办表：字段包括 NODE_INST_ID(PK)、FLOW_INST_ID、USER_CODE、UNIT_CODE、ROLE_CODE/ROLE_TYPE、TASK_ASSIGNED、GRANTOR、NODE_STATE、CREATE_TIME、DEADLINE_TIME、TIMER_STATUS
2.  查询当前流程的所有待办， 同步到业务侧，一次操作可能不止是一个记录，关闭已经办理的，新建新的待办

请判断一下我的分析是否正确， 因为业务规则可能比我们想象的要复杂的多，同步到平台侧无法做到能够满足所有不同的业务的需求；

请你再次检索网络，看看 active5 这样的主流的工作流引擎是如何做的 。


# 关于工作流引擎的重构
为了做工作流引擎性能优化中的同步，先修改一下问题：
1. 重构 locode-platform-core/src/main/java/net/locode/platform/workflow/po/NodeInfo.java 的 optParam 字段为 JSONObject 类型，centit-persistence 框架支撑 JSONObject；这样可以简化很多验证操作，可以简化 locode-platform-core/src/main/java/net/locode/platform/workflow/service/utils/PageBindingSupport.java 类的代码
2. 重写 locode-platform-core/src/main/java/net/locode/platform/workflow/service/impl/FlowRuntimeQueryServiceImpl.java 中的 List<NodeInstance> listFlowInstNodes(String flowInstId) 直接在 nodeInstanceDao 中用一条 sql语句查询，避免循环查询 数据库
3. FlowRuntimeQueryServiceImpl.java 添加一个 查询一个业务（flowInstId） 最近最新的节点变化 （通过 lastUpdateTime 来判断，当前时间 - 一个时间段 /Users/codefan/projects/centit/centit-commons/centit-utils/src/main/java/com/centit/support/common/DateTimeSpan.java ）返回的类型同 FlowRuntimeQueryServiceImpl中的 listFlowInstNodes
4. 在 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/ViewFlowOperation.java 中添加一个 获取最新变动的节点（viewType = lastUpdateNode）有两个参数 flowInstId, 时间段 DateTimeSpan）， 记住需要同时修改 组件的描述文件和前端的定义文件

# 回到流程待办查询性能优化的问题
现在我们来审视一下优化方案P3 中，平台在能力上是否还有欠缺 ；viewFlow 组件中的 viewType = lastUpdateNode 操作就是为了 这个同步做准备的，
在调用创建流程 或者 提交流程，获取其他流程管理后，调用这个viewFlow 节点，来获取这个组件最新的待办变更，对本地的待办进行变更（改状态）和新增。

请在 P3 中给出流程同步的步骤，可以结合DDE api引擎给出一个 同步的模版 逻辑编排流程。


# 待办查询性能优化执行
P0、P1索引我已经在数据库中创建。 现在我们来执行P3a和P3b ，将测试用的api流程 放到 document/dde/BestPractice 目录中
测试方式参见document/dde/DataMiddlePlatform 中的作业调度测试用例

测试数据库可以使用 MySQL 专用 测试库，这个测试库是专用的 test 库，无有价值数据，可以创建/删除测试表；
URL：jdbc:mysql://192.168.137.63:30308/test?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC
用户名：root
密码：iIl1o0O

5.7 待确认决策点

1. 拒绝策略默认值：end（推荐，最安全）还是 toStart（政企常见"驳回发起人"）？ 是否也可以作为配置项？

2. approveFlow 独立组件：submitFlow 加参数为主（推荐），approveFlow 语义化薄壳是否需要？approveFlow 是什么组件？DDE组件吗？

3. 催办频次：后端不限次（推荐，前端控制）还是加每日限次？ 这个可以由业务配置？

4. _approvals 可见范围：仅审批组存在期间可见（推荐）还是全局可查任意节点历史结果集？ 这个应该有令牌控制在审批分支中可见，避免多个审批分支（不同审批项）之间冲突。


# 还有一个疑问

这个增强计划是不是 在 工作流配置 页面上 添加一个 审批节点 （和交互操作类似，同等的节点），还是 在 交互操作 上配置审批类型和对应的参数？


# 还有一项增强 和 一个收尾工作

## 自由审批节点
就是 A 审批 完 自行决定是否还需要下一个审批人，如果需要添加下一个审批人 B，然后B 重复 这个逻辑，知道最后一个人觉得不需要再给其他人审批为止。

这种审批方式是否 可以和 场景 B：逐层审批 结合，还是作为一个新的审批模式，如何设计？

## 收尾工作

所有的流程节点（或者宏）的更新都需要修改对应的skills（locode-www/skills/locode-flow）供ai的agent使用，需要把这个工作也添加到计划的任务中。


│ 转办/转交               │ 无（grep 转办/改派/reassign 零匹配）                                                                              │ ❌ 缺口                                                         │
├─────────────────────────┼───────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼────────────────────────────────────────────────────────────────┤
│ 发起人撤回              │ 无（无 withdraw/revoke，FlowInstance 仅 N/C/F/P 四态）                                                            │ ❌  缺口                                                        │
├─────────────────────────┼───────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼────────────────────────────────────────────────────────────────┤
│ 审批人去重/同人自动通过 │ 无                                                                                                                │ ❌  缺口                                                        │
├─────────────────────────┼───────────────────────────────────────────────────────────────────────────────────────────────────────────────────┼────────────────────────────────────────────────────────────────┤
│ 减签                    │ 无（加签 F 也未配减签）                                                                                           │ ❌  F 的配套缺口    

转办/转交 、 发起人撤回 
这两个在我的设计中是归为流程管理部分，其中 转办/转交 在 taskManager组件（ locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/TaskManagerOperation.java） 中 实现
发起人撤回 直接在 flowStatus 组件（locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/FlowStatusOperation.java）中 更改流程属性

审批人去重/同人自动通过 
应该在设置属性是自动 去重

减签    我想不到什么场景会使用到，如果加签 是一个一个 逐步加签的就不存在，如果是多个一起加签的，那应该就是 会签 或者 逐层审批 。 
会签 和 逐层审批 如何 减签 应该是 会签 和 逐层审批 的场景，这个我想应该也可以用 flowStatus 组件来实现

请评估一下我的分析是否合理。根据你分析的结果再次给出结论


场景 C（自由链）：现状配不出——链长不可预知，逐层式的预定列表与脚本循环都无法
表达"下一人由当前审批人决定"；只能审批人线下沟通后由发起人重建流程，或走管理员调度
强制改派，无审计痕迹。

# 标注 自由审批链（加签） 和 创建前置节点 区别
在 flowDispatch 组件（locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/FlowDispatchOperation.java） 中 有一个 addPreNode 添加前置节点 的操作

这个操作 也是加签的一种，和 自由审批链（加签） 不一样，它在添加一个 节点后 在原地等待，等待 添加的节点完成 再审批当前节点 。

在 方案中 标注这个区别，并在计划中 添加 skills（locode-www/skills/locode-flow）中 对组件能力的完整性检查

# 校验与验证

校验 document/workflow/workflow-approve-mode-plan.md 中的工作是否都做完了，实际做的内容和计划的是否一致，这个计划是否同步内容。
所有的工作是否测试通过，代码是否间接，是否和已有的内容重复，请做一个白盒审查。


# 交叉检查

阅读 document/workflow/workflow-approve-mode-plan.md 中的方案，所有的编码工作都已经提交但没有推送，可以用git检查修改的内容。
请先分析方案是否完备？有没有什么遗漏或者可以补充、增强的地方？
然后检查所有的工作是否已经研发到位，是否有bug或者缺陷，并给出整改方案？

# 验证与确认

文档 document/workflow/workflow-approve-mode-crosscheck-report.md 中是codex检查到的你前面工作的问题，并做了修改，
所有的修改内容都在最后两次提交（64e959f68 和 f61b52d7d）中。
请你确认一下这些问题是否属实，它修改的是否正确。

# 重新审视一下方案

阅读 document/workflow/workflow-approve-mode-plan.md 重新审视一下 方案中的典型场景 （## 2. 典型场景）

反省一下这个 方案是否合理，所做的改进是否满足了这些典型场景的需求，你还有哪些建议或者更好的方案。
（虽然现在这个方案已经执行完，但是如果有不合理或者更好的方案，我们可以重构或者重写）。


# 待办中的新增字段的意义与使用场景
我发现待办（locode-platform-core/src/main/java/net/locode/platform/workflow/dto/UserTask.java）中添加了一下字段：
```java
  /**
     * 节点定义 ID（增强批 E-3，待办投影补列 b.NODE_ID）：审批组进度按
     * （流程实例 + 节点定义）聚合需要它；已办流程级行无此列。
     */
    private String nodeId;

    /**
     * 审批模式（增强批 E-3）：节点带 approve 规则时为 S/O/W/L/F，否则 null——
     * 待办列表据此渲染审批徽标（如"会签"），无需前端解析 optParam JSON。
     * 已办流程级行为该流程审批节点模式的合并（多环节逗号分隔）。
     */
    private String approveMode;

    /**
     * 审批组进度计数（增强批 E-3，与 ApproveSupport 同口径：F/B 关闭态不计）——
     * 待办行为该节点当前审批组的 agree/reject/pending 数（"会签 2/3"徽标数据）；
     * 已办流程级行为该流程全部审批环节的合计。非审批节点/无审批环节的流程为 null。
     */
    private Integer approveAgreeCount;
    private Integer approveRejectCount;
    private Integer approvePendingCount;
```
我想问一下这些字段添加的必要性：
1. 工作流不全部是审批流程，在非审批流程中 不存在这些内容。
2. 审批流程中，待办中也不能出现这样的内容，这样会影响当前人的决策。

阅读 document/dde/BestPractice/阶段5-流程业务集成 中的最佳实践，业务中应该保留审批过程和审批结果，这儿通过待办传回这些业务信息，我觉得没有必要。
这边你是怎么考虑的 ？ 请给出上面疑问的解答。


# 请再次反省
请再次反省前面（文档 document/workflow/workflow-approve-mode-plan.md 中的内容） 做的增强工作中 是否有过分设计 与 和最佳实践相悖的地方？


# 前端页面修改

将流程编辑工具箱中的  审批环节 更名为  审批环节(宏) 并放在其他 类的第一个位子，删除现在的 审批 类别
