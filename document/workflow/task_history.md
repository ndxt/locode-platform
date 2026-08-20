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

