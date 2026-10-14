# 文档清理执行计划

制定日期：2026-10-14。状态：目录设计与清理计划已形成；归档运行 Schema 已按用户授权完成迁移和定向验证，其余文档清理尚未开始。

执行依据：[clean-doc.md](../../../clean-doc.md)、[总体架构](../../Description/architecture.md)、[统一目录设计](../../Description/documentation-structure.md)。本计划覆盖整个 `document/`，并纳入 `locode-background-apis/docs/`、`locode-background-apis/scripts/` 中的说明和资产分类。先解除文档与运行/构建/测试资产的耦合，再逐领域收编、删除过程文件，最后整理 platform 和总索引。

## 1. 范围与盘点基线

以下为新增本轮规划文档前的文件系统盘点，包含隐藏/被忽略文件，不包含 `node_modules` 或其它代码目录。`document/` 共 **2,149 个文件、687 篇 Markdown、约 450.30 MiB**；其中 `process/` 为 **1,832 个文件**，约占 85.2%。Git 跟踪文件为 2,139 个；执行时重新区分受跟踪、未跟踪、被忽略内容，不能仅按 `rg --files` 可见结果推定全量。

| 当前目录 | 全部文件 | Markdown | process文件 | Description文件 |
| --- | ---: | ---: | ---: | ---: |
| shenbi | 1,398 | 293 | 1,377 | 20 |
| dde | 144 | 101 | 97 | 8 |
| platform | 108 | 65 | 60 | 12 |
| im | 96 | 8 | 92 | 4 |
| metadata | 85 | 16 | 82 | 3 |
| model-design | 79 | 44 | 30 | 5 |
| migration | 56 | 1 | 0 | 0 |
| frontpage | 51 | 47 | 39 | 11 |
| workflow | 36 | 31 | 28 | 8 |
| help-doc | 29 | 29 | 1 | 0 |
| delopAndVersion | 28 | 18 | 12 | 9 |
| system | 12 | 12 | 8 | 3 |
| mcp | 9 | 9 | 3 | 5 |
| propaganda | 8 | 3 | 0 | 0 |
| sop | 8 | 8 | 3 | 4 |
| document根文件 | 2 | 2 | 0 | 0 |

后台补充范围为 8 个文件：docs 两篇 Markdown；scripts 一篇 README、三个启动/部署脚本、两个脚本测试。相邻 `DOCKER_PUSH.md` 只作为部署说明去重的相关来源，不扩大到清理代码目录全部 README 或 AI 指令文件。

本轮先规划并完成用户明确追加的运行 Schema 迁移，不批量删除文档、不执行数据库迁移、不重放历史业务操作、不发布镜像/npm 或重启当前服务。后续按以下批次执行实际清理。

## 2. 已核查的运行和机器依赖

### 2.1 当前服务与检查范围

已只读核对当前本机监听服务：8080 为主后台 JAR，5173 为 locode-shell Vite，8890 为 applications Vite，3100 为 Node web-api 构建入口。检查范围包括 Java 生产源码、Maven 资源配置、前端/MCP/Web API 生产源码与构建资源复制链、启动脚本、当前后台 JAR 的嵌套 core 资源、相关本地配置和 Dockerfile。

检查时主后台通过 classpath 使用项目归档 Schema，不实时读取仓库 Markdown；生产构建原先从 document 取源。该间接依赖已通过R01迁移消除，当前运行JAR未重新打包，其内既有Schema与新代码真源字节一致。现代前端、MCP、Node Web API 的已查生产链路未发现固定读取 document 的依赖。该结论是当前静态/制品核查结果，不等于所有远端环境或所有配置组合都已验收。

`/app/document/*` 是业务 API；基础数据迁移服务从数据库中已发布的 Gateway 定义与平台 FileStore 取得业务定义/状态，不读取 `document/migration/`。Skills 当前从 `locode-www/skills` 或分发包取得，无需复制进 document。

### 2.2 必须迁移的资产及当前调用方

以下目标是代码资产的归属，不建立同内容的文档副本。表中测试位置在 P0 依据实际加载方式最终确定。

| 编号 | 当前来源 | 已确认依赖 | 目标与行动 |
| --- | --- | --- | --- |
| R01 | 原 `document/delopAndVersion/Description/contracts/manifest-v2.schema.json` | 原core/pom.xml的build/resources；ProjectArchiveSchema的 `/project-version/manifest-v2.schema.json` | **已迁移并验证**：唯一源为 `locode-platform-core/src/main/resources/project-version/manifest-v2.schema.json`；已删Maven外部资源项，同步JS校验器/注释/链接，内容和classpath路径不变 |
| R02 | 同目录 `version-command.schema.json`、process中的S01校验脚本 | validate-s01-contracts.mjs | Schema 归 `core/src/test/resources/project-version-v2/contracts/`；工具归代码测试/校验脚本目录；读取 R01 唯一生产源 |
| R03 | `document/platform/sql/createTables.sql`、`initData.sql` | background/scripts/start-local-h2.ps1 首次建库读取；部分 Java 测试读取正式DDL | 后台启动专用 bootstrap 归 `locode-background-apis/src/main/resources/db/bootstrap/`；更新启动器与跨模块测试定位；保持显式初始化，不引入自动执行 |
| R04 | `document/platform/sql/` 增量SQL与Python工具 | ontology/JobRun/migration等测试；同目录Python相互加载；未发现生产服务自动加载这些增量SQL | 逐文件核定：仍有效的显式部署DDL归 `locode-background-apis/deploy/sql/`，仅测试输入归 `core/src/test/resources/database/`；只有服务/启动确需的资源进入main/resources；Python整组归后台代码脚本目录；Markdown执行说明留operations/platform索引 |
| R05 | `dde/process/improve/dde-operator-manifest.json`、`shenbi/Description/templates/optNodeList.json` | locode-www/scripts/check-dde-operator-manifest.mjs；manifest-alignment.test.ts间接调用 | 归 `locode-www/packages/schema/contracts/gateway/operator-manifest.json` 与 `operator-prompt-descriptors.json`；同步四源脚本、source字段、AGENTS和开发说明 |
| R06 | `dde/process/improve/phase3-examples/`、DDE BestPractice、workflow最佳实践中的执行输入 | Phase3DemoFlowTestBase、Stage*、OntologyStage5IntegrationTest及流程demo测试 | 执行用flow/SQL/fixture归 `core/src/test/resources/dde/`、`workflow/` 的统一测试来源；阅读说明保留examples并链接代码 |
| R07 | `model-design/fixtures/`、被测试消费的本体样例/脚本 | OntologyCloseoutTest、OntologyValidatorManualTest、SemanticDetails.test.tsx等 | 按后端或前端所有权归测试目录；共享样本选定一个代码真源，同步消费者；运行ontology Schema现已归core资源，不复制 |
| R08 | `shenbi/process/agent-improve/evaluation/` 的冻结输入 | FrozenQuoteNativeObservationTest.java 的 EVALUATION 路径及SHA约束 | 最小冻结输入和既有观察来源归 `core/src/test/resources/agent-evaluation/`；生成结果写target或明确评测产物目录；保留预期缺席项及原字节 |
| R09 | frontpage 中低代码引擎白皮书 PDF | packages/locode-mcp/test/stdio-built-pdf.test.mjs；vendor web-api/test/built-attachment-extraction.test.mjs | 单一输入归 `locode-www/test/fixtures/documents/`，更新两个测试；不把外部白皮书当平台能力依据 |
| R10 | `document/migration/基础数据迁移/` 的API/页面/TSX与测试脚本 | MigrationPlatformSqlTest.java；5个本地JS检查 | 归后台迁移测试资源或应用交付代码来源；保留真实工件身份关系，更新检查路径；不改变已发布业务数据 |
| R11 | 从测试环境Markdown抽取账号/配置的历史验收脚本 | vendor locode-mcp/test/runOil*、prepareOil*、discoverOilResources等，部分旧路径已失效 | 有效工具改显式验收配置/环境变量；淘汰过时工具；不继续以Markdown标题/账号行作为机器配置合同 |
| R12 | preview e2e 证据输出到 platform/process/i18n/evidence | test-center-workbench.spec.ts | 改Playwright输出目录，防止后续测试重新生成已清空process |

### 2.3 后台 docs 和 scripts 的逐文件处置

| 文件 | 实际性质与核查结果 | 清理动作 |
| --- | --- | --- |
| `docs/login-password-policy.md` | 验证码策略、登录配置、改密与Redis许可的纯说明；未找到服务/构建读取 | 有效规则并 `system/Description/authentication.md`；部署参数说明并operations；删原文件 |
| `docs/releases/52-auth-cloud.md` | 2026-10-12发布、制品、验收和回滚记录；未打入当前JAR | 提炼必要部署/验收/恢复摘要到operations，不把单次发布状态当当前所有环境状态；删原记录 |
| `scripts/README.md` | 发布工具操作说明，与模块DOCKER_PUSH.md重叠 | 去重并 `operations/Description/deployment.md`；必要代码入口README只留链接 |
| `scripts/start-local-h2.ps1` | 有效本地初始化/启动代码，读取R03；local-h2配置和文档指向它 | 保留代码，移走其document输入并更新路径；不为验收搬迁而运行实际建库或停当前服务 |
| `scripts/publish-image.ps1` | 有效构建/镜像发布工具，调用同目录deploy-kubesphere | 保留代码与现有调用关系；更新说明链接，不当过程文档删除 |
| `scripts/deploy-kubesphere.ps1` | 有效部署/rollout工具，由publish-image调用 | 保留代码；本轮仅静态/纯函数测试，不执行真实部署 |
| `scripts/publish-image.test.ps1` | AST加载同目录函数的隔离测试 | 保留测试代码；若迁代码测试目录，同批修正脚本定位 |
| `scripts/deploy-kubesphere.test.ps1` | 部署patch、rollout等纯函数测试 | 保留测试代码，不打入生产resources |

两个 docs 文件没有运行时消费者；Dockerfile 只复制主 JAR。不能因“运行时不加载”就把仍有效的启动/部署代码删除，也不应把普通部署手册打进 JAR。若后续核查发现后台确实加载某份模板/配置，则依用户要求迁至 `locode-background-apis/src/main/resources/`，同批更新读取方式和打包验收。

## 3. 已知事实漂移与核定方法

架构提供分类基准；当前说明要按代码与现行合同重新核定。以下已发现的冲突须在所属批次解决：

| 冲突 | 核定动作 |
| --- | --- |
| 根README和架构引用不存在的 `dde/BestPractice/阶段5-流程业务集成` | 对齐实际 `workflow/Description/最佳实践` 及测试当前路径，再迁代码资产和阅读说明 |
| architecture仍称流程发布用单机锁 | 当前FlowInfoDao.lockFlowDraft及FlowDefineImpl已使用DB行锁；更新最终平台摘要 |
| architecture的业务助手P2/页面目录状态落后于后续执行记录 | 对照业务助手现行代码、execution-plan头部与真实验收，分别描述实现和覆盖范围 |
| ShenBi capability-matrix仍写B15进行中，progress已有当期收口 | 以唯一批次账本核定当期范围，保留strict全场景和样例未全部交付的限制 |
| SOP仍把应用地图列为复用现状 | 对照已移除代码和app-map-removal-plan，删除失效前提，改用现有工件能力 |
| frontpage README要求移process/archive | 删除该旧归档规则，采用clean-doc的提炼后删除规则 |
| 旧前端文档设计base_vue、apps/admin、独立apps/im/5180 | 核对有效源码和入口，删除旧目标；本机dist/node_modules残留不证明服务仍有效 |
| 通用测试环境说明与最新登录策略说明对testLogin限制描述不同 | 核对AuthController、过滤链与对应测试，再收编当前规则，不平移旧说法 |
| help-doc算子数量/页面缺章与现行契约不同 | 按当前合同更新任务指南，必要未补内容登记guides backlog |

## 4. 文件处置表与模块操作步骤

P0 建立临时 `file-disposition.csv`，覆盖范围内每个文件，一行一个来源。字段为：`source_path`、`tracked_state`、`kind`、`owner`、`consumer_type`、`consumer_paths`、`action`、`target_path`、`knowledge_section`、`backlog_id`、`evidence_requirement`、`verification`、`status`。允许多来源合并一目标，但不允许同一事实多处维护。

处置分五类：保留并改写、合并后删除、移入代码、提炼遗留后删除、无当前价值直接删除。删除项必须能说明已收编的知识/遗留或不再适用的原因。未跟踪的 clean-doc.md 是用户提供规则，不纳入误删范围；被忽略的现场资料单独核验。

每个领域按同一顺序执行：

1. 读 README、Description、process 状态入口和代码资源，确定当前事实及同类文件组。
2. 列出生产/构建/测试/脚本消费者，先迁机器资产、更新引用并完成相应验证。
3. 改写 architecture/contracts/development/testing 等长期说明，必要专题只保留一份正文。
4. 对历史未完成事项逐项核对：仍待做的登记唯一backlog，明确原因、前置、恢复信息和验收标准。
5. 将验收结果浓缩成范围、来源和限制；保留最小证据集，不把所有尝试记录转移到新archive。
6. 更新当前链接与消费者，核验后删除旧说明/过程文件，记录文件数变化。
7. 完成本模块验收门后再进入依赖它的领域；platform总体改写在各领域稳定后进行。

## 5. 分批执行顺序与交付物

估算按单人有效整理时间计，为首轮盘点后的工作预算，不是日历承诺。P0全量处置表完成后再校准。合计约 **11–19人日**；大部分可按文件所有权并行，机器资产迁移、状态核定与最终平台收编须顺序进行。

| 批次 | 前置 | 工作与具体交付物 | 退出条件 | 估算人日 |
| --- | --- | --- | --- | ---: |
| P0 盘点与基线 | 本目录设计 | 全量处置表；运行/构建/测试引用清单；现有断链基线；模块归属表；未跟踪/忽略文件清单 | 每文件有归属和待处置类别，runtime候选均有消费者结论 | 0.5–1 |
| P1 解除机器依赖 | P0；R01可先行 | 完成R01–R12代码资产归位；后台docs/scripts分类；更新加载/输出路径；纯说明不再被程序解析 | 生产、启动、构建、测试不依赖document，定向验证通过 | 1–2 |
| P2 system/resource | P1 | system认证/租户/角色合同；resource数据服务、ER、元数据、发布、字典/规则、资源事务；各自backlog | 身份/资源/事务边界清楚；旧metadata和认证过程可删除 | 1–1.5 |
| P3 frontend/page | P1/P2 | frontpage→frontend；提炼宿主/插件/VFS/性能；新增page的Schema、上下文、ActionChain、PC/移动/React、草稿发布 | 包README与跨包说明分工一致；旧宿主设计不进入backlog；改名引用有效 | 1–1.5 |
| P4 dde/workflow | P2/P3 | DDE API、算子、表达式、SQL/数据范围、JobRun/治理；workflow审批/实例/超时/业务接入；阅读examples与测试源码链接 | 四源门禁、模板/fixture加载验证通过；各运行规则唯一 | 1.5–2.5 |
| P5 application | P2/P3/P4 | 新应用领域；收编workspace、文档身份、模块权限、研发管理、版本/快照/导入恢复/发布；合并delopAndVersion | 对象目录与业务模块不混用；S15等验收范围/遗留无丢失 | 1–1.5 |
| P6 ontology/业务助手/IM | P2–P5 | model-design→ontology；从im拆business-assistant；IM保留当前消息/会话实现；单独列业务运行验收 | 本体现状/暂缓方向明确；开发助手和业务助手不共享错误分母 | 1–1.5 |
| P7 shenbi/mcp | P2–P6 | 领域格式移交；两轮改进收编；Agent架构/上下文/工件流程/Skills/恢复/评测；MCP连接/工具/stage/commit合同 | 唯一状态账本已收编；失败/unknown恢复信息保存；机器评测输入在代码 | 2–3.5 |
| P8 sop/guides/product | P2–P7 | SOP现行候选方案与试点条件；按任务更新指南；宣传材料去重和能力复核 | 未实施不冒充现状；指南链接当前合同；展示材料不作研发真源 | 0.5–1 |
| P9 operations/platform/导航 | 所有领域稳定 | 通用环境/部署/监控；后台docs和脚本说明合并；最后改总体架构、领域摘要、跨工件/权限/生命周期、根README | 架构状态与领域一致；所有模块有入口与代码落点 | 1–1.5 |
| P10 总验收与收尾 | P9 | 全量链接/引用/遗留覆盖核验；减量报告；删除process/空目录与临时清单 | 第8节验收门全部满足；必要持续事项进入backlog | 0.5–1 |

并行分工可为：身份/资源；前端/页面；DDE/工作流；应用/本体；Agent/MCP；业务助手/IM。阅读、分类、提炼草稿可以并行；正式落盘、共享资产迁移、旧文件删除和批次验收按表中前置门执行。共享真源由所属领域处理，其他批次只改链接，避免两人同时搬同一资产。P1和最终验收不以“各模块并行结束”代替全仓调用方验证。

## 6. 主要模块的收编清单

### 6.1 ShenBi与MCP

ShenBi是减量重点。`rg --files` 可见三个主要堆积目录为 agent-improve 497、check-1003 406、agent-evaluation 265；该口径不含被忽略文件，完整处置表以文件系统基线为准。

执行次序：先移交领域合同/机器输入；再收编当前第二轮和增量状态；随后收编第一轮机制；最后分开清理公司、本机和B15示例。拟形成 `architecture.md`、`contracts.md`、`development.md`、`testing.md`，以及有独立价值的 `context.md`、`artifact-lifecycle.md`、`evaluation.md` 和唯一backlog。

| 范围 | 必须保留的口径 |
| --- | --- |
| 第一轮公司VERTICAL-001 | 原公司验收来源与分母，不用本机或B15替代；样例五域/页面交互/本体采用的剩余范围独立核对 |
| 第一轮本机check-1003 | 原15目标、12要求、41子项及原生对象/接口/页面等分母；历史8/41等结果只表示当时该样例 |
| 第二轮B01–B15 | progress.md为唯一批次状态入口；2026-10-14按调整后的当期必要范围收口，不等于历史strict全场景通过 |
| I01–I06增量 | 六项已完成并部署；本轮未重新发布npm；没有同输入模型收益对照，不能宣称量化准确率/效率收益 |

候选遗留须核定类型：正式npm分发；合法网络条件下B07正向配对；F06 acceptancePlan及未分配要求；F08多轮/撤权/待办/PUT/DELETE覆盖；ER Browser正文证据；本体采用；显式pilot的专用代理收益。这些不能全部写成“平台代码未完成”。

冻结评测输入、原失败SUBMIT、unknown stage、业务终态等必须保留必要来源、关联身份和不可重放条件；迁移测试材料不执行这些业务。`FrozenQuoteNativeObservationTest` 部分用例带显式系统属性并会追加观察，清理验证先做静态路径/SHA/用例加载，不擅自启用现场观察测试。

MCP合并已有01/02为当前架构与边界，过期architecture-analysis不保留重复版本；旧“未实施”差距与第二轮工具/原生合同逐项对照。外部stdio、浏览器Runtime、DDE工具描述和业务Bubble四条相关链路的权限及传输语义明确区分。

### 6.2 其它领域的重点

| 领域 | 重点收编 | 重点核对的遗留/限制 |
| --- | --- | --- |
| system | auth-refactor、登录策略、租户/角色、基础数据迁移规则 | 条件型SSO/生物识别等；特定租户数据问题单独处理，不固化实时数量 |
| resource | 表设计、元数据/物理差异、引用与规则、事务scope/池刷新/in-doubt | 不把已闭合事务修复重新登记；不采纳的池化建议标明结论 |
| page/frontend | Schema组件/上下文、动作、编译/设计态、宿主、插件准入、性能复现 | 已退役宿主不恢复；旧V1 fallback和历史红测不自动成为新需求 |
| dde | data-scope权威配置、extProps、OpenAPI/Postman/MCP发现、算子、JobRun、治理 | 字段权限、方言/通知/真实项目覆盖等逐项核定；middle-platform候选需对照后续状态 |
| workflow | 数据库发布锁、审批、PageBinding、待办/流水、重试/归档/子流程 | 通知模板、子流程E2E、TTL/性能等候选；已实现审批/可靠性不可回退成待办 |
| application | workspace组织、配置管理、业务日志、版本/恢复/发布合同 | S15 PARTIAL、跨会话恢复/角色依赖/现场部署限制；不重新列已闭合null/LOB路径 |
| ontology | 元模型、存储、诊断、绑定、生成、来源/追溯、漂移 | 独立运行时为暂缓方向；收益和大明细/导航等覆盖边界保留 |
| business-assistant | 动态页面/API发现、本人待办、补参/办理/统计、Node与Java边界 | P5-S01延迟与真实场景覆盖，对照10月ShenBi现场证据避免重复或错误关闭 |
| im | 当前共享消息/会话接口、应用与编辑器入口 | 两篇旧im-bot宿主方案提炼必要边界后删，不恢复5180 |
| sop | 薄过程/skill/协作试点、阶段投资条件、实践引用 | 当前尚未启动的候选明确标注；S0/S1不写成平台现有产品能力 |
| operations | 通用环境、构建/启停、代理、镜像部署、SQL变更、监控 | 监控方案与已部署状态分开；账号/私有配置改获取方法而非复制到文档 |

## 7. 验证方式与服务保护

纯说明改写只做链接、事实与范围核验，不为低影响排版写实现镜像测试。机器资产或调用方改动才运行对应现有测试。包构建的 `-DskipTests` 不能计为测试通过。

| 改动 | 所需验证 |
| --- | --- |
| R01归档Schema | 原文件与新文件SHA/字节一致；ProjectArchiveIO/Model/DocumentArchiveFormat相关现有JUnit；S01 JS校验器；资源处理输出/classpath确认 |
| R03/R04 SQL与启动器 | PowerShell语法/路径校验；受影响H2/迁移测试使用唯一DDL；隔离临时库bootstrap验证，不执行现有用户库迁移 |
| R05算子清单 | `pnpm dde:operators:check` 与manifest-alignment现有测试；生成清单source字段和描述路径一致 |
| R06模板 | Phase3示例加载、workflow现有demo与OntologyStage5引用核验；只运行受影响用例 |
| R07/R10样例与夹具 | ontology/迁移fixture加载与现有JS检查；共享样本与引用一致 |
| R08冻结评测 | SHA、冻结分母、预期存在/缺席及输出定位；默认不启用现场观察/业务测试 |
| R09 PDF | 两个既有构建附件/PDF提取测试读取同一代码fixture |
| 后台部署工具 | 两个现有PowerShell纯函数测试；不运行镜像推送、登录或真实rollout |
| 目录改名与说明收编 | Markdown/图片/源码链接；代码注释、README、AGENTS、Skills、Maven、脚本、测试字符串全仓检查 |

Stage* middle-platform集成测试默认排除；触及作业编排行为才按仓库规则启用对应profile，不为仅路径迁移盲目启动全部长时测试。测试必须区分本机隔离用例、真实服务只读验证、现场业务写入，不借文档清理自动开展业务验收。

本轮规划和classpath源迁移无需重启当前服务。实际迁移若需要新包启用，先确认并停止占用JAR的后台，再按AGENTS执行core/reactor强制install、后台强制package、前端frozen-lockfile install，成功后启服务并验证登录、代理及受影响功能。后台重启后前端出现登录页，先刷新让保存的token恢复；仅刷新仍不能恢复时才由用户手工登录。

最终运行独立性应验证两层：静态/构建配置没有从document取运行资产；从代码资源构建的服务在隔离工作目录、无document挂载时仍能完成相关资源加载及功能验证。测试使用隔离配置或Mock/纯资源加载，不把当前真实服务或数据库作为破坏性探针。

## 8. 验收门与完成定义

1. **全量处置**：基线内每文件都有结果，无未核定机器消费者；不误删用户规则、被忽略必要材料或业务数据。
2. **运行独立**：生产服务、后台启动、构建资源和有效测试不再依赖document；有效工具/夹具归代码，文档仅链接。
3. **知识完整**：原有有效机制、格式、权限、状态机、恢复条件和必要反例都有唯一正式归宿；无把目标方案写成现状的漂移。
4. **遗留完整**：每模块最多一个backlog；每项有原因、前置、下一步和验收标准；历史/本机/公司/批次分母不混用。
5. **过程清空**：本轮所有process文件已收编、转遗留、迁代码或删除，空目录移除；不通过archive承接原文件全集。
6. **导航有效**：全部模块有README；根入口与platform架构可到达各领域；新链接无断链、旧目录无活跃调用方。
7. **必要验证通过**：受影响的资源/Schema/fixture/工具检查通过；记录跳过和限制，不把跳过构建当测试。
8. **减量可解释**：分别报告真正删除、合并、迁入代码、保留的文件/Markdown/字节数，不能把“搬到代码”冒充内容消除。

压缩方向是从687篇Markdown中移除重复过程与过时方案，以较少的长期合同和任务指南承担相同知识。最终文件数由必要内容决定，不设强行删减配额；1,832个过程文件零遗留与单一真源是明确验收条件。仅新增本轮规划不会宣称文档清理已完成。

每批结束记录：模块、来源/去向、收编知识、遗留ID、资产调用方、验证、删除数和待解冲突。P10先把结果摘要并入documentation-structure，移除或替换根README及目录设计对本计划的链接，再删除执行清单/本计划等过程文件，最后重跑链接和目录验收。持续规则保留在documentation-structure，剩余工作归backlog；Git历史承担过程追溯。

## 9. 当前执行记录

| 项目 | 状态 |
| --- | --- |
| 统一目录设计与清理计划 | 已形成，待按批次执行 |
| document及后台docs/scripts的首轮盘点 | 已完成；P0仍需逐文件全量处置表 |
| 当前生产/构建/启动/测试依赖专项检查 | 已完成首轮，结果见第2节；其它动态组合在P0/P1复核 |
| R01项目归档运行Schema | 已完成：旧源移除，生产构建仅使用模块resources；源码与target/classes资源SHA一致；Java定向63项及JS43正向/46拒绝断言通过 |
| 其它机器资产迁移 | 未执行 |
| 文档合并、目录改名及过程文件删除 | 未执行 |

R01初次JUnit运行64项，其中63项通过，另1项在Windows创建符号链接时因账号缺少权限报错；尚未执行该用例的归档断言。仅排除 `ProjectArchiveIOTest.rootItselfBeingASymbolicLinkIsStillRejected` 后，IO41、Model3、Format19共63项全部通过，未修改测试实现。未执行package/install、服务重启、业务操作或Git提交；本次资源处理/编译已验证新源可通过原classpath加载。
