# 工作流验证入口

所属领域：workflow。状态：当前实现与契约。更新日期：2026-11-12。
各轮验证范围及日期分别记录，不将隔离测试等同于实际业务办理。

[core流程测试](../../../locode-platform-core/src/test/java/net/locode/platform/workflow/)、[DDE流程测试](../../../locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/workflow/)、[后台H2/并发](../../../locode-background-apis/src/test/java/)、[插件测试](../../../locode-www/packages/editor-plugins/workflow/src/)。mvn -pl locode-platform-core test -DskipTests=false -Dtest=受影响类；无真实库变量时MySQL Assumptions跳过须明确报告。

机器模板统一 [core workflow测试资源](../../../locode-platform-core/src/test/resources/workflow/business-integration/)。TodoSyncFlowDemoTest/FlowBizInfoSyncDemoTest/FlowOptLogDemoTest与OntologyStage5IntegrationTest共用资源，后者校验SHA，不再从document加载。

既有重构覆盖租户、参数白名单、状态、路由、事件认领、归档/并发/超时。审批S/O/W/L/F、回退重开、减签/提前收敛、结果必填/意见、改名漂移与真线程同意拒绝已有代表性测试，旧已完成项不重新登记。子流程回传、流程/阶段超时、通知/重负载边界见 [backlog](../backlog.md)。历史core757等计数仅代表2026-08-31时点。

2026-10-24 定义问题检查重构：`schema/tests/validation/workflow.test.ts` 7 项与 `workflow-flow-intent.test.ts` 5 项通过，覆盖同类多边独立定位、条件必填、分组展开、孤立环/可达回路、入口不明确时不作不可达推断，以及定义诊断不混入无损传输检查。Workflow 插件最终全包 37 文件、250 项测试通过，类型检查通过；新增 6 项字段接线回归验证属性页无问题汇总，节点/流程/分支/连线的字段提示只来自共享报告，时限组件不自行补报必填问题，候选选项不另行检查跨应用引用。节点标记、真实 FlowEditor 定位、审批值转换及保存原文保留测试继续通过；旧独立审批校验的两项测试已删除。

后端 `FlowPublicationDigestTest`、`FlowDefineImplTest`、`PagePublicationTest`、`ApiPublicationTest` 的 79 项实际执行通过（`-DskipTests=false`），验证不完整配置仍发布、空定义发布状态、普通页面坏 config 不触发 React 源检查、悬空端点原值保留，以及摘要不拒绝定义问题。草稿修订、身份及真实事务错误按原行为反馈。移除无生产调用的 `PageBindingSupport` 两个旧格式检查方法后，真实解析/出参组装 6 项与流程发布 14 项定向测试全部通过，编译通过；只测旧预检的九项测试已删除。此轮只删除死代码，不改变运行路径。

TestDB 手工验证的流程案例保持控制台 5 项问题，字段提示各在对应输入框下显示一次，属性页不再汇总；定位打开真实节点属性面板。该验收不包含真实审批执行。

## WF-07 流程模块字段提示（2026-11-12）

修复前，[字段回归](../../../locode-www/packages/editor-plugins/workflow/src/flow/FlowValidationFields.test.tsx)能取得 `/attrs/moduleId` 诊断，在流程属性面板中找不到对应提示。修复后，即使列表只有一个业务模块，空草稿仍显示“请选择所属业务模块”，错误出现在选择框下。选中有效模块后，回调写入所选 ID，共享校验更新，字段错误随即清除。

- 工作流插件 `pnpm --filter @shenbi/editor-plugin-workflow test --maxWorkers=2` 通过 43 个文件、322 项测试，插件类型检查通过。
- IDE 的 `synced-vfs-flow-filename.test.ts` 和 `workspace-sync-rejected-replacement.test.ts` 共 19 项通过，覆盖模块归属和草稿同步请求。两组宿主测试使用模拟后端。

在“测试与演示”租户（`Toftxj8v`）的 `TestOnt01` 项目中，从 IDE 文件树新建了 `WF-07 模块提示验收 20261112.flow.json`。初始值是“通用模块”。清空后，选择框正下方出现 `moduleId 为必填项`；改选“库存盘点”后，该提示消失。点击工具栏的“保存”，关闭编辑标签，再从文件树重开，选中项仍为“库存盘点”，字段无错误提示。

随后通过 `file_read` 独立读取 `flow-1794446033667`。服务器返回的 `flowVersion` 为 `0`，草稿记录的 `moduleId` 和正文的 `attrs.moduleId` 均为 `menu-inventory`，与设计器重开后的选值一致。

## R01 待办投影完整性回归（2026-10-24）

`TodoSyncFlowDemoTest` 已从默认远程 MySQL 基类改为私有 H2，实际执行 `NodeInstanceDao`、`FlowRuntimeQueryServiceImpl`、ViewFlow、原生 DDE 图及 sqlWrite/sqlRun。原图的真实反例先失败：时间窗口外仍为 N 的节点在本地变 F，窗口外 C 被误改 F，重跑缺行；修正后 8/8 通过。覆盖全量包含旧活动/并行分支、显式关闭与缺席收敛、纯增量/空增量、全量补偿、来源失败零写、空完整快照的实例隔离、稳定重跑与业务扩展字段保留。

命令：仓库根 `mvn -pl locode-platform-core -am test -DskipTests=false -Dtest=TodoSyncFlowDemoTest -Dsurefire.failIfNoSpecifiedTests=false -B`，JDK 17。最终源测试 8 项通过，未连接远程库。日志在本机 TEMP 的 `r01-todo-red.log`、`r01-todo-green.log`、`r01-todo-final.log`。

Stage5 的 sourceManifest 是当前输入映射合同，本次审核全量 nodeList 语义后只更新对应源 hash；它不是历史业务验收结果。同步删除 `.gitattributes` 中退役 document 路径，改指当前测试资源保证 LF。组合运行 `resources:testResources surefire:test -DskipTests=false -Dtest=TodoSyncFlowDemoTest,OntologyStage5IntegrationTest`：TodoSync 8 通过，Stage5 H2 1 通过、未提供 MySQL 环境的 1 项跳过，不加总重复回归。没有现场申请/审批、发布或跨库业务验收。

### R04 原生模块与组织上下文

`FlowModuleContextManagerImplTest` 使用私有 H2、真实模块/字典 DAO，验证本模块与公共模块来源、四类定义保存、遗漏字段/条目保留、公共定义变化使旧指纹失效、幂等重跑、多候选任职、缺机构不选首项、租户/系统目录保护与共享目录并发 CAS。原生组织查询另使用真实 `OrganizeManagerImpl`、`UnitInfoDao`、`UserUnitDao` 和私有 H2，覆盖会追加 `topUnit` 的可变查询 Map 合同，保持租户过滤、无机构空候选及 XZ/GW 多候选行为。`FlowModuleContextControllerTest` 核对调用方 generation、ResourceAdmin 写门禁、非项目开发的资源管理员反例与应用归属拒绝；MCP `flowModuleContext.test.ts` 覆盖工具注册、输入合同、真实权限保护及无 Skill 阅读打卡、独立回读失败保留原生回执、提交后 500/502/503/协议异常的不明结果与丢失回执不重放，并通过真实内置工具执行及外部 MCP 客户端确认错误回执可到达模型；Bridge registry 验证计划模式只开放两个读取工具。

定向命令：`mvn -pl locode-platform-core -am test -DskipTests=false -Dtest=FlowModuleContextManagerImplTest,FlowModuleContextControllerTest,TodoSyncFlowDemoTest,DictionaryControllerTest -Dsurefire.failIfNoSpecifiedTests=false -B`。该组 20 项通过；H2 不替代 MySQL 隔离级别及已登录产品入口验收。

2026-10-25 约束审计移除前后端 entries>100 人为门。新增真实 H2 101 办件角色和 101 行政字典写入及旧 fingerprint 拒绝反例，Manager 当前 8/8；与原 20 项分组覆盖重叠，不相加。两次无用预 GET 和 Skill 阅读戳已移除，真实锁内快照、权限、回执及未知写保护保留。

## 2026-11-03 审批宏实际业务验收

首次五流程、后续相邻合并/拒绝/退回/独立会话并发，以及已发现问题、修复和证据统一记录于
[实际业务验收过程](../process/2026-11-03-approval-macro-ui-acceptance.md)。本轮 9 张出库单已通过真实 UI 办结并回查为
7 张 approved、2 张 rejected，无 pending；三类宏内部连线经真实 UI 插入、保存、切换文件后重开核对保持一致。
宏组装草稿未发布，与业务执行流程分开记录。自动测试不替代实际办理验收，当前规则见 [审批合同](approval.md)。

定向验证入口与计数：

- core：`FlowApproveServiceImplTest` 35 项、`FlowExecutionServiceImplTest` 34 项、
  `PageBindingSupportApproveTest` 6 项，共 75 项通过；route/toStart 修复后同组复跑并 install 成功。
  命令：`mvn -pl locode-platform-core -am install -DskipTests=false -Dtest=FlowApproveServiceImplTest,FlowExecutionServiceImplTest,PageBindingSupportApproveTest -Dsurefire.failIfNoSpecifiedTests=false -Dmaven.jar.forceCreation=true -B`。
- 后台隔离 H2：`OutboundApprovalMacroIntegrationTest` 21 项、`SerialApproveIntegrationTest` 初轮 14 项、
  `ApproveConvergenceIntegrationTest` 13 项、`ApproveConcurrencyIntegrationTest` 1 项、
  `ApproveNoticeUrgeIntegrationTest` 7 项、`SubmitOptIntegrationTest` 7 项，初轮共 63 项通过；
  `ApprovalArrivalSafetyIntegrationTest` 另 6 项通过。route/toStart 新回归加入后，Serial 全类 15 项复跑通过，
  不将旧 14 项与新 15 项累计。命令入口：`mvn -f locode-background-apis/pom.xml test -DskipTests=false -Dtest=受影响类 -B`。
- 前端宏与办理页相关 80 项不同测试通过，覆盖宏插入/保存/重开、规则编辑、模板生成 UI、真实 inspector/provider 和 ActionChain；
  workflow type-check、60 套双语资源配对检查通过。入口为 workflow 插件与 schema/engine 的对应测试；
  workflow 包命令 `pnpm --filter @shenbi/editor-plugin-workflow test`、`pnpm --filter @shenbi/editor-plugin-workflow type-check`。
- UserPicker 权限修复：`OptionsControllerTest` 22 项、`OptionQueryManagerImplTest` 7 项，共 29 项通过。
  命令：`mvn -pl locode-platform-core -am test -DskipTests=false -Dtest=OptionsControllerTest,OptionQueryManagerImplTest -Dsurefire.failIfNoSpecifiedTests=false -B`。

上述选定测试均无失败或跳过，不是全仓库测试结论；重复执行不累计。后台隔离 H2 不替代实际业务办理或 MySQL 并发验证。
跳过测试的打包不计入测试结果；现有 ESLint 配置忽略 TSX，不能宣称 TSX lint 已覆盖。

## 2026-11-04 交互节点业务设置

实施及浏览器验收记录见 [改进方案与执行记录](../process/2026-11-04-interactive-node-business-settings.md)。后端 8 类 68 项通过，无失败或跳过，覆盖参数原文、普通/动态/委托待办、节点实例和租户查询范围。workflow 整包 `test --maxWorkers=2`：319/320 通过，剩余 1 项是原有模块必填提示未接线，原测试未改；默认高并发下的四项布局超时在限制 worker 后通过。类型、插件边界、技能及技能契约检查通过，双语资源配对通过；全仓 UI 文案检查仍有既有未分类项，本次修改无新增。

真实浏览器已验证参数声明、添加空行/空值、高级 JSON 错误不丢输入、扩展字段保存刷新重开、审批移除及撤销恢复，临时业务配置已还原保存。生成模板的 form/view 行为另由真实 ActionChain 执行测试覆盖；本轮未创建并发布新业务页面、未办理业务单据，不等同于真实审批全链路验收。
