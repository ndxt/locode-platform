# 工作流验证入口

所属领域：workflow。状态：当前实现与契约。更新日期：2026-10-24。
代码核验：2026-10-24。

[core流程测试](../../../locode-platform-core/src/test/java/net/locode/platform/workflow/)、[DDE流程测试](../../../locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/workflow/)、[后台H2/并发](../../../locode-background-apis/src/test/java/)、[插件测试](../../../locode-www/packages/editor-plugins/workflow/src/)。mvn -pl locode-platform-core test -DskipTests=false -Dtest=受影响类；无真实库变量时MySQL Assumptions跳过须明确报告。

机器模板统一 [core workflow测试资源](../../../locode-platform-core/src/test/resources/workflow/business-integration/)。TodoSyncFlowDemoTest/FlowBizInfoSyncDemoTest/FlowOptLogDemoTest与OntologyStage5IntegrationTest共用资源，后者校验SHA，不再从document加载。

既有重构覆盖租户、参数白名单、状态、路由、事件认领、归档/并发/超时。审批S/O/W/L/F、回退重开、减签/提前收敛、结果必填/意见、改名漂移与真线程同意拒绝已有代表性测试，旧已完成项不重新登记。子流程回传、流程/阶段超时、通知/重负载边界见 [backlog](../backlog.md)。历史core757等计数仅代表2026-08-31时点。

2026-10-24 定义问题检查重构：`schema/tests/validation/workflow.test.ts` 7 项与 `workflow-flow-intent.test.ts` 5 项通过，覆盖同类多边独立定位、条件必填、分组展开、孤立环/可达回路、入口不明确时不作不可达推断，以及定义诊断不混入无损传输检查。Workflow 插件最终全包 37 文件、250 项测试通过，类型检查通过；新增 6 项字段接线回归验证属性页无问题汇总，节点/流程/分支/连线的字段提示只来自共享报告，时限组件不自行补报必填问题，候选选项不另行检查跨应用引用。节点标记、真实 FlowEditor 定位、审批值转换及保存原文保留测试继续通过；旧独立审批校验的两项测试已删除。

后端 `FlowPublicationDigestTest`、`FlowDefineImplTest`、`PagePublicationTest`、`ApiPublicationTest` 的 79 项实际执行通过（`-DskipTests=false`），验证不完整配置仍发布、空定义发布状态、普通页面坏 config 不触发 React 源检查、悬空端点原值保留，以及摘要不拒绝定义问题。草稿修订、身份及真实事务错误按原行为反馈。移除无生产调用的 `PageBindingSupport` 两个旧格式检查方法后，真实解析/出参组装 6 项与流程发布 14 项定向测试全部通过，编译通过；只测旧预检的九项测试已删除。此轮只删除死代码，不改变运行路径。

TestDB 手工验证的流程案例保持控制台 5 项问题，字段提示各在对应输入框下显示一次，属性页不再汇总；定位打开真实节点属性面板。该验收不包含真实审批执行。
