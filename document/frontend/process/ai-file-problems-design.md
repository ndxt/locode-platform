# AI 按文件路径读取问题列表：方案与实施记录

所属领域：frontend / shenbi。核查日期：2026-10-24，代码基线 `80e3f858a`。

状态：已实现，TestDB 五类报告读取、本体归属修复及 ER 只读验收通过；最终本体后端 74 项、完整 ER 568 项回归通过。按路径读取复用已有报告，不扩展自动修复、发布或全项目扫描。早期失败、环境干扰及最终复跑分别保留于第 7–9 节。

## 1. 目标与当前结论

开发者指定完整项目相对路径后，AI 能取得该文件在编辑器中实际展示的全部问题，包括页面、接口、流程、表结构，以及本体模型“校验与发布”页签中的校验报告。

开发前没有统一的 AI 问题读取工具，也没有相应的 workbench 命令。已有报告和校验函数足以复用，不需要编写第二套规则。

| 文件                        | 现有能力                                                                           | 与读取界面问题的差距                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 页面、接口、流程，含 mobile | `artifact_validate` 已使用同一 `validateDocument`，完整返回 `diagnostics[].issues` | 按路径调用主要读取 VFS 保存稿，附带工件输入/身份检查；不是当前编辑工作副本的直接问题查询  |
| 表结构                      | AI 可读取 Draft / Meta / Physical 等资料和差异；界面已有 `DatabaseProblems` 原报告 | AI 未暴露同一 Console 报告；原报告还依赖资源读取状态和未保存列编辑，不能仅检查 `.db` JSON |
| 本体模型                    | AI 已有 validate / drift 等模型能力                                                | 不能按文件路径直接读取当前编辑正文所对应的“校验与发布”原报告及其新鲜度                    |

不能只读取通用 diagnosticStore 然后把空数组当作“无问题”：未打开、卸载、尚未检查、读取失败或报告过期，都可能没有完整报告。

## 2. 代价与收益

| 范围                                 | 收益                                                           | 代价 / 限制                                                                      | 建议                                   |
| ------------------------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------- |
| 已打开且报告已就绪的五类文件         | 直接覆盖开发者面对问题列表向 AI 求助的主要场景；与界面保持同源 | 需统一路径寻址、报告适配、状态与分页                                             | 首期实现                               |
| 已打开但非活动的文件                 | 无需开发者手动寻找标签；沿用当前编辑状态                       | 报告可能过期，表结构 renderer 卸载还会清除报告；不能假定所有打开标签都有可用报告 | 纳入首期，必要时正常激活目标并等待报告 |
| 未打开的页面 / 接口 / 流程直接检查   | 普通纯规则，单独支持的增量较小                                 | 读取的是保存稿；应明确来源，避免与当前 UI 报告混淆                               | 可作为后续小扩展，不是首期前置条件     |
| 未打开的表结构 / 本体无界面完整检查  | 任意路径都能后台检查                                           | 需抽取资源加载、三层状态或模块/关联检查生命周期，成本明显高于读取已有报告        | 首期不做                               |
| 未打开文件先正常打开，再读取现有报告 | 可复用现有编辑器和校验流程，避免另写后台校验器                 | 会打开/切换标签，需等待加载、处理失败及用户切文件；不是纯后台读取                | 建议首期一并支持，不开发独立后台检查器 |

最终推荐统一五类按路径读取：已有有效报告直接获取；非活动标签必要时正常激活；未打开文件正常打开后沿用同一流程。未打开的增量主要是文件加载、创建标签和等待状态，低于独立后台检查。首期不做“未打开且不显示界面”的检查，不拆改表结构、本体的加载规则，也不建立新报告缓存服务。若产品要求完全不切换标签，可将首期限制为已有可用报告，明确返回需要激活/打开的状态。

## 3. 最小实现

### 3.1 一个按路径的只读入口

建议宿主命令 `workspace.readProblems`，AI 侧只提供一层薄工具转发，例如 `mcp__locode_file__problems`。Max / Mini 共用，不分别维护工具或规则。

输入以 `{ path }` 为主。用当前项目 VFS 的真实文件元数据解析类型与文件身份，不只按后缀猜测；保留 workspace node ID 与后台 ID 的区别。

最小返回信息：

- 请求文件的路径、ID、真实类型和当前版本。
- 当前编辑内容还是保存稿，以及对应报告的版本与检查状态。
- 全部级别的问题、消息、字段 / 对象路径及必要的资源、来源归属。
- 总数和稳定分页信息；长列表不能静默裁剪。
- 无报告、加载中、检查失败、过期、文件未打开分别明确返回，不能都返回空数组。

不为此新增规则注册中心、自动修复规则库、持久问题数据库或一套 AI 专用检查器。

### 3.2 复用的唯一报告来源

| 文件               | 读取来源                                                             | 必须保留的语义                                                                               |
| ------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 页面 / 接口 / 流程 | 当前文件的统一诊断报告；必要的检查仍由 `validateDocument` 执行       | 当前编辑版本、完整 code / level / message / target，不改级别或隐藏条目                       |
| 表结构             | 同一个 `DatabaseProblems.getReport(workspaceFileId)` 原报告          | 表 / 资源归属、结构与字段问题、未保存列编辑、原始 `readStatus`；缺少状态的默认空报告不算通过 |
| 本体               | 同一个 `store.validation(workspaceFileId).getSnapshot()` 及原 report | 结构 / 关联检查状态、来源、新鲜度和诊断归属；不从 Console 的扁平投影拼出模型报告             |

本体只读取校验报告及其状态，不读取或伪造整个页签的即时发布回执、确认勾选或设计批准。已有报告读取不调用 `check()` 强制重置关联检查；确需检查时，显式复用现有 `check()` / `checkArtifacts()`。

已打开但非活动的文件，优先读取仍有效的报告；没有有效报告时复用现有 `tab.activate`。未打开文件复用 `tab.open`，创建独立普通标签，避免替换其它预览标签。应明确此工具可能切换或打开目标文件；等待目标文件对应的报告完成，不能把命令返回或旧的 `ready` 当作校验结束。用户关闭文件、切项目或修改正文时取消/标记过期，不保存文件或强制覆盖编辑状态。

### 3.3 状态与版本

宿主通用 store 的 `ready` 不能覆盖领域原生的 loading / error / stale / failed。特别是 DB 的默认空报告和本体保留的旧报告，都要按各自原状态返回。

分页必须绑定同一报告版本；内容或报告改变时要求重新读取，避免混合不同版本的问题。一个文件的关联问题要保留实际归属，不能把其它文件的问题冒充请求文件的问题。

本轮只增加读取能力。报告版本不是 VFS 写入 CAS 或 editor session revision 的替代品；后续 AI 修复闭环应继续校核其实际修改对象和版本，此处不扩展写入流程。

## 4. 开发顺序与验收

1. 宿主实现按路径解析与“是否打开、是否有有效报告”的读取入口。
2. 页面 / 接口 / 流程接当前统一报告；表结构和本体分别接现有报告 owner，保留原状态与必要上下文。
3. AI 增加一项可发现的只读工具和简短使用说明；不要求打开问题页签本身才可读取已经存在的报告。
4. 追加稳定分页、文件切换 / 关闭 / 修改的失效保护；不保存文件、不改变正文或历史。
5. 在 TestDB 专用验收文件中核对 AI 工具结果与界面逐项一致，同时验收已有报告、非活动标签和未打开文件按需打开三条路径。

必要验收：五类文件、活动与非活动标签、未保存内容、多条 error / warning / info、长列表、加载中 / 失败 / 过期、未打开文件以及读取期间切文件。未打开文件必须通过正常打开后读取，或在宿主不支持/打开失败时准确说明原因，不得误报零问题。

## 5. 核查代码入口

- [宿主诊断调度与生命周期](../../../locode-www/packages/editor-ui/src/ui/AppShell.tsx)、[报告缓存](../../../locode-www/packages/editor-ui/src/store/diagnosticStore.ts)。
- [统一规则](../../../locode-www/packages/schema/validation/index.ts)、[AI 工件诊断](../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.ts)。
- [AI 路径与 VFS 读取](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeWorkspaceAdapter.ts)、[AI 工具注册](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts)、[问题薄工具](../../../locode-www/vendor/claude-lib/packages/locode-bridge/src/locodeFileProblemsTools.ts)。
- [表结构原报告](../../../locode-www/packages/editor-plugins/database-er/src/database-problems.ts)、[原报告加载与列编辑上下文](../../../locode-www/packages/editor-plugins/database-er/src/components/ErCanvas.tsx)。
- [本体校验控制器与状态](../../../locode-www/packages/editor-plugins/ontology/src/validation-report.ts)、[校验与发布页签](../../../locode-www/packages/editor-plugins/ontology/src/ModelReview.tsx)。

## 6. 实施约定

唯一公开协议为插件 API 的 `FileProblemsReport` / `FileProblemsPage`。宿主命令接收真实
workspace fileId，AI 薄工具负责路径解析；Max / Mini 共用同一工厂和宿主回调。

- 原报告同步投影通过现有 diagnostic provider 的可选 `readReport` 完成；不建立另一套
  规则、报告持久库或兼容入口。
- 宿主现有检查调度记录当前正文指纹；读取只等待/消费该报告，不再次调用校验器。
- 默认每页 20 条、最大 100 条，返回体受工具容量限制；续页绑定同一报告版本。原生报告
  ready 且取到最后一页才 `complete: true`。单条无法容纳时明确 incomplete 和原因。
- 本体的 `bodyStatus` 与 `artifactStatus` 独立保留；关联检查 unchecked 时整体 incomplete，
  不为读取而强制 `checkArtifacts()`。不返回原始 canonical inputHash 的完整文档内容。
- 报告包含全部已有问题，不受本体界面“当前文件/模块”过滤或控制台筛选影响；跨文件来源、
  related 和原报告额外原因保留。

## 7. 实施与验收（2026-10-24）

已落地插件 API 公开协议、宿主 `workspace.readProblems`、两类原生报告投影和 AI
`mcp__locode_file__problems`。Max / Mini 共用一份工具注册与提示，不依赖 artifactService
配置。没有增加校验规则、发布门禁、兼容别名、离线扫描器或自动修复框架。

宿主读取复用现有 provider 调度，报告缓存只补当前正文指纹。原生 DB 待编辑字段的
`unsaved` 状态随问题返回；原报告另保留当前成员的 unsavedTableCount，合法且零问题的
待编辑列仍准确标为 working。本体保留全部模块诊断、额外原因和关联归属。报告身份仅用于
读取分页，不用于任何写入授权。

实测中修正了非活动 DB 卸载后旧空报告被直接返回的边界：非活动缓存只有 ready 才直接
使用，其余状态正常激活并等当前 UI 报告更新。另补齐跨文件路径续页一致性、补路径期间
关闭文件、用户导航取消旧队列及 React StrictMode 的读取生命周期保护。

### 7.1 TestDB 真实助手验收

在 `http://localhost:5173/?id=TestDB` 通过内嵌助手 ToolSearch 发现工具，再按真实路径调用。
五类结果均与各自界面报告核对，不用读取保存稿重新运行规则代替宿主报告。

| 文件                                          | 结果                                                                                                     |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `/控制台验收-页面-20261024.page.json`         | ready，3 条：恒不显示、Model.fileId 必填、缺失方法引用；target 与界面一致                                |
| `/控制台验收-接口-20261024.api.json`          | ready，3 条：SQL 两项必填和不可达节点；先正常关闭标签，再按路径读取，实际返回 opened/activated=true      |
| `/控制台验收-流程-20261024.flow.json`         | ready，5 条：3 项必填和2个不可达节点；保留 error/warning 与精确路径                                      |
| `/TD_20261003_MYSQL_UI.db.json.db.json`       | 非活动文件正常激活，报告更新时返回 stale，重读后 ready、0 条，与原控制台一致；双后缀是该项目已有真实路径 |
| `/AI问题读取验收-本体-20261024.ontology.json` | 专用未保存副本 `objects:[{}]` 得到原生2条 ONT-SCH-101；source=working，limit=1 的两页版本一致，无丢失    |

本体先返回 bodyStatus=complete、artifactStatus=unchecked、整体 incomplete，保留2条问题，
没有把尚未核对当作无问题。手动使用原生“核对工件关联”按钮后，旧 reportVersion 明确
返回 stale；新报告 body/artifact 均 complete，整体 ready、complete=true，仍包含同样2条
错误。ready/complete 表示报告完整，不表示问题已解决。

创建本体测试资源时，默认正文模块声明与原生归属出现 `nativeScopeMismatch`，原 UI 明确
报失败。此项单独登记为 ONT-06，后续[修复与真实验收](#91-本体创建归属回执)已完成。
当时只在该专用未保存副本移除 moduleId 声明，沿原生归属加载，制造上述两条
缺项测试；没有修改校验规则或替其它业务文件修正作用域。

验收用 Max 实际完成；工具注册与发现另以自动化覆盖 Max/Mini 共用入口。一轮 GLM
模型偏离只读请求调用无关的供应商内置图像工具，已停止；后续采用已配置 Qwen 模型完成
稳定验收，结束后恢复原 GLM 设置。不把模型偏离当作工具通过证据。

本轮没有保存/发布既有页面、接口、流程或表结构，没有运行 API、审批或 DDL。专用本体
测试文件已创建，未保存工作副本按本次实际验收状态记录，不作为已持久保存的工件。截图及原始 UI 记录在本机 TEMP 的
`locode-ai-file-problems-20261024`，含 `ontology-current-report.png`、
`page-api-flow-db-reports.png`、`testdb-five-domain-acceptance.txt`。
最终热更新后专用本体工作副本及2条诊断仍保留，再用原生按钮核对关联，界面确认正文与
关联检查完成。补充证据为 `final-testdb-report-view.png` / `.txt`，助手模型设置已恢复。

### 7.2 自动化结果与范围

| 检查                                       | 结果                                                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| 宿主 reader / hook / AppShell 命令 / store | 4 文件、29 项通过                                                                                   |
| DB 原生报告、问题面板与插件                | 3 文件、18 项通过                                                                                   |
| 本体控制器 / 插件 / 校验与发布页           | 3 文件、47 项通过                                                                                   |
| Bridge 全包                                | 30 项通过；新增工具5项另复跑通过，为30项子集                                                        |
| 插件边界                                   | 静态边界及5项测试通过                                                                               |
| 类型与格式                                 | API、editor-ui、DB、本体及Bridge源码/新增测试类型检查、相关ESLint/Prettier通过；Bridge dist构建通过 |

主应用 Shell 与 Preview 的最终 TypeScript noEmit 检查均通过。

另扩大宿主至8份相关文件共68项：66通过，原控制台策略中的2项首轮超时；空闲时以原
5秒时限单跑该策略文件7项全部通过，原失败两项耗时794/493毫秒。未改产品、用例或
断言；相关日志为 TEMP 的 `locode-file-problems-ui-regression.*` 和
`locode-file-problems-policy-current.log`，不把复跑重复计入下面124项。

上述跨包定向测试合计124项，不把复跑或全包中的同一用例重复相加。覆盖全级别分页、
长列表预算、当前正文版本失效、正常打开/激活、加载/失败/未检查/过期、取消、关闭及
报告同源；测试明确断言读取不调用第二轮规则，不修改、保存或发布。

扩大回归首次：ER 全包567项中541通过、26失败；本体全包154项中153通过、1失败。
ER失败集中于4个未改动的Canvas/表数据UI测试文件，其中22项为默认5秒超时，其余为
1秒UI等待失败；本体为未改动的语言切换UI用例5秒超时。原生报告定向用例均通过。
未放宽超时、删除断言或把这两次全包运行算通过；独占复跑及跟进见
[后续修复与完整回归](#92-er-测试等待与查询稳定性)。

ER 四份失败文件独占复跑：164项中137通过、27失败；22项仍为5秒超时，5项为初绘等待
未满足。与首轮失败集合有变化，不能仅归因并发负载。未改动这些组件、用例、断言或时限。
Ontology locale 单文件独占复跑9项通过，原失败项本次1.159秒；没有改代码或时限。

## 8. ER 与本体遗留问题的成本收益评估（2026-10-24）

本轮为只读代码分析和2条代表测试复核，未修改产品代码、测试断言、超时或 TestDB 数据。
以下为工程估算，包含必要回归与本地验收，不是仅按改动行数估计。

### 8.1 判断

| 范围                     | 估计代价                                                             | 收益及风险                                                                         | 执行判断                   |
| ------------------------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------- |
| 本体创建回执的模块归属   | 2–4小时，按半天安排；一个后台方法及窄回归，另含重建重启和TestDB验收  | 直接消除正常创建后的虚假范围错误，恢复检查、AI问题读取和后续评审；改动集中，风险低 | 值得执行，优先             |
| ER测试的等待与查询稳定性 | 首轮2–4小时；若定位到简洁修正点，四文件收敛及验证合计约0.5–1个工作日 | 恢复回归信号可信度，减少反复排查和漏判真实缺陷；主要改测试，用户功能收益间接       | 值得限额执行，排在本体之后 |
| ER产品渲染或组件架构重构 | 约1–3天，另需扩大浏览器验收                                          | 目前无真实浏览器卡顿、数据操作失败或统一校验回归的证据，收益不能确认，影响面较大   | 暂不执行                   |

### 8.2 本体：明确的回执投影缺陷

创建界面已经把所选模块写入正文 `scope.moduleId`。新节点尚无 `remoteModuleId`，所以
workspace 的初次 draft 输入可能没有顶层 moduleId。

`ApplicationDocumentManagerImpl.saveWorkspaceDocument()` 在新建路径构造独立实体；
`OntologyDocumentWriteGuard.beforeWrite()` 将正文模块补到该实体，再返回保存后的实体。
而 `WorkspaceSyncManagerImpl.applyDraftOperation()` 忽略此返回值，仍取旧输入的 moduleId，
将 null 投影为空串，进入 commit artifacts 和 manifest。客户端会接收这个空串为原生
归属，触发正文模块与原生归属不一致。

从此代码链路看，缺陷集中在保存结果投影，不能据此认定模型正文或数据库数据需要批量
迁移。最小修复应取保存返回实体的 moduleId；保留现有作用域检查，不添加前端兜底、
兼容分支或重复规则。

必要验收：input无顶层模块且guard返回独立规范化实体时，数据库MODULE_ID、commit
artifacts.moduleId、manifest.remoteModuleId及snapshot/changes一致；普通无模块文档保持
无模块，已有模型不能清除或更换所属模块，幂等回执一致。部分Mockito fixture需要兑现
保存方法的真实返回合同，不能为测试空返回而添加生产兼容逻辑。

代码入口：[workspace回执](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/WorkspaceSyncManagerImpl.java)、
[文档保存](../../../locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationDocumentManagerImpl.java)、
[本体写入规范化](../../../locode-platform-core/src/main/java/net/locode/platform/ontology/service/OntologyDocumentWriteGuard.java)。
既有snapshot/changes会从数据库重新投影归属，可优先复用现有远端刷新核验旧缓存；
不把删除正文moduleId作为业务修复方案。若实际数据库归属也错误，再单独评估存量处理。

### 8.3 ER：先解决测试可信度，避免扩大产品改动

27项失败中22项为整条用例5秒超时，5项在初绘未就绪时触发默认1秒查询等待；后者尚未
进入原本要验证的Diff或切换分支。同步记录预览也曾耗时6478毫秒，不能解释为接口或
校验请求失败。

本轮只选两个代表，代码、fixture及默认时限均不变：旧Diff切换重开1004毫秒通过，记录
预览972毫秒通过。两文件2项通过，71项未选中；总57.23秒，冷导入51.77秒，实际用例
1.98秒。导入时间不计入单个用例5秒时限，不能直接用冷导入耗时解释超时，更不能用
2项通过代替其余失败的复核。日志为本机TEMP的 `locode-er-assess-two-cases.log`。

初绘已有 `waitForErCanvasPaint()` 及资源/比较加载状态；应让测试等待明确就绪，再检查
可访问节点，避免用通用findByRole的1秒轮询代替加载协议。表数据测试含较多全局role/
wait查询，值得先分别计时render、交互与查询，再缩小查询范围；尚未做CPU热点分析，
不认定这些查询就是唯一根因。

首轮只允许局部等待/查询调整，保留业务断言及默认5秒时限，不删除失败用例、不统一
调大超时、不为测试引入新的产品状态机。若2–4小时不能找到明确且简洁的修正点，停止
扩大改动，保留失败记录并补性能证据后再决策；如能复现真实浏览器的功能失败，另行
按产品缺陷评估，不能把它归为测试噪声。

代码入口：[初绘等待](../../../locode-www/packages/editor-plugins/database-er/src/components/er-canvas-startup.ts)、
[startup测试](../../../locode-www/packages/editor-plugins/database-er/src/components/ErCanvas.startup.test.tsx)、
[表数据测试](../../../locode-www/packages/editor-plugins/database-er/src/components/TableDataPanel.test.tsx)。

## 9. 本轮修复与验收（2026-10-24）

### 9.1 本体创建归属回执

已修复 `WorkspaceSyncManagerImpl.applyDraftOperation()`：文档保存后直接使用
`saveWorkspaceDocument()` 返回实体的 `moduleId` 生成回执，取代读取保存前输入。
新建本体即使没有顶层 moduleId，也能保留 Guard 从正文 `scope.moduleId` 规范化到
独立持久化实体的归属，供 commit artifacts 和 workspace manifest 使用。原作用域
约束保持不变，未增加前端兜底、兼容分支、正文改写或校验规则。

回归先红后绿：新增的独立保存实体单元测试及真实 H2 创建测试在修复前均因即时回执
模块为空失败；H2 已确认数据库模块正确。修复后在标准 JDK 17 下显式使用
`-DskipTests=false`，以下 7 类共 **74 项通过，0 失败、0 错误、0 跳过**：

- `WorkspaceSyncManagerImplTest`、`OntologyBackupRestoreH2Test`、`WorkspaceDocumentModuleH2Test`；
- `ApplicationDocumentManagerImplTest`、`OntologyDocumentWriteGuardTest`；
- `OntologyWorkspaceGenerationH2Test`、`WorkspaceFirstDesignDocumentH2Test`。

新增及扩展断言覆盖数据库 MODULE_ID、即时 commit artifacts.moduleId、原始 manifest
remoteModuleId、snapshot/changes 归属一致；同时确认普通无模块文档仍无模块、已有
模块不会被清除或更换、原输入不被改写、幂等回执一致。74 项仅统计本次选定类，未累计
target 中历史报告。

Core 安装与后台重新打包已完成；这两项使用 `-DskipTests`，只作为构建结果，不计入
上述测试证据。

TestDB 真实验收完成：在新建业务模块“本体归属验收-20261024”（`mvmgmmw9`）中正常
创建 `本体创建归属验收-20261024.ontology.json`（remote/fileId：
`f1a2d154d8244109addc930a6532eced`）。创建自动同步后立即执行技术检查，完成且为
0 条问题；原生检查快照 `scope.moduleId=mvmgmmw9`。

随后只在属性输入说明，Ctrl+S 正常保存，通过标签右键关闭，再从文件树重新打开。
重开后的技术检查和“核对工件关联”均完成且为 0 条问题，正文 moduleId 保持一致。
全程未手动远端刷新、修改 JSON、评审发布或批量修改存量数据；前轮 AI 问题读取验收的
专用未保存副本保持原样。ONT-06 已完成，从开放 backlog 移除。

本机截图与文本证据位于 `%TEMP%/locode-scope-er-acceptance-20261024/`，文件为
`ontology-created-scope.{png,txt}` 和 `ontology-reopened-scope.{png,txt}`。

### 9.2 ER 测试等待与查询稳定性

仅调整四份测试及一个共享查询 helper：初绘等待复用现有 `waitForErCanvasPaint()`、
比较结果及加载状态；设计面板内的查询限定到宿主控制台；明确标记的按钮直接按标签
查询，并继续断言角色、可访问名称、可见性及未被可访问树隐藏。Modal 中“保存后离开”
等待过渡完成、按钮真正可见后再点击。共享草稿创建后的消失断言仍检查整个页面，
迟到 Diff、对象身份、禁用态、输入内容与调用次数等业务断言均保留。

未修改 ER 产品渲染、校验规则、测试配置、默认 5 秒用例时限或 1 秒查询等待；没有
删除或跳过用例。临时计时代码已删除，不引入新的产品状态或性能重构。

首轮四文件仍为 128/164 通过、36 失败。现场同时发现 VS Code Java 索引进程持续
大量占用 CPU，浏览器也明显变慢；临时降低优先级并限制其可用逻辑核后，同源复跑
163/164 通过，仅余 Modal 过渡期间的可见性失败。修正该等待后，用户关闭 VS Code，
进一步确认其索引进程已无父进程并结束残留；没有保留 IDE 配置或进程限制。
这些失败记录保留，不能据此把所有历史失败归为同一个原因。

最终以 `--maxWorkers=1` 串行运行，未同时运行 Maven 或其他测试：

| 检查 | 最终结果 |
| --- | --- |
| 四份受影响 UI 测试 | **4 文件、164 项通过**，72.36 秒 |
| 完整 database-er 包 | **53 文件、568 项通过**，192.34 秒，无失败或跳过 |
| 静态检查 | ER 源码 TypeScript noEmit、新 helper ESLint、四份测试及 helper 格式检查通过 |

四文件是整包的子集，不重复累计。完整包包含问题报告与读取相关回归。测试文件沿用
仓库现有 ESLint 排除配置，不把 ignored 警告算作测试文件 lint 通过。复跑命令为在
`locode-www/packages/editor-plugins/database-er` 执行
`pnpm exec vitest run --maxWorkers=1`；四文件复跑额外列出 startup、search-guard、
TableDataPanel、TableManager 对应测试路径。

本机 TEMP 日志为 `locode-er-stability-four.log`（受环境干扰）、
`locode-er-stability-four-stable-cpu.log`（仅余 Modal 失败）、
`locode-er-stability-four-final.log`、`locode-er-stability-full-final.log`。
FE-05 已完成，从开放 backlog 移除。

### 9.3 TestDB ER 只读验收

正常打开“请假数据模型”，结构读取完成后显示两张既有表及关系。搜索 `CATEGORY`
得到 1/2 个结果，选中 `DV_OA_LEAVE_CATEGORY` 后进入真实控制台设计面板，聚焦选中
节点正常；表数据读取到两条既有类别记录，打开“查看记录”显示字段详情。随后关闭
详情、清空搜索并核对原生问题页签为 0 条，文件保持已同步状态。

本轮未修改表结构、业务记录、分组或正文，未执行数据保存、DDL、发布或审批。
截图及文本证据为 `%TEMP%/locode-scope-er-acceptance-20261024/er-search-data-preview.{png,txt}`。
