# 工作流验证入口

所属领域：workflow。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

[core流程测试](../../../locode-platform-core/src/test/java/net/locode/platform/workflow/)、[DDE流程测试](../../../locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/workflow/)、[后台H2/并发](../../../locode-background-apis/src/test/java/)、[插件测试](../../../locode-www/packages/editor-plugins/workflow/src/)。mvn -pl locode-platform-core test -DskipTests=false -Dtest=受影响类；无真实库变量时MySQL Assumptions跳过须明确报告。

机器模板统一 [core workflow测试资源](../../../locode-platform-core/src/test/resources/workflow/business-integration/)。TodoSyncFlowDemoTest/FlowBizInfoSyncDemoTest/FlowOptLogDemoTest与OntologyStage5IntegrationTest共用资源，后者校验SHA，不再从document加载。

既有重构覆盖租户、参数白名单、状态、路由、事件认领、归档/并发/超时。审批S/O/W/L/F、回退重开、减签/提前收敛、结果必填/意见、改名漂移与真线程同意拒绝已有代表性测试，旧已完成项不重新登记。子流程回传、流程/阶段超时、通知/重负载边界见 [backlog](../backlog.md)。历史core757等计数仅代表2026-08-31时点。
