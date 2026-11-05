# 本体验证与复验

所属领域：ontology。状态：当前实现与契约。更新日期：2026-11-05。

## 自动化资源

共享正文契约与测试：[共享 TypeScript 与定义夹具](../../../locode-www/packages/schema/contracts/ontology/)。后端存储/事务的业务验收资源仍为 [隔离统计 oracle](../../../locode-platform-core/src/test/resources/ontology/acceptance/scenario.fixture.json)、[需求及回执](../../../locode-platform-core/src/test/resources/ontology/acceptance/)、[需求DOCX](../../../locode-platform-core/src/test/resources/ontology/source/oil-warehouse-mag.docx)。资源各保留一份，正文规则不再由 Java 测试副本执行。

工具：[core test/scripts/ontology](../../../locode-platform-core/src/test/scripts/ontology/)。离线node validate-ontology-acceptance-fixture.mjs及对应node --test覆盖金额/ID/孤儿明细/合法旅程/时区/异常/聚合去重，只证明oracle一致性，不调用业务。

Run-OntologyTests.ps1默认既有本体回归；-MySql要求ONTOLOGY*TEST_MYSQL_URL/USER/PASSWORD且URL必须专用test库；-Stage5显式启用共用DDE专库配置；-LiveSources要求ONTOLOGY_PILOT_READONLY_URL/USER/PASSWORD。HTTP验收使用ONTOLOGY_HTTP_BASE、ONTOLOGY_ADMIN_USERNAME/PASSWORD及D/A/B/U/M/O角色ONTOLOGY*<角色>\_USERNAME/PASSWORD。私有注入，缺字段拒绝运行，不解析Markdown。

## UUID22 存储身份

`OntologyCloseoutTest` 核对新 ID 为 22 个 URL-safe 字符、解码后为 16 字节标准名称 UUID（version 3、variant 2）；相同租户/应用/模块/语义 slug 结果稳定，任一身份维度变化均隔离。发布和按作用域查询共用 `OntologyIdentity.storageId`，不在每次发布时重新分配随机 ID。

2026-11-05 使用 JDK 17 定向运行 `OntologyCloseoutTest`、`OntologyDesignReviewTest`、`OntologyDocumentStorageBoundaryTest` 和 `ProjectImportReferenceManagerTest`，共 43 项通过，无失败、错误或跳过。数据库字段长度及历史行未调整，不运行历史 ID 转换。

## 统一检查回归

按来源归档、正式导入同步草稿的本轮结果和复跑口径见[2026-11-05 验证记录](../../application/process/version-validation-records.md#2026-11-05-本体按来源归档与正式导入同步草稿)；浏览器验收与自动化测试分别记录。此前对象类型与双文件拆分见同文件的独立历史窗口，不累计用例数。

- 本体来源与对象边界：真实 DAO 的 definitionJson 对象及嵌套 null/数组/Unicode/CRLF 保持；DRAFT/CURRENT 只导出原生文档 info_0，不查正式或依赖表，RELEASE 只导出正版本配对文件。导入 0 写草稿；导入 N 删除目标同一本体 version≥N、保留低版本、写 N 并全量替换依赖，同事务同步根草稿、软删旧分组及更新节点；草稿手工修改需覆盖确认，执行核验并发摘要，跨应用只转换目标身份与声明引用，失败整体回滚，不调用 publisher。恢复无论来源都只写草稿，正式正文投影为根文档；不写正式表或索引。归档场景见[应用测试指南](../../application/Description/testing.md)。
- `packages/schema/contracts/ontology/validation.test.ts`：正文 Schema、分组先检后合并、内部引用/重复 ID、语义及凭据检查、109/407 双语及文件归属、未绑定零告警、坏容器隔离和输入不变。原 Java 纯规则类与专属测试移除，不保留双规则。
- `artifact-validation.test.ts`：主动核对才加载 API/flow/page/需求正文，节点与接口参数边界、需求锚点/hash、指定正式版本待核实、清单缺失/不可见/失败不当删除，未知关联原样保留。
- 后端 `OntologyDocumentStorageBoundaryTest`、导入引用和上下文权限回归：畸形草稿安全读取、已有未知关联保留、declared 索引、原生 scope 与权限、评审内容一致性；不再通过 Java 返回正文诊断。
- `OntologyDesignReviewTest`、持久化/控制器/导入及 generation 测试保留真实回执、hash、并发和作用域保护；没有 warning 二次确认或 inferred 自动确认。
- 前端 `validation-report.test.ts`、`model-sources.test.ts`、`ModelReview.test.tsx` 和宿主测试：正文检查零后端校验请求、warm VFS 缓存复用、按需工件读取、首次缓存水合不误判改稿、连续通知及检查结束窗口不丢失来源变化、无关工件事件不重读正文、未保存/非法 JSON、迟到响应拒收和 expectedDefinition 评审 CAS。同步回归覆盖旧快照缺少模块字段、曾误标升级完成的缓存、相同修订下的重启/增量恢复及读取失败；复用原快照通道，不新增轮询。控制台与定位仍共用同一报告，不在表单复制语义规则。
- `diagnostic-navigation.test.tsx`、`SemanticRuleForm.diagnostic.test.tsx`：从诊断列表到检查器的精确字段标记、高级 JSON 原值、重复定位重开分组、输入保持、编辑/报告过期后清除，以及跨文件已有未保存修改时拒绝旧索引。隔离 Preview `ontology-diagnostic-focus.spec.ts` 实际浏览器覆盖普通属性、参数折叠区与高级 JSON，等待动画结束后检查完整问题区域可见；`ontology.spec.ts` 覆盖新控制台标签顺序与原有诊断筛选/失败流程。
- `ModelInspector.repair.test.tsx`、`DiagnosticDetails.test.tsx`、`implementation-navigation.test.ts`：原关联及扩展保留、局部无效 JSON 不污染正文、应用/取消/原生保存、owner 聚合警告可直接修复、具体原因安全展示和双语切换、运行身份唯一映射到工件及节点。`ontology-property-repair.spec.ts` 在隔离内存环境完成定位→编辑→应用→单次撤销/重做→保存→真正关闭并重开→全文核对→重检；取消后再次编辑与切换元素保留未应用输入也必须实际浏览器通过。
- MCP `ontologyDocumentChecks.test.ts`、`ontologyVerification.test.ts`、Browser 桥接及 Max/Mini ontology-intent 回归：同源规则、缓存读与按需资源核对、保存后原生身份/全文/修订验证、warning 与原关联保留、明确拒绝陈旧或不完整证据；无本体工件路径不新增门禁。Skill CLI 独立安装测试证明无需 workspace/node_modules/外部 Schema 也执行同一规则。

从仓库根使用 JDK 17 运行 `Run-OntologyTests.ps1`。额外按改动运行导入及 workspace generation 类；不要把 `-DskipTests` 打包当测试。前端运行 ontology 插件测试、editor-ui 宿主定向测试和 shell 类型检查；MCP 使用其 package 的 Node 测试，Max 的 batch 测试使用 Vitest，Mini 使用 Node 测试。

实施取舍：集中复用现有 Schema、合并、会话与评审合同；删除过严规则、旧发布确认链、前端副本和旧过程产物。没有建设全工作区未保存快照、依赖闭包/局部批准、新追踪数据库、规则 DSL、兼容解析或自动业务修复。浏览器检查只读当前用户模型；不为展示通过修改需求、批准或重放业务。

## 当前职责划分的验收

定向保护：`OntologyDocumentWriteGuardTest` 覆盖缺字段 JSON、空值/辅助历史保留及真实 principal、module 身份和修订 CAS；`OntologyDesignReviewTest` 覆盖未评审草稿生成、完整源片段和读取期间修订变化拒绝、专用快照不依赖批准；`OntologySecurityTest` 保真实原生跨应用/租户拒绝，正文角色和敏感标记不再裁剪已授权上下文；`OntologyContextServiceTest` 保输入提示原值、分页和传输上限。运行结果以实际命令回执为准。

以共享 TypeScript 正文规则、按需工件核对与后端存储边界为当前验收对象。旧 Java 规则及报告测试已退休，历史运行次数保留于 Git，不作为当前实现的测试证据。

2026-10-23 定向回归已覆盖：共享正文与工件规则、Skill 独立安装执行、MCP 与 Browser 桥接、插件报告与属性修复、工作区缓存/同步及后端权限/存储/并发边界。外部 MySQL 环境测试仍需独立配置，跳过项不代表真实业务已验收。生产构建不替代自动化测试。

最终共享规则 37 项、Skill CLI/打包 13 项、本体插件 147 项、同步 v2 回归 38 项通过；MCP 本体集成 167 项、Browser 桥接 25 项及 Max 本体意图 11 项通过。后端职责迁移回归 101 项中 95 项通过、6 项外部环境测试跳过；模块元数据与 MCP 权限过滤另有 58 项通过。相关类型检查、Skills 检查、Schema 和 Preview 生产构建通过，后台已重建安装并以原配置重启。

浏览器验收使用隔离内存工作区验证定位、编辑、应用、撤销/重做、保存与真正关闭重开，并核对完整正文。普通技术检查不请求后端正文校验或读取 API 正文；只有主动“核对工件关联”才按需读取相关工件。真实 TestOnt03 页面只读复核完整正文和八个动作的原关联，不保存、批准或发布业务模型。

隔离浏览器 16 项均有通过证据，含四主题、两种尺寸的 64 张矩阵截图。新增读取计数使用独立订阅组件，避免验收观测触发宿主重渲染与对话框重复加载。真实 TestOnt03 刷新恢复登录后，技术检查为零错误、九条非阻断提示；主动核对工件后仍保留九条提示。重启前后及核对后的完整正文、八个动作的 implementation/security 按值比对一致。

## 本体备份恢复前检查（2026-10-24）

适配器覆盖占用/空闲、空分组及版本 0、无 scope 分组的原生模块、正文与原生归属矛盾、权限/读取失败，以及实际复制前不创建节点或入队。后端 `OntologyBackupRestoreH2Test` 经真实 workspace 提交、文档 Manager、唯一性 Guard 与 H2 查询验证原稿保护、不同分组、并发占用、逻辑删除及权限/修订；与既有 Guard 两项联合 15 项通过，无跳过。恢复原值和原有唯一性约束均保留，不自动覆盖原模型。

2026-10-24 在 SC6FB2 通过 Computer-use 实测已有本体备份的同模块、顶层分组恢复：创建副本前明确拒绝，保留备份预览和下载入口，并可“打开已有本体”。原文件 `2f74afb64ba84b3e95df12af9533ee41` 仍可打开，显示 1 对象、0 关系、11 字段及原有动作、权限关联；未逐字比对完整 JSON。同期普通文档的未保存内容备份、远端重载和独立副本恢复已实际完成；首次会话来源未确认的拦截与下载落盘边界见 [SC6FB2 界面验证](../../frontend/Description/testing.md#sc6fb2-真实-computer-use-验证2026-10-24)。这不代表已验证本体空闲作用域的新建恢复或所有文件类型的真实写入。

## 本体创建归属回执（2026-10-24）

后端回执改为使用文档保存返回实体的模块归属。新增单元及 H2 回归在修复前两项均因即时回执模块为空失败，修复后以标准 JDK 17、显式 `-DskipTests=false` 运行本轮选定的 7 类，共 74 项通过、0 失败/错误/跳过。覆盖数据库、commit、原始 manifest、snapshot/changes 一致性，以及普通无模块文档、已有模块保护、输入不变和幂等回执；范围及类名见[修复记录](../../frontend/process/ai-file-problems-design.md#91-本体创建归属回执)。

Core 安装及后台打包已完成，使用 `-DskipTests` 的构建不作为测试证据。TestDB 在新建业务模块 `mvmgmmw9` 正常创建本体，自动同步后首次技术检查为 0 条问题，原生检查快照与正文模块一致。通过属性输入说明、保存、关闭及文件树重开后，技术检查与工件核对仍各为 0 条问题，模块归属保持一致；未手动刷新远端、修改 JSON 或评审发布。模型身份与本机证据见[真实验收记录](../../frontend/process/ai-file-problems-design.md#91-本体创建归属回执)，ONT-06 已完成并从开放 backlog 移除。

## 人工复核与不可重放条件

TestOnt01油品案例：数量两位小数、升、产品规格手填、申请人取会话身份、UserB审批且禁自审、通过只表单据通过不扣库存；领用用途手填必填非空白。最新批准模型文档a3db79f0f83b4ae99163cb354d858302位于/出库申请/GF-05-06需求变更。分开登录申请/审批人，办理URL带真实任务参数。

已有通过/驳回单据已终态，只读复核；清理不重新提交/发布/授权。自审探针曾临时替换申请人，先确认恢复；回滚探针保持未发布。HTTP写入及角色工具不属于清理验证，重开先核对checkpoint/实例/业务真实状态。

关联身份和SHA见 [交付证据](../../../locode-platform-core/src/test/resources/ontology/acceptance/ontology-delivery-evidence.json) 与approval-recovery等最小回执，target不是永久真源。门户/大明细/历史详情/收益限制见 [backlog](../backlog.md)。
