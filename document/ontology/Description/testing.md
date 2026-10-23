# 本体验证与复验

所属领域：ontology。状态：当前实现与契约。更新日期：2026-10-23。

## 自动化资源

共享真源：[三份定义夹具](../../../locode-platform-core/src/test/resources/ontology/fixtures/)、[隔离业务统计oracle](../../../locode-platform-core/src/test/resources/ontology/acceptance/scenario.fixture.json)、[需求及回执](../../../locode-platform-core/src/test/resources/ontology/acceptance/)、[需求DOCX](../../../locode-platform-core/src/test/resources/ontology/source/oil-warehouse-mag.docx)。OntologyCloseoutTest/ManualTest及前端SemanticDetails读取同一真源。

工具：[core test/scripts/ontology](../../../locode-platform-core/src/test/scripts/ontology/)。离线node validate-ontology-acceptance-fixture.mjs及对应node --test覆盖金额/ID/孤儿明细/合法旅程/时区/异常/聚合去重，只证明oracle一致性，不调用业务。

Run-OntologyTests.ps1默认既有本体回归；-MySql要求ONTOLOGY*TEST_MYSQL_URL/USER/PASSWORD且URL必须专用test库；-Stage5显式启用共用DDE专库配置；-LiveSources要求ONTOLOGY_PILOT_READONLY_URL/USER/PASSWORD。HTTP验收使用ONTOLOGY_HTTP_BASE、ONTOLOGY_ADMIN_USERNAME/PASSWORD及D/A/B/U/M/O角色ONTOLOGY*<角色>\_USERNAME/PASSWORD。私有注入，缺字段拒绝运行，不解析Markdown。

## 统一检查回归

- 后端 `OntologyAnalysisValidationTest`、`CrossArtifactValidatorTest`：可选建模字段、保留的结构/内部引用错误、警告级语义提示、结构隔离与原文不变。`OntologyValidationReportServiceTest` 覆盖当前文件替换、跨分组引用/重复 ID、来源归属、非法原文、快照过期、稳定指纹和零写入。
- `OntologyImplementationTrackingTest`：未知实现和不完整技术属性按 Schema 注解合并 warning、原值不变、缺省零问题、容器类型错误仍阻断、正式 API 节点存在/失效、节点绑定不套用整 API 入参，以及附带备注的已识别绑定仍保留父 API 依赖。导入引用回归区分原样保留的未知线索和需要真实映射的正式关联。
- `OntologySourceScopeTest`：已知授权来源变化产生 warning；未知或越权拒绝，且不读取实现/需求详情。需求内容变化进入同一报告，不只在发布时发现。
- `OntologyDesignReviewTest`、持久化/控制器/导入及 generation 测试保留真实回执、hash、并发和作用域保护；没有 warning 二次确认或 inferred 自动确认。
- 前端 `validation-report.test.ts`、`ModelReview.test.tsx`、宿主 `AppShell.test.tsx`：单请求、校验发布诊断与文件徽标共用报告、文件/模块过滤、未保存/非法 JSON、首开代数初始化、失败/过期、旧响应丢弃、已保存版本评审保护及诊断通知。`Console.bottom-panel.test.tsx`、`useBottomPanel.test.tsx` 覆盖本体仅保留设计及校验发布领域标签，并拒绝旧问题标签请求。图投影/创建/表单测试不维护第二份业务校验。
- `diagnostic-navigation.test.tsx`、`SemanticRuleForm.diagnostic.test.tsx`：从诊断列表到检查器的精确字段标记、高级 JSON 原值、重复定位重开分组、输入保持、编辑/报告过期后清除，以及跨文件已有未保存修改时拒绝旧索引。隔离 Preview `ontology-diagnostic-focus.spec.ts` 实际浏览器覆盖普通属性、参数折叠区与高级 JSON，等待动画结束后检查完整问题区域可见；`ontology.spec.ts` 覆盖新控制台标签顺序与原有诊断筛选/失败流程。
- `ModelInspector.repair.test.tsx`、`DiagnosticDetails.test.tsx`、`implementation-navigation.test.ts`：原关联及扩展保留、局部无效 JSON 不污染正文、应用/取消/原生保存、owner 聚合警告可直接修复、具体原因安全展示和双语切换、运行身份唯一映射到工件及节点。`ontology-property-repair.spec.ts` 在隔离内存环境完成定位→编辑→应用→单次撤销/重做→保存→真正关闭并重开→全文核对→重检；取消后再次编辑与切换元素保留未应用输入也必须实际浏览器通过。
- MCP `ontologyVerification.test.ts` 与 Max/Mini 的 ontology-intent 回归：新报告、输入/修订/代数核对，warning 允许跟踪，旧数组响应和陈旧证据拒绝；无本体工件路径不新增门禁。

从仓库根使用 JDK 17 运行 `Run-OntologyTests.ps1`。额外按改动运行导入及 workspace generation 类；不要把 `-DskipTests` 打包当测试。前端运行 ontology 插件测试、editor-ui 宿主定向测试和 shell 类型检查；MCP 使用其 package 的 Node 测试，Max 的 batch 测试使用 Vitest，Mini 使用 Node 测试。

实施取舍：集中复用现有 Schema、合并、会话与评审合同；删除过严规则、旧发布确认链、前端副本和旧过程产物。没有建设全工作区未保存快照、依赖闭包/局部批准、新追踪数据库、规则 DSL、兼容解析或自动业务修复。浏览器检查只读当前用户模型；不为展示通过修改需求、批准或重放业务。

2026-10-21 本轮回归：JDK 17 联合后端 182 项中 176 项通过，6 项依赖外部 MySQL 环境而跳过；H2 持久化、工作区 generation、导入、来源授权与报告测试实际执行。本体插件 118 项、宿主报告订阅定向测试、隔离浏览器 2 例与双语资源检查通过。MCP 包 1105 项中 1104 项通过、1 项依赖外部配置而跳过；新报告定向 24 项、Max/Mini 各 11 项通过。跳过项不代表真实外部数据库或业务流程已经验收。

shell 类型检查及生产构建、MCP 构建、插件边界和 Skills 检查通过；后台重新打包并启动。真实 TestOnt03 页面只读检查中，“问题”和“校验与发布”同为当前文件/模块 21 条：20 条既有绑定结构错误、1 条跨对象策略警告；强制重检后仍一致。未保存、修复、批准或发布该业务模型。

2026-10-23 实现追踪与属性修复复验：标准 JDK 17 扩大后端回归 193 项中 187 项通过，6 项外部环境测试跳过，零失败；本体前端 141 项通过，隔离浏览器原有 12 例和新增 3 例通过（含四主题、两种尺寸及保存后关闭重开核对），新增离线 Schema 注解校验 5 项、MCP 验证消费 25 项、Max/Mini 各 11 项通过。定向类型检查、插件边界、Skills 检查与 Preview 生产构建通过。全 Skills 包 125 项中 124 项通过，剩余失败是已有 Gateway collection 示例测试期待 assign、实际示例为 define-data，与本体改动无关。

2026-10-23 提示语义复验（规则版本 `2026-10-23.1`）：后端 5 类定向测试 74 项通过，统一英文标题后新提示测试 8 项再次通过；本体前端 142 项、离线校验 5 项、MCP 验证消费 24 项、属性编辑保存重开浏览器 2 项通过，定向类型检查与 Skills 检查通过。新增覆盖 109 双对象名称与稳定 ID、缺名称回退、同名不同 ID、合理跨对象关联保留说明、407 不等于动作未实现、原关联不变，以及纯需求动作和函数未绑定实现不告警。

重新构建并启动本地后台后，已登录的 TestOnt03 编辑器重新技术检查仍为零错误、九条非阻断警告；109 在列表及定位后的属性栏显示审批记录（approvalRecord）与请假申请（leaveApplication），407 显示“实现关联待核实”及“不代表动作尚未实现”。只读比对重启前后的完整正文和八个动作的实现、策略关联完全一致；未保存、批准或发布真实业务模型。

同日已重建安装 core、重打包后台、执行冻结锁文件的前端依赖安装并以原配置重启。按现有 token 刷新恢复登录后，真实 TestOnt03 模型强制技术检查为 0 error、9 warning（8 条原实现线索待核对、1 条原跨对象策略关联提示）。重启前后逐字段比较整份模型与 8 个动作的 implementation，全部一致；未通过删关联、替换类型或改写 ID 消除错误。真实页面只读复验，不提交设计评审或发布。

## 人工复核与不可重放条件

TestOnt01油品案例：数量两位小数、升、产品规格手填、申请人取会话身份、UserB审批且禁自审、通过只表单据通过不扣库存；领用用途手填必填非空白。最新批准模型文档a3db79f0f83b4ae99163cb354d858302位于/出库申请/GF-05-06需求变更。分开登录申请/审批人，办理URL带真实任务参数。

已有通过/驳回单据已终态，只读复核；清理不重新提交/发布/授权。自审探针曾临时替换申请人，先确认恢复；回滚探针保持未发布。HTTP写入及角色工具不属于清理验证，重开先核对checkpoint/实例/业务真实状态。

关联身份和SHA见 [交付证据](../../../locode-platform-core/src/test/resources/ontology/acceptance/ontology-delivery-evidence.json) 与approval-recovery等最小回执，target不是永久真源。门户/大明细/历史详情/收益限制见 [backlog](../backlog.md)。
