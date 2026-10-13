# F09 正式原生验证入口与独立计划接续

日期：2026-10-13。应用 TestOnt01 / Toftxj8v，当前开发身份 UserD（Uuxbgvbt），模块 B15UserD20261010Module。MCP 仍只覆盖 ShenBi 开发能力。F09、B15 总体验收尚未完成。

## 已完成的实现与检查

公共 `mcp__locode_progress__review/verify` 复用原生读取、批量工件验证和计划 projection。review 返回选定目标、需求来源和递归依赖的完整版本基线；verify 重新独立读取，只接受服务器给出的基线，不接受客户端 proof、检查结果或正文。服务器生成的单件计划 stage 仍须显式 artifact_commit。

静态证明记录 checkedAt；提交保护为 `plan-only-cas`，不宣称所有工件闭包与计划一起原子提交。计划完整分母保持，未分配的语义要求仍未验，runtime 和 publication 不从静态结果推导。

[MCP 检查](f09-public-progress-verification-checks-20261013.json)：970 项 / 969 通过 / 1 跳过 / 0 失败；公共包 14/14、打包 stdio 2/2、bridge 21/21，MCP 类型与格式检查通过。SDK 运输方向配对使用 native IO 夹具，不能替代实际平台验收。[Skills 更新](f09-public-progress-skills-install-20261013.json)：85/85，正常 update 成功，doctor 11 current / 0 conflicts。本轮未重新发布 npm；用户已发布 4.1.0 的信息保留。

MCP 最终检查和原失败的完整日志保存在 [压缩包](f09-public-progress-check-logs-20261013.zip)，[逐件摘要](f09-public-progress-check-logs-20261013.json) 与原 TEMP 日志一致。

## Test Center 冷启动修复

首次挂载曾早于 native bootstrap，目录为空且用例恢复报“工作区初始化完成前，无法单件重载原生正文”。改为等待当前 VFS/应用自己的共享只读 readiness，再读取实际 VFS 树和正文。首次修复曾借用无应用标识的全局 in-flight Promise，A 的完成或失败会提前结束 B 的等待；新增回归复现后，已改为应用范围的 adapter 读取。

[定向检查](f09-cold-start-readiness-code-check-20261013.json)：Test Center 13/13、宿主 76/76、editor-ui 类型检查通过。Shell 类型检查仍有 148 条跨包诊断，新 verification 文件和本次 hook 无诊断；AppShell 套件 176/193，17 项失败不计通过。[完整 editor-ui 检查](f09-cold-start-editor-ui-full-check-20261013.json)：755/782，27 项失败与正式 753/780 基线逐条相同，新失败零、新增两项通过；源码摘要保持。整包仍未全绿。

六份完整原始日志保留测试失败 DOM 的空格和尾空行，未格式化或修改摘要；以 [原始日志压缩包](f09-cold-start-logs-20261013.zip) 和 [逐件摘要](f09-cold-start-logs-20261013.json) 随仓库保存，本机原 `.log` 文件仍保持。

[现场恢复](f09-cold-start-readiness-ui-20261013.json)：普通 reload 后自动恢复登录，Test Center 目录正常，LIST 原生两条历史 passed 用例可见。一次“刷新用例”的完整请求窗口只有一次目标 contents:batch，零统计 PUT。整个首次 reload 的 CDP 缓冲曾截断，不声称该完整窗口的零写入。没有重新执行用例，延迟 bootstrap 的时序由宿主回归验证。

![测试中心现场](f09-cold-start-readiness-ui-20261013.jpg)

## 独立原生需求与计划

新需求 docId `f779834f2ae34d04a2ec220ef4014069`，docType=requirement；新计划 docId `0d53504c61dc4d5fbf4488e36818b2cf`，docType=plan。两者位于 `/B15_20261010_UserD/`，名称分别为 `B15_20261013_F05_F09_acceptance_requirements` 和 `B15_20261013_F05_F09_acceptance_plan`。

原需求 REQ001–009 的完整原文保留；新来源声明 16 项，scope `B15-F05-F09-20261013` 保留五目标：来源、LIST、CREATE、列表页和表单页。首次规划只登记 pending，knownIds/rows 为空、sourceReady=false；正式 source 验证尚待载入 16 项，不能手写证明或借用旧计划。

[创建与初始化](f09-scoped-plan-create-result-v2-20261013.json)：434/434，三次初始 commit 各一次 completed、replayed=false，workspace revision 依次 1137（需求）、1138（计划）、1139（pending 初始化），零重放、零测试/模型调用。新正文、类型、模块、目录和计划生成块独立完整回读。旧需求及两旧计划、四工件完整定义/用例/lastRun、DB 三层、未选文档/树节点全部保持。

[浏览器完整读取](f09-scoped-plan-browser-read-20261013.json)：正常文件编辑器打开同一 docId，8713 字符正文与最终 native stdio source 精确相等，SHA256 `e8ecdf9e807db9f8ca5a6e41747a82ddca9c5ed005c6d634f513a17b04f8f5f8`。这是同一计划的读取，不能替代 Browser Runtime 发起的正式 verification。

## 保留的失败与下一步

- [首次预检](f09-scoped-plan-preflight-20261013.json) 误走普通文档 GET，PAT 返回403；改用正式 contents:batch 后，[v2](f09-scoped-plan-preflight-v2-20261013.json) 76/76、零写入。
- [首次创建预览](f09-scoped-plan-create-prepare-20261013.json) 误解 artifact_diff 的内层应用封装，stage/commit 前停止；[v2 预览](f09-scoped-plan-create-prepare-v2-20261013.json) 104/104、零 stage/commit 后才执行创建。
- [首次正式验证预检](f09-scoped-plan-public-api-prepare-20261013.json) 把文件树摘要当作含单件版本的响应，46 项中版本断言失败、零 stage/commit。原生 contents:batch 的单件 item 才提供 nodeRevision/contentRevision；正在修正本机接续 helper，未修改公共文件树合同或原生计划。
- [v2 正式验证预检](f09-scoped-plan-public-api-prepare-v2-20261013.json) 在51项断言的最后一项停止，零 stage/commit/用例执行。LIST 原生两条读取通道的23个共同顶层字段完整相同，另11个可选字段在普通 HTTP 正文中显式为 null、在 workspace contents:batch 中省略。独立审查确认它是 Java bean 序列化差异；接续 helper 仅对已确认的可选顶层字段处理省略/null等价，未知字段及嵌套图、参数、schema、tests/lastRun 仍完整严格比较，原失败保留。
- [v3 正式验证预检](f09-scoped-plan-public-api-prepare-v3-20261013.json) 的59项基线断言全部通过，随后生产 review 返回 `Native manifest parent identity is unavailable.`，零 stage/commit。新验证器直接读取 raw manifest，却只将显式 parentId:null 识别为根；现行原生合同也允许省略根 parentId。已修复为仅 null 或属性不存在表示根，显式 undefined、空串、布尔值和悬空父节点继续拒绝。根文件及祖先目录省略字段的 review/verify 回归通过；[本轮检查及原始日志](f09-native-root-progress-validation-20261013.json)：定向48/48，MCP全包976项/975通过/1跳过/0失败，构建、类型及根工作区格式检查通过。第一次在子包运行格式检查因未找到 prettier 失败，原输出保留。原v3证据没有完整raw snapshot，不指认具体首个触发节点。
- [v4 正式 API 只读预检](f09-scoped-plan-public-api-prepare-v4-20261013.json)：129/129，60个读取步骤，零stage/commit/用例/模型调用。完整raw snapshot的34个根节点全部省略parentId；正式review成功，来源版本1137、LIST 1134、CREATE 1135及完整正文摘要返回，当前计划基线1139保持。执行与实际计划回读继续独立记录，预检不计保存或业务验收。

[正式浏览器入口观察](f09-formal-browser-entry-observation-20261013.json)：当前5173文档没有注册 WebMCP 工具，新计划普通编辑器可见。这次只读发现没有执行模型、私有运行时注入或正式 Browser verification；Browser-origin 验收继续未验。

根节点修复后的[公共包检查](f09-native-root-public-package-checks-20261013.json)：本地build、14/14包检查、2/2已构建stdio检查通过，122件来源摘要前后一致。19.7MB构建未发布，stdio使用模拟后端；[完整原日志与命令回执](f09-native-root-public-package-check-logs-20261013.zip) 保持字节。[有限现场复核材料](f09-public-progress-replay-materials-20261013.zip) 按固定白名单保存四版helper、冻结报告及需求/计划输入，不包含配置或凭据，说明明确禁止自动重放操作。

## 正式原生静态结果保存

[来源与两 API 结果](f09-scoped-plan-public-api-result-v4-20261013.json)：279/279，123个读取步骤，正式verify生成一个计划stage、初始commit一次completed、replayed=false，revision1140；零receipt恢复、重放、测试、模型或发布调用。stage `locode-stage-mv5vma6a-3a2840f510b9b8` 的完整payload/preparedRequest和人类计划正文经审阅，原生全文与服务器生成stage精确相等。

完整16项来源已由真实source verifier载入，sourceReady=true；来源、LIST和CREATE的saved/structural/criteria通过，published/runtime保持unverified。两API身份要求covered，两个页面身份要求及12项未分配要求仍unresolved。旧需求/两旧计划、四工件全定义及原用例/lastRun、数据库三层和未选文档/目录保持，计划generation1、node/contentRevision1140。这里只保存静态观察，F09/B15不标完成。

[页面与依赖结果](f09-scoped-plan-public-pages-result-v4-20261013.json)：306/306，131个读取步骤，一个stage/一次completed commit，revision1141；源、两API和两页面的完整闭包及equalsFrom实际callGateway绑定均已独立验证，五目标saved/structural/criteria通过。四项原生身份要求covered，12项未分配要求保持unresolved，所有runtime/published仍unverified。旧三文档、四工件及原用例/lastRun、DB三层和未选范围保持；零用例、模型、发布或重放。

[首次 LIST 保存用例预检](f09-scoped-saved-list-prepare-20261013.json) 在工具可用性断言停止，零测试dispatch/commit。接续helper误用内部test名称；实际stdio tools/list公布的是 `test_run_saved_test_cases` 和 `test_read_api_test_context`，progress公共名称仍含mcp前缀。修正仅更新有限助手使用的实际wire名与独占输出，不增加生产alias或放宽schema/身份/版本保护，原失败保留。

[修正 wire 后的 LIST 预检](f09-scoped-saved-list-prepare-v2-20261013.json) 的14项断言通过，但普通 `GET /app/document/TestOnt01/testStats` 被开发 PAT 以 `403 insufficient_scope` 拒绝，在执行用例前停止；测试 dispatch、计划 commit、自动重试均为零。独立源码审查确认统计单例不属于 workspace manifest，不能把 contents:batch 当作替代读取。已补现有统计路由的精确 PAT GET，不开放通用文档读取或新增写权限，原失败保留。

[定向 Java 检查](f09-statistics-route-java-tests-20261013.json)：34/34、零跳过，精确 GET 认证后仍受现有应用所属租户访问校验；写方法、其它文档和畸形路径继续拒绝。[部署](backend-statistics-route-deployment-20261013.json)：core forced install、后台 forced package、前端 frozen install均成功，PID29020，公司application.yaml SHA256前后相同。打包跳过测试不计测试通过，完整[构建日志](backend-statistics-route-build-logs-20261013.zip)与[定向测试日志](f09-statistics-route-java-test-logs-20261013.zip)保留；普通refresh恢复UserD/受保护代理200，首次reload网络缓冲截断不用于证明整个窗口零写。

[LIST新预检](f09-scoped-saved-list-prepare-v3-20261013.json)：150/150，完整统计GET前后200，零用例/计划commit；[一次真实运行](f09-scoped-saved-list-result-v3-20261013.json)：247/247，原两条保存用例2/2，一次真实GET，runId1791849457840；lastRun/统计由原执行器保存，没有重放。宿主返回原进度stage `locode-stage-mv5wwmsq-6e82f3d8affd48`，唯一plan update及完整五目标/16项来源分母经审阅；原stage只读提交预检212/212，单次提交和最终原生回读继续独立记录。

[LIST原进度提交](f09-scoped-saved-list-progress-commit-result-v4-20261013.json)：317/317，原stage初始commit仅一次completed/replayed=false，原生计划revision1143、完整正文精确匹配。LIST runtime证据真实关联runId1791849457840；五目标、完整16项来源、12项未分配要求、human正文、未选工件/旧文档/统计/DB三层与全数据保持。提交助手没有用例、建stage、模型、发布或自动重试入口；原stage及失败helper的[有限复核材料](f09-saved-test-progress-helper-materials-20261013.zip)按白名单保存，禁止自动重放。

[浏览器静态结果全文读取](f09-scoped-plan-browser-static-read-20261013.json)：普通 reload 后 UserD 自动恢复，计划正文24178字符与页面批次原生保存 source 全文一致，SHA256 `64cee54b30f0711f1d6b1d3e486994ed7e98b21ecde2521dff769ebbf5c1fd5f`。这是持久化结果的读取，未发起 Browser verification、模型或用例。

![五目标静态结果](f09-scoped-plan-browser-static-read-20261013.jpg)

CREATE只读预检158/158后，原两个case单次真实执行runId1791850599121，2通过/0失败、一次POST业务校验拒绝，metadata CAS已saved、host已返回原progressStage。后置完整回读到计划file_read时出现45秒inbox超时，[原执行记录](f09-scoped-saved-create-result-v3-20261013.json)保留incomplete/185断言均通过/dispatch1/plan commit0。只补做独立只读完整保护回读并审阅原stage，不重跑测试，不用新stage修补旧执行记录。

[CREATE原结果恢复](f09-scoped-saved-create-recovery-result-v2-20261013.json)387/387，零新测试、暂存或提交；原metadata回执的应用projectRevision117与workspace1144分开核验。[原进度stage提交](f09-scoped-saved-create-progress-commit-result-v6-20261013.json)在253/253只读预检后一次completed/replayed=false，379/379、全文精确回读；计划/workspace1145，应用projectRevision118。原45秒超时和第一次版本误判仍保留，没有重跑CREATE测试。

[旧基线反例](f09-scoped-plan-stale-baseline-result-v2-20261013.json)87/87，两次正式调用都因计划已变更而写前拒绝；完整stage repository前后相同，零新stage、commit、测试或模型调用。五目标及16要求完整分母保持。

普通UI无模型“开发计划进度”工作台加载1145计划并审阅来源、列表页、表单页三个所选目标；正式登记闭包为全部五目标（包括两API依赖）。[独立保护基线](f09-business-progress-browser-capture-before-20261013.json)267/267、零写入，[真实静态暂存预览](f09-business-progress-browser-stage-preview-v2-20261013.json)338/338。正常UI单次提交原stage `locode-stage-mv60q032-b3ebc3993aeb9`，单件计划revision1146、应用projectRevision119、completed/replayed=false；[公有收据及完整网络窗口](f09-business-progress-browser-original-commit-20261013.json)确认一次commit POST、10个响应200，没有用例、模型或发布请求。随后[完整原生保护回读](f09-business-progress-browser-capture-after-perf-v3-20261013.json)667/667，100个只读步骤、单次原operation receipt GET；九工件、旧三文档、两API用例/lastRun/发布、两页面、数据库三层及全数据、统计、未选manifest范围与执行期115源文件全部保持。未知回执停止边界保留，没有重建暂存、重跑用例或重放提交。暂存将LIST/CREATE各一条历史运行证据保持为stale，没有新的runtime pass；五目标仅saved/structural/criteria通过，published全部unverified。16要求及12项未分配、重启、普通账号和审批终态继续未验。本次Browser静态进度回写闭环通过，不等于F09/B15整体完成。
