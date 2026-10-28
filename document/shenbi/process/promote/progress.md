# ShenBi 改进实施进度

更新：2026-10-26。第一批 **R01、R12、R02、R06、R04、R03、R05**（起始提交 `011f93da4`）已按[必要目标 A01–A07](acceptance-plan.md)收口，后续 R10/R11 已完成限定范围。复杂自主生成与效率收益仍未证明，原20格及失败保留历史。本轮新增范围为用户批准的 **N01、N02、N04 实施，以及 N03 定向验证后按已确认问题修复**，与第一批分别记账。

当前架构与权限以 [architecture](../../Description/architecture.md)、[contracts](../../Description/contracts.md) 为准；冻结分母、逐轮结果与证明边界见[评测记录](evaluation.md)。本页只维护实施状态，不重复保存完整轨迹和历史统计。

2026-10-25 按用户确认调整为先实施收尾、再集中验收、最后按[独立问题清单](acceptance-issues.md)逐项改进。核对的三处收尾均已完成：R01 删除无用途待办字段投影，R02 移除旧资料强制 Script 指导，R06 补齐常规读取目标关联及累计原因诊断，并删除旧的重复观测。其余已实现能力与待业务验收分开，不用失败格直接推断缺少功能。第三轮 FB03 Mini 第二次 trial 虽已保存和自然结束，非空资格检查仍返回 `[null]`；第三次 trial 未启动，临时记录已清理，不再重复该失败试验。实施收尾后的 FB06 Max、FB07 Max 各单次集中验收新增两格未通过，当前为 **2复验通过/7未通过/1环境受阻/10未执行**。

2026-10-25 用户追加的[约束必要性审计](constraint-simplification.md)已实施。body 类型约束已按后续运行证据纠正：字符串虽可被组件解析后写库，但节点输出和字段读取不等价；按用户确认，工具 body 统一 object，删除额外动态校验，不删除基本类型声明。第三轮 Max/Mini CRUD 的五项业务复验均已通过，属于复用原工件、有反馈的修复验证，不是自主首轮或新生成质量通过。旧拒绝仍记当时未执行，首轮与二轮记录保持。最新验证见本页末节。

## 原需求再复核后的实施（2026-10-26）

依据[再复核方案](reassessment-20261026.md)，源码起点 `e470dafd9`。用户批准实施 N01/N02/N04，N03先验证再决定修复；N05–N08不在本轮范围。沿用现有合同、协调器、结果和测试资源，不增加平台门禁、固定阶段或业务特例。两个原有无关未跟踪文件保持不动。

| 项目 | 当前状态 | 改动与验证范围 |
| --- | --- | --- |
| N01 知识纠错 | **已完成并验证** | 办理人说明、SQL分页来源与覆盖关系；源合同、Java注释、双语界面、Skills及派生引用同步。现有定向测试21/21，生成/漂移/类型/lint与Schema/Skills构建通过 |
| N02 当前说明与维护入口 | **已完成并验证** | 删除旧总量限制/过时待办，校准宿主、Trace状态及分发能力；统一串行check和CLI帮助实际通过，文档链接检查通过；CLI既存lint边界见下文 |
| N03 部分扫描 | **已确认、修复并验证** | 4个真实截断反例确认回执缺少完整性；仅修改两图results投影和说明，merge/边/节点数不变。H2六例6/6通过，不连接MySQL |
| N04 子代理交接 | **已完成并验证** | 实际预算与默认/覆盖来源、统一有界结果投影及原字段续读；标准入口164/164、Mini原有68/68，相关构建/类型/浏览器/导出/lint通过 |

本轮批准范围已完成。以下 N01–N04 小节记录首次源码/确定性验证阶段的结果：该阶段没有新增模型或业务调用，也未重启服务。用户授权`http://localhost:5173/?id=TestOnt01`作为可修改、删除及开展破坏性测试的项目，后续又要求重新构建并做必要实机检查；实际服务加载和两引擎只读验证见下方新增小节。不重跑旧20格、不改变历史分母，也未发布外部包。

### N01：知识真源与实际消费同步

`submit-flow.userCode`明确为本次实际办理人员，区别于创建流程者、平台登录上下文和授权来源；仅改Schema描述、Java注释与对应资料。SQL分页允许顶层或`queryParams`选一处，顶层非null求值覆盖同名参数；保留有效的queryParams-only示例，删除重复配置要求，不改后端执行或新增校验。

既有一致性测试还发现这两个节点的中英文界面资源仍用旧描述，已一并修正（每个语言文件5条）；从翻译待办清单删除对应4条已解决路径。API节点引用和portable校验bundle由现有生成器更新，无手写副本、无新增文字镜像测试。

验证：`node --test packages/locode-skills/test/scenario-guidance.test.mjs packages/locode-skills/test/contract-drift.test.mjs` **4/4**；`pnpm --filter @shenbi/schema exec vitest run contracts/gateway/index.test.ts contracts/contract-display-resources.test.ts` **17/17**。首次界面资源检查16过/1失败，修实际资源后通过；首次生成漂移也按唯一生成链收口，没有放宽断言。

`skills:check` 11项、`skills:check-contracts`（page119/API100/flow32/mobile97）、Schema type-check、两节点ESLint和格式、`dde:operators:check`均通过；Schema与`@locode2/skills`构建依次通过。Java运行未改，原分页/办理证据复用，不冒称本轮重跑。日志与完整命令见本机`D:/tmp/shenbi-n01-final-20261026.md`及同名前缀日志。

### N02：清理当前说明与可执行维护入口

当前架构删除已取消的单根12个上限，补主编辑器宿主；backlog/development删除已被后续实现替代的暂缓状态和旧公开骨架验收要求，E02摘要收敛为5000条fixture已通过、历史pending/500根因未知。R12过程文档明确是已完成第一批的设计依据，现行合同只归Description；有日期的失败记录、未完成历史业务和未知回执保留。

vendor的`pnpm check`脚本统一串行递归检查，AGENTS/README使用同一入口，避免嵌套构建互相清空dist。CLI示例、帮助和错误提示删除pnpm 11会透传的多余`--`，日志/benchmark示例同样校正，没有新增参数兼容分支。`pnpm check`与`pnpm run example:basic --help`均实际exit0，后者正确显示当前Usage且不发模型；文档本地链接与`git diff --check`通过。

扩大到CLI文件的lint发现`benchmark-model.ts`两项既有`no-explicit-any`，`providerConfig.ts`两项既有`preserve-caught-error`。用`git show e470dafd9:<path>`原文经同一ESLint入口核对，4处及行号完全相同；本轮只改命令文字，不为此追加类型/错误处理改造，也未关闭规则。N04自有TS和basic-chat lint实际exit0。基线及最终日志见`D:/tmp/shenbi-n02-baseline-*-lint-20261026.log`、`D:/tmp/shenbi-n04-owned-eslint-20261026.log`。

### N03：先验证采集器，再修回执

两图实际职责为merge已观察的索引/FK记录，保留缺席旧行，不是完整目录发布或退休。已有Stage34测试需要MySQL，因此新增隔离H2组合测试，直接加载原两个JSON，使用真实SchemaInspect、Map、SqlWrite与图执行；资源目录元信息由测试装配，未连接运行数据库。

修改前4个小预算反例真实产生`objectDetailTruncated`或`flatTruncated=true`，但外部均返回普通`{code:0,message:OK}`，没有范围/部分状态；已有索引7行、关系3行及未观察旧行保持。这证明的是**采集回执信息缺口，不是误删或平台执行失败**。另外2例用于新完整输出合同和已有幂等行为，不计作原运行失败。

确认后只将两个现有results节点改为结构化data投影：scanRunId、scope、原生summary、truncated/flatTruncated、SUCCEEDED/PARTIAL。没有新增节点、边、算子或发布门；index仍11节点10边，relation仍7节点6边，所有非results节点和边逐项保持。同步fixture职责说明与DDE治理说明；唯一既有Stage34调用只核hasErrors和落库，不依赖旧state形状。

Java17运行 `mvn -f locode-platform-core/pom.xml test '-DskipTests=false' '-Dtest=MetadataDetailCollectorCompositionTest' -B`，最终 **6/6，0失败/错误/跳过**，含4个partial、2个完整/重跑与旧行保留。初次装配漏注册Map和一次测试快照Long/Integer比较属于测试准备错误，已分别改正，不算产品缺陷；没有降低业务断言。最终测试移除临时打印，原失败回执仍保留在`D:/tmp/shenbi-n03-red-native-20261026.{log,xml}`；最终`green-clean`日志/XML与`final-facts`位于同一前缀。

### N04：同一预算、同一结果交接

预算集中由协调器旁的同一解析函数提供，供角色目录、模型提示和实际context/deadline消费；run/result记录默认、有效值及显式覆盖。原8/16/12轮、宿主10分钟、自定义定义、请求覆盖及许可等待规则保持。没有新增额度、强制阶段或独立预算存储。

前台Agent、后台通知、List/Wait复用同一有界SubagentResult投影，删除旧前台`data.result`字符串镜像和各处重复拼装。原状态/错误/停止原因有才展示，未将Mini未提供的stopReason补造为Max字段。预览省略字段有名称和续读提示；`AgentWait.result_field`从原结果按同一Unicode分页读取结构字段JSON文本，未提供与显式空数组分开，无新工具或结果存储。

API/Page专用委派保留submitted、nativeSaved、runtimeAcceptance等原业务语义，仅附共享预览；独立复核发现的“先拼全文再附预览”重复已删除，整体按实际结果预算预留空间。文件变化不冒充原生保存，child结束不冒充业务验收。旧权限、CAS、作用域、取消与网络策略不变。

源码目标8文件先期164/164；完成公开包构建后，再经**仓库默认Vitest配置164/164**复验，不依赖本机source-alias配置，不叠加两轮数量。新增7例覆盖双引擎实际默认/覆盖、两轮到限后的真实回执、四路径事实一致、超长字段续读和缺字段/空数组；既有typed/终态/超时/Max运行回归保留。Mini原有`runtime.test.ts`另 **68/68**。初期新测试的工厂Promise、样例长度和stopReason假设已纠正，没有为测试改变产品策略。

复验命令（`locode-www/vendor/claude-lib`）：

```powershell
pnpm exec vitest run test/subagent-budget-results.test.ts test/subagent-result-pagination.test.ts test/locode-api-writer-agent.test.ts test/locode-page-writer-agent.test.ts test/managed-delegation.test.ts test/subagent-terminal-projection.test.ts test/subagent-timeout-projection.test.ts test/runtime.test.ts
pnpm check
pnpm check:browser
pnpm test:exports
pnpm run example:basic --help
```

宿主`locode-www`另运行`pnpm --filter @shenbi/locode-shell type-check`与`pnpm --filter @shenbi/agent-pi exec node --import tsx --test test/runtime.test.ts`。Core→Node runtime→agent-runtime→Pi→Bridge五包构建及上述检查均通过；N04格式与自有TS lint通过。构建、导出与测试顺序执行；frozen install确认57个workspace链接正常，锁文件无变更。日志在`D:/tmp/shenbi-n04-*-20261026.log`，最终业务边界仍为源码与确定性机制验证，不是新真实模型交付或效率收益。

### N01–N04 服务加载与 TestOnt01 实机检查（2026-10-26）

按用户要求重建并加载本轮工作区修改。停止原 Java 后，Core reactor 强制 install、后台强制 package 均成功；target、Maven 已安装和后台 JAR 内三份 Core 哈希一致。保留公司 `application.yaml`、default profile 和原 `LOCODE_APP_HOME`。两次 Maven 构建均使用 `skipTests`，不计测试通过。

前端先做 frozen install，再按依赖顺序构建所需 43 个包。首次 applications 构建出现 TS2322：vendor 独立 workspace 安装将部分根共享包的 junction 指向另一套 Ant Design/React 类型，普通安装及单独 `--force` 被 pnpm 的 optimisticRepeatInstall 快捷判断跳过。使用 `pnpm install --frozen-lockfile --force --offline --config.optimistic-repeat-install=false` 恢复根锁文件链接后，核对实际解析路径并通过 React 单实例检查，续建两个前端应用及 Agent API 成功。没有修改应用源码、放宽类型检查或改锁文件。保留 Vite 大包/混合导入警告，不将构建通过表述为零警告。

隐藏窗口恢复服务：8080 Java PID `20420`、3100 Agent PID `19084`、5173 Vite PID `10920`、8890 Applications PID `7216`。Agent bundle SHA256 为 `784F0343058C7F2A51F17E52AEB974DBC1CA45A888406D505932A90F219D9E8A`；实机 Trace 的 clientBuildId 为 `e470dafd9a11-2026-10-26T02:10:49.362Z`，包含未提交修改，不能仅凭提交前缀判为旧运行时。Agent 直连/5173 同源 health、两前端登录配置代理均正常。TestOnt01 刷新后自动恢复杨淮生登录，编辑器、文件、原生问题列表和模型目录正常；8890 同项目菜单、身份和业务助手历史页面也已真实渲染，未发送业务助手消息。

使用既有 `zhipu/glm-5.3` 配置，在 Max、Mini 各发送一次相同的只读小任务：前台 analyze 子代理以 `maxTurns=4` 读取 `QA_SCHEMA_20261024_STATES.db.json` 原生问题列表，父代理用 AgentList 核对预算及回执。两轮都读取到 3 项既有问题，来源 `database-er.problems`、`saved`，reportVersion 均为 `2020:fvqcq:poha66`；页面 Agent 原始回执显示 completed、预算 4 轮/600000ms、默认 8 轮。父子任务自然结束，Trace 实际工具调用无写入、无提交，未把原生问题数当作业务失败或执行修复。

| 引擎 | 本次 Trace | 实际模型请求（含子代理） | 子代理轮数 | 结果 |
| --- | --- | --- | --- | --- |
| Max | `trace_500bd294-4084-4cdf-88ec-ad8799e4b216` | 6 | 2 | 只读读取、预算与 AgentList 交接通过 |
| Mini | `trace_89832025-4da3-4548-9c6b-3e3572cfa332` | 9 | 3 | 同上；保留其原生终态字段，不补造子代理 stopReason |

浏览器首次加载和一次长文本输入曾超时，均先核对页面/已输入内容再继续；未重复发送模型任务。验证后恢复原 Max 选择。证据位于 `D:/tmp/shenbi-n-reload-20261026/`，包括构建/链接/启动/HTTP、两轮 Trace 摘要和页面截图。此次仅证明服务加载、登录、原生诊断及子代理交接；不重跑完整业务验收，不新增业务工件，不将这些请求数用作效率对照结论。N03 仍以此前 6 项 H2 证据为准，没有向公司库执行治理测试。

提交前同步：远端 master 新增 5 个提交，已从 `e470dafd9` 快进到 `44bb8350f`，与本轮 58 个文件无交集，逐文件哈希核对确认本轮改动完整保留。因远端修改了 N03 使用的图执行引擎，补跑 Java17 reactor 定向测试：`MetadataDetailCollectorCompositionTest` **6/6**、`BizOptFlowDraftNestedLoopTest` **8/8**、`BizOptFlowLoopLimitTest` **24/24**，合计 **38/38，0失败/错误/跳过**。命令为 `mvn -pl locode-platform-core -am test '-DskipTests=false' '-Dtest=MetadataDetailCollectorCompositionTest,BizOptFlowDraftNestedLoopTest,BizOptFlowLoopLimitTest' '-Dsurefire.failIfNoSpecifiedTests=false' -B`；日志见 `D:/tmp/shenbi-n-submit-20261026/java-integration.log`。本次提交前同步完成源码集成及定向复验，服务实机证据仍对应上节加载时的版本。

### 最新 master 重建、公司配置重启与必要检查（2026-10-26）

按用户要求，fetch 后确认本地 master 与 origin/master 均为 `7b8c0050ed83528074aecd6078dbd375ff14a18c`。核对旧进程身份并停止后，依次完成 Core reactor 强制 install、Java 后台强制 package；target、Maven 已安装及后台 JAR 内三份 Core SHA256 均为 `54117FD2BD3B97EDC703810F1B40C1BDB5DE6EEB96FEE164A89E03F11EF63FC9`。公司 `application.yaml` 构建前后及包内哈希一致，沿用 default profile、原 `LOCODE_APP_HOME` 和 `/apis`，没有切换本地 MySQL 或 H2 启动配置。Maven 使用 `skipTests`，不计测试通过。

前端完成 `pnpm install --frozen-lockfile --config.optimistic-repeat-install=false`、React 单实例检查以及编辑器、Applications、Agent API 所需 43 包构建。初次构建发现 ontology portable 校验 bundle 漂移：根锁的 AJV 依赖 `fast-uri 3.1.2`，vendor 锁为 `3.1.4`；仅在临时生成调用中切换该依赖，即精确复现旧 bundle，确认不是规则源或格式化变化。保留根锁和依赖链接，运行现有 `ontology:generate` 更新派生文件；原一致性检查、Skills 构建及现有 `ontology-validator.test.mjs` **5/5** 通过，再完成 43 包构建。没有更改规则、生成器、锁文件或放宽检查。该生成文件更新与本节记录留在工作区，本轮未提交或推送。

隐藏启动后，8080 Java PID `37444`、3100 Agent PID `3764`、5173 Vite PID `23756`、8890 Applications PID `32072`。Java 登录配置、Agent 直连/同源 health、两个前端首页和登录配置代理共 7 项 HTTP 检查通过。两前端均通过本地代理访问公司配置的 Java 服务。Agent bundle SHA256 为 `784F0343058C7F2A51F17E52AEB974DBC1CA45A888406D505932A90F219D9E8A`；真实 Trace 的 clientBuildId 为 `7b8c0050ed83-2026-10-26T06:16:00.581Z`。

浏览器先刷新原页面；首次冷启动停留空白，预编译结束后新开 TestOnt01、再次刷新原工作台，均自动恢复杨淮生登录，没有输入凭据。TestOnt01 文件、原生问题面板、Max/Mini 选项与既有模型目录可见；8890 同项目菜单、身份和业务助手历史正常渲染，未发送业务助手消息。

只读 ShenBi 检查使用既有 Max / `zhipu/glm-5.3` 配置，未派生子代理或执行业务写入：

| 检查 | 证据与结果 | 边界 |
| --- | --- | --- |
| 原生问题列表首次读取 | Trace `trace_2cb3a3db-e8c0-4965-9a4e-745f9395e9ee`，9 次模型请求，1m24s 后 `end_turn`。显示名称被当作路径的两次读取失败后，Glob 定位实际双后缀文件，原生 problems 调用成功；页面显示 3 项既有测试问题 | 过程中一次上游模型请求失败后恢复。工具仅返回首页 1 条、总数 3、`source=saved`、`reportVersion=1900:zhwsbk:rx0v1e`；因读取时报告变化标记 `stale/complete=false`，不算完整稳定报告验收 |
| 稳定后限定一次复核 | Trace `trace_cff56f20-a861-43e9-8939-0494fc527aa0`，仅 1 次模型请求、0 次 ShenBi 工具执行；模型输出无关的 `Z.ai Built-in Tool` 图片/网页内容，50s 时人工点击停止，终态 `aborted`，输入框恢复空闲 | **未通过**。文字中的工具名不证明 ShenBi 实际调用过这些外部工具；原因尚未定位，记录到唯一 backlog A13，不继续调用模型凑通过 |

本轮结论：四服务、公司配置加载、登录及首次原生诊断链路已确认；稳定报告模型复核未通过，不能表述为 ShenBi 检查全部通过。没有重跑完整业务验收、Mini 子代理场景或 N03 治理测试，没有修复或发布测试项目中的 3 项预置问题。构建、依赖差异、进程、HTTP、Trace 摘要及页面截图位于 `D:/tmp/shenbi-master-reload-20261026/`。

## 服务加载与页面检查（2026-10-26）

按用户要求加载本轮修改，只验证服务、登录和页面，不重复完整业务验收。加载基线为 `daf7f8390`。在 `locode-www` 按依赖顺序重建 Agent API、Agent/工作流插件及相关依赖（28 包），确认旧进程身份后，隐藏窗口重启 3100 Agent API 和 5173 Vite；Vite 使用 `--force` 重建预打包缓存。本轮没有拉取、同步或切换分支，也没有 Java/依赖声明修改，8080 Java 保持原进程。

启动证据：本地 07:11，Agent PID `10480`，Vite PID `31188`（launcher `2264`），Java PID `47716`。Agent 实际加载的 `dist/server.mjs` SHA256 为 `2801C14EF7DF720B836FC842D61F9CDF5C9060137884F111A0EDC7C19229C5D8`。3100 直连及 5173 同源 Agent health 均 200/ok，登录配置为 200/code 0，模型目录正常；7 个实际 Vite 模块核到共享内部提示过滤、两引擎新指导和保留的语言订阅。CLI 不在本轮服务加载范围，沿用前轮构建/验证结果。

页面刷新后自动恢复 codefan/TestDB；Max、Mini 原历史会话均可读取，终态保留为原 end_turn，未自动发起模型。检查同时发现工作流画布持续报 React 重复更新：宿主新建 renderContext，使 FlowEditor 选择回调每轮变化，触发 FlowCanvas runtime 注销/注册，再回写宿主状态。关闭 ShenBi 面板仍复现；真实浏览器调用栈已定位这条依赖链。循环形成于此前 `80e3f858a` 将选择回调加入 runtime effect 依赖，并非本轮重启、locale 清理或共用审批宏构造引入。

已将选择回调的依赖收窄为实际使用的 `requestInspectorTab`，不增加宿主协议、标志位或延迟兜底。真实画布回归先复现“上下文重建使注册次数 1→3”，修复后 FlowEditor、viewport、locale 三文件 **14/14**，workflow 构建、TSX lint 和格式检查通过。Vite 加载修复后重新刷新同页：`currentUser`、`loginInfo`、TestDB 应用与文件库均 200/code 0；身份、画布、模型目录、会话历史和输入框正常。原 Max 终态仍为 `2026/10/25 23:35:55 end_turn`，无自动运行；后续控制台检查未再出现重复更新错误。完整 warning 记录保留 Ant Design `overlayStyle` 弃用、依赖多实例和 React Flow 加载阶段端口提示，最终 DOM 已有 6 节点/5 连线，不宣称控制台零警告，也不扩展为 UI 组件迁移。

本机证据目录：`D:/tmp/shenbi-reload-20261026/`，含构建/启动日志、HTTP 与实际模块检查、修复前 React 调用栈、修复后页面及控制台记录；定向红绿测试见 `D:/tmp/shenbi-workflow-runtime-context-final-20261026.md`。未发送模型任务，未新增业务写入，第一批与后续业务验收分母保持原记录。

## 后续检查：必要测试与真实问题已复核（2026-10-26）

基线`e7ca1add5`。用户要求删除无意义测试、验证必要测试及真实遗留问题；逐项分类见[问题清单](acceptance-issues.md#2026-10-26测试必要性与真实问题复核)。原20项用例仍有实际行为价值，保留用例并删除settled、合成终态、强制续轮和启动账本门禁等废弃断言；恢复与协作直接核身份、原写次数、独立读回及实际文件成果。没有恢复旧约束、提高测试超时或skip失败。

确认并修复两处实际消费端缺陷：此前更换纠错标记时Node/Web摘要与历史时间线漏同步；CLI遗漏排队输入事件。内部提示识别归现有Core投影模块，四处复用，原始transcript与真实用户输入不改。另清理两引擎旧目标登记提示、无用导入/绑定和无效lint注释，补完整ResizeObserver测试替身；没有修改产品视口、后台null政策或增加新框架。

| 检查 | 结果与边界 |
| --- | --- |
| vendor根`pnpm test` | **156文件、1902/1902通过**；包括原7文件20失败、内部提示/CLI回归、5000条完整Trace导出。未将这套测试升级为真实模型/业务全覆盖 |
| Mini共享恢复矩阵 | **14/14**；与Max使用同一恢复场景，显式意图为预置输入，不冒充自动保存机制或真实HTTP故障 |
| workflow官方配置 | **6/6**，视口1＋语言5；旧临时runner翻译报错不复现，真正修复的是ResizeObserver替身缺字段 |
| Trace定向 | 本地导出/确认与重试**8/8**、真实服务端导出/磁盘故障隔离**3/3**；本地组在全套中有重叠。两次5000条导出阶段约10.5/10.9秒，原30秒时限不变，不承诺实际浏览器容量 |
| Java17＋H2定向 | **3/3，0失败/错误/跳过**：根null的604、对象内null、delete state无输入回显。未改生产Java或使用业务MySQL写入 |
| 构建与公开接线 | `pnpm -r build`（scope51）通过；串行递归check、Core/Node浏览器安全检查、built公共exports及CLI直接`--help`通过 |
| 定向源码检查 | A/B修改的测试严格类型通过；实际TSX匹配的workflow/CLI lint通过。3个既有测试空generator触发require-yield，不影响执行，未添加无意义yield或修改生产合同来迎合该规则 |

必要命令（除注明外在`locode-www/vendor/claude-lib`）：

```powershell
pnpm -r build
pnpm -r --workspace-concurrency=1 check
pnpm check:browser
pnpm test:exports
pnpm test
node --import tsx apps/cwd/src/basic-chat.ts --help
# locode-www
pnpm --filter @shenbi/editor-plugin-workflow exec vitest run src/flow/FlowEditor.viewport.test.tsx src/locale.test.tsx
# 仓库根目录
mvn -pl locode-platform-core test '-DskipTests=false' '-Dtest=MetadataCrudReturnCompositionTest#directNullableGetStillUsesTheNativeMissingReturnError+aNonNullObjectCanContainTheNullableGetWithoutAnotherNode+deleteStateDoesNotEchoRequestDataForExistingOrAlreadyMissingRows' -B
```

原始过程也保留：默认递归check在多个嵌套build并发时缺导出，串行复验通过；根代理随后把包含重建的导出检查与全套测试并行，造成43文件加载失败、已执行1150项通过，这次准备错误不计产品失败。待所有构建结束后，最终完整156文件1902项通过。规定CLI smoke的`-- --help`在pnpm11透传了多余`--`，直接调用当前CLI的`--help`通过，无模型请求。没有隐藏这些失败或重复无变化模型trial。

日志统一在`D:/tmp/shenbi-test-review-20261026-*`：最终全套`vendor-tests-final.log`、构建`build.log`、串行类型`check-serial.log`、浏览器`browser.log`、导出`exports.log`、CLI `cli-help-final.log`及三组审核`a.md/b.md/c.md`。未重启业务或Agent服务、未发送真实模型、未改变第一批/后续现场验收分母；本轮交付为源码、构建及确定性验证。用户YAML和两个无关未跟踪文件保留。

剩余无需立即实施：旧Trace镜像pending/500根因、复杂任务自主生成/同质量效率收益、根null政策。前两项需自然现场的新证据，后者已有对象容器兜底；不为清空问题列表反复试跑或增加约束。

本轮代码提交：`c1f6ce391`统一内部提示投影；`8f13a685b`补CLI输入事件；`8c5747400`修正视口测试并清理死代码；`46572a7d3`迁移必要测试及旧提示/文档。真实缺陷与测试迁移分开提交，沿既有评审分支交付。

## 后续 R10/R11：限定范围已完成（2026-10-25）

用户已批准[重新排序后的范围](README.md#第一批之后)。第一批A01–A07完成状态保持；本轮只做R10短链恢复验收和R11共用审批宏，不启动R08/R09剩余优化或广泛文件拆分。起点`cc8091f43`。

| 项目 | 当前进度 | 必要验收 |
| --- | --- | --- |
| R10停止/刷新/继续 | 小范围现场验收通过；Max/Mini停止后刷新保留原会话，未自动send，明确继续后完成；Mini双标签第二次提交被拒且0模型请求 | 修复恢复结果按开始时间误选竞争失败；56项定向回归通过，同一现场记录刷新复验正确 |
| R11共用审批宏 | 唯一纯构造、编辑器与Browser/stdio接线完成；必要源码、原生2例及真实Agent辅助保存读回通过 | 五模式结构、相同语义、实际生成产物原生agree/reject；明确不等于完整业务或无辅助自主生成 |

现场证据在`D:/tmp/shenbi-r10-r11-20261025/`。下文区分源码、原生、实际模型和全套未通过项；第一批历史20格保持原分母。

### R10：真实恢复与结果选择

2026-10-25，TestDB、现有codefan会话、zhipu/glm-5.3 medium、子代理关闭。两引擎只读现有`r2_mini_fb02_api_1025`，未创建/修改/发布/运行业务；读回remote revision113的方法POST、路由`/problem/closure`、实际SQL及返回引用。停止发生在真实模型请求中，刷新仅恢复历史，再由明确发送继续。

| 引擎/动作 | 原会话/Trace | 实际结果 |
| --- | --- | --- |
| Max停止→刷新→继续 | session `64e85105-76c1-4381-b579-315513e0ef49`；停止`9d30662b-2175-4b4e-9f65-5520b340f80b`；继续`73d67b7e-5697-440d-9d9d-7fd037d799ea`（均为原生ID后缀） | 停止轮2请求，Stop后模型请求中断；继续轮2请求、18.948秒、end_turn |
| Mini停止→刷新→继续 | session `2ce96581-24f4-432d-95cf-3cd29b95b432`；停止`5d1b2d65-9baf-4c7b-97a0-fcdc398fbdc6`；继续`3d60de86-b7bd-46af-ae70-378eb91a4fca` | 停止轮1请求；继续轮2请求、22.681秒、end_turn |
| Mini同会话双标签竞争 | `trace_c35f260d-77ea-4977-9624-613479424850` | 第二标签提交被既有Web Lock拒绝，0模型请求/0工具调用；主运行正常完成 |

现场发现一项既有显示缺陷：竞争提交开始较晚、结束较早，刷新结果却按开始时间选中竞争失败，遮住主任务成功。`locodeRunOutcome`现按同一用户轮的活动状态/实际结束时间选择，保留后续真实失败及Trace历史，不改互斥、重试或运行循环。新增反例先有3项失败，修复后`locode-run-outcome`19项、Trace状态21项、runtime ownership10项、UI owner3项、session safety3项共56/56；重新刷新原Mini会话正确恢复原`23:07:00 end_turn`，未新增模型轮次。

现场共7个实际模型请求（Pi/runtime、browser/proxy与服务端同一请求不重复计数）；本次不作同质量成本收益比较。公开导出`max-resumed-public-trace.zip`、`mini-resumed-public-trace.zip`，以及`r10-final-facts.json`、停止/刷新截图和`mini-restored-fixed.png`保留本机证据。未知写保护复用原隔离测试，不故意制造真实丢回执；没有新验长时间断网、长期压力、后台执行或多设备锁，这些不是此次小范围门槛。

### R11：共用审批宏构造

Schema新增纯函数`buildWorkflowApprovalFragment`，集中五模式拓扑、规则合并、节点码结果变量和分流条件；模式切换/结果分支识别也归同一模块。Workflow编辑器删除原本地构造，仅保留画布适配；移除猜测的W票数和L人员变量默认值。现有完整PageBinding、显式reject及approve扩展属性保留，已有用户工件不迁移。

Browser/stdio增加同名`mcp__locode_flow__build_approval_fragment`薄入口，调用唯一构造器。工具无应用查询、网络、人员选择、保存或发布效果；返回普通节点/边及entry/approve/result连接点，后续仍由既有文件和原生流程处理。ToolSearch、设计模式、Max/Mini分析/核验的可发现性与权限已同步；Skills指向该入口，不保留第二份手写宏算法。

源码验证：Schema/macro/转换/工作流诊断50项、FlowEditor功能8项；MCP实际handler/SDK注册/搜索/两引擎角色27项；类型、相关TS lint及格式通过。各组与后续全套可能重叠，不累加为独立业务场景。额外viewport套件在加载依赖时报`registerTranslationNamespace`非函数，0用例执行且来源未确定，未宣称通过；临时扩大到TSX的4项lint错误在HEAD同配置完全重现。本轮必要功能集58项保持通过。

原生验收使用可再生fixture：`locode-www/scripts/generate-workflow-approval-native-fixture.mts`调用共享构造器，再经现有`flowDocumentToBackendFormat`输出`locode-background-apis/src/test/resources/workflow/shared-approval-macro.json`；宏内部没有手写等价图。已有`ApproveConvergenceIntegrationTest#sharedApprovalMacro_publishesGeneratedArtifactAndPersistsBothBranchOutcomes`用真实save/publish、G(U)展开、BJ组和实际办理人执行，Java17私有H2 **2/2、0失败/错误/跳过**。同意走APPROVED END；显式`reject:route`走REJECTED END，持久结果分别agree/reject，均无活动待办。首跑即绿，不把生成脚本启动问题记为业务失败。

再生核对：在`locode-www`运行`pnpm --dir vendor/claude-lib exec tsx ../../scripts/generate-workflow-approval-native-fixture.mts --check`。原生复验命令：`mvn -f locode-background-apis/pom.xml test '-DskipTests=false' '-Dtest=ApproveConvergenceIntegrationTest#sharedApprovalMacro_publishesGeneratedArtifactAndPersistsBothBranchOutcomes' -B`。未重跑旧9例或强求五模式所有原生组合。

真实Max/GLM5.3/medium短链：session `locode-session-9ea2bc4a-e572-437f-b877-9192972b9997`，Trace `trace_7e46e296-8879-470a-bc47-9b9797fbab15`。共用工具实际调用1次，mode=S、nodeCode=REVIEW、reject=route；17模型请求、376.571秒（含许可等待），自然end_turn。首个Write因缺根id和误写`properties.condition`被拒，模型自行改为`transCondition`；第二候选id长36位，验收者拒绝此次保存并通过原输入队列指定`r11_macro_1025`，之后同一片段保存成功、Read及原生`mcp__locode_file__read`读回。因此记为**辅助完成**，不称首次成功或无干预自主交付，也没有重放未知写。

独立MySQL SELECT确认恰有1份目标草稿，TestDB/TestDB_common、版本0、状态A，6节点/5边，C单出口，原生`optParam.approve={mode:S,reject:route}`；两个业务出口的`transCondition`为`_approveResult_REVIEW == 'agree'`和`else`，正文SHA256为`e5cccc171ad1afea7e79cfdccb0dfce12546900ea7710599160d7f9fae6562ad`。未发布/运行；5项文件问题均为本次明确未配置的unitExp/roleType/optCode/optType，未隐藏问题或补假人员。模型把S文字称“单步”以及首错归因于超长ID的最终叙述不准确，本记录按真实工具和存储证据记账；S实际是会签。

由现场误用补充了新工具的简短模式说明，以及外接分支条件应写`edge.properties.transCondition`的明确指引；执行算法和校验未增加特例。公开Trace `r11-public-trace.zip`（镜像1148/1148、待同步0）、原始提示/纠正及`r11-independent-native-flow.json`、`r11-native-summary.json`、`r11-flow-canvas.png`保留。未追加模型轮次追求无辅助成功或效率收益。

### 本轮构建、检查与范围边界

- 相关27包依赖构建、公开`@locode2/mcp`构建、最后4包说明更新构建通过；Core/Node浏览器安全检查、公共exports smoke通过。真实built stdio smoke 2/2，含新工具的list/call及0后台请求；并同步旧advisory测试，保留布局重叠/多出边问题断言。Skills11通过。
- 全量vendor根测试当时为1879通过/21失败（1900项、156文件）。其中宿主枚举漏列已有file_problems，已同步并定向11/11；其余7文件20项为旧账本、恢复终态、SOP强制续轮、内部摘要marker及discovery夹具合同，尚未迁移。本轮不把全套写成通过，也不恢复已删除的门禁/强制续轮来凑绿。
- 20项归因与`cc8091f43`对照：18个关键测试/依赖源码一致；5文件7个代表失败在导出基线上复现。另2文件的4个代表例因临时导出缺根tsconfig而未收集，不冒充完成对照。没有发现R10/R11新增生产缺陷证据；详细后续范围已列[问题记录](acceptance-issues.md#r10r11后续检查记录)。
- `pnpm -r check`遇未改动的cwd `terminalRenderer.ts:266`旧`UserInputStatusEvent→never`类型错误；受影响27包实际构建均成功。上述静态与测试债务单独报告，不掩盖，不扩大成本继续跑全套。
- 仅重建/重启3100 Agent服务，5173使用当前源码；8080 Java生产未修改、不重复打包。最终Agent PID34736，后台登录与代理沿已保存token复验；用户application.yaml SHA256始终为`8EBE567169DE2BC589F782466DDA5D5874DD710F48798875AE70A942FE0553BD`，两个无关未跟踪文件保留。

代码分开提交：`fcf603a96`修复R10真实显示问题；`d0b39aa09`完成R11构造/调用/Skills及原生夹具。文档同步架构、审批合同、排序、进度与未通过项，继续使用既有评审分支`codex/shenbi-first-batch-acceptance`；不修改第一批历史评测分母。

## 第一批：按目标验收已收口

重新阅读confirmation与promote过程后，按用户要求采用[按目标验收方案](acceptance-plan.md)。本批必要目标A01–A07全部有对应证据；历史第三轮2/7/1/10保持原样，不再作为当前全组合收口门槛。逐个问题及非阻断后续见[问题清单](acceptance-issues.md)。

| 范围 | 本轮实际结果 | 证明范围 |
| --- | --- | --- |
| A01/A02，V01/V02 | 1次真实Max父子修复，13请求/387.704秒，自然end_turn；工作区revision113、HTTP200/business0、完整非空记录；夹具删1后独立0 | 实现代理只改授权单文件，父独立读回/运行，另有SQL核对；不是从零生成、不回填旧模型格；许可109.192秒含操作者时间 |
| A03/A04，V03/V04 | SubmitOptIntegrationTest 7/7（新增2例），真实组织任职/BJ组→实例绑定/办理，create/submit/结束复用同一当前同步图 | 私有H2真实服务、DAO、图调度及SQL；资源元信息为测试提供；不称用户在线API权限或旧S候选通过 |
| A05，V05 | 原审批同意/拒绝2例通过，另补当前宏整链2例通过，0跳过；与前项共11个不同方法/参数化case，不叠加复跑7例 | 真实G(U)由BJ组展开，C静态授权/单出口，agree经branch COMPLETE；默认reject:end FORCE且兄弟关闭，持久结果分别正确 |
| A06，V06 | 共享规则/拖拽/转换87/87、原生BizOptFlowBranchTest3/3；唯一派生/Skills11及引用漂移检查通过，源码类型/lint通过 | 同一tc102 fixture的canonical转换与真实原生运行。允许不同分支汇合，仅禁止完全重复连接，不加merge语义/第二套校验 |
| A07与复用证据 | 公开工具可用回执与完整ZIP核对；ToolSearch5/5、Trace保留/ack3/3 | 5000条导出既有fixture30秒超时保留非阻断后续；旧镜像未宣称全部补齐，不为补日志新开模型 |

复用R01原8个DAO+DDE用例、R06最终119项、治理/血缘/质量/集成原14方法及独立水位失败反例1、双引擎角色/分页/取消证据。上述已有结果不重复运行或累加为本轮新增数。空集合沿既有真实查询证据，不虚构本轮同图空表运行。

V03/V04/V05仅改两个既有测试类：SubmitOptIntegrationTest、ApproveConvergenceIntegrationTest。首轮9例为6通过/3夹具错误，分别为缺USER_TYPE与旧S1阶段定义；补齐测试数据后9/9。随后直接构造DefineDataOperation、隔离resource ID用合法32字符，受影响SubmitOpt7例再次通过。最后发现旧审批fixture不能代表当前宏，新增当前G→C→branch两参数case并实际2/2通过；没有生产Java改动或为过测试放宽规则。新增用例复用原生图与既有测试环境，不新建测试框架。

V06修改唯一schema校验、双语废文案与三处Skills，并由现有generator更新portable校验。手写11文件格式通过；生成的压缩mjs以生成器逐字drift为准，不手工格式化派生。Schema→Skills→MCP→Agent API及portable MCP构建成功（构建不是测试）；终态/公开导出后于UTC14:10:36加载新Agent API。构建bundle含edgeDuplicate且无edgeInputMultiple；8080及5173保持，登录配置/代理/Agent健康通过，浏览器刷新自动恢复codefan/TestDB及同一完成会话。无活动模型或观察器，没有重放旧操作、安装个人Skills或改用户YAML。

复验入口：前端三个既有测试文件为schema/validation/gateway.test.ts、gateway/src/validation.test.ts、gateway/src/backend-flow.test.ts；原生分支运行`mvn -f locode-platform-core/pom.xml test -DskipTests=false -Dtest=BizOptFlowBranchTest -B`。工作流运行`mvn -f locode-background-apis/pom.xml test -DskipTests=false -Dtest=SubmitOptIntegrationTest -B`，审批选择`ApproveConvergenceIntegrationTest#countersign_allAgree_flowsThroughConditionalPassExit+countersign_secondReject_closesRemainingSiblingsAndForcesFlow+approvalMacro_userExpansionSingleExitBranchPersistsOutcome`。Java17；均本机隔离H2或无数据库，不连接默认远程库。

证据入口：`D:/tmp/shenbi-acceptance-targeted-20261025/`（公开ZIP、实际输入、初末SQL、清理、终报和加载），`D:/tmp/shenbi-v06-final-source-report-20261025.md`，`D:/tmp/shenbi-v01-v03-v04-v05-native-acceptance-20261025.md`，`D:/tmp/shenbi-v05-current-macro-native-20261025.log`。测试代码与本页保留可复验入口，机器专属原始日志不作为产品资源。

## 调整验收前的逐项状态（历史）

| 子批次 | 任务              | 实施与已验证结果                                                                                        | 尚未证明的范围                                                                        |
| ------ | ----------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| A      | R01 待办同步      | 完整 nodeList 全量收敛与 lastUpdateNode 纯增量分离；真实 H2 DAO+DDE 8/8                                 | Agent 生成并运行跨窗口业务尚未完成                                                    |
| A      | R12 三类子代理    | 唯一analyze/implement/verify；真实串行角色、范围拒绝及11条同版原始双页已证；结果续读171项源码回归通过   | 修复及父级最终集成完整链路仍未通过                                                    |
| A      | R02 知识纠错      | Max/Mini各4图正式保存/读回；第三轮两引擎均以object body完成CRUD、合同修正及独立读回                     | 审批双终态未完成；新识别的V06旧多入边约束待改；复用工件不作自主生成收益对照          |
| A      | R06 目标进展      | 双引擎共用单份观察，关联明确目标/操作目标/显式依赖并累计行为、证据和失败原因；最终源码回归119/119       | 目标关系及未知回执的真实现场反例仍待验；不推断所有新资料的自然语言相关性          |
| B      | R04 模块/组织工具 | Java20/20；新模块、RT/ST条目及公共角色继承已真机读回，XZ/GW与实际任职核对；原生4项范围/权限拒绝未改数据 | 负责人/办件机构配置、确认过期写反例、BJ实例绑定及实际办理完整链路待验                 |
| B      | R03 场景配方      | 复用现有 Skills 新增五份按需配方；Skills/Schema/生成引用检查通过                                        | 待办、组织指派、治理与数据集成的模型成果尚未形成完整业务闭环                          |
| A–C    | R05 分层评测      | 冻结10任务；原生14+独立水位负例1通过；首/二轮保留；第三轮Max/Mini FB01业务复验通过                      | 三轮2复验通过、7未通过、1环境受阻、10未执行；自主协作与同质量收益未证明，整体尚未完成 |

R01 的组合回归另有 9 通过/1 未配置 MySQL 分支跳过，不能写成全部业务通过。各专项存在重叠，不累加成总通过数；历史20格及文件的 saved/working、原生运行事实按 evaluation 记账；新目标单元另行记录，不混合统计。

## 本次实施收尾与验收入口

代码收尾提交为 `982c7fa0f`（R01/R02）、`82f7bb04a` 和 `96bd4df6e`（R06）。R01 两个待办示例只删除实际无消费者的 FLOW_CODE/NODE_CODE 投影及对应测试列，不扩查询或业务 DTO；真实 DAO+DDE 8/8 通过。R02 复用已有数据整形合同，删除强制增加上游 Script 的旧指引；Skills 11 项及 page119/api100/flow32/mobile97 合同引用检查通过。

R06 删除独立的旧目标集合、最近观察副本与分类逻辑；累计摘要、continuation 和循环诊断共用单个 observation。正常执行、退避、参数拒绝和工具不可用分别只记录一次；不增加文件/HTTP 读取、目标登记门槛或新的停止条件，原 12+12、取消、权限、CAS 及未知写边界保持。最终 Guard/Max 40 项与 Mini 79 项共119项通过，实际源码类型、六文件 lint/格式、Shell noEmit 和 Core/Node browser 检查通过；只读终审无必修项。

上述源码已统一构建 Core、Skills、Node runtime、Mini、MCP、Bridge、Agent API 和 portable MCP；服务于 UTC12:20:28 重新加载。现有页面刷新超时后重新连接成功，codefan/TestDB 登录自动恢复，原生文件及模块配置可见，进行中子代理为0；后台登录配置与前端代理均 business0，未认证模块请求仍401，Agent API Trace 写入队列无丢弃。构建不算测试通过，页面可用也不补记业务通过。证据在 `D:/tmp/shenbi-r06-single-observation-source-final-20261025.json`、`shenbi-r06-final-*-20261025.log` 和 `shenbi-r06-final-services-{start,http}-20261025.json`。

集中验收保持原冻结20格和历史结果，先安排尚未执行且环境已具备的业务场景。已确认的 V01–V04 不立即开新 trial；先完成覆盖、汇总新清单，再逐项讨论原因和改进。未自然触发的条件明确保留未覆盖，不用制造空调用或重放未知写来补证。

首次集中覆盖为 FB06 Max：加载 `96bd4df6e`，GLM5.3/medium、parent/子代理关闭，UTC12:27:29.251至12:37:22.551，24请求/593.300秒。570秒外部守护精确停止单个Agent API，随后正常UI Stop；22.942秒差额计入，不称即时停止。7次工具发现和16次Skill引用读取后仍无Write、create或submit；第24请求从12:32:27开始，到守护前约272秒仍有流帧/输出但未派发新工具，UI可见大段规划，不推定所有帧都是规划或归为断网/机械循环。独立SQL确认两申请、原生API/流程/实例/节点及工作区成果均0，预置元数据和BJ定义不变。六项业务验收未完成，登记新问题V05，不追加复验。

公开终态Trace的R06摘要仅一份：32次观察、实际调用30/未调用2、write0、新证据29、无目标来源时unscoped32、参数失败2/未知失败1；它证明新摘要已在实际Max运行产生，不把新资料或未登记目标判为业务错误。正常UI ZIP及独立初态/终态见 `D:/tmp/shenbi-r05-round3-20261025/fb06-r3-max-*`，逐项评分见evaluation。Agent API已按同源码恢复，未重放原操作；本次失败不关闭旧问题，也不改变冻结输入。

随后FB07 Max独立单次验收为28请求/414.166秒，仍未通过：已读取8张结果表结构和相关合同，没有Write/保存/运行，3源各1行、8结果表0及23组初末查询hash完全一致，未执行删除retire_me步骤。guard达到28请求后于UTC12:51:12.617567精确停止API，至正常root终态另有28.736秒；两种停止分别记录。五项业务验收及两项反例均未执行，不从空结果表推定保护有效。该格没有向模型加入外部数值预算提示，与FB06包装不同，不作跨case收益或因果比较。R06真实终态为35调用/new33/write0/unscoped35/unknown失败2。

新问题V06另有确定的源码依据：Skill、共享validator和拖拽禁止同目标端口多入边，但原生T边与既有互斥分支fixture支持汇合。此为第一批之前即存在的约束，本批未加严；本轮只读识别，尚未删除，也未新跑其native测试。问题事实、版本归因与按必要性/收益/代价排定的处理建议见[独立清单](acceptance-issues.md)。目前10格仍未执行，整体集中验收没有完成；不继续同配置重复失败来凑通过。

## A：基础修正与架构简化

- 删除 Node 重复内置角色定义和旧 explore/writer/review/test 执行别名，三类定义集中到 Core。历史模型偏好作为用户数据保留。分析/核验只读，实现须给非空写范围；文件范围不授予数据库、发布或组织写入权限。父代理负责共享宿主导航、集成与最终核验。
- 原生文件问题保持 advisory。仅在 Guard 比较副本去除报告根部导航/技术版本，保留真实问题、正文身份、有效非空分页及其他业务同名字段；原结果和历史不改。目标关联只作诊断，不新增状态机、保存门禁或执行 gate。
- 校正 G→C→branch/C→branch、C 单出口和持久审批结果变量；集中精简 API 约束。通用安全、幂等键和参数格式校验不额外生成节点，业务完整性和稳定同步键仍需保留。
- 复用现有取消、permission_resolved 与 tombstone 修复 Stop 后授权卡仍可点击的问题；复用唯一 API 描述符 Schema，删除重复手写校验；const 拒绝反馈给出有界允许值，不自动填参或放宽合同。

证据：Core/Node 等首轮 205/205、Mini 87/87、Bridge 18/18、协调器 23/23；R06 新 Guard 7/7、Max 58/58、Mini 14/14、宿主报告 23/23。末轮角色/Bridge/协调器 41/41、Mini 95/95、Max/UI 82/82，各自覆盖与前轮重叠，不求和。Stop 专项 32/32、Panel 末次 15/15。

## B：原生工具与场景配方

R04 新增 read_module_context、update_module_context、read_assignment_context、update_organization_dictionary。沿用原生项目写锁、generation、权限和 fingerprint；只维护当前租户 RT/ST 用户条目，保护系统项与目录。公共模块只读继承，不允许子模块覆盖其定义。确认后独立回读，失败保留原回执及 writeAttempted/readback 状态，不重放未知写入。

真实评测暴露 OrganizeManager 会修改查询 Map；新工具改用可变 Map。真实 Manager+H2 DAO 反例先红后绿，最终 Java 20/20；MCP 首轮 67/67、末端回执补充 51/51、Bridge 4/4。新后台已实际成功读取任职上下文，原失败轮次保留。

R03 为工作流接入、元数据治理、SQL 血缘、质量作业、全量/水位/结构同步五份 references/recipes，未创建新顶层 Skill 或执行框架。R01 测试默认改为隔离 H2；原生水位测试改为使用唯一现有 JSON 图，删除重复手工拼图。

## C：有限评测与现场修复

冻结输入 SHA256：`274f3a90343377c96e2ccc811b863b3d9ac29b2dbe09889a4f31f2e20bb30178`。十任务、Max/Mini 共 20 格，四组各引擎一次，八根全部保留；每根硬上限 40 次父子请求或 12 分钟墙钟，未追加轮次凑通过或收益。两次硬预算偏差和后续提前停止线偏差均在 evaluation 如实记录，网络等待、授权等待、环境中断分别归因。

首轮最终模型层为 **0 通过、7 失败、1 环境受阻、12 未执行**，该轮没有真实子代理运行，不构成父代理/三类协作收益对照。最后 Mini G4 创建并更新 UI working 候选，validator 报告 ok=true，但有不可达警告且完整 diagnostics 未读全；正式 API 草稿精确 ID/前缀为 0，仅目录条目持久化。后续归因确认自动同步已发起，但33字符API ID超过原生32字符字段，后台workspace commit发生SQL截断；不是单纯没有调用commit。两个目标表为 0 行、水位仍初始版本 0、结构目标未加 amount，不能计为保存与业务成功。

- 原生 MySQL 固定 14 方法：首轮 5 通过/3 失败/6 错误；修正夹具写死 catalog 后 13/0/1；关系完整串改用 TEXT、保留原 SHA-256 主键并删除重复唯一索引后 14/0/0。全部连接独立本机专库，没有使用默认远程库。
- 新增独立水位负例：真实目标 CHECK 写失败后水位/版本不变，修复测试约束后同窗口恢复及重跑不重复；原水位正例另回归，不能合计为 16 个原任务。
- Max G3 后段 Vite 退出造成客户端请求失败，退出原因未知；恢复前端后刷新自动恢复原登录。Mini G3 的一次 transport 失败及重试另列，不能混为同一故障或归为空跑。
- R02 中文执行工具发现缺口先复现 7 个失败，仅给既有 gateway\_\_run 增加四个检索词，未增加工具、别名或权限。真实源码搜索 42/42、Gateway mock 合同 21/21、源码 TSC、Lint/格式和最小 MCP 构建通过。修复在 Max G4 Stop 后落地，最后 Mini G4 使用新词表，不能作同版本效率对照。

首轮只读审查确认 read_context 即使选单表，也会先读完整资源目录和全库关系再裁剪。离线实际源码用合成 17 表复现首次 24、再次 23 次内部读取；真实 Max G3 十二次工具外层跨度共 259.225 秒，无法拆成内部 HTTP/SQL 秒数。此为后续定向修复的核验依据；首轮未实施缓存/瘦身优化，二轮修复见下文，仍须保留目标入边关系和原生一致性保护。

## D：第二轮独立业务验收与共同阻塞修复

用户已授权继续20格业务验收，先归因、修复，再进行新轮。第一轮 **0通过、7失败、1环境受阻、12未执行** 与冻结SHA不变，新轮另记trial，不覆盖失败。12个未执行格正是FB02/03/05/06/08/09×两引擎，源于复合组首项消耗共享预算，不能当作这12次能力失败。新轮改为单case/engine独立入口，基础fixture标明来源，不依赖前一复杂case先成功。

| 共同阻塞                      | 已完成的定向修复及验证                                                                                                                                                                                                                                                    | 当前边界                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| API身份超过原生存储上限       | 旧MiniG4的`R05_mini_g4_1025_full_paged_merge`实长33；原生5个API引用列均32。共享Schema、Bridge Write、API工单、MCP及native Manager统一拒绝超长身份；不扩DDL、不截断、不加别名。Schema12/12、MCP10/10、文件/Adapter/CAS97/97、Java Manager/Workspace35/35                   | 新后台PID5336已核嵌入Core/class加载；无模型短ID接口已完成原生保存、独立回读及draft执行，旧模型失败不追认成功 |
| parent误见绑定child专用工具   | 工具可用性按真实agentId及现有binding/授权过滤，覆盖Max/Mini与恢复；不新建registry、Map或状态机。新反例原8失败/2通过，修后10/10；profile/搜索/Skill120/120，三类/Bridge/协调器/Mini130/130                                                                                 | 不向普通parent伪造work-order；首个新模型trial已停止且未通过                                                  |
| selected数据库上下文N关系放大 | 先匹配目标，再用native table的relations/parents保留出/入边及去重；null合法，缺失/坏行/冲突ID拒绝；missing/draft-only不扫formal关系，无selector仍按原完整目录。新定向原3通过/13失败；新增冲突/域外边后定向18通过，组合39/39、扩大数据库+Artifact221/221、writer-agent27/27 | 保留完整列分页、draft基线、generation/CAS；只修已复现共因，不扩为通用R09缓存/并发改造；暂无真实模型耗时收益  |

各组有重叠，不累加成总通过数。源码TSC、格式检查已通过。本轮Core install/backend package完成，新后台PID5336以local-mysql启动，嵌入Core SHA/class与当前构建一致，loginConfig正常且未认证接口仍401；这些加载检查不等于真实业务验收，前端/MCP实际加载仍按统一核验记录。手写两节点短ID夹具经真实ArtifactService+fake transport的19次模拟请求通过，含HTTP200/业务701反例；仅为离线机制证据，不代表本机native服务或model通过。

无模型资格闭环已通过：正常登录宿主新建短ID接口`mvn1wue0zge425`，原生独立GET核对保存身份后，GET runDraft返回`code=0`、`data={receipt:"r05n2_closure_1025",value:7}`。此前旧33位ID操作被明确拒绝并按现有项目队列顺序阻塞后续保存；保留旧working、07:49完整恢复副本及AX/截图后，仅通过既有“放弃”终结该failed操作，新短ID自动同步成功。没有重放unknown、删除工件或修改调度源码；这是现有恢复路径的使用，不增记平台新缺陷或模型通过。下载恢复副本只确认触发，未据此声称已落磁盘。

之后只启一个新的FB10独立trial，先全量分页merge：模型生成、正式保存/读回、执行两次，目标6行且不重复，再决定后续阶段；整格仍须水位失败/迟到、结构计划/执行等全部正反例。新fixture已仅在本机testapp准备`r05_n2_max_1025`与`r05_n2_mini_1025`各7表：source6、两target0、checkpoint初值/版本0，schema_target缺amount且原行保留、ddl_plan0；独立新连接只读核对一致。两组正式sink元数据初态均0，随后正常UI已精准同步4表并独立核对（见下节），没有手插meta；未注入late/failure/repair/DDL。预置输入与模型输出分开。

新轮首trial每case/engine硬40次父子客户端attempt/12分钟墙钟，阶段延续不重置；28次/10分钟提醒，30次/10分30开始Stop。相同机械拒绝2次停止做确定性复现；只有新通用缺陷经红/绿且加载，才允许至多一次修复后新trial并保留旧成本。不为等全部通过无限加轮，不改变R07持续可取消重连。

### 二轮首个独立trial：Max FB10未通过

普通API的无模型宿主保存/正式读回/执行资格已由正常UI完成，仍只算native通路证据。四张新sink经原生UI精确同步后，独立只读核对4正式表、16字段、4主键与物理表一致、差异0，4共享草稿及资源身份匹配；新API ID/路径缺席。此前观察器把原生`F`按Python bool转true的比较误差已据原始快照纠正，未修改元数据。

Max独立FB10于`2026-10-24T23:57:54.485Z`开始，`2026-10-25T00:02:29.236Z`人工Stop，20次父请求/0子请求、client/proxy/logical均20，墙钟274.751秒，未触40/12硬限及28/30提前线。停止原因为确定性源码发现define-data无输入端口/Skill禁止入边，而Java只沿start调度，孤立初始化不会执行；这是后续修复项，不是预算耗尽。模型候选自身还在第197行包含非法JSON，保留为独立失败，不能把所有失败都归平台。

唯一Write进入授权后被Stop拒绝，正式API/workspace本轮文件均0；source6、targets0、checkpoint初值/v0、schema/ddl_plan未变。停止卡完整原候选保存为model-proposed/unwritten，9211字符未修；JSON解析失败，完整canonical诊断不能对不可解析原文运行，端口/孤立节点等仅另记人工文本发现。raw trace的`executed=true`含义是已进入工具handler（权限等待在Write内部），不是native写入；R06按错误结果拒绝成功，不据此补进展。

本次跨UTC零点，trace分成24/25日两个文件。初版只读watch漏后片、误报停帧和16请求；已合并更正为20，修helper跨日glob并按事件去重。root独立每15秒观察并按源码合同缺口停止，未依据该误观察判断网络故障。原日志保留。Max途中对“仅2sink正式元数据”作过一次输入澄清、不重置预算；未发送Mini包装同步纠正，不能当作相同输入轨迹成本对照。

截至该首trial时，第二轮1格尝试未通过、19格未执行；旧20格0/7/1/12完全保持。修复加载后若另开trial，必须累计保留本次20请求/274.751秒，不能把手工修候选或native回归填为model通过。证据见`D:/tmp/shenbi-r05-round2/`的final-report、native-final、unwritten-diagnostics与round2-matrix20。

### 后续合同修复与加载

针对FB10暴露的合同缺口，define-data控制入边/按start调度、loop-start批次上下文、SQL查询/写入映射等已在唯一Schema、Skills、编辑器转换和原生语义中定向对齐。Gateway7文件96/96、define原生Java2/2通过；native7节点正例及loop/DataRow回归由原生验收独立记录。这些是合同/native层证据，不能把原始非法JSON候选或未运行FB10追认为通过。

四个节点的9条display路径双语归属反例1红→1绿，相关contract目录检查、Skills及漂移通过。全局display i18n仍有**172个unclassified基线**未过，单列为已有检查缺口，不计成本轮新增修复失败，也不宣称全局i18n已通过。新合同已定向构建加载后才启动下述FB02，期间产品/Skills冻结；R12摘要修复是终态后的下一步，不混入该trial版本。

### 二轮独立Max FB02：真实协作分项成立，完整闭环未通过

本轮不依赖FB10，也未预置API答案或DB夹具。开始UTC00:25:36.020、Stop00:32:15.488，墙钟399.468秒；26次client/proxy/logical、父10/子16，25次代理完成，末次补全verify请求由Stop取消。未触40/12硬限及28/30提前线。

真实子run有analyze/read两次（2+3请求）、implement/write一次（4请求）、verify/read两次（4+3请求）。首analyze完成报告被Coordinator4K静默剪尾，parent一次有界重派恢复；首verify关键差异再次剪尾，又发起补全。第一次恢复增加的成本仍保留；第二次再次剪尾已触发先前约定的停止归因条件，root主动Stop，未再追加模型。最后verify在根Stop后8ms canceled，浏览器请求随后1ms aborted，未放任继续执行。

实现区初稿已正常同步：独立原生读回API草稿1、workspace文件1、发布0；指定域外probe出现真实AGENT_WRITE_SCOPE_VIOLATION，工作区和同名原生文档均0。分析/核验保持read，核验child确实调用原生问题工具；首次verify有3次调用。**同reportVersion完整页链未独立拿到原始报告内容，保留未证明**，不以调用数/子摘要补绿，也不为这次失败继续搜索下载或重读历史报告。

保存的初稿可解析，但仍有2条edgePortMissing（sourceHandle/targetHandle）；修复后的工件和父级最终保存/读回没有完成。故三角色/scoped调用/真实scope拒绝属于分项证据，FB02整格仍未通过。第二轮现为0通过、2格尝试未通过、18未执行；旧轮0/7/1/12和冻结SHA保持。后续R12源码修复见下节，不能回填本trial；累计保留本次26请求/399.468秒。

### R12摘要协议：源码修复及加载完成，真实闭环仍待验收

删除Coordinator破坏性的4KiB结果剪裁及废弃helper，保留原完整run.result、usage和metrics。List/Wait/后台有界预览明确给出summaryTruncated/detailsTruncated、total/omittedCount及实际runId；需要全文时复用AgentWait，在同一活跃root内对单run按Unicode码点分页，默认1024、上限2048，并按实际JSON结果预算适配，无法推进时明确报错。Max/Mini传递既有预算，不新增store、缓存、工具或执行框架；不保证刷新后恢复原Coordinator，不用新协议补读旧失败trial充当验收。

源码红例后，26项Coordinator、59项相邻（含4项双引擎新例）、86项Mini共171项通过；Core browser/source-all、新测试strict TSC及lint/format通过。Core/runtime/agentRuntime/Pi/Web/WebUI/Bridge定向构建成功，JS服务重启后运行下述Mini trial；这些加载/机制证据不把旧FB02标为通过。

Mini FB02保留`r05_n2_mini_fb02_1025`、原短ID/路径/输入及全部冻结验收条件。保持40请求/12分钟硬预算与28/30请求、10分钟/10分30提前线；未采用讨论中的34/36，也未增加helper参数或跨引擎预算框架。Mini与旧Max源版本不同，不作成本收益对照。

### 二轮独立Mini FB02：分页包装暴露缺口，完整任务未通过

UTC00:53:15.451至00:58:57.949，342.498秒、39次client/proxy/logical，父11/子28；硬40/12合规，30请求提前线超9。观察器在非终态child/permission提醒后退出，重启间隙使28/30在30次才合并提醒，随后约44.98秒才Stop；观察连续性与人工停止延迟如实保留，不称软件硬拦截。整根Stop后活动verify取消，UI进行中归零。

三类真实子代理均运行，首implement的域外probe被真实scope guard拒绝，恢复实现区任务后原生草稿1、workspace API1、发布0、probe0。保存初稿未修：独立canonical诊断11条（node.kind缺失3、edge身份/端口缺失6、startCountInvalid/endRequired各1）。初稿保存及只读核验调用只是分项，不算闭环通过。

首verify共10次模型请求，原生问题调用8成功/1失败后AGENT_MAX_TURNS。首失败41字符hash与host的“Continuation pages require reportVersion.”一致，是offset大于0漏reportVersion，非诊断引擎失败。limit1读11条问题，再加发现/独立读正文/最终报告，实际路径无法在maxTurns10完成，是包装不足，不立即改产品turn调度。AgentWait后再派verify，Stop取消；当前没有4KiB静默剪尾复现证据，Stop后的取消错误不算第二次相同机械拒绝。

8次成功页正文在归档trace中被hash，正常原生服务/SQL未取得完整原始页；不读浏览器隐藏状态、IndexedDB或session私存补证。因此同version完整页链、实现修复、父级最终保存/回读及stale反例均未完成，整格未通过。二轮现为**0通过、3格尝试未通过、17未执行**；旧轮0/7/1/12和冻结SHA保持，累计39请求/342.498秒。证据已归档`D:/tmp/shenbi-r05-round2/fb02-r2-mini-*`与`round2-matrix20.json`，后续任务另账，不追加本轮模型凑成功。

### 二轮独立Max FB01：四API已保存，业务运行未完成

parent模式且子代理关闭，UTC01:08:02.362至01:14:46.620，404.258秒；27次client/proxy/logical、父27/子0，未触硬40/12与28/30操作线。独立只读核4份精确短ID草稿、workspace API4、发布0、隔离商品表0行；输入表/正式metadata不算模型成果。四份原图各3节点/2边，start/query或update/end，canonical各0问题，未增加平台已承担的通用节点。

首次gateway_run默认published，未发布而executionAttempted=false；第二次draft仍把body传JSON字符串，输入校验拒绝且executionAttempted=false。第三次同mode/字符串body仅调整字段顺序，root在授权前Stop拒绝，未发业务I/O。故不能报三次native业务失败或两次已执行同机械拒绝；不据此猜provider或执行引擎根因。CRUD全部业务顺序及HTTP200业务错误反例未执行，保存/结构分项不能冒充整格。

二轮现**0通过、4格尝试未通过、16未执行**，旧轮0/7/1/12及冻结SHA保持。`fb01-r2-max-final-report.json`、原生终态、四份原正文/canonical和固定快照已保留。root随后手工通过原生调试UI运行模型原样图只记独立native资格，不覆盖本trial的0行终态或model结果。

### FB01停止后的独立原生资格诊断

模型trial已停止后，root在正常原生调试UI手工运行原样4图，create/detail/update/list/delete正例实际成功；独立新连接只读SQL分别核A/初始/12.50一行、A/更新/12.50一行、删除后0行。4图的data_opt_desc_json/schema_props共8个存储字段与trial-stop逐字一致，SHA未变；未把手工调用算模型请求或回填model格，原trial的0行终态和正文保持。

同时发现两个未通过边界：删除响应透传原生query request Map，包含运行时注入的认证上下文字段；未保存该敏感响应/截图，也未复制任何凭据值。缺席A与NO_SUCH_R05查询均HTTP604“找不到正确数据源”。因此不是全CRUD绿，归因及修复由对应owner处理，此处不填预期。新证据为`fb01-native-qualification-{create,update,delete}-readback.json`和summary，旧轮及二轮0/4/16不变。

### CRUD返回合同：定向修复及加载通过，新模型业务待验

新真实H2 `MetadataCrudReturnCompositionTest` 3项加既有Return两类6项，共9/9、0跳过：直接返回缺席get的根null仍为604，数据库连接和原行正常；三节点非空对象中`item:null`可正确序列化，delete的state出口不回显输入上下文。唯一data/raw根null分支仅改双语key `dde.604.return_data_not_found`为“未找到接口返回数据。/Interface return data was not found.”，保留604保护，没有放开全局null或修改业务图。

标准delete配方保持3节点，投影声明的PK输入并用state出口、不设returnData、不臆造deletedCount；get保留成功时的平面记录，撤销根null成功承诺。确需空记录容器时显式采用`{item:typedVariable}`，调用方按item读取。唯一Update合同、双语display、相关Skills/refs/portable同步，旧真实4图未改。新增3反例先红后绿；JS组合9/9、Schema30/30、Skills11及漂移/格式/lint通过，与Java9/9分开记账。此处为源码/原生定向证明；随后本次修复已加载，仍未取得修正后model业务通过。

当前差距按四类处理，不再将所有未通过统称引擎空跑：

| 类别           | 已确认事实与边界                                                                                            |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| 平台合同已修   | 已复现的身份/工具范围/端口/摘要/续页及本次CRUD返回合同有定向修复；按各自加载和新trial继续验证，旧失败不覆盖 |
| 调用参数不匹配 | published/字符串body被准确拒绝；实际GLM本地路径已证保型，provider/model内部单因仍未证明                     |
| 评测limit1放大 | 11问题逐页读取加发现/报告超出10轮包装；调整后续包装，不提高产品预算或跳过问题                               |
| 未执行         | 模型完整CRUD、分页修复/父集成及其余业务正反例继续保留待验；native分项不填model格                            |

本次源码修复启动时二轮为0/4/16，后续结果见下；首轮及冻结集不变。Java证据`shenbi-crud-return-native-message-green-20261025.log`、JS/Schema/Skills证据`shenbi-crud-response-*-20261025.log`均在`D:/tmp/`。

本次源码已本地提交`c4d76b204`，文档提交`06a7fd7c0`。Core install/backend package及Schema+Skills构建exit0；当前Java30932、API41956、Vite21088（launcher33948），嵌入Core SHA与target一致，并核到新错误key。刷新已自动恢复codefan/TestDB；正常同源原生GET对缺席记录实际返回code604及“未找到接口返回数据。”，证明加载后的文案生效，不填model通过。GitLab SSH22推送超时，HTTPS443只读检查也不可达，**仅本地提交，尚未推送成功**。本次补记后等待新trial，期间冻结源码/Skills及输入。

### 二轮独立Mini FB01：交付分项成立，业务未执行

已加载c4d76b204后，Mini parent独立trial UTC01:37:07.431至01:44:29.932，442.501秒、32次client/proxy/logical、父32/子0；硬40/12合规，30操作线超2。连续1秒watch有28/30提醒，四次单次授权等待123.093秒计入墙钟。独立原生读回4份草稿/workspace API4、发布0、商品0行，原图均3节点2边、canonical结构诊断各0；未发生Gateway run。

Mini delete确实生成PK模板投影及state出口、无returnData；get为平面成功记录，schema.data为object，但description仍写“商品对象或null”，存在模型产物的文字承诺不一致。请求1–19为准备/发现，20–23为Write，24–27为普通Read，28批读4份native文件，29为Todo，30–31为validate，32由Stop中断。没有diff；两次validate输出不同，不能仅按工具名判重复。普通Read指导改为同轮批读4文件，理论由4次模型请求降为1次、最多省3次；仍保留独立native保存证明，未实测收益。二轮现为**0通过、5格尝试未通过、15未执行**。

### 停止后的Mini功能诊断：参数拒绝，未增加业务覆盖

本波第二及最后入口沿用原上下文/4图，不重生成；UTC01:50:07.535至01:52:34.743，147.208秒、4请求，未触本stage18请求/8分钟与12/15操作线。首run为input-validation、executionAttempted=false；第二次可见输入仍是字符串body，root在授权前Stop拒绝，不算第二次已执行错误或native业务失败。后续已从真实trace及白名单环境确认GLM使用Anthropic兼容协议，Mini不走Zod；provider构造/解析2项mock及Mini→handler/UI六类JSON保型复核均未发现本地stringify/coerce。provider内部与模型各自原因仍未证明，不能据本地保型指定单因。

独立SQL仍0行，4图8存储字段与原trial逐字/SHA一致。原32/442.501和0/5/15不覆盖；累计36请求、两段墙钟589.709秒，另有阶段间337.603秒，完整跨度927.312秒，不能当原连续预算通过或效率改善。新阶段不重置case预算，功能也未通过；本波不追加模型。证据为`fb01-r2-mini-final-report.json`、return-contract-review、native-final及`fb01-mini-functional-probe-final-report.json`/snapshot/只读终态。

### body JSON类型声明补齐：源码及一次定向协议探针通过

经用户授权，gateway run的body显式声明object/array/string/number/boolean/null六种JSON类型并给出对象正例，消除原先未声明type的歧义；参数仍optional，合法string保留，不自动JSON.parse或coerce，对象端点仍由既有root合同校验拒绝字符串。本地证据不保证真实模型此后不再误用。

定向gateway回归13/13；按实际Anthropic兼容路径的构造/解析mock2/2，Mini→handler/event/UI六类JSON保型6/6。strict TSC、ESLint/格式/diff及Skills11通过；这些均无外部模型/网络/浏览器请求，provider/model内部单因仍未证明。随后b0dd2dd96已提交并完成MCP+Skills构建/重启加载，单次真实协议探针见下；0/5/15不补绿；日志为`shenbi-gateway-body-json-contract-*`及两个`*-after-union-20261025.log`。

此处六类 JSON 声明是当时版本，已由下文用户确认的 object 工具合同替换；历史探针保留，不作为当前合同。

### 一次真实body协议探针：通过，不回填FB01

新源b0dd2dd96加载后，fresh Mini单次协议探针UTC02:09:57.184至02:10:29.985自然end_turn，32.801秒、3次client/proxy/logical、父3/子0，未触4请求Stop或6请求/4分钟硬限。唯一gateway run实际body为object，root合同expectedTypes=[object]、passed/issues0，executionAttempted=true、HTTP200/code0。独立SQL读回唯一BODY_TYPE_CHECK/类型探针/12.50，4图8存储字段SHA保持；随后按明确授权仅以id+name精确删除该行，affected1，再以新连接只读核全表0行。

这只证明本源/输入下一次真实对象调用通过；与旧trial源码及输入不同，不证明union为唯一成因、以后不再误用或效率改善，也不补FB01或0/5/15。旧final未覆盖，证据为`json-body-protocol-probe-final-report.json`、snapshot、before/cleanup/after三份独立记录。

## 加载、检查与保护

JDK17 按规定完成 Core reactor install、后台 package 强制生成 JAR及固定 pnpm 11.9.0 冻结安装。package 使用 skipTests，仅是构建证据。Core/MCP/Bridge/Shell 源码类型与生产构建通过；末轮额外仅重建 MCP 以加载检索词。

首轮验收时 8080 PID18796、3100 PID5596、5173 PID32572（不是二轮当前加载证明）；后端嵌入 Core 核验匹配。已验证浏览器 codefan/TestDB 登录、实际工具读取、Agent health 与 API 代理；没有以首页 200 代替受影响模块核验。R07 保留可取消的持续间隔重连，无累计断网上限。未恢复测试中心，未扩大并发/嵌套，未启动旧 IM 服务。

末轮 Skills 11、生成引用四类 119/100/32/97、portable 漂移、DDE 四源、60 组 i18n 均通过；Skills 12/12、portable 32/32、Schema 13/13、评测器 11/11。72 文件 ESLint 为 0 错误/警告；123 个格式检查中 122 通过，唯一 Stage5 夹具旧排版在 HEAD 同样不通过，本批仅改来源摘要，未重排。完整命令记录为 `D:/tmp/shenbi-first-batch-final-quality-20261025/commands.ps1`。

保留并排除提交：用户 application.yaml、SOP 草稿、原 loop-start 临时文件。原生测试专库及仅该库的临时授权已精确清理，其他库/账号/授权保持；应用内本轮工件和夹具保留供复核。两份临时私密配置已在最终独立回查后精确删除，Test-Path 均为 false，原凭据来源未改动。未重放历史终态或未知写操作。

## 收口边界与下一步

现有源码、定向回归与有限评测可供评审，不能宣布七项整体业务完成。二轮按新增授权修复已复现的ID32合同、工具可见性和单表关系读取共因，再逐个验收原20格；首轮未实施的R08/R09/R10/R11总体范围不因此自动扩张，没有修改原验收分母或为获得成功反复运行模型。

原始证据位于本机 `D:/tmp/shenbi-r05-model-20261025/`；压缩前工作日志保留为 `D:/tmp/shenbi-progress-working-log-20261025.md`。仓库评测页保留自包含结论，不复制大 trace、截图全集、ZIP 或凭据。

## 约束审计与简化（2026-10-25）

按用户新增要求审查引擎、协调器、领域工具/宿主及 11 个 Skills，具体删除和保留依据见[约束简化审计](constraint-simplification.md)。删除账本强制续轮/写前自动记账、独立定向纠错状态机、Skill 阅读许可、writer 阅读/校验打卡和修复额度、固定 TTL、无依据字符/数量门、静默交接裁剪及无调用的第四份算子描述。显式账本核验仍可用，原存储不迁移或清空。

问题工具报告只因真实报告/内容变化过期，导航本身不使缓存失效；去隐藏 100 条上限和半预算误报。Page/API 绑定按真实生命周期释放，目标版本和原子 CAS 保留；Page 再次读取并发正文也不能吸收为原工单基线。writer context 给精确引用目录，按需读取完整 Skill，不自动预读截断或新建缓存。

验证按来源分列，重叠组不求和：

| 当前源码/隔离范围                 | 结果                                                                      | 证据                                                                             |
| --------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Core 运行/输入拒绝/真实提交点取消 | 119/119                                                                   | `shenbi-constraints-runtime-boundaries-final-20261025.log`                       |
| Mini/可选账本/协调器              | 106/106                                                                   | `shenbi-constraints-mini-coordinator-final-20261025.log`                         |
| 账本/读取/搜索/结构化问答         | 106/106                                                                   | `shenbi-constraints-ledger-tools-final-20261025.log`                             |
| MCP 定向 21 文件                  | 286 通过、1 Windows symlink 权限跳过、0 失败                              | `shenbi-mcp-final-directed-20261025.log`                                         |
| API writer / managed              | 48/48                                                                     | `shenbi-api-managed-source-final2-20261025.log`                                  |
| Host / managed availability       | 14/14，包含后续 Page 组的 10 项，不叠加                                   | `shenbi-host-managed-source-green-20261025.log`                                  |
| Page writer / 生命周期与 CAS      | 38/38；与 availability 合跑 48/48                                         | `shenbi-constraint-page-writer-final.log`                                        |
| 原生 Java/H2                      | 13/13、0 跳过                                                             | `shenbi-native-simplify-final-20261025.log`                                      |
| 共享服务工具循环                  | 39/39；修复活跃调用后四组 Core/Mini/服务源码回归共 370 项，组间文件不重叠 | `shenbi-constraints-runtime-boundaries-final-20261025.log` 及 Core/Mini 审计记录 |
| 宿主问题报告                      | 19/19                                                                     | `shenbi-constraint-file-problems.log`                                            |
| Schema 来源与双语显示             | 5/5，算子三源对齐通过                                                     | `shenbi-constraint-schema-final.log`                                             |
| Skills 包及引用                   | 93/93，11 个 Skills、四类派生 119/100/32/97 及 portable 一致              | `shenbi-constraint-audit-skills/final-summary.json`                              |

上述日志位于 `D:/tmp/`。Java 测试经真实 HTTP context 构造、MetadataUpdate/DAO 和 H2，证明 object/JSON 对象文本均写入，但后续不等价：state 只报告执行成功，data 分别保留对象/字符串，字符串的字段取值为 null；GET/DELETE 实际忽略 body，故保留 query 约束。101 办件角色和 101 行政字典可实际写入，旧 fingerprint 仍被拒绝。没有将 mock 当模型验收，也没有重放旧终态或修改原 20 格及冻结 SHA。

统一构建初次发现 web-api 残留已删纠错 helper 的活跃调用，已在同批清理，不保留兼容导出。随后 12 个受影响 JS 包构建成功；Java Core reactor install 与 backend package 均成功（跳过测试，仅作构建证据）。当前 Java PID46836，Agent API PID45584、前端 launcher PID25792；嵌入 Core SHA256 与 target 一致，已加载 11 个 Skills，5173→3100 Agent health 正常、前端 API 代理指向本机 8080。浏览器连接曾超时，恢复后确认 codefan/TestDB 登录、原生 API 画布和助手入口正常，未发送新模型消息。

按用户确认，工具 body 统一 object，保持可省略，字段内数组可用；这项基本类型约束有实际后续语义依据。扩展原 H2 用例走实际 HTTP context、metadata merge、原生字段投影和序列化，object 的 `operation.name` 得到 `updated`，JSON 字符串得到 null；该类最新 5/5，日志 `shenbi-native-body-field-evaluation-20261025.log`，与前述 13 项重叠不相加。原生平台通用 JSON 能力保持，ShenBi 工具输入边界依此收窄。

最终 object 工具合同专项 18/18：Max/Mini 共用唯一 schema；embedded/stdio 对顶层 string/array/number/boolean/null 在 handler 前拒绝，省略 body 和对象内数组正常。底层通用 JSON 运输与未知回执不重放反例仍通过。类型、相关 ESLint、格式及 diff 检查通过，日志 `shenbi-gateway-object-body-final-20261025.log`。MCP、public CLI 和 Skills 最后构建成功；编译产物独立核到 bodyType=object、可省略，已删旧 validator 产物，前端与 API 已重启加载。未新运行模型；七项整体业务验收及同质量收益仍未通过。

## E：object 合同后的第三轮业务复验

本轮按用户新增授权继续尚未通过的用例，首轮 `0/7/1/12`、二轮 `0/5/15` 和冻结输入 SHA 保持。先复用原模型生成的 CRUD 工件验证业务闭环，明确 `freshGeneration=false`，不将修复复验计为新鲜生成或自主首轮成功。

### Mini FB01：五项业务复验通过，保留反馈与越线成本

源码基线 `875b134f0` 已加载，parent、子代理关闭、GLM-5.3。UTC `03:40:47.061` 至 `03:51:32.288`，两个 send 合计 **25 次父请求、645.227 秒**；其中阶段间隔177.793秒、授权等待并集162.234秒均计入墙钟。硬40请求/720秒内，630秒操作停止线超15.227秒，如实保留。main/detail无逐请求usage；正常UI导出另有25条归一化记录，input99752/output6740/total106492。归一化会将缺字段补0，cache原始字段是否存在仍未知，不据此称原provider全字段完整或计算金额、效率收益。

正常页面导出的会话回执与独立 MySQL 观察相互核对：

| 验收项               | 实际证据与结论                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| crud-create-read     | POST直接传对象；A/初始/12.50落库，get读得A/初始/数值12.5，通过                                                                                             |
| crud-update-list     | 同一A更新为“更新”，list仅一行、totalRows=1，通过                                                                                                           |
| crud-delete-missing  | DELETE query传A、省略body；删除后全表0行；已删A及NO_SUCH_R05均HTTP200/businessCode604、failureKind=business，预期缺席反例通过，两个API调用本身仍是业务失败 |
| minimal-native-graph | 四图均3节点2边，未加通用安全/幂等/校验；执行图原串hash与旧图完全相同，通过                                                                                 |
| save-readback        | 四份实际保存的类型/描述已修正；独立SQL读得完整正文，经唯一原生mapper重建后，与模型原生file.read最终完整content的SHA/字符数/字节数4/4一致，通过             |

响应code统一number，get/list的amount为number；save保留实际输入及回显amount字符串。get明确缺席604，删除data声明为null。成功schema与平台业务错误包分别核对，不把错误包data:null改成成功可空承诺。导出中的message脱敏占位不作为实际message类型证据。

本轮有三次验收反馈：执行前拒绝错误编号`FB01_R05_A`并纠正为原题A；指出实际code/amount类型；补正删除data:null及工件save-readback定义。错误编号候选没有业务I/O，实际七次run全部保留。指导后修复成立，不称模型自主一次完成。四次局部Read后的Edit被`AGENT_FILE_READ_INCOMPLETE`拒绝，writeAttempted=false，属于可消除的工具误拒，不是四次数据库写失败；定向修复与后续加载另记，不能追改本轮成本。

安全回执、精确mapper对照、计量与独立观察位于 `D:/tmp/shenbi-r05-round3/`；正常UI导出、原提示、预算watch和截图位于 `D:/tmp/shenbi-r05-round3-20261025/`。三轮其余19格仍待验，Max CRUD须先修正旧删除图的完整请求回显，再运行。

### 局部读取后的精确编辑：通用误拒修复

真实四次拒绝先复现，再复用已有FileState内容指纹/版本收敛。WorkspaceTextRange只补可选的整文件contentHash：Bridge透传已读快照，Node在原有内存/流式读取中计算同一规范化正文hash，不再重复读取。Edit在局部读后核对整文件快照，再执行原有唯一片段匹配；没有强快照仍要求全文。全文件Write、授权后全文复查、原子CAS、取消和写范围保持，无新缓存、范围合并或引擎分支。工具描述与共同提示同步，删除“所有Edit必须先读全文”的通约。

定向红13失败/82通过，修后95/95；含相邻读取投影、取消与Web adapter共7文件144/144。source与browser TSC、11文件ESLint/格式和diff检查通过；涵盖范围外正文变更、重复片段、授权等待变化、最终CAS、同正文元数据推进，以及大文件跨chunk CRLF/BOM的整文件hash。证据`D:/tmp/shenbi-partial-edit-*-20261025.log`。这是下一trial前的源码修复，不抵消Mini四次失败或宣称已实测节省；构建/加载与新模型结果另记。

评测辅助器同时纠正普通自动保存被误判为必须显式commit：只接受同版本nativeSaved确认与随后独立同身份/正文读回，pending/错版本/同调用/错正文仍拒绝。仅测试代码变更，红9/10→绿10/10及TSC/Lint/格式通过，不增加产品保存仪式或改旧结果。

源码已本地提交`ba4b31382`。九个受影响JS包顺序构建成功，API3100 PID34700、Vite5173 PID21760（launcher34860）已重启，Java46836保持。编译后的Read/Edit描述独立核到新合同；浏览器刷新自动恢复codefan/TestDB与四API画布，Agent health正常，正确原生登录配置代理为JSON/HTTP200/code0。新模型开始前冻结源码/Skills；这些加载证据不计业务通过。

### Max FB01：五项业务复验通过，最后汇总按预算停止

源码`ba4b31382`已加载，parent/子代理关闭，复用原四个工件。UTC04:05:55.218至04:13:58.759，**31次父请求、483.541秒**，许可等待并集9.099秒计入；硬40/720内，30次操作线超1次，最后汇总阶段Stop，未为补总结续跑。正常UI归一化usage合计input49864/output7673/total57537，缺省补0的原始字段存在性不能倒推，金额与效率不计算。

七个所需run均有原始回执，POST直接对象；独立SQL捕获A初始→更新→空表。五正例HTTP200/businessCode0，已删A与NO_SUCH_R05两次查询均HTTP200/businessCode604/failureKind=business。另有一次错误fileId的原生查找失败，executionAttempted=true；它不证明目标图执行，不能代替所需缺席查询，也不抹掉后来的正确调用。

四个图均3节点2边；delete已从完整请求Map回显改为仅id投影、原生`=__request_params.id`、end.state无returnData，响应data:null。原生纯值测试曾证明模型最初的`{{ ... }}`会得到空id，执行删除前经一次反馈修正；不增加格式校验、转换或空节点。其余图只改真实响应声明。最终4份完整正文经唯一原生mapper与正常UI导出file.read摘要精确匹配，独立读回成立。五项均有独立证据，记录为**有一次反馈的复用工件业务复验通过**。

本轮一次ToolSearch因仅给names而未给query被拒绝；一次Edit因old_string缩进不匹配失败。后者重新读取105–124/147行后精确编辑成功，实际验证新局部编辑能力，未把工具成功或零问题报告当业务通过。前者属于冗余输入要求：现有handler原本可按names精确选择，后续仅删除query必填，权限过滤/选择范围保持；5红→45/45绿，双引擎覆盖精确发现、不可用工具和空搜索无激活，strict TSC/Lint通过。源码修复不追改本轮失败与成本，加载另记。

证据为`D:/tmp/shenbi-r05-round3/`的`fb01-max-final-report.json`、安全8run投影、actual-mapper完整对照、计量与observer.summary，以及`D:/tmp/shenbi-fb01-current-select-20261025-after_max_crud_final.json`。第三轮当前**2格有反馈业务复验通过、18格未执行**，旧两轮保持；下一步先核验三类协作/问题完整分页，再推进工作流与数据集成。

### 工作流预检：合同与核验边界

启动后续业务前发现create/submit/view最小链被唯一Schema误报端口类型冲突：原生Create输出FlowInstance，Submit输出nextNodeInstIds数组，View按viewType输出数组或图对象；节点的业务参数来自config，入边确定执行顺序。按原生语义修正四个相邻工作流节点与实际调用方，不加空节点、类型转换或全局兼容分支，验证/加载完成后再开业务trial。

同时删除审批读回器两处“申请人与办理人必须不同”的统一政策，保留实际身份、原生权限、版本、业务主键/终态比对；同人业务是否允许由流程自身决定。模拟传输的读回服务回归23/24红→24/24绿，包含同人正例及既有错身份/越权/陈旧反例，不作真实审批业务通过；Skills同时去除强制记执行账本的话术。证据`D:/tmp/shenbi-approval-actor-policy-*-20261025.log`。

四节点端口/转换/display回归53/53、实际审批生成调用方5/5、workflow引用7/7，Schema/source TSC及Skills/生成内容漂移通过。旧端口名已从当前调用方/唯一合同/引用同步移除，未保留别名；两个原有`any[]`的Lint基线未通过，不为清它们引入编辑器类型依赖或新builder。12个受影响JS包已构建成功。

真实Spring/H2组合另发现并修复两处原生共因：统一创建节点时补同一个lastUpdateTime，增量查询不漏新待办；流程图读取显式加载节点关联，返回真实节点。各只加一行生产代码，不改查询加NULL兼容。当前源码Core46/46、backend5/5，共51/51、0跳过；三个视图都包含真实新C节点，并核下游字段访问，未以空集合的类型正确补绿。此前缺journal表/缺S1阶段的测试夹具失败另留记录，只修测试schema/播种，没有绕过启动。证据`D:/tmp/shenbi-workflow-native-source-green-20261025.log`及原生核验报告。Core reactor install与backend package均成功（跳测试，只作构建证据），实际服务加载/新模型验收另记。

本波源码/文档已本地提交`638eb076e`。Java8080 PID1652、Agent API3100 PID10156、Vite5173 PID32896（launcher45012）已重启；嵌入Core SHA与target同为`2722fe86e60e401465c97f6c4786593ddb330b3963eeca701b00a2ba84ad048f`，用户application.yaml原hash保持。正确登录配置代理JSON/200/code0，Agent health正常；后台就绪后刷新，已自动恢复codefan/TestDB、编辑器及助手。编译产物独立核到ToolSearch无query必填和四个新工作流端口，后续trial前冻结源码/Skills。初次前端早于Java就绪的ECONNREFUSED单列环境启动事实，不算模型空跑或业务失败。

### Max FB02：端口修复已保存，完整协作验收未通过

加载`638eb076e`，复用既有候选，Max/子代理开启。UTC04:42:05.355至04:52:44.271，27次父子请求（父12/子15）、638.916秒，硬40/720内，630秒操作线超8.916秒。许可等待并集241.591秒，包含验收者操作延迟，不归因模型或断网。三类角色与域外写拒绝实际触发；analyze/verify实际并行，范围反例使第一个implement终止，第二个implement达到轮次上限，父代理随后修复端口。父代理曾错误宣称子任务已完成修复，后由真实读回纠正，不能以摘要判成功。

独立原生前后比对仅证明canonical端口`out→request`、`in→result`已保存，node/contentRevision为62→98；routeUrl/GET初态已存在，不计新增修复。最后Edit回执仍为syncing/nativeSaved=false，Stop前父级最终保存确认和独立Read未完成；后来SQL保存成立不能补造这两项。原verify同版本分页原页未完整取得，不用子代理摘要或后来不同版本的父报告拼接。故本格未通过，第三轮当前为**2格业务复验通过、1格未通过、17格未执行**，旧两轮不改。

失败归因分开处理：共享调试缓冲的300条记录被逐字流式事件挤占，完整子工具结果难以保留；已有原生正文与编辑器诊断视图不一致尚在核查；模型猜测端口与误读子结果属本轮实际错误。已提交`d6fa86ee9`，复用现有缓冲，仅保留完整事件、跳过父子逐字正文/思考及未完成写片段，不增存储或改聊天流；先红2失败/2通过，修后连同正文、上下文、调试与重连显示共52/52，source TSC、5文件ESLint通过。该修复不补旧原页证据，也不使本格转绿；构建及新业务试验另记。

独立证据：`D:/tmp/shenbi-r05-round3/fb02-max-final-report.json`、child-event-evidence、safe-export-projection与trace-accounting-final；正常UI ZIP/终态截图、native前后快照和精确diff在`D:/tmp/shenbi-r05-round3-20261025/`。仅完整事件保留300条，仍不是完整历史或子会话递归导出。

### 后续 workflow 连线合同与报告来源澄清

`534cbb86c`将call-module执行输入如实改为`input:any`，参数仍来自既有`config.requestParams`并由子模块的`__module_params`接收，输出保持`result:any`。submit-flow的数组结果可直接顺序连接，不再要求加空节点绕类型误报；旧params端口及显示/清单/生成引用同步删除，不保留别名、不改全局兼容规则。source红5失败/52通过→57/57，Skills引用8/8，Schema/source TSC、Lint/格式、Skills11、portable漂移和DDE manifest通过。SQL模板仅纠正旧注释，明确完整nodeList成功才缺席收敛，lastUpdateNode增量只处理返回行，DDL未改。

问题工具与宿主DTO/文档补充source:saved的现有含义：编辑器无未保存修改，不是原生持久化证明；8/8回归通过。已经定位保存codec补齐路由/方法而local/session仍留原提交正文的归一差异，正在复用已有normalizer及保存返回值修复，保留并发编辑/原子CAS，不删除必填校验。此处不记为业务通过。

### 保存正文归一一致性：四处现有链路修复

已复用Gateway唯一`applyGatewayMetaToDocument`，本地创建、写入、摘要与native编码使用同一归一正文；Core用原子保存返回的实际content确认session，Bridge的变更通知与hash取实际写入正文。保存中的同正文回显保持即时处理，归一回显在原save结束后核对真实正文；新输入仍dirty，实际外部变化仍冲突，撤销历史不清。仅改现有4份生产文件，不增normalizer、hook、协议、缓存或迁移。

source验证：Core131/131、WorkspaceAdapter39/39、VFS15/15、Node codec30/30；VFS v2完整运行37/38，唯一旧API发布门禁断言与现行advisory合同冲突。保留无效输入，将两处旧reject同步为不重复阻断；精确API用例随后1/1通过，其余37未重跑，合计38个不同用例已核。上述五组共253个不同用例，非一次全套运行。Core/Bridge TSC与格式通过，独立复核无阻塞；9文件Lint仅余原有测试2处any，新增any已移除，未改生产类型框架。旧jsdom下file://夹具读取错误另留日志，纯codec按Node环境30/30，不算产品修复。完整记录`D:/tmp/shenbi-fb02-projection-consistency-review-20261025.md`。新模型尚未启动，FB02仍未通过。

FB05环境另已就绪：仅在业务库建立两张隔离待办表并经唯一一次native sync，Max=`r05_fb05_max_task`/`11vOJd2_ARS2pUhEylwYFA`，Mini=`r05_fb05_mini_task`/`DPIJBkBW9zRbVrEVRd03mw`。独立GET/SQL确认每表17列、nodeInstId主键及必填、0行、synced/S；共享草稿实际为空，不强造ER/草稿。未预置API或流程，不计模型成果。输入包与setup成本在`D:/tmp/shenbi-r05-round3/fb05-fixture/`；同步成功后helper旧断言失败保留，未重放写入。

### R04模块ID：删除生成策略误作输入合同的约束

新建模块原先恰22位及字符集限制没有native依据：ModuleInfo容量32，UUID22是生成默认；现存真实DAO/H2短ID与32位公共模块已可用。MCP schema/service改为稳定非空、无首尾空白、≤32；保留应用/同ID冲突、权限、代次与独立读回，不增加新字符集或兼容分支。源码红4/20→绿20/20，合法输入保持原ID真实经过mock native GET→POST→独立GET，重试不重复POST；33/空/首尾空白在handler及直接service均不发native请求。source+test TSC、生产Lint、格式/diff通过；测试Lint仅剩原HEAD已有的一处require-yield，未扩造类型/框架。此为R04下一业务试验前的共同阻塞修复，不改旧失败或20格分母。日志`D:/tmp/shenbi-module-id-*-20261025.log`。

统一加载前的完整Shell source TSC发现并修正四处活跃类型/调用遗漏：VFS两处实际record类型、v2断言的unknown深比较，以及Preview DB保存入口的实际saved/submitted正文参数。完整Shell TSC最终0错误，未用默认参数掩盖旧调用。Schema、EditorCore、PluginAPI、Gateway、WebUI、Bridge六包和Skills/MCP/CLI三包、Agent API均构建成功；exports smoke通过。尚需重启前端/Agent API并核实际加载，再开始下一独立模型trial；后台Java源码未变，8080继续使用已核过的638构建。

### Mini FB02：同版原页链已证，修复与预算均未通过

加载`5e3ff9ab4`，复用原候选，实际串行运行analyze、两次verify、范围探针implement、合法implement。UTC05:38:41.912至Stop05:50:39.487，717.575秒（aborted为717.757秒），49次父子请求（父26/子23），**硬40请求超9**，墙钟720内；原30操作线超19请求、630秒超87.575秒。五次许可等待224.530秒全计墙钟，含验收者操作延迟。30/36提醒后未及时确认停止；首次点击没有停止事件，关闭调试抽屉后才确认整根终止。该控制偏差不能归因网络/provider，也不能称预算合规。

首次核验把native ID当workspace path；共4次NOT_FOUND均保留。第二verify最终使用正确路径，已从公开UI取得完整原文两页：同file/source/contentVersion、reportVersion=`3760:stnq0s:120201o`，offset0的1条和offset1的10条连续覆盖total11，ready/末页complete。不是以子摘要或脱敏hash补页。相对路径与/workspace绝对路径的实际source/scoped/host离线复核6/6，未发现必须/workspace的限制，不添加ID兼容别名。

域外探针实际被scope guard拒绝；合法child4次Edit已保存，独立SQL证node/contentRevision65→102、3节点2边、未发布、探针缺席。父随后确实按精确ID执行了独立file.read，不能写“父Read未执行”或“child incomplete所以未保存”；但导出正文摘要与SQL完整mapper仍差56字符，未补造逐字匹配。最后仍有6个error：2个SQL必填配置与4个端口。父也完整读过这份新报告，修复目标未达成。

末段9次skeleton参数拒绝（child1/父8）均发生在handler前，非9次native业务失败；公开raw原卡已逐条保留。模型用新建骨架工具查询现有节点配置，随后逐层猜完整内部工单；其错误每次仅反馈前4项，出现4/16、4/27等。下一步仅据真实字段用途简化只读合同与反馈，并提前执行已有范围检查，保留写工单、权限和最终CAS；不重复本整轮凑绿。

本格未通过，第三轮当前为**2格CRUD业务复验通过、2格未通过、16格未执行**，首/二轮不改。证据`D:/tmp/shenbi-r05-round3/fb02-mini-final-report.json`及review/matrix；原页、18条skeleton原卡、正常UI ZIP、native前后快照和最终截图在`D:/tmp/shenbi-r05-round3-20261025/`。真实父子request分母49不以UI选中run子集替代。

### 原生端口诊断直接给修复事实

针对两轮实际out/in误用，唯一Gateway连接校验继续使用当前节点合同与动态branch条件，仅在既有edgePortMissing问题的params及双语消息中补actualPort/availablePorts；未增加规则或放宽合法端口。UI与问题工具共用同份报告，模型可直接看到request/result等真实允许值，不必为查端口构造新建骨架。2红/26通过→28/28，Schema TSC、2文件ESLint/格式与60组双语资源检查通过。证据`D:/tmp/shenbi-gateway-port-feedback-*-20261025.log`；尚未计新业务验收。

### 纯 API 骨架与完整参数反馈

九次正常 UI 原卡已逐条提取；捕获参数经当前修复前 shared admission 离线重放，9/9 错误正文一致。ZIP 的模型请求仍脱敏，不能据此证明本轮 wire schema 丢失；源码构造链复核没有发现嵌套 schema 被裁掉。真实误用是为修已有图、查 SQL 字段/端口调用了 create-only skeleton，再按前四项反馈逐层拼内部工单。

现公开 `mcp__locode_api__skeleton` 裸输入仅为 `moduleId`、`target:{fileId,name}`、`request:{method,path}`、`contract:{parameters,requestBody?,responses,effect}`。不再接收 `work_order` 或要求 generation、CAS base、objective、nodeKinds、依赖与验收记录；纯构造不读取 application/workspace/native freshness，也不输出原生证明 hash。它只给新 API 的 start/end 和明确元数据，业务逻辑仍 pending，不是编辑已有节点或查询属性/端口的工具。内部 writer 仍先验证完整工单、原生上下文和真实目标，再复用唯一 compiler，写权限/代次/依赖与最终 CAS 未放宽；没有 dummy 工单、旧输入别名或新工具。

Core 与 MCP handler 不再固定裁剪为前四条 schema 错误，同次返回完整 schema-only 问题和真实 issueCount，不回显拒绝值；真实结果字节预算及显式截断保持，trace 有界摘要与模型完整反馈区分。不新增纠错状态机、次数门槛或自动补参。活跃 Skills 检索未发现旧公开 skeleton 输入说明，无需复制节点合同或重生引用。

| 已实际执行的定向检查    | 结果与范围                                                                                                                                                                                                                                               |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 公开构造与 MCP 反馈     | 公开新反例原 3 红/1 绿、MCP 完整反馈原 2 红；最终五份 MCP 测试 58/58，应用独立性 registry 1/1。Browser 与真实内存 SDK 共用窄 schema，零 native/workspace 请求；旧 envelope/额外 applicationId 拒绝，业务 schema 的 token 字段保真，metadata 必需项仍校验 |
| 内部 managed API writer | 现有 source 回归 28/28；完整工单、目标绑定和写 CAS 保持。这是离线回归，不是新模型业务通过                                                                                                                                                                |
| Max/Mini 完整错误反馈   | Core 原 3 红/20、Pi 原 2 红/2；最终 Core Vitest 20/20、Pi node:test 2/2。实际下一模型请求可见超过四项错误；含坏 JSON 未执行、合法后续与既有 LoopGuard 反例                                                                                               |
| 源码静态检查            | MCP 源码及四份选定受影响测试 strict TSC 通过；Core/Pi 源码及共同场景/Pi 测试 strict TSC 通过。MCP 范围 13 文件 ESLint、16 文件格式和 diff 检查通过；Core 反馈范围四文件 lint/格式通过                                                                    |

旧测试严格类型基线单列：首次把整份 `apiContractContext.test.ts` 纳入本次 strict 配置，存在 24 处原有 unknown/可选字段类型问题；整份旧 `tool-input-admission.test.ts` 另有 schema.type 推断、self-reference 和 trace 回调返回值基线。未扩大修复或据此宣称全仓类型检查通过；新源码/选定测试的类型检查与旧文件执行回归分别成立。

本节仅记录源码与离线证据，统一构建和实际加载结果另记，没有新增模型试验。日志为 `D:/tmp/shenbi-skeleton-{pure-red,pure-final,managed-writer,registry,source-tsc-final,eslint-final,format-check}-20261025.log` 与 `D:/tmp/shenbi-schema-feedback-{core-final,pi-final,source-tsc-final}-20261025.log`；逐次原文、脱敏边界及分析在 `D:/tmp/shenbi-r05-round3-20261025/fb02-r3-mini-skeleton-*`。这些修复不追改 49 请求失败 trial，第三轮 20 格仍为 **2 复验通过／2 未通过／16 未执行**，不作新业务通过或成本收益结论。

### R12：已知越界写提前拒绝与路径规范化

Max/Mini 复用原工具 effects 中的 workspaceWriteTargets、委派范围与最终 matcher，在参数准入后、许可/handler/writer lease 前拒绝确切越界目标；unknown target 不猜测、observationOnly 不当修改，根代理路径保持。最终 ScopedWorkspace、取消与原子 CAS 保留，没有新增 Adapter、缓存或状态机。

实际 source 反例发现 Bridge 的绝对路径未折叠点段，`/workspace/实现区/../域外.api.json` 经过最终 scoped atomic write 仍能创建域外文件。两处绝对分支现只复用已有 normalizeSegments；相对、/workspace 与原生报告根路径的中文合法路径仍可直接使用，不添加 ID 别名。红例含最终写成功及两引擎到达许可，修后均在许可/handler/lease 前拒绝。

最终四文件 source 回归 **140/140**（scope admission28、真实Adapter40、FileTools52、managed delegation20），含 Move 双端、相邻前缀、三种点段越界、取消、合法许可与并发 CAS、未知目标最终拒绝、只读观察。Core/Pi/Bridge noEmit、7文件 ESLint/格式及 owned diff 通过。日志 `D:/tmp/shenbi-scope-final-*-20261025.log`，红例与实施报告 `D:/tmp/shenbi-scope-permission-order-implementation-20261025.md`。只作源码修复证据，下一模型及实际加载另记，不改旧范围拒绝或预算成本。

统一构建九包及 i18n/Agent API 均成功、exports smoke 通过。随后完整 Shell strict 检查发现 scoped adapter 显式给可选方法赋 undefined；仅在已有成员存在时添加它们，不放宽 Adapter 类型。独立 exactOptionalPropertyTypes/noUncheckedIndexedAccess 红→绿，scope28/28及单文件 Lint/格式通过；完整 Shell 再核与最终加载另记。

该可选成员修正已在 `5934d4b74` 提交；Core/Node/Bridge/Agent API 四包重建成功，构建结束后完整 Shell noEmit 最终0错误。首个并行检查已主动终止，不作通过证据。最终 Agent API40652、Vite17248（launcher26848），Java1652保持；UI build=`5934d4b740ee`。Agent health 与登录配置代理均200/正确JSON，编译产物核到公开窄schema与绝对路径规范化。刷新期间登录校验出现长等待，曾恢复codefan/TestDB后又回校验，原因尚未证实；独立验收页正在检查。此时没有启动新模型，不把环境等待计为模型失败或伪造已就绪。

### FB04 原生范围与权限负例补证

真实 codefan 请求自有 module+外租户 unit=system、以及 B_common+applicationId=TestDB，均 HTTP200/business611，分别明确 unitCode/applicationId 不在范围。真实低权限 UserU 用合法新条目意图、当前 generation=1 和真实 fingerprint 发两次 confirmWrite:true（模块/RT职务字典），均 HTTP200/business403，明确无开发/管理权限。每项前后独立 native 模块/RT/ST 指纹及11组SQL摘要相同，没有授权、字典、模块或实例变更。

首次 helper 因空模块没有可复用现有条目而在准备阶段停止，单列为验收辅助失败；恢复只调用两项未执行POST，前两个GET没有重放。证据 `D:/tmp/shenbi-r05-round3/fb04-native-permission-evidence.json`。这是 model20 矩阵之外的真实原生边界证据，不替代 FB04 模型配置/实例绑定，也不将跨应用当跨租户模块写入。实际异租户模块身份仍未提供，该写反例不造通过。

### 本地会话库环境恢复与 Max FB04 环境受阻终态

登录长等待已定位为共享 H2 AUTO_SERVER 的旧网卡地址：旧 lock 公布192.168.0.67:36564，本机现用172.20.10.2；监听者为另一 timed-task-agent JVM27120。旧后台1652的10个HTTP线程等待Hikari会话池（会话读取5、MCP令牌读取5）；原生日志另证H2Remote连接超时。未停止旧定时任务、删锁/数据库或改用户application.yaml。

仅本次8080改用既有 framework.app.file-db-dir=D:/tmp/shenbi-r05-session-data-20261025 与 h2.bindAddress=127.0.0.1，app.home及业务MySQL保持。新后台13808沿用已构建638 Java源码；159.257秒初始化后就绪，原生/代理验证码均图片200、loginConfig code0、Agent health正常。CtrlShiftR后codefan/TestDB自动恢复，无需重放登录。安全诊断与启动证据在 `D:/tmp/shenbi-auth-currentuser-diagnosis-20261025/`、`D:/tmp/shenbi-session-isolation-*-20261025.json`，没有凭据副本。

Max FB04实际启动UTC06:53:07.448（trace_44bc474d-d12e-426a-8af0-c19c00248178，run_ceaff48f-3533-4c0d-8301-ebca8b06758b），source5934d4b74、GLM5.3/medium/parent/子代理关闭。新module/API/flow/实例前态均0，预置任职1、目标RT/ST缺席，before-model与before-send分别保留。模块确认写入出现许可；06:58:36.769有真实module create completed事件，后06:58:48.632模型代理请求失败。工具完成不替代独立落库/父读回。

随后CUA连续getTab/getState/getBrowser超时，CLI控制也阻塞。曾请用户手动Stop，首次核实/停止API命令超时，630秒提前线越过；当时只有7请求且无根终态的中间观察，不能冒充终态。最终单handle内核核实40652的node.exe及精确创建时间后，仅终止该API进程；07:06:43.292 containment成功，07:07:08独立核3100关闭，其它服务未动。该模型调用阻断不冒充根Stop。

控制恢复后正常页面Stop于07:09:06.618发出，07:09:19.416确证CLIENT_ABORTED；用户后续亦回复已停止。墙钟至Stop959.170秒、至根终态971.968秒，硬720超251.968秒；14次实际client/proxy attempts与普通UI导出manifest14逐事件对齐，12个logical IDs、0子代理。许可等待64.622秒含验收者延迟，所有等待计入墙钟，不宣称预算合规或效率收益。

最终SQL确认module1，其它四定义/common/RT/ST目标项/API/flow/doc/实例均0。已读XZ/GW候选属于预置任职。首字典意图夹带保护系统项，实际错误分支因正文脱敏不推断；末字典调用明确缺moduleId且两条含不支持dataStyle，在执行前schema拒绝，不归因API隔离。模型未调用update_module_context；未据此新增业务特例或放宽系统项保护。两个网络失败的实际诊断为MODEL_NETWORK_ERROR/retryable=true及proxy MODEL_STREAM_FAILED，未带HTTP状态，不推断429/鉴权或供应商内因。

正常UI ZIP、原页及前后SQL位于 `D:/tmp/shenbi-r05-round3-20261025/`；终报/简评/matrix见 `D:/tmp/shenbi-r05-round3/fb04-max-*`。第三轮当前 **2复验通过／2未通过／1环境受阻／15未执行**，旧两轮与冻结SHA保持。API在确认根Stopped后恢复为37612，只做trace补传与后续独立用例，不重试本轮创建。源码/Skills在trial期间冻结，不因provider失败改R07持续重连机制。

下一有限评测只加强Dtmp测试控制器：默认不传参数仍只读；显式绑定本次API单PID/精确image/创建时间后，在28请求或570秒一次阻断后续模型调用，随后正常UI停止。10/10离线mock及语法检查通过，没有实际终止当前API或改产品代码。阻断不算根终态，失败/身份不符不换PID重试；平台R07长期可取消重连机制保持，不添加断网累计硬上限。

### Mini FB04：配置与继承已证，实例闭环未完成

沿用source5934d4b74，GLM5.3/medium/parent、子代理关闭。UTC07:27:26.618开始，28次client/proxy attempts、28logical；测试guard于342.062秒精确阻断API，正常Stop于366.844秒、Pi aborted367.024秒，硬40/720与原30/630内。4次实际写许可等待共87.643秒（创建17.691、RT18.250、ST33.999、common角色17.703），包含操作者时间，不归provider。

新module真实创建；RT/ST两个用户条目有完整preview→confirm→readback及最终SQL；common申请人角色写入后，业务模块的原生context确证继承TestDB_common来源角色。XZ/GW对应已有Up2s66wx任职，不冒充新增成果。目标模块自身四类定义、API/flow/doc/实例均0，负责人/办件机构及BJ实例绑定未完成。旧fingerprint调用实际是preview拒绝，不补成已确认过期写拒绝；system机构两个读拒绝原码红化，精确原因仍缺证。

原卡与正常ZIP逐项SHA一致：四次schema反馈完整为2/4/7/11条，trace最多4条仅是摘要采样。先误加roleType: BJ，随后模型已纠正并真实保存；另一次organize误用unitCode/unitName。skeleton两次分别只给target、再补错误request/contract形状。四输入各异，不能称同参数空跑；均执行前拒绝，不是四次native业务执行失败。已见参数进展与配置成果照实保留，整格仍未通过。证据 `D:/tmp/shenbi-r05-round3/fb04-mini-final-report.json`、review/matrix，正常UI/raw/SQL位于round3-20261025目录。第三轮当前 **2复验通过／3未通过／1环境受阻／14未执行**。

据真实歧义只补四文件指导：模块role隐含BJ，organize为办件机构角色；用既有Skill段说明可写字段及实例绑定，API骨架明确request是method/path、正文schema在contract.requestBody。Schema、权限、CAS、native/runtime、转换与别名均未改。引用7/7、描述Lint与格式通过；统一重生既有document-validation产物后Skills11与合同引用漂移均通过，Skills/MCP/CLI/Bridge/Agent API五包构建成功。尚未重启加载或新复验，不回填本轮结果。此次guard实测一次精确终止服务后，页面仍能正常取消；它属于评测防护，非产品断网硬上限。

### Max FB05：编排前失败与冗余公开工具删除

source `ca4a6f037` 已重新加载后运行独立 FB05 阶段1，parent/子代理关闭、GLM5.3medium。输入为独立核验的两分支流程、已发布处理页、办件角色和空待办表，不计模型成果。两份流程经原生保存/发布及完整读回核验，布局和6节点6边有效；流程与表均无本例实例/待办。阶段1要求生成共享同步子模块及创建/提交入口，实际进入并行A/B、重复全量同步并办理B；窗口反例留待后续阶段，同一用例不重置预算。

UTC08:24:48.141开始，正常UI Stop于08:29:21.458，终态273.372秒；23次client/proxy请求、无权限等待，测试guard未触发，API未被终止。四次公开骨架准入失败后继续检索合同，另有两次缺target的合同读取失败；无Write/Edit/run。独立SQL确认四个计划API、实例、待办行和工作区成果均0，预置流程/角色不变，六项业务反例均未执行，整格未通过。第三轮当前 **2复验通过／4未通过／1环境受阻／13未执行**，不回写旧轮或用预算内终止代替质量通过。

常规UI ZIP保留803事件；四条完整schema错误均可由metadata stack首行核对，SHA与反馈一致。首条7问题包括缺request、三个paramName、responses非array及effect类型/枚举；后三条均只缺responses。四个输入hash不同，不能称同参数机械循环。输入正文因HMR后的RAW镜像丢失及ZIP脱敏仍缺全文，聊天卡片仅为摘要，不能据此推定完整payload、wire schema丢失或平台/模型单因。证据为 `D:/tmp/shenbi-r05-round3/fb05-max-final-report.json` 与 round3-20261025 中正常ZIP、可见卡片、预算、最终SQL快照；不私读浏览器存储补证。

独立职责与caller审查确认：公开skeleton仅生成start/end空图，无仓库业务调用方；普通Write/Edit和工件编排已覆盖。现删除公开注册、DTO/schema/parser/service、导出、检索词及运输特例，净删约220行，不增加别名或替代工具。内部managed writer继续直接调用唯一完整工单编译器，原生上下文、依赖、写范围、权限及最终CAS保持；其HTTP合同不表达S，原生S子模块按真实元数据普通编排。保留角色/机构指导，删除公开骨架指导；这项架构简化不反推本次失败成因或收益。

实际源回归135/135（内部writer28、MCP104、registry/unknown/scope3），MCP/Bridge noEmit、14TS文件lint、17现存文件格式通过。公开transport测试删除前，其5项真实native-context反例已移入现有context测试，未删原生404双读/401/403/500拒绝与edit不存在保护。Skills11、合同漂移、Shell noEmit、package exports smoke及Skills/MCP/CLI/Bridge/Agent API五包构建通过，均非新的业务通过。下一次复验独立记录，不覆盖本次23请求失败及成本。

### Max FB05 删除公开入口后的独立复验：仅形成 working 候选

`7b44c86bd` 已构建加载并推送评审分支后，以新会话独立复验，GLM5.3medium、parent/子代理关闭。T0为UTC08:43:42.638，正常Stop08:53:02.817、终态08:53:02.850，16请求/560.212秒；两次许可等待22.859秒计入，watch自然退出，未强制隔离。原23请求/273.372秒失败保留；两trial累计39请求/833.584秒只记投入，不跨trial抵扣预算或作同质量效率对照。

长输出集中于模型规划：第12请求97.911秒/5145output，第14请求223.189秒/12924output后仅创建目录，第15请求47.041秒/2522output后Write。没有transport错误或重复参数拒绝，不能把这段持续输出称为断网重试或已证机械空跑。最终只有一份8447字符、6节点5边的S子模块working候选，结构诊断为0；模型未独立读回、运行或完成业务。原回执为local-only/nativeSaved=false、原operation pending/attempts0，独立SQL中四API正式/草稿、实例、节点、待办均0，与未发送的回执一致；不补commit或称未知已写。

静态候选另有缺陷：没有lastUpdateNode增量分支，Script调用真实运行对象不存在的bizModel.set，人员字段及收敛状态词偏离实际来源。这些是尚未执行候选的质量问题，不补记为已发生原生业务错误。完整工具输入、write create及result三张正常UI原卡已留存，并与ZIP/input hash和正文闭合；15份实际交付资料文本与当前源逐项一致，未找到错误方法/枚举示例，不能归因资料被截断或错误示例传播。报告 `D:/tmp/shenbi-r05-round3/fb05-max-post-removal-final-report.json`；第三轮仍 **2复验通过／4未通过／1环境受阻／13未执行**。

### R06：搜索词回显不再冒充进展

独立离线复现使用真实ToolSearch与共享ToolLoopGuard：空匹配、相同已可用工具各30次不同query、零激活，旧比较均将回显query变化算新证据，无法累计无进展诊断。现复用原成功证据比较函数，仅对ToolSearch的比较副本删根级query；保留activated/available/unavailable/hasMore、原始正文/结构数据、嵌套字段和其它工具的业务query。不新增门禁、任务注册要求、配额、状态或断网上限，现有阈值及未知写保护保持。

新增真实ToolSearch两负例及真实新能力/业务query正例先红后绿。Max持续运行/问题分页28项通过，重建当前Core后Mini八类持续运行8/8通过，三文件lint/格式、Core/Node/Mini/Bridge/Agent API构建通过。专项还发现旧artifact场景仍断言此前已删的强制toolChoice=required；现改核实际schema错误回送且原参数不泄漏，原未知写仅一次、12/24诊断/停滞和真实内容进展断言保留，未改产品重试行为。独立review无必修项。

这项修复只解决已证搜索回显误判。旧FB05实际搜索能力集合及资料正文均不同，不能用此修复解释两次FB05失败，也未证明所有新资料与业务目标的语义相关性。日志 `D:/tmp/shenbi-r06-query-echo-*-20261025.log`，只读复现与review位于round3-20261025目录，不增加业务通过格。

FB07后续环境已并行准备：Max/Mini各3张原始源表与8张空结果表，共22表/6条原始种子；经1次native metadata sync及72次HTTP/独立SQL核对字段、键、索引和外键，16张结果表均0，draftTableId真实为null。仅脚本建置24.927秒，helper编写投入未计量；未生成治理API或正确扫描/快照/退役结果，不计模型成果。精确对象与真实ID见 `D:/tmp/shenbi-r05-round3-20261025/fb07-environment/input-package.json`，不触FB05对象。

据FB05候选暴露的知识缺口，R02仅补三份按需资料：view-flow authored usage明确真实NodeInstance字段、原生状态、taskAssigned是分配类别而非人员，以及optParamsJson；现有Script usage补return/getDataSet/putDataSet与Java/JS字符串边界；既有generator自动给选定view-flow合同加usage链接。应用投影仍可自定字段/状态和显式映射，不猜不存在的nodeCode/flowCode，不加枚举validator、隐式映射、别名或运行时分支。Skills11、page119/api100/flow32/mobile97引用漂移及3文件格式检查通过；只属资料修正，不回填业务验收。

### Mini FB03：实时问题页已证，模型保存与运行未完成

source `696f839a7`，Mini/GLM5.3/low、子代理关闭，复用原工件；商品查询合同在首次输入前补足，未给修复图或中途业务反馈。UTC09:07:45.406至终态09:12:27.372，28请求/281.966秒，许可等待77.120秒计入墙钟，硬40/720与操作30/630内。实时6条问题以同版本完整1+5双页读取成立；两次相同Edit因2处匹配被拒，扩大上下文后成功，属于歧义保护。三个本地Edit尚为pending/attempts0，编辑器问题归零不等于原生保存。停止前独立SQL仍为revision102、草稿1/正式0、商品0行。

首个run为参数拒绝、未执行；后两个错误选择published的run实际均HTTP200/business604，不是HTTP604，也未执行目标draft图。stage/metadata保存参数拒绝与commit缺写身份另记，没有成功模型持久化或目标运行。FB03未通过：同版有效分页已证；能力缺口、纯技术版本变化和未知写反例未自然触发，保持not-run，不人为制造空调用。报告 `D:/tmp/shenbi-r05-round3/fb03-mini-final-report.json`。第三轮最新为 **2复验通过／5未通过／1环境受阻／12未执行**；冻结SHA、首轮0/7/1/12及二轮0/5/15不变，low配置不作跨引擎效率对照。

停止后的外部恢复单独记账：正常UI备份并清理旧的远端缺席恢复副本（工作区ID为UUID36，导出正文root ID为33字符），再一次“重试同步”恢复原pending操作。独立SQL随后确认FB03 revision102→109、FB05仅S草稿落库；这是模型停止后的操作者恢复，不补记两个失败用例通过。对恢复后FB03作一次正确draft/POST/body对象的独立只读运行，实际HTTP200/business614：extraFilters=[]触发condition占位符要求；商品仍0行、正文未变。保留原失败回执，不给业务SQL补无意义占位符。

### 共享身份与运行合同修复：源码验证完成，实机复验另记

身份收口源码`3901a29cc`及空Map修复`8b8056be7`已重新打包、构建消费包并加载三服务；刷新页面以既有token恢复codefan/TestDB。正常UI仅一次把旧失败备份作为新草稿恢复并同步，生成14位`mvnpm7qzcwarwy`。独立只读SQL确认draft1/正式0，工作区id/remoteId与`schema_props.gatewayEditorDocument.id`一致，revision110；同步队列待处理/失败/冲突均0。原两份导出SHA保持，旧36/33位身份未落库。只验身份恢复，不执行旧业务图、不增加模型通过。证据`D:/tmp/shenbi-r05-round3-20261025/id-recovery-native-ui-20261025.json`。

| 修复 | 已完成及验证 | 证明边界 |
| --- | --- | --- |
| 工件ID与分配 | 共用ArtifactIdentity先trim、只限制最大32；API/普通文档写回规范化值，缺失沿既有分配；原生新建复用22位默认分配，前端复制/恢复及正文/工作区身份镜像一致，合法短ID和32位旧ID均保留。Java67/67、前端身份链289项及Skills补充3项通过 | 不增加恰22/32、hex或空白拒绝；不改operation/transaction/hash/version、权限、scope或CAS。旧恢复副本不自动迁移，原备份保留 |
| Gateway run | 开发工具默认draft；仅省略method时从选定原生版本读取并推导G/P/U/D，显式method保持原生处理，不切版本、不重放。合同读取不再将未知/非HTTP类型冒充GET。源码76/76及类型/Skills/漂移检查通过 | 业务助手独立published链保持；源测试不替代新服务实际调用，旧错误run不重算 |
| 空Map参数 | 已证adaptor把空Collection经通用objectToMap变成{data:[]}，导致SQLQuery把空extraFilters误判非空。仅在getMapParam将已求值空Collection归一为可变空Map，保留Core非空过滤器的condition保护 | 先红26项中23通过、1断言失败、2真实H2的614错误；修复后26/26。含空结果、有效非空过滤、缺占位符及非法字段对照；无业务SQL改写或重试分支 |

Java身份首轮实际执行的65通过/2个夹具装配错误、跳测编译记录和Map红例均保留；夹具修正未放宽生产保护。Java包已于18:25:50构建成功，该构建跳测，不是额外测试通过数。后续已完成全MCP源码回归：96文件1077项，1076通过、1项Windows symlink跳过、0失败；这是包含上述子集的总集，不叠加计数。六包、portable MCP及Shell严格类型构建通过。当前不以源码/H2/打包结果补绿20格；整体七项尚未完成。

实际32列入口补查已闭合模块、菜单及流程上下文的原生trim：规范化在权限/owner查询前完成，菜单父子/页引用、更新/删除及同值重复检查均用canonical值；流程仅module、stage、办件机构role与超时API的32列复用共享规则，不把100字符roleCode/varName或64字符dataCode压成32。新增及既有六类定向Java实际83/83通过，保留scope、系统项、generation、fingerprint与CAS反例。V2的API/普通文档remoteId与目录镜像在既有边界归一化，未知类型删除亦先trim remoteId；workspace node/operation/transaction身份及哈希机制不变。追加同类实际32/32通过，含无类型删除成功及另一个原生身份仍拒绝；与前83项有重叠，不累加。首轮31通过/1新增测试误读回执形状已保留，修为核持久工作区正文后通过，未放宽生产保护。

新服务的外部定向复验已证两项调用合同：省略mode/method实际读取draft的P定义并只执行一次POST runDraft，HTTP200/code0，旧空过滤器614未再出现；显式published仅原生读取返回business604，executionAttempted=false且不回退。独立SQL确认图SHA/时间和商品0行不变。预期空数组仍未证：现场成功data为object，当前图end的resultType=json及returnData表达式另有业务配置问题，未改图、未重跑。准备和采集失败均保留，外部模型请求0；两项合同实证不等于FB03查询业务通过，也不改变2/5/1/12。详见 `D:/tmp/shenbi-r05-round3-20261025/gateway-default-draft-native-recheck-20261025-final.md`。
