# 工作流引擎重构
0. 重构的任务是将老版本的工作流引擎接口进行梳理，删除重复的接口，并按照规则重新分为6类：
    - 1 业务和流程相关的定义 ，包括：流程变量、流程（办件）角色、流程机构 和流程阶段，流程阶段就版本是定义在流程中的，新的版本统一定义在业务模块中
    - 2 流程定义与发布 FlowDefineController
    - 3 流程执行引擎 FlowEngineController
    - 4 流程实例管理 FlowManagerController
    - 5 流程代办查询 FlowTaskController
    - 6 流程数据、状态、查询、统计、分析 ViewFlowController
1. 旧版的代码在：/Users/codefan/projects/centit/centit-workflow/centit-workflow-module/src/main/java/com/centit/workflow/controller 目录中
2. 新版的代码在 locode-platform-core/src/main/java/net/locode/platform/workflow/controller
现在的工作是：
仔细阅读分析 旧版代码，并在新版的代码中重构， 按照新的类别重新将接口安排在上面的6个类中，舍弃重复的内容，具体的实现代码在
   locode-platform-core/src/main/java/net/locode/platform/workflow/service
目录中，尽量直接使用 service 中的实现代码 ，
并且为所有的接口添加上 开发人员的权限限制 （ SecurityMetadata.assertAdminOrDeveloper）

# 查询待办组件 TaskListOperation 重构
0. 旧版代码在：/Users/codefan/projects/centit/centit-dde/centit-dde-core/src/main/java/com/centit/dde/bizopt/WorkFlowUserTaskOperation.java
1. 认真阅读旧版代码，并分析，将WorkFlowUserTaskOperation中的功能重构到新的组件TaskListOperation中，并添加配置文件格式
2. 重新设计 taskType 的值，并添加值和代表列表的映射关系
3. src/main/java/net/locode/platform/workflow/service/FlowTaskManager.java 、src/main/java/net/locode/platform/workflow/service/impl/FlowTaskManagerImpl 中实现了获取待办的功能
4. 

重构 流程 流程状态管理 组件 locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/FlowStatusOperation.java
1. 旧版代码在：/Users/codefan/projects/centit/centit-dde/centit-dde-core/src/main/java/com/centit/dde/bizopt/ManagerWorkFlowOperation.java
2. 认真阅读旧版代码，并分析，将 ManagerWorkFlowOperation 中的功能重构到新的组件 FlowStatusOperation 中，并添加配置文件格式
3. 添加删除流程的操作， 旧版代码在 /Users/codefan/projects/centit/centit-dde/centit-dde-core/src/main/java/com/centit/dde/bizopt/DeleteWorkFlowOperation.java
4. 可以调用的工作流相关的接口 在 locode-platform-core/src/main/java/net/locode/platform/workflow/service 并且已经添加了部分bean
5. 设计一个比较规则的流程状态管理 参数规范
6. 在 locode-ai-support/src/main/resources/template/optNodeList.json 添加待办管理组件信息，
7. 在 locode-ai-support/src/main/resources/template/nodeCallParams 中添加这个组件的参数信息

---

根据FlowRuntimeOperation的36～57行的注释 重写 FlowRuntimeOperation 的操作逻辑
根据 参数 flowVariable 变量、flowTeam 办件角色（流程工作组）和 flowOrganize （流程机构）中的数据
来设置对应的流程变量、角色 和 机构， 如果对应的值为 空（null 或者 blank） 则删除对应的流程变量、角色 和 机构
setType: "byFlow | byNode" 逻辑不变，是为了获取流程的实例信息和对应的token
----

重构 FlowStatusOperation 和 FlowDispatchOperation 
1. 将 FlowStatusOperation 中的  rollbackNode | reclaimNode | resetNode  迁移到 FlowDispatchOperation 中
2. 在 FlowStatusOperation 中添加 节点的状态管理: 挂起节点 suspendNodeInstance 激活节点 activizeNodeInstance 关闭节点 updateNodeState
3. 在 FlowDispatchOperation 添加 加签操作 （调用 flowEngine.createPrepNodeInst)
4. 在 locode-ai-support/src/main/resources/template/optNodeList.json 修改对应的两个组件信息
5. 在 locode-ai-support/src/main/resources/template/nodeCallParams 修改对应的两个组件信息
