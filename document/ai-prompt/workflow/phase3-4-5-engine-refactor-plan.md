# Phase 3.4/3.5 引擎核心重构方案（新会话恢复指引）

> 编写：2026-07-27。前置已完成：Phase 3 Manager 层拆分（3.1/3.2/3.3）+ 集成测试完全就位。
> 本文供**新会话快速恢复**并开始 3.4/3.5。先读本文 + `phase3-progress.md`，再看 FlowEngineImpl 和集成测试。

## 1. 现状（已完成，可直接依赖）

- **Phase 3 Manager 层拆分完成**：FlowInstManagerImpl / FlowTaskManagerImpl 已瘦身为 Facade（3.1 Query/Stats、3.2 上下文、3.3 任务服务）。
- **集成测试完全就位**（locode-background-apis 模块，H2）：
  - `application-test.yaml` + `schema.sql`（H2 建表 75 表）+ `BackgroundApisContextLoadTest`（context 启动）
  - `CreateFlowInstanceIntegrationTest`（createInstance 端到端）
  - `SubmitOptIntegrationTest`（submitOpt 正常流转 + **不变式 3/4**）
  - 跑法：`cd locode-background-apis && JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-17.0.8.jdk/Contents/Home mvn -Dtest='*IntegrationTest' -Dsurefire.failIfNoSpecifiedTests=false test`
  - **core 改动后必须 `mvn -f 根pom -pl locode-platform-core -am install -DskipTests` 让 background-apis 用上最新 core**
- **core 的 Mockito 守卫**（FlowEngineImplTest 等，29+5 测试）覆盖不变式 1/2/6/7。

## 2. FlowEngineImpl 结构（2190 行，3.4/3.5 的重构对象）

依赖（@Autowired）：flowInstanceDao / nodeInstanceDao / nodeInfoDao / flowTransitionDao / roleRelegateDao / flowInfoDao / roleFormulaDao / flowVariableDao / flowWarningDao / flowStageDefineDao / flowStageDao + notificationCenter / flowEventManager / workCalendarManager / flowInstManager / flowScriptRunTime / callDdeApi。

**可抽的纯策略（按计划 §7）：**

| 策略 | 方法（行号） | 说明 |
| --- | --- | --- |
| **Routing（路由）** | selectNextNodeByNodeId(1118)、selectOptNodeTransition(1129)、selectTransitions(1143)、submitToNextRouterNode(589) | 流转选择/下一节点；selectTransitions 含分支/并行条件计算（用 VariableFormula + createCalcUserUnitContext） |
| **AssigneeResolver（人员）** | createCalcUserUnitContext(439)、calcNodeUnitAndOperator(471/479)、checkTaskGrantor(2007) | 人员/机构解析；依赖 roleFormulaDao / SysUserFilterEngine / roleRelegateDao |
| **NodeFactory（节点）** | createInstanceInside(201)、closeNodeInstanceInside(573)、endFlowInstance(412)、submitToNextNode(810)、submitToNextOptNode(844) | 节点创建/关闭；有副作用（写库 + 可能触发 Notice/Event） |

**核心调用链（submitOptInside，1251-1394，140 行）：**
校验(租户/节点状态) → 加载 flowInfo/currNode → 人员(checkTaskGrantor / GW roleType) → 更新 nodeInst(完成)+日志 → selectOptNodeTransition(选流转) → submitToNextNode(创建下一节点)。
**关键：路由/人员/节点逻辑深度交织，且互相调用**（submitToNextOptNode 调 calcNodeUnitAndOperator + selectTransitions；selectTransitions 调 createCalcUserUnitContext）。

## 3. 风险与渐进方案

**风险**：3.4/3.5 是 Phase 3 最复杂、最高风险的部分（核心调用链重构）。完整抽 3 个 Service 会引入复杂跨 Service 依赖。即使有集成测试，重构 2190 行核心易引入隐蔽 bug。

**推荐渐进式**（每步跑集成测试验证）：
1. **先抽最独立的纯计算**：`selectOptNodeTransition` + `selectTransitions` + `selectNextNodeByNodeId`（路由流转计算）→ FlowRoutingService。这些相对独立（依赖 flowTransitionDao/nodeInfoDao + selectTransitions 用 createCalcUserUnitContext 可暂留回调或一并抽）。
2. 再抽 AssigneeResolver（checkTaskGrantor + createCalcUserUnitContext + calcNodeUnitAndOperator）——selectTransitions 依赖它，需协调。
3. 再抽 NodeFactory（submitToNextNode/submitToNextOptNode/closeNodeInstanceInside）——有副作用，最复杂。
4. 3.5：剩余 Execution（createInstanceInside/submitOptInside）留 FlowEngineImpl 作 Facade，或抽 FlowExecutionService。

**每抽一个策略**：新建 Service 接口+Impl（迁方法体）→ FlowEngineImpl 注入并委派（保留 private 调用或改调 Service）→ 跑 core 的 mvn compile + install → 跑 background-apis 的 `*IntegrationTest`（createInstance/submitOpt）验证行为不变 → 提交。

## 4. 关键约束（勿忘）

- **改 core 后必须 install**（background-apis 依赖 core jar）。
- **测试用标准 JDK 17**（GraalVM 跑不了 Mockito；见记忆 `test-requires-standard-jdk`）。
- **Facade 模式**：FlowEngine 接口 + Controller/DDE 入口不变；新 Service 由 FlowEngineImpl 委派。
- **改方法签名同步改注释**（记忆 `keep-comments-in-sync-with-signature`）。
- **不自动 commit**（记忆 `no-auto-commit`）；每步完成告知用户确认后提交。
- **改 REST/DTO 契约须同步前端**（记忆 `workflow-frontend-contract-sync`）。

## 5. 新会话启动清单

1. 读本文 + `phase3-progress.md`（Phase 3 全貌）+ `phase3-6-refactoring-roadmap.md`（路线图）。
2. 看 FlowEngineImpl 方法清单（`grep -nE "private|public" FlowEngineImpl.java`）。
3. 确认集成测试能跑：`cd locode-background-apis && JAVA_HOME=...jdk17 mvn -Dtest='*IntegrationTest' -Dsurefire.failIfNoSpecifiedTests=false test`（应 6 个通过）。
4. 按本文 §3 渐进方案开始 3.4（先抽路由计算）。
