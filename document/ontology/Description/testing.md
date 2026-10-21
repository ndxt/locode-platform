# 本体验证与复验

所属领域：ontology。状态：当前实现与契约。更新日期：2026-10-21。

## 自动化资源

共享真源：[三份定义夹具](../../../locode-platform-core/src/test/resources/ontology/fixtures/)、[隔离业务统计oracle](../../../locode-platform-core/src/test/resources/ontology/acceptance/scenario.fixture.json)、[需求及回执](../../../locode-platform-core/src/test/resources/ontology/acceptance/)、[需求DOCX](../../../locode-platform-core/src/test/resources/ontology/source/oil-warehouse-mag.docx)。OntologyCloseoutTest/ManualTest及前端SemanticDetails读取同一真源。

工具：[core test/scripts/ontology](../../../locode-platform-core/src/test/scripts/ontology/)。离线node validate-ontology-acceptance-fixture.mjs及对应node --test覆盖金额/ID/孤儿明细/合法旅程/时区/异常/聚合去重，只证明oracle一致性，不调用业务。

Run-OntologyTests.ps1默认既有本体回归；-MySql要求ONTOLOGY*TEST_MYSQL_URL/USER/PASSWORD且URL必须专用test库；-Stage5显式启用共用DDE专库配置；-LiveSources要求ONTOLOGY_PILOT_READONLY_URL/USER/PASSWORD。HTTP验收使用ONTOLOGY_HTTP_BASE、ONTOLOGY_ADMIN_USERNAME/PASSWORD及D/A/B/U/M/O角色ONTOLOGY*<角色>\_USERNAME/PASSWORD。私有注入，缺字段拒绝运行，不解析Markdown。

## 统一检查回归

- 后端 `OntologyAnalysisValidationTest`、`CrossArtifactValidatorTest`：可选建模字段、保留的结构/内部引用错误、警告级语义提示、结构隔离与原文不变。`OntologyValidationReportServiceTest` 覆盖当前文件替换、跨分组引用/重复 ID、来源归属、非法原文、快照过期、稳定指纹和零写入。
- `OntologySourceScopeTest`：已知授权来源变化产生 warning；未知或越权拒绝，且不读取实现/需求详情。需求内容变化进入同一报告，不只在发布时发现。
- `OntologyDesignReviewTest`、持久化/控制器/导入及 generation 测试保留真实回执、hash、并发和作用域保护；没有 warning 二次确认或 inferred 自动确认。
- 前端 `validation-report.test.ts`、`ModelReview.test.tsx`、宿主 `AppShell.test.tsx`：单请求、两页共享、文件/模块过滤、未保存/非法 JSON、首开代数初始化、失败/过期、旧响应丢弃、已保存版本评审保护及诊断通知。图投影/创建/表单测试不维护第二份业务校验。
- MCP `ontologyVerification.test.ts` 与 Max/Mini 的 ontology-intent 回归：新报告、输入/修订/代数核对，warning 允许跟踪，旧数组响应和陈旧证据拒绝；无本体工件路径不新增门禁。

从仓库根使用 JDK 17 运行 `Run-OntologyTests.ps1`。额外按改动运行导入及 workspace generation 类；不要把 `-DskipTests` 打包当测试。前端运行 ontology 插件测试、editor-ui 宿主定向测试和 shell 类型检查；MCP 使用其 package 的 Node 测试，Max 的 batch 测试使用 Vitest，Mini 使用 Node 测试。

实施取舍：集中复用现有 Schema、合并、会话与评审合同；删除过严规则、旧发布确认链、前端副本和旧过程产物。没有建设全工作区未保存快照、依赖闭包/局部批准、新追踪数据库、规则 DSL、兼容解析或自动业务修复。浏览器检查只读当前用户模型；不为展示通过修改需求、批准或重放业务。

2026-10-21 本轮回归：JDK 17 联合后端 182 项中 176 项通过，6 项依赖外部 MySQL 环境而跳过；H2 持久化、工作区 generation、导入、来源授权与报告测试实际执行。本体插件 118 项、宿主报告订阅定向测试、隔离浏览器 2 例与双语资源检查通过。MCP 包 1105 项中 1104 项通过、1 项依赖外部配置而跳过；新报告定向 24 项、Max/Mini 各 11 项通过。跳过项不代表真实外部数据库或业务流程已经验收。

shell 类型检查及生产构建、MCP 构建、插件边界和 Skills 检查通过；后台重新打包并启动。真实 TestOnt03 页面只读检查中，“问题”和“校验与发布”同为当前文件/模块 21 条：20 条既有绑定结构错误、1 条跨对象策略警告；强制重检后仍一致。未保存、修复、批准或发布该业务模型。

## 人工复核与不可重放条件

TestOnt01油品案例：数量两位小数、升、产品规格手填、申请人取会话身份、UserB审批且禁自审、通过只表单据通过不扣库存；领用用途手填必填非空白。最新批准模型文档a3db79f0f83b4ae99163cb354d858302位于/出库申请/GF-05-06需求变更。分开登录申请/审批人，办理URL带真实任务参数。

已有通过/驳回单据已终态，只读复核；清理不重新提交/发布/授权。自审探针曾临时替换申请人，先确认恢复；回滚探针保持未发布。HTTP写入及角色工具不属于清理验证，重开先核对checkpoint/实例/业务真实状态。

关联身份和SHA见 [交付证据](../../../locode-platform-core/src/test/resources/ontology/acceptance/ontology-delivery-evidence.json) 与approval-recovery等最小回执，target不是永久真源。门户/大明细/历史详情/收益限制见 [backlog](../backlog.md)。
