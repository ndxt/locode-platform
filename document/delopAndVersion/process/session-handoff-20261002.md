# 项目版本与发布：会话交接（2026-10-02）

## 2026-10-09 Git Token 加密合同调整（最新）

本次用户仅授权将 Git Token 改为框架 `SecurityOptUtils.encodeSecurityString(token, "aescbc")` / `decodeSecurityString(ciphertext)`，版本标识 `CENTIT_AES_CBC_V1`。不配置 Git 专用 key，不保留 AES-GCM 分支、不迁移旧密文；旧非空凭据的 KEEP 与远端访问均拒绝，hasCredential=true 不代表可用；用户须 REPLACE 重新配置或同时禁用 Git 并 CLEAR。项目权限与归属检查保持；AES-CBC 不称为认证标签或项目身份绑定。

实现已完成。显式 Java 17 六类定向测试 46/46 通过，零失败、错误或跳过，非全仓测试；私有测试证明位于 `C:/Users/codef/.locode/version-work/2026-10-09-git-credential-aescbc/`。core install、API package 和 `pnpm install --frozen-lockfile` 均成功；skipTests 构建不计测试证据。

本机 local-mysql 新包已完整 Spring Started；既有测试账号正常登录，GET currentUser、Git 公开配置和 app detail 的直连与 5173 代理均通过脱敏只读核验，包内 core 与安装产物、target hash 一致。Git storage 前后摘要相等，六份 `AES_GCM_V1` 原数据未改。私有部署证明位于 `C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/git-framework-crypto-20261009/`。

没有 Git 配置写入、项目版本功能的远端 Git 请求或业务写入；旧 Token 等用户 REPLACE 重配，尚未进行新 Token 的真实连接验收或浏览器 UI 验收，不恢复 S15。新会话接续先核实际 HEAD 与远端 master，不重放已完成请求。当前规范见[配置操作合同](../Description/s02-configuration-migration-runbook.md)及[持久化合同](../Description/s01-persistence-and-operation-contract.md)；下方旧记录及私有旧 key 证据保持原样，两份 task-histories 不读取、不修改或提交。

## 2026-10-03 一期必须范围收尾（最新）

用户已主动授权续接，本次限定的一期必须代表路径现已完成并严格验核：Restore 明确 null/LOB；草稿 V1 与正式 V2；独立 ZIP CREATE/REUSE/逐项 typed UPDATE；dirty 拒绝、clean 工作区刷新；原 receipt 读取与 Done；A/B 四次只读 API 允许/拒绝。Java 17 定向 56、前端定向 61 按独立窗口通过，打包跳过测试不计测试证据。**S15 保持 PARTIAL，不称一期交付；二期组合与矩阵不自动续做。**

详见[一期必须范围收尾报告](phase1-closeout-20261003.md)。新源 Ui562a9f 为 rev7/gen1/ws4/config1，新 ZIP 目标 Ui09fe0c 为 rev5/gen2/ws4/config0。新 Restore A5QbItdxRhm2-t0xwJw3nw 与 ZIP 首次 X_wqP_nDTqyHM3xMj2oRiA、全复用 54Z88wO2Q56LcC9NWpKCHg、单页面更新 Rkebxk2XSiy2EtF6rLEMgQ 各有独立真实 baseline/原回执/严格全85证据，不重放旧操作。

代码修复 c51bd422e0706b14d5247433de9d7e7db38210bd 已推送且当时新读远端一致；其后外部 admin 提交 3689ea4f761532a3d2e2a4cf9ed219405a5af0cc 不属本轮验收；本报告与入口文档另行提交，最终 HEAD/远端复核见私有 phase1-final-repository-proof-20261003.json。浏览器 UserD 登录和现有 Java/Vite/MySQL 服务保留。原 ib8 strict FAIL、Ui936f80 UNKNOWN、公司旧 stage、用户下载 PASS 与 IAB 独立取消仍按原结论保留；两份 task-histories 与外部改动不纳入本轮提交。

下方全部原文是历史检查点，按原字节保留。本次限定必须项没有待自动续做的工作；后续追加或新会话须由用户主动授权，不自动创建会话。历史首提示词中的“先修复 null”不再作为当前待办。

用户最终选择“文档保留本地，暂不推送”。本轮代码修复c51已推送，文档仅本地提交；外部admin提交3689不由本轮推送，不自动续推。最新本地HEAD/新读远端和服务状态见私有`phase1-final-repository-user-deferral-proof-20261003.json`。

## 当前暂停交接（2026-10-03）

用户已要求暂停研发；本次仅收束证据、五份文档及提交推送。浏览器和现有Java/Vite服务保留，没有pull/sync/切分支或重启。本段覆盖下方旧“研发持续”时态；此前R7及5084记录按原字节保留。

权威S0～S15状态、一期必须/二期建议及严格证据见[精简检查点报告](s0-s15-checkpoint-20261003.md)；完整可复制内容见[新会话首提示词](next-session-start-20261003.md)。仅用户在新会话继续授权才解除暂停，不自动创建新会话；下一会话先读短报告和最新顶段，按需查旧历史。

最新夹具Uif90ce2为rev8/gen1/ws5/config1/dev9f773…；整项目Restore原ib8一次回执成功，但Page/API草稿publish_time源null未应用，严格目标验核FAIL，S08/S15仍PARTIAL。首工作为后续最窄语义修复及独立新意图验核，不能重放success或改变单文件导入元数据合同。

暂停文档提交前代码HEAD为3da8（外部tab样式）；本功能a30及此前017d/高度1d均已推送，本次最终文档提交另核实际Git。两份task-histories及全部其他工作区内容保持，绝不回滚/暂存/提交histories；本轮没有新增代码修复、测试或业务写。

## 最新交接：R7 首次正式版本发布及界面刷新余项（2026-10-03）

本段优先于下方旧记录。前一三文档提交 `5084ca6e6ff6122fe7a70022c9e2bd627a76725d` 已推送，新读远端master与当时本地HEAD一致，私有 repository-docs-push-5084ca6e.succeeded.json SHA `697b901dbd0535195e963e0b6c742ee11fbd8783a906c6a75c91fb69703fef9f`。该提交的原标题及全部旧suffix按字节保留；后续代码/文档提交的同步状态另核实际Git。两份task-histories保持原样且排除提交。

下载验收继续分列：用户系统浏览器的单页/单JSON及导出ZIP为用户报告PASS，本机尚未独立核路径/字节；工具IAB原6064字节canceled/0Bytes、无complete/path及原因未知保持独立NOT_VERIFIED，不能认定安全拦截。普通设置已确认完成；新TNMo预检已关闭，Download.click从未派发，不再继续下载代码调查或重试旧下载。

### 实际发布及独立完整验核

独立R7 release实际UI预检9对象/7payload/8依赖，只包含正式Page/API；Flow仍version0及其fileNode明确排除，不等于Flow发布。新意图明确确认一次，operation `VlQHqOiOQkG8-oOKmwG8rw` 为SUCCEEDED/COMPLETED，remoteVerified=true、dbApplied=false；version `fEOXX9hnSFevkGrg6Gxzaw`，固定发布commit `c547437b604390ff41a3aa2994d93a8ad0151357`。tag `s15-new-ui-f90ce2b9d638-S15-UI-FIRST-20261003-R7-b1cfc24f` 的object为 `884f2856b3f16d14f51c60ac3a181adab9541fce`。不得重放此次成功发布。

只读发布预检proof `e83b57c38209a2654c37a7eccb14da753a9cb4de7bdec49a94d35f7b5cb8ff58` 核R7/gen0/config1、releaseHEAD=null、canExecute=true，9对象/7文件/8依赖的原生字节与指纹精确匹配；该预检与上述一次实际确认及后审分开，不将预检PASS冒充发布成功。原rev5准备计划未派发即过期，原记录保持。

完整后审 `s15-ui-first-release-20261003-rev7-review-state/release-independent-proof.json` proofDigest `9beb5dd07220e363dd8a1b055b9bee6e6f2ab3108cef929896a926cfa6d8a6f6` 为PASS：完整85仅该operation/version各新增1行，旧typed rows/schema全等；operation24列及version22物理列（5原既有非active列null）逐项核齐。7payload+manifest的固定c547 Git8blobs与release.zip逐字节相等，formal BODY/PublicationDigest/8依赖及tag headers/footer SHA1核齐，原9refs保持，只增加release/tag/peeled3refs。Uif90ce2的author/counter仍revision7/gen0/ws4/config1，开发head仍319；该版本发布不等于业务部署或引擎执行，后端JAR未改。

### 界面缺陷和剩余验收

原真实界面缺陷保留：发布成功并Done后列表出现NoData，手动Refresh GET/releases才读到新“已发布”行；没有重放release。Done及手刷窗口9a51→0ce6完整85零变化。自动刷新窄修 `a30e527b7e03488425865940fb310ca28b77e05e` 已root复核、提交推送，并新读master与当时本地HEAD一致，仅View及workbench测试两文件。success/recover/Done/失败/跨app迟到保护由本次定向12/12（原7+新增5）及两处typecheck验证，目标格式/限定diff通过；旧100/100窗口独立保留，不声称旧93又重跑，也不合成当前全仓105。实际stdout未存原raw日志，私有execution-report SHA `d08f0977878fbdd5666817fdf5afee33c8a3a6b689ae040045b2ffedf0b8ea69` 记录实际命令/exits/source SHA，不补造日志。HMR后只读切回发布页实际GET已显示原已发布行；未重复发布验自动刷新。0ce6→cc73完整85零差异 proof `2ba83475b44f7cca89fe373b6f35de29710968371c4677b3534b8c1e30ac3762`。该自动刷新行为的回归验证与HMR只读观察分别记述；后端JAR/core/Java17部署指纹保持，无新重包。

S15仍部分完成。已验的319全量采集、单文件恢复、旧6/5与新6/6部分导出及本次正式Page/API版本发布分别保留；typed更新/导入写、整项目Restore clean replacement/recovery、当前draftModel与A/B运行角色UI仍未新验。旧UNKNOWN、FlowV2/V3失败、原公司stage未知回执保持，不初始化、不重建、不重跑OA、不重放旧成功/unknown。Source77/B8/C6及源产品head028与仓库代码HEAD继续区分，后续新工作先核实际baseline。

## 最新交接：单文件版本管理、正式浏览画布与 S15 新夹具（2026-10-03）

用户手工验收补充：用户明确报告“我在系统的浏览器中测试是可以下载的，测试了单页下载和这个导出包下载，都可以，没有问题”。因此系统浏览器的单页/单JSON下载与导出ZIP记为用户报告PASS；尚未在本机独立核路径/字节，不能作为工具IAB那次6064字节下载的落盘证据。普通下载设置已由用户确认配置完成；工具IAB原canceled/0Bytes、无complete/path记录仍NOT_VERIFIED，二者分别记录，不能将全部下载笼统标成未验证。

当前最新基线与新预检：Uif90ce2 为revision7/gen0/ws4/config1/head319，Flow仍version0。原30d→新371df99d只发生外部6表变化：该app revision/audit共3列、Page/API草稿各publish_time，共3旧行变化；UserD正常新登录1行、Page/API同native ID正式对象各1行，共3新增行。其他旧native/module/context/workspace/runtime/业务及Source/B/C/Ui936f80闭包、schema严格保持，没有新增operation/ApplicationVersion。不能推测下载导致发布，也不将外部正式新增记为root成功写。

root独立新CURRENT flow-only预检plan `TNMoLyMiQ4GqPEKRlkuZcQ` 为6对象/6payload，contentDigest `772d630480024683af7bc674522231aab099827110fa56c1bfd2d812d50de265`；较旧DRAFT 6对象/5payload多API PUBLISHED BODY，两结果分别保留，当前native/旧字节重算digest及fingerprint精确吻合。预检已正常关闭，Download.click从未派发。371df99d→a723464a完整85 strictzero，独立 `s15-ui-after-settings-20261003-review-state/independent-proof.json` proofDigest `60ec0dbdbd9403d9c01caefac6e9d771053fb56a98b77c832c57380be4a48bd1`；该审查只读私有证据。原319成功operation的revision5保持原时点；原rev5离线release计划未派发即过期，root当前仅准备独立rev7 release意图，尚无新release成功。

### 最新实际接续：全量快照、单文件恢复与部分导出

新夹具全量Git采集已实际UI预检11对象/8文件并明确确认一次，operation `w_kNByXTRWWcj6y7cMXOTg` 为 SUCCEEDED/COMPLETED/REMOTE_VERIFIED，commit `319ef87bfb764946295d2317f46151c55100e0eb`，contentDigest `da9b1b290127aca4222c56b5d33f18b32be283d6a2829929ed8a48134cb71d00`。完整85对象仅该operation新增1行，所有旧typed rows相同；原生Page/API V2、Flow V4、两module、workspace及4节点精确核齐。冷repo固定319的9 blobs与不可变ZIP逐字节相等，原8refs完整保持、唯一新增开发分支为319；独立proof `cef532f5b211149da22a848ea9b4314fede691379b0456912a54a33f4d413518`。319快照完成时Uif90ce2为rev5/gen0/ws4/config1/head319；下方head=null及read/write未验仅为配置完成时历史，不再是当前状态。没有把代码仓库push当作产品Git证明，也不重放成功snapshot。

随后单流程历史新意图：V5未保存定义导入确认一次→319历史恢复确认一次→undo回V5→跨API标签返回Flow并redo回V4→两次undo回原clean V4，全链没有normalSave。当前JSON实读V4三nodes/两edges，12项identity/module/audit字段保持、variables/stages/roles/organizes四类context为空；完整85 df35→cd83严格零差异，proof `46fc23811b3be990aeb59549a1558ede0a6c828f8f26b6d8d30341f187bba4a8`。新Flow历史max画布543.9px，底832/panel844并填满可用空间。该恢复替换工作副本，不是整项目Restore或clean replacement/recovery验收。

flow-only CURRENT DRAFT PARTIAL的checkbox已实际选择，预检plan `A8pXajrOTVWRDXn4G1DoDQ` 为6对象/5payload，闭包包含flow、同app API、explicit module、2fileNodes及父dir；Page/common module/application/workspace对象不在选择闭包。application描述context文件按合同仍在5files，不能把对象未选误写成字节不存在。contentDigest `7b90a12b0db61236fbed5cd17d23dd8ac444ebd36a4fa926bb0f93c1d3310954`。一次ZIP下载实际Page.downloadProgress canceled、0/6064bytes，没有complete/path；独立新失败记录保留，旧B0/单JSONWillBegin原状态保持。导出后完整85 cd83→30d严格零差异proof `350068562d8ac77039e3e9f1cb905caee5acd857f6d691b99ca48c2e93e1d5b4`。工具IAB下载落盘仍NOT_VERIFIED。只读源码与数据调查已完成：当前ZIP延迟1秒释放URL、单JSON60秒，完整待下载bytes已校验；取消事件没有时间戳，未建立URL释放与取消的因果，未改产品代码，不重发原下载来覆盖失败。

用户已明确浏览器落盘目标为 `D:\projects\RunData\temp`；其IAB下载列表截图显示多项“已停止”，且用户确认没有弹出保存提示。本次6064字节下载仍只确认canceled/0Bytes、无complete/path，不能认定为安全拦截。已实际读取[官方浏览器文档](https://learn.chatgpt.com/docs/browser)正文（937行），其中支持在 Settings > Browser 设置下载位置及 Ask where to save downloads；已向用户提供普通下载偏好配置步骤，用户已确认普通下载设置配置完成；root新预检已关闭（dialog不可见），Download.click从未派发，不再继续下载代码调查；工具IAB原取消记录、原因未确定与落盘NOT_VERIFIED保持独立。没有修改安全策略，也未重试下载。

独立后审 `s15-ui-history-partial-20261003-review-state/independent-proof.json` proofDigest `c0b0439040ecbc51c15bca72ae4753999078bdd0231fc14137dc9af29e1b52d3` 核两个完整85零变化窗口、12身份/归属/audit字段、当前V4原生结构与Git319 BODY全等、8条声明引用原值匹配及6对象/5files精确闭包。5files为API/flow/module/三节点index/application描述context，application对象未选仍保描述字节；以固定原包重建index的contentDigest精确吻合，未核浏览器实际下载ZIP字节。后审仅读私有原证据，HTTP/auth/SQL/Git为0。

S15仍部分完成；上述不升级为typed更新/导入执行、发布、整项目Restore clean/recovery、当前draftModel或A/B运行角色UI已完成。后续仅从新实际baseline/新意图推进，原成功、unknown和失败均保留。

本节覆盖下方旧 checkpoint，旧段字节完整保留。研发持续；未自动切换会话。功能代码 `017d687cca7fd30bc9a61070d7a9199238e31412` 已推送并新读远端一致。此后仅六文件的自适应预览高度修复 `1d1e05ea75c164a86dd858b64e2077ee6213fa09` 也已推送，新读 master = 本地 HEAD。该前端高度修复没有新增后端部署；文档自身后续提交另核 Git 状态。

### 实现与对象保护

控制台在文件资源后提供版本管理。页面/API/流程按实际 native ID 查询当前对象的 Git 历史，以 manifest typed sourceKey 精确匹配并跨路径重命名定位，优先 DRAFT、无草稿时取正式正文；固定 commit/path 读文件，界面选择历史后只读预览。当前单 JSON 导出叠加实际编辑器未保存内存，不取旧 Git/VFS 替代。history 可在正文加载前读；object-current 纯读支持 PUBLISHED-only，不通过 GET 自愈建草稿；新未初存对象可导出当前定义但明确没有 Git 历史。

restore/import 只经类型及最小图结构校验、同文件 expectedContent CAS、切换/工作区/冻结门禁替换工作正文，进入正常 dirty/undo/redo/save，没有整项目 Restore 或自动数据库保存。页面 schema、Gateway及Flow通过正式文档桥维护 workingContent；undo/redo立即同步宿主正文，切标签不会丢撤销。Flow attrs-only替换先按正常文档归一化再入history，修复原正文已变但dirty/undo被host echo重置的问题。错误节点/边结构必须拒绝，不能静默过滤或生成默认开始/结束图冒充有效导入。

目标 native ID、文件名称、所属应用/模块、SOURCE_ID、创建/发布等元数据由当前对象保持。来自外部文件的 module/audit/publication 字段不能替换目标归属；正常save仍更新既有两项服务端审计列，非“全部日期永不变化”。原生 JSON和统一PrettyFormat保持，内层脚本/不透明字符串不二次改写。一般交换的SOURCE_ID规则、typed mapping/CAS、明确UPDATE确认、共享资源REUSE及B/C独立键保持。

流程单文件最终只含定义：只移除顶层和 flowJsonDesc 声明的 variables/stages/roles/organizes，其他未知成员/内层字符串不宽泛删除。历史原文件读取仍保留固定Git原文；流程单文件下载是定义投影后PrettyFormat，不承诺与完整历史blob原字节SHA相等。导入/恢复忽略外来四类context，保留当前context并提示需正确维护才能运行；没有 contextScope、新模块上下文旁路或运行引擎改造。正常flow保存不因未改变的当前stage重复模块CRUD。native root flowClass保持目标值；定义attrs的flowClass与根身份字段分别处理。

页面预览沿用设计态渲染，不执行业务动作。API/Flow预览直接复用正式 GatewayCanvas/FlowCanvas、节点/端口/连线、分组/阶段、布局与CSS，不再自画SVG或实例化会请求上下文的完整编辑器。新只读组件只持有本地显示与选择，禁拖放/连接/删除/菜单/运行/自动布局/保存，禁全局sidebar/inspector发布及执行结果串入历史；capture与bubble快捷键明确隔离。旧边可本地派生显示路由，迟到结果不得串入另一历史snapshot。独立源码边界复核通过，不把此结论扩大为任意流程执行安全或运行验收。

### 本轮定向测试与部署

| 范围 | 实际结果与限制 |
| --- | --- |
| 后端最终 | 45/45，零failure/error/skipped：GitColdRepository9、GitObjectHistory7、GitVersionPackage5、ProjectGitManager6、ProjectObjectCurrent11、ProjectSnapshotDatabaseLoader7。日志 file-version-20261003-backend-tests-current-final.log；原current.log的44pass/1error失败轮保留 |
| 前端最新分区 | 100/100 = shell/native桥与provider23 + Gateway40 + workflow14 + editor-ui定向3 + UI panel13/工作台7；editor-ui AppShell另152 skipped。高度2+2为重复定向，不另相加；不是全仓测试 |
| 静态验证 | shell/Gateway/workflow/editor-ui/app-settings/preview受影响typecheck及目标格式/限定diff检查通过；两份task-histories不改、不格式化、不提交 |
| 实际部署 | 先核停旧后端，core reactor install及API package成功，58 workspace pnpm frozen成功，Java17 API PID15524完整Started；skipTests构建与测试分开 |
| 精确部署指纹 | JAR `b0241f96dfbfc15b7cf7c82cdf4bc7a0ae6d6bb51f7793f899ef88753a755278`；core `b95a360cf4a2d4c1677ad791c9094146075637cf7bbd5f7e228c8e38c4c6f60f`；正常登录/5173受影响代理smoke proof `75bc37b322f7c97b69b2e9bd5b51cccef384836daef755ae03516f552a1cd808` |

PID仅为该次记录，停服务先核实际命令。没有pull/sync/分支切换；今后发生这些操作的重启仍执行AGENTS的core install/API package/pnpm frozen完整链，首页200不代替登录/代理/受影响模块验证。

### 独立夹具的实际UI与原失败链

本机独立 Uif90ce2，identity `cBshwp-IT0uja-cwefRgew`，由codefan正常三POST初始化、UserD为PM；不是UserD在UI成功创建。独立完整增量 proof `07641670d14a179ae2f9b0a8f0a33a326d8752ad94310b0677233b3e8966c677` 核14新增行/10表（设计7行/6表、正常runtime7行/4表），全部旧行/schema保持。最初Ui936f80写意图仍UNKNOWN，实际查询无app行不等于可重发，不补写或改原intent。

页面/API V2和流程V4已通过正常保存，保存完成点revision5/gen0/ws4。完整五既有行/全85对象严格证明 `0de811ff424170f1a1ad35bab2800f50e730f430785a7e95e234a4730139b10b` 核目标定义、workspace/counter及精确正常审计增量，原模块、sourceId:null、发布/创建信息保留，其余schema/formal/runtime/business与旧项目闭包严格保持。

原流程V2的一次确认曾更新working正文，但dirty/undo失败且未save；原DOM和intent保留，HMR后实际回到后台V1。新V3意图从实读V1出发，确认/undo/跨标签redo已通过；一次normalSave被既有“只有开始/结束，需至少一业务节点”校验拒绝，DB仍V1而workV3，原失败和全85零变化保留，不改业务校验、不重放save。独立V4新输入追加合法业务节点，按新意图从working V3确认、undo、跨标签redo及一次正常保存成功，没有运行流程/API。当前最终页面/API为V2、流程V4，不能把V2/V3失败改成成功；“当前最新JSON”曾实读未保存V3，证明当前导出使用内存正文。

Source三类原历史只读已观察：API18节点/17边/34handles、Flow3节点使用正式画布；页面与设计态一致。原height0空白和固定480px留白截图保持。新高度链由console剩余空间/普通面板/modal提供，viewer为100%/min-height0/grid单行minmax(0,1fr)，图与详情同高；最新IAB最大化API约613.9px、底832而panel底844（12px内边距），18节点全部在画布内；普通约224px、toolbar约169px且外面板可滚动；Flow modal约276.3px、toolbar约199px均在内，查看working V4后Cancel无replace/save。独立只读全85零变化 proof `0859dbeb983552e06715748ed5f75b518708548560e6ae12681679ea0217d475`，不将布局DOM存在或单次fit当整套S15通过。

### 阶段2初始起点记录与仍未闭合项

新窗口正常codefan登录的独立proof `c8dd724b31cd9790ca1178e5d806b771d578ef405a5e1edca9d5bda3c8889672` 只允许原既有登录行 LOGIN_TIME/ACCESS_TOKEN两列变化，UserD行保持，不把登录过程归入只读零变化窗口。随后新夹具Git配置单PUT与只读连接单POST，proof `4304e6eda4101f799d14a5f10dd4cdc3e155d80fa17783ed8a56e4a97adaf913`；Uif90ce2实际5/gen0/ws4/config1/enabled=true/head=null，仅本目标配置正常4列审计变化。产品远端8refs前后相同，新开发/发布分支和tag不存在；READ_VERIFIED、write NOT_VERIFIED，该时点尚未以新snapshot写证明写权限或远端字节；后续319已实际闭合见本节最新补录，代码仓库push成功不能替代产品Git验收。

实际Source77/gen1/ws25/config1、B8/gen4/ws7/config0、C6/gen3/ws5/config3；源产品head仍 `028ced498fb4692b1fd54395ea1af68f4d8ba9b8`，旧Source75及全部原成功操作保留原计数。旧B/C 110/110声明匹配、40opaque保持，任意脚本跨项目运行仍未验证。

S15仍部分完成。后续从新意图核实际baseline继续其余导入闭包、typed更新确认、发布/导出/导入确认、整项目Restore clean replacement/recovery、draftModel和A/B运行角色余项；已通过的319全量采集、单流程历史恢复和部分导出闭包不重放。工具IAB下载落盘仍NOT_VERIFIED，原B0 API ZIP和按钮存在不替代落盘证据；旧9 PASS/2 PARTIAL/1 NOT_VERIFIED单独保留。禁止重放原成功/unknown写、初始化/OA/类别或申请表发布。公司原stage只读原receipt，不用本机成功闭合。私有根为 `C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/`，相邻公司目录保持；秘密不输出/不入库。用户已授权同一已登录IAB，先核实际tab/身份；旧协议拒绝仅为历史，不绕过。

## GitLab 恢复后的仓库推送（2026-10-03）

用户确认 GitLab 恢复可达后，`git push origin master` 成功（exit 0），现有 `560e69acaede137ffaa201893adc06ac42564dfa` 与 `ca8781f0ada91efa6479dc51bf336fef7526e225` 两笔提交已推送。随后再次实际执行 `git ls-remote origin refs/heads/master`，返回 `ca8781f0ada91efa6479dc51bf336fef7526e225`，与本地 HEAD/origin/master 一致。本节覆盖下方首次失败的当前状态；原失败记录保持，新增私有成功记录 `s15-browser-readonly-observed-20261003/repository-push.succeeded.json` SHA `2affd8cb72e99bc33e35f197aded0710b4fdb3e0eed1f8fddf1726e20481b0e1`。本次仅仓库推送与三份交接文档接续，没有新增测试、服务重启或应用写操作；两份 task-histories.md 字节保持且排除提交，S15 仍部分完成。后续文档接续提交的同步状态以实际 Git HEAD 与新读取的远端 refs 核实。

## 最新 UI 只读验核切片（2026-10-03）

UI修复与三份文档本地提交为 `560e69acaede137ffaa201893adc06ac42564dfa`。首次push因公司GitLab SSH22连接超时失败，随后22/80/443均不可达；该时点本地origin/master仍 `2c6041d1fc28ba15817cef22ea3ce335c0ee9d5c`，远端refs无法新读，推送未完成。原失败证据 `s15-browser-readonly-observed-20261003/repository-push.failed.json` SHA `13a447e6fb3705765a63ec87eb89f582c4f23caf7a376e10a6057dbdd53250a4` 保持。网络恢复后只push现有分支提交，不重新执行发布/恢复/导入/OA；是否已同步以实际Git状态为准。

本节更新当前 UI 状态，其余实现、后端测试、部署和原操作身份沿用下节。用户已在右侧 IAB 原 TestDB 登录并明确授权工具检查；根代理正常获取同一 existing IAB tab3，实际为 UserD/Tydmpovh。本次没有 URL/协议拒绝，没有绕过。旧拒绝保留为当时历史，不再当作当前阻塞或等待用户人工结果。

| 实际只读范围 | 本次结果与边界 |
| --- | --- |
| 四版本页签/Git | 四个页签均实际打开，分支正确；已有 D1 `ee7821c99500a68e51fae29d7305a25b0289cd40` 和恢复前向 `028ced498fb4692b1fd54395ea1af68f4d8ba9b8` 历史/正文及四文件 diff 可读，没有重新保存或恢复 |
| diff 呈现修复 | 原长 JSON 将两列各撑至约46742px；窄 CSS 只改 `repeat(2, minmax(0, 1fr))` 和两 section 的 `minWidth: 0`，原 JSON 文本保持。既有前端测试7/7、app-settings typecheck、目标 Prettier、白名单 diff-check 通过。Vite HMR 实测 viewport816、两 section 约360px且都在可见区，pre 约46740px正文内部滚动；修正 JPEG 已保存 |
| B0/下载 | B0 页面显示已发布，最终收束在该页，无 spinner/Alert。原一次下载点击后20秒工具未收到事件，落盘 **NOT_VERIFIED**；SDK120秒及无成功 toast 不足判为产品 bug，没有额外下载或重发。旧 API ZIP 字节证明不冒充浏览器下载通过 |
| 导出/导入面板 | 导出只读显示61对象/54文件，ALL及目录选择可见；导入 ZIP 选择控件可见。未 preview、upload、plan 或执行写交互，未把控件可见当作闭包选择/确认通过 |
| D1/metadata | 申请页 D1 标题、mine `optDesc=' D1'`、冻结审批节点 D1 名称可读。metadata 画布/drawer 优先正式元数据，没有 D1 正常；Git D1 原生 draft 正文实际 tableId `Uzd4jTskRX2BMbpgJm7BOQ`、DV_OA_LEAVE_REQUEST、tableComment末D1、publishStatus W，`git-d1-request-draft.ax.txt/.jpg`已保存。当前draftModel画布未测，不发布来让正式对象变D1 |
| 原 OA 数据 | UserD 已有授权的表数据界面显示两启用类别、原三申请 APPROVED/REJECTED/PENDING及09:00；没有提交/审批，没有用此替代 A/B 运行角色的 UI 再验 |
| B/C 呈现 | 已有目录、D1页面和 sentinel JSON 可读；tasks/flows/loadTask 属性分别使用 B `NjNM_osnR426DrhXrMUq2A`、C `klQphpCDQGOKIOR7AlnzcQ`。独立键/110声明引用仍以原实际证明为准，任意脚本跨项目运行未验证 |

本轮只新增上述前端窄修及只读 UI 观察，没有新增后端构建/部署/测试，下节9类85项保持上轮证据身份。前端7项实际输出未另存日志，不虚构日志文件。私有 `s15-browser-readonly-observed-20261003/observed.json` SHA `c69c036466f49f312aed16755a7d53cbf4e6fe460de8014f5a81d031238ea50b`、proofDigest `8350e080bf111aed02e0b1d6322e828b5b41884686df1426b44c3d68930454d7`；同目录 `record.md` SHA `88a3af45f966d9b9a0ee2fd6e4cce5235539bd50bff769ed4d5d1f096425bd1e`，JPEG/AX 位于 `ui-browser-20261003-evidence`。12项观察为9 PASS/2 PARTIAL/1 NOT_VERIFIED，S15仍未完成；旧清单/失败/private proof不改，最新提交以git log核实。

浏览器前后完整85对象（locotest82表+1视图，testapp2表）schema/typed rows零变化。before snapshotDigest `ca6f5ff35618a3c7c16a6d6cb19e5f2a5f69d7193f9432c32777e001a28e2201`，after `b0d534dfbfc378f4276ac9a1d8e2a1729e82f975cc264ca900f450772625cd6f`；reviewDigest `ee8618406f6f0fa3e3597a32686a5315a35deed76027977115a27d3ff0e31a82`，allSchemasUnchanged/allColumnsAndRowValuesCompared/allTablesAndViewsCompared均true，tableSetChanges/allClassifiedDifferences均空，不只核第5/6类行数。正常登录在before前，本结论不覆盖登录过程或整个上轮跨度runtime。Source仍75/gen1/ws25/config1/head028，B8/gen4/ws7、C6/gen3/ws5，不给旧任务重标。

S15仍部分完成：浏览器下载落盘、写确认、闭包选择、clean replacement/recovery等实际交互未验证。当前不重新执行既有发布/恢复/导入/OA业务，不将只读面板通过升级为全部交互写验收。

## 最新切片（2026-10-03，持续实施）

代码 `6ff759ff51f06a3e5cd152580d0967e49d52eac2` 已推送；本节覆盖后文更早状态。两份 task-histories.md 保持原样且不提交，原公司未知stage、原发布及失败记录仍保留。当前本机环境不等于公司原回执已解决。

实现已补 task-list/taskList、flow-query/flowQuery 的静态 `queryParams.flowCode` 工作流引用（包含 editorDocument 镜像），动态表达式/模板仍严格拒绝、脚本及local节点原文不改。导入计划先验证已有对象 FULL native CAS，再比较实际转换后写入草稿，以免“source/lastTarget摘要不变”误判 REUSE；missing DRAFT 明确 UPDATE创建草稿，正式定义、common KEEP_TARGET和共享资源规则不改。SOURCE_ID仍沿用用户说明的源追溯逻辑。真实9类85/85、零失败/错误/跳过，首轮fixture错误按原生合同修正后通过，原失败日志保持。测试 proof `b6a73738b3a34f7beb777404cadba228aa0abe0f81ed54cffd19b40e22ef2ca5`，未称全仓测试。

实际部署：核停旧API后core install/API package成功（skipTests，不计测试），pnpm frozen install成功58 workspace。Java17 API PID20960完整Started，JAR SHA `81ab282261851aeedcab26aa0144de0d6173267e616c07403e64a61ca171156a`、嵌入/target/installed core SHA均 `6f8c3ebc8b5ac9ecbd3dcf819487640b60be36afc30e215c826805231991ee4f`；一次正常登录/currentUser及5173 service/workspace/project/page/api/flow代理通过，启动全部85对象无行/schema差异、登录增量独立，smoke proof `12f8813606874d2c64ad28d41cceae3b1a1fd2ace9b624781629f1343a9d50a3`。停服务仍核实进程，不照记录PID直接停止。

新独立Git故障夹具 `Vg0b625d` 在第一次A前正常写实际workspace singleton/目录，原生FULL及SQL/HTTP/workspace核齐；原失败 `Vgb81879` 不补写、不重放。A commit `77fb09ee310f619009141a5ff922f2068b97b5d6` 已远端验证；原Restore operation `OVVdpSVERVidwLKtMmaPtA` expected3/gen0，单次503发生于receive-pack上游前，DB一次恢复到4/gen1，独立正常C修改到5/gen1。原一次Git retries POST 已 SUCCEEDED/COMPLETED/REMOTE_VERIFIED，固定commit `8decc3a2bed78b6839f009933286b2a58cb9ba48`；原frozen ZIP/tree/CAS不变，未二次Apply/采后来C，DB仍C。

原私有helper之后误把manifest传给payload `/files`，GET明确 path_invalid；这是验证helper合同误用，非产品Restore/token故障。原所有文件保持，禁止重跑execute-and-hold/execute/retry。新正常登录窗口只读reconcile proof `6627a11ed69321bcb9fbdd0a60f37c20de0ea2827883ea919be316d9bfefb29b`，原window全85 runtime/business/schema及Source/B/C/旧夹具完整闭包 proof `666a9316e1d72dbfb13b4d9bb70d52ae5e67bc9190a33fbd55c73ced597d4a86`；登录差异单列。此前未发送的原七字段幂等检查首次返回完全同receipt，完整85对象零差异；窗口已释放。5payload GET/SHA已核，随后独立 bare fetch 实际核齐全部6远端blob（含manifest）与原applied ZIP精确文件集/字节/SHA，所有refs前后等原冻结值，proof `aa86937736c0ea8c62c8b8b9c77466b398b416d362763ce31ba4b4c28fdb3d35`；只固定commit fetch及前后ls-remote，应用认证/DB/远端写0，临时proxy16664核creation/命令hash/端口后已关闭，原日志/pid/history保持。

B/C真实修复已闭合：新CURRENT FULL/申请PARTIAL ZIP SHA分别 `2feaf4d7bd6acb332718ace9e69f75422dd36e50ef98a2ae5788e8b9a318b083` / `69417442ad7dc30e90e0a04c531bb1cfb051338185abf1aae95c42cdd9927fc4`；每目标只有原pending/approve两个typed API确认 UPDATE2/REUSE22/KEEP3。B原成功upload及未确认blocked不重发，C新blocked准确2typed确认诊断，上传/预检全85对象零变化。原guard动作/正常API时间两处假设的停止史与原ready/ZIP/intent/dispatch/response保持；新私有alignment只接续新意图、14+6离线检查独立记录，未增加产品兼容路径。

| 阶段 | 原 operation | 真实计数与完整SQL reviewDigest |
| --- | --- | --- |
| B confirmed | `8QRvVMLkTA-iTjlZa2ORpw` | 7/gen3→8/gen4/workspace7；UPDATE2/REUSE22/KEEP3；`1f1b7f104d2694889f516f8968340af550e3d8ec01bb25ab92d74b10d6f1c215` |
| B repeat | `QHe_FT8GSyqChXouTaFz8A` | REUSE24/KEEP3、changed=false，仍8/gen4/ws7；`79ff6cd7a633f3a9c08f9c13e7ff1c380d729425ae498e56e9239dfc870a9d57` |
| C confirmed | `kzyV2N-xSTWRyIfa5RHTog` | 5/gen2→6/gen3/workspace5；UPDATE2/REUSE22/KEEP3；`f24181f79da29a6c78bbfdcac250c8963479a82e569e28b42918975097f6f3d0` |
| C repeat | `0n7LpgiERXOrzkoT3Sit2g` | REUSE24/KEEP3、changed=false，仍6/gen3/ws5；`bd3b423bb5957dc685d548b7c75ae98969b54e20ec74a4829f104cf483aebf17` |

四笔均 SUCCEEDED/COMPLETED。root审实际全85对象每PK/typed列增量后才批准，独立pure-file逐重算native audit/SQL/reference通过；完整Source91所属行/83平台表及共享资源、对端闭包、正式定义、全schema、第5类runtime/derived与第6类business均严格保持。原B/C native/SOURCE_ID/portableKey/mapping tuple保持；每更新只有两API六声明叶与实际actor原dispatch→SQL/HTTPoperation→capture时窗的正常LAST_UPDATE_TIME，及目标workspace/counter/mapping/journal。repeat只有mapping审计/journal变化，native Date/body/workspace/counter不变，不将changed=false称为全库无日志写。

最终fresh `wfr-aligned-final` 原生GET证明 `7a15b02689912a8fcc0d5b961deca8072248ecab071eabcd11f87f8368898879`：110/110声明引用匹配、0残留，40 opaque原字节保持；最终读回相对C repeat after全85对象零差异 review `95da81344d3b4161d7d11bf93158c0c022572139888961186e7be388df5469a2`。Source仍75/gen1/ws25/config1/head `028ced498fb4692b1fd54395ea1af68f4d8ba9b8`；B8/gen4/ws7、C6/gen3/ws5。四笔新原五字段与独立幂等键使用当时真实计数，未重标旧generation；旧EX01–04/原all-string失败史不改。

单账号窗口 `workflow-reference-repair-state/run/windows/wfr-aligned-20261003.finished.json` 已finish，单认证/同一client、允许其他账号恢复，SHA `85ac6d5ebe7f110101d0fe4c8977e84e10c7d1d535674b8e15a0447c6609fcf0`。起始正常登录只原登录行两列变化，proof `2cc94a9b2b5cad29583514c0849ec6546c387d4352ca331d28f66460b3b73236`，跨窗口不虚称runtime全零。任意脚本跨项目运行未验证，本切片仅声明转换及opaque原文保持。该窗口释放时曾提供用户只读人工清单；随后本次用户授权的同一 IAB 只读验核已执行，当前结果与余项见最上 UI 切片，不再将旧协议拒绝当当前阻塞，不重放既有发布/恢复/导入/OA业务。最新S0–S15状态及四份独立stage proof见进度最新节。

## 恢复研发：当前覆盖事实

用户已明确恢复研发，继续已推送 `08e030bf7` 的 T01；下文暂停记录保留历史意义。本轮保留两份 task-histories.md，原公司库类别不重建、不重放，旧任务 generation 不改。公司 MySQL 在 VPN 已稳定答复后仍再次中断启动，用户随后明确授权转用 H2 或本机 MySQL 从头建立测试环境；当前选择本机 `locotest/testapp`，新私有目录为 `C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/`，使用独立 app home 和新项目身份。原 T01 的 pending stage/回执保持原样，不将新环境当作旧回执解决。

- 申请表已实际创建/发布并核实：草稿 `yXZCmHJnTv-qf1jpZ9xjfg`、正式 metadata `53QjsEyGyS3plZvC70zyKQ`、物理 `dv_oa_leave_request`。**申请 11 列 + 类别 3 列 = 两表 14 列**；此前申请 14 列为误写，原 payload 未改。原 fingerprint 的一次 publish 超时，随后只读核齐 S 状态、正式/物理 11 列及原 6 表/3 视图不变，无重发。私有证据 `resume-t01-request-receipt.json`，`t01-table-live.json` 已同步完整两表事实。
- 实库 OptDataScope 两个键列均 varchar32，PO 注解已对齐 32，UUID22 不变。Java17 `OptDataScopeManagerImplTest,DataScopePowerManagerImplTest,ProjectStructuralWriteControllerH2Test,ProjectWriteGateManagerH2Test` 26/26、0 失败/0 跳过；core install/API package 成功，skipTests 不计测试。
- 3 scope：类别启用 `fCjY7GLxQs27gXRhPOIy4Q`、本人 `wFn88XFwQkWbfM9UfyGxhg`、待办 `kA2IJxoDS1qqToJaC9F3Nw`。申请人 request M、审批人 category/request M 真实确认，均 optScopeCodes:null；6 次 CONTENT，projectRevision `11→17`，generation 原 `0`。A 权限等待 API 真正落库，未发送。私有 `t01-scopes-and-m-live.json` 保存原 intent/receipt。
- 私有 stage 入口/usage/guard 已修为 8080 `/apis`，32/32 离线/模拟通过；四个表 ID 已填绑定，十工件 ID/正文未改。首次真实 stage 预览 46 只读请求、0 后台写入，冻结 baseRevision `1`、generation `0`，10 upserts/4 directories。
- **原 stage commit 未知**：`locode-stage-mur27oqz-55194505d481d8`，previewDigest `d98f4ac469cc7a14c2f85b0cdda323980f5c7bcc5ec6fcdeafd5db154a850bb3`，preparedRequestDigest `8a885bdbf0f99dfb5b9c33f90b79656b3ed721b6134744bee6ecb4ef0e2fa92e`。私有复核脚本曾读错 stage-state/stages 层级，只修读取路径，原 stage/ticket/auth/request 保留；未重预览或重贴代数。一次 POST 在后端启动失败期间 fetch failed，workspaceCommitPending 保留，后续只读原 operation/工件；不能直接重放或宣称十工件已提交。
- VPN 已稳定的再次启动仍在 MySQL EOF 处失败；遗留 PID 26852 已核命令并停止。原 stage 只能查询原回执，不重放未知写；新本机环境不覆盖此 stage。此前验证的公司库登录/代理仅为当时事实；heartbeat 先于完整 Spring 启动短暂响应不算部署成功。后续部署必须等完整 Spring Started，再核登录及 5173 service/workspace 代理。启动/停止仍核实际 PID/命令；秘密仅从 ACL 私有目录传入，Git 密钥不输出、不提交。
- 原公司关系/3文档、7 A 权限未执行；本机独立环境的相应写入已完成，不能把本机回执贴回原公司项目。

环境按用户新说明区分：全 H2/TestDB、公司 MySQL/既有 TestOnt01、本机 locotest/testapp。原 T01 是此前批准且已落部分数据的公司库隔离 TestDB，保持其冻结事实；当前本机续建采用新项目身份、独立 session/文件目录和新冻结绑定，不把两个库视作同一项目或互相代替回执。详见[进度的环境表](project-version-and-release-progress.md#测试环境的明确区分)。

SOURCE_ID 合同已实现并部署：导出在原生 BODY 内存中将 null 填为自身 PK，流程用 flowCode，不回写源库/改 objectKey；目标 scoped 唯一 sourceId 可复用，未命中保留无全局键冲突的入包 ID，否则新分配，落库保留入包 sourceId。typed mapping/CAS/锁内重核和明确差异更新确认仍必须，共享资源仍 REUSE。Restore 业务摘要同样投影 null→自身 PK，旧冻结包字节/实际锁内漂移校验保留。直接 Java 83/83、下游 Git/Release/Exchange/Restore 63/63，均零跳过；合同向量40正例/46拒绝通过。最初下游失败已修后复测，未称全仓通过。

### 当前本机精确接续点

- 最新真实OA验收：OA完成时本机 source69/workspace20/generation字符串0，真实 OA 的原定18步全部 confirmed，最终 freeze 完成；两类别均启用，三申请为 APPROVED/REJECTED/PENDING，待审批只剩一条。新 A/B 单会话53577已 finish 并释放，三申请的正常运行查询均回读原输入09:00日期。
- 完整基线：`oa-baseline-state/oa-category5-6-baseline.json` 的 baselineDigest 为 `b2ee40e63c8b2a8b7a3f9def895749e7a7a71ee8a0d71e21abea86da260b8fc1`；`version-acceptance-state/oa-baseline.database-snapshot.json` 的 snapshotDigest 为 `ad90f74271bbf4b44cb27655c2a3513cc407c9e6626ca2cc38d440c79d157f54`。后者是 OA 完成后的独立只读 SQL 全库快照，覆盖 locotest 的82表+1视图及 testapp 两表的完整 schema/typed rows，SQL写入0；第5类运行/工作流和第6类业务均按实际表行保护，不以行数替代值证明。
- 三申请/真实流程身份：PASS request `6feef9eaf6304e52944f00bfc501d9e0` / flow `fa02a264e45c4a75b55baf764e43a939` / 原task `41afea7aac9c40ab82c3c9ca5a3ad02a`：APPROVED / instState=C / nodeState=C / agree。REJECT request `5da9cc8e59df48acabb398c8ba34e058` / flow `e399ebb8040b481fb50ed17b58ed3612` / task `36132b5ba777489eb00cc5b9fd4eb93e`：REJECTED / instState=F / nodeState=C / reject。PENDING request `a644d29720df4466966a97e47cbbe059` / flow `f69b8641bc414bf9a6ad42a593532e54` / task `61c60b2ebc134ad5ad0e7e2a803bae87`：PENDING / instState=N，仍为唯一待办。
- 明确失败后的独立新尝试：原 submit_reject intent `a38b880bad48ebd6111f25b6cc164f59c4b86cd6762b2db0dea28d21a7d223de` 的一次POST明确701，原四文件保持 FAILED 历史；原请求前缺完整runtime快照的限制仍保留，不能虚称原请求全库before/after逐字节无变化。产品重复lookup补齐flowOptId后，独立新attempt `7787328ddc23953da5b813155e66f2e12602448b92229d8c7f53ac3232d9e4ca` 单POST成功；完整六新增行的精确approval SHA `128f3e036badeb8dc0a5ad54f8e31385b7a169981bf690261fa7704a57d323f1`、真实readback SHA `c943a6c3377f42920f4b9f9eeb20c56d6cc7ccac1ac7d3e17d18b2ca5f150bd1`。`retry.attempt-chain.confirmed.json` 明确 originalAttempt=FAILED/code701、retryAttempt=SUCCEEDED、originalPostWasSuccessful=false；原失败没有改成成功，也未重发unknown。原四文件证明SHA `78936a6748d3d563b2fc481fc8f6007113014a569459a4a59c5d548aa8bd9c18`、失败后实际只读全库证据SHA `177eb8244e35c066cb812d28bd7932b503fc54d51e022664ddc8b8c81c62ec2c` 仍保留；失败后全快照不冒充缺失的原请求前快照。
- 产品修复测试与部署：此前flowOptId重复lookup修复的真实Java定向34/34、零skip和实际旧JAR5921/corea138证明仍保留；旧A/B46092已finish。最新Restore原生比较/回执保留修复实际8类68/68、零失败/错误/跳过，显式-DskipTests=false，日志 `restore-native-alignment-final-tests.log`；首轮H2 fixture checked IOException测试编译失败、中间65/68失败轮均保留，不算通过。核停10476后core reactor install/API package成功（skipTests非测试），新Java17 API PID11308完整Started，codefan登录/currentUser及5173 service/workspace/project/page/api/flow代理均通过。该次JAR SHA `05a538ead599b58da870f6959ff75479fa1ce87b34c26beafb36ed4b42d94517`、嵌入core SHA `f93fdcb415c990c02e5b474eb84261a04635c43fb6948afcaf7e29e3544d0f3d`，部署smoke文件 `restore-native-alignment-deployment-smoke.json`、proofDigest `821d0ee1aebd9385d5820ca9fc5174cc4cd0a06bee49a3f29c2156f0835f22ba`；该部署smoke时source74/workspace24/gen0/config1/head仍D1，smoke business/Restore执行POST均0；后续Restore数据库阶段已到75/gen1，UI未验收。所有PID仅作记录，停服务仍先核实际命令。
- 已确认运行修复与日期：此前 pending response 单PUT/新票已确认：plan `424fc3b1150900b9c24d68be82bfa94d04dac6e491ebbd859e3bdda4902f765f`、真实QuerySql JSONObject/taskList Bean证明SHA `6337d68f6495d6e92bdf262d9af46c7ec8b418be5357e3014b06f45d5021a73e`、最终SHA `b89097f9aafb4ba42af216f8dda24fdcbdf45f078909ad717514896345d7f84e`；原submit_pass仅readback恢复确认，无CREATE重发。两正常时区修正各PUT一次确认：隔离service URL UTC→Asia/Shanghai、原PASS两DATETIME01→09，完整85对象schema/其他行/workflow保持，六工件完整证明SHA `8350fbcaef0dc6bf82d80992d5d0a3c5c63a2b8e1cc70b33ea4b40439d586810`。原01:00失败证据和仅SQL/MetaObject派生投影均保留；当前另有新A/B实际运行09:00读回。两个正常PUT没有服务端CAS，独占map/gen/全量冻结是客户端保护证据。codefan37921已finish。
- D1领域/workspace配对：D1前Page/Flow实际readonly配对 `196a8d81674e2cb31974906080752db9faca9f57d11b208e7e1b803fe66295a7`；Page4/Flow7仅已声明top-level null/absent差异，实际FlowDraft.nodeList为空、真图在flowJsonDesc，审批code精确APPROVE。私有recipe/窄投影44项离线检查通过；随后四D1正常PUT及对应bridge已另行真实确认。non-null、未知字段和nested仍严格核对。
- 正式B0与四D1：有效正式B0已冻结，`b0.confirmed.json` 的 b0Digest 为 `dba8dc5dce627e1a8d03c0d362b4307d9f42088588e319d524c2dad0e1fa1848`，冻结 source69/gen0。UserD单会话23001四笔正常D1 PUT均 confirmed：申请页标题追加D1、requestMine optDesc为 ` D1`、flowJsonDesc内冻结审批节点nodeName='请假审批 D1'（flowName未变，flowState=A，原冻结NODE_ID保持）、申请表仅tableComment追加D1。source69→73、generation始终字符串0，Page/API/Flow的workspace20→21→22→23；native DTO与workspace sameNode/contentRevision正文已读回，正式B0未发布覆盖。表expectedFingerprint以旧 `934d973f935aa9aaf16cd673b31796d657bdc961c5f4e700ee8524c0a66dd0cf` 做控制且不入库；正常PUT后实际draftFingerprint为 `3aadba7d2020c00fa9b2e4b745d51a9f64aa1405df6fde52974ef50a8892fa36`、publishStatus=W，完整11列/indexes/正式元数据/物理结构保持，未调用发布或DDL；UserD23001已finish。
- 产品FULL Git远端验收：产品Git FULL DRAFT原intent `f425cf7f381bbe7536048af8bab012d631d2b533f2cb7b74ab2b8cdd0a6d4588`、operation `OCIDX6SaR12HUzUG3rsgJg` 已SUCCEEDED/COMPLETED/REMOTE_VERIFIED：61对象/54文件、contentDigest `db0e8d6d297654db460d57d8515f6cb3b35933c6cf7a383dee78e687f1f4b82d`，远端commit `ee7821c99500a68e51fae29d7305a25b0289cd40`。固定commit独立读取证明 allNativeBodyBytesShaVerified=true、declaredD1ValuesVerified=true；这是原生BODY字节/SHA及四D1值的产品远端验收。
- 正式B0发布/tag及下载边界：正式B0 RELEASE operation `4Z5igAEtRQa6f1YPifR_EQ` 已SUCCEEDED/COMPLETED，result.remoteVerified=true（此公开receipt没有syncStatus，不套用Git字段）：version `JvYYBmaKTfGlU9Mgn14RdQ`、commit `99b77375e2558d06f42282d363a808f0332a9e63`、tag `dv-local-t01-T01-B0-20261003`、tagObject `0c42d8ab981ffb1b600c7adda57ac8401af240da`、contentDigest `29e8dc3b02c8e617863616de26b51ae33f2377f438fae818c9175c8e90da791c`。发布/tag及原固定release下载现均已验收。私有helper首轮把合法ZIP目录entry当文件而拒绝的事实保留；共享严格守卫已同步release、BC CURRENT FULL/PARTIAL和Git pending三个活动调用处，允许的目录仅为声明文件父目录子集，非目录文件仍精确等于manifest声明及project-manifest，未知目录/文件、非空目录、越界路径、重复和symlink均拒绝。定向29、BC29、Git pending13及版本20共91项离线通过；随后codefan单会话92877只读下载原固定release成功，ZIP SHA `c85c33bcc843fe0278f742f8a9d2964b54e66092cccc397d26bcc8c46099d735`，42份manifest声明文件+project-manifest共43文件、19合法目录、62 entries，缺失/额外文件均空；所有声明文件逐字节等于原固定commit且正式B0值通过，事实文件 `b0-release.archive-facts.json` SHA `6a97d5c8e07d38835edb764a202c1b80834a448258eec69bda674f1c404eda68`。原成功发布没有重发，窗口已finish。
- DB_APPLIED完整窗口保持与原Git待补：原DB_APPLIED窗口完整after/closed proof已冻结：四项严格比较均true，第5类、第6类、formal、全schema及C完整值均保持，允许增量/豁免0。原窗口finished SHA `5ea5f987a168ebc87e4089807e1d6d3cf75cf170309306624352c4048e351257`、comparisonReview SHA `990c6f7df73f263f88ecf2a74aeb7dcf8efc26ac1de88d4114178f5410a0ce1d`，完整before的snapshotDigest `acb7158ac4349cfd0040173fe75d55eb4aa738ff4c2e73c8834f5ad9e115b344`、after的snapshotDigest `151254edb781442af9292331f387ed6cf7a9773c0d71e3ca7c1e9ec790eaed7a`；原文件 `source-restore-native-alignment-session-before.database-snapshot.json` 的实际文件SHA `58c11f390ef22ba58448bf6b71a8c6d8f6077c944a39332b425513dbdeffdcfc`、`source-restore-native-alignment-session-after.database-snapshot.json` 的实际文件SHA `7b06973056124fe4775ed3b9b77fc42214f091a5c63572aa2ffd7ccd9f6eec5d`。这是该单登录数据库应用窗口的证明；后续独立单登录原Git-stage retry须单列正常登录运行增量，不能宣称原before到未来final after全runtime无变化。原窗口关闭时源服务仍仅TestDB独占，B/C未共享；该冻结窗口state仍为NEEDS_REVIEW，Git未闭合。这是第一次窗口历史；后续独立原Git-stage retry已完成，不能覆盖原窗口或将其伪装为一次全面成功。
- Restore同阶段证据登记原因/实现/测试：原Git待补原因已通过实际05a/f93部署JAR与原SQL冻结input/checkpoint确认：note是非空字符串，不能把null-message候选当原因；原restore.zip已落盘且55项树字节精确，AppliedArchive读取成功，但OperationManager先拒绝目标DB_APPLIED，导致RESTORE从DB_APPLIED到同阶段登记artifact evidence时phase_conflict，checkpoint未追加restoreArtifactKey。源码提交 `af679b374ae04aa86e23d7801c4910d699da5063` 已推送，仅放行RESTORE已处于DB_APPLIED时的同阶段追加；外部ARTIFACT_READY→DB_APPLIED及COMPLETED仍拒绝，原Apply/receipt/CAS不变。真实5类定向30/30测试零失败/错误/跳过，日志 `restore-git-continuation-deployment-state/targeted-tests-final.log` 文件SHA `34cc64710ac1a19f9215eb9461bbfc2d7e9296c421f1de7fc593f16b5cca2b54`；首轮漏goal的targeted-tests.log没有运行测试，保留且不算通过。
- Restore同阶段修复部署验收：该修复core reactor install/API package实际成功（skipTests构建与测试分开），新Java17后端PID12652完整Started，实际JAR SHA `f9f4ebc87f187baaffacc719f7630a923c76b7e82f6773c59f2b0a6807ce2ce4`、嵌入core SHA `72274b7491af4b8702aef935ce2735d0265afe4db58280a456613a6b9e2df970`。一次正常codefan登录/currentUser及5173 service/workspace/project/page/API/flow代理均通过，source75/gen1/config1/head仍固定D1，workspace25来自原完整after SQL，不靠推测。新smoke `restore-phase-append-deployment-smoke.json` 文件SHA `53c0b0160450ce6a5c8bfe5818111ca083ebcda9e4d12796cf0b3918f67fb5de`、proofDigest `87a5d8219e87cc5057e1c0641bb335e78470f712ab7495bb7fbbefe4e9ec49e7`；startup阶段完整85对象schema/typed rows differences=[]、C精确不变，独立reviewDigest `02ce7d55196613e40aef60756eefdb3783a0766f3a69cf7d9128a0d2d11a2def`。新正常登录增量单列：已有Up2s66wx/local-mysql-version-t01登录行仅ACCESS_TOKEN和LOGIN_TIME变化，其余全行/全schema严格保持，reviewDigest `f462770862cba31913ba53922eaff92838ca9d2ab4b78110ac4f6d954586a087`；不能将它冒充原Restore窗口全runtime零变。smoke business/Restore/retry POST均0、direct SQL写0，UI未验收，会话已退出；该smoke结束时尚未执行Git-stage retry；其后原操作已闭合，详见独立原Git-stage retry窗口证据。B/C与UI验收仍待完成。
- B/C资源绑定与EX01–03真实追加：Restore真实闭合和独占证明齐备后，codefan单会话70069正常REUSE绑定B/C至既有服务XUXxHkbcRa6ZzkZ0bmtX4w（associationType=W），各到revision3/gen0，未重建业务表。三个真实CURRENT原包冻结同一source75：FULL ZIP SHA `9edc5cdd51507e88670a74c028bf138f476ad84d689f7dc739134edbfc81a7dd`、contentDigest `2b6acf806b16eb23e7cf595325babd1f2ae4f08bd7ff04d53d69594e15a69f6f`，61对象/54声明文件，四D1开发值已核；类别PARTIAL ZIP SHA `a1eb56560e2787d0a0763f30c91bc7aeff96d17e4595be87b7c0020ffe391549`，16对象/14文件；申请PARTIAL ZIP SHA `7d07d61194ee85ee60c946c2b5c6c43a091660c06ca1320ee469a8378f6bbff2`，27对象/26文件，作为FULL请求选择的闭包见证。EX01同一个FULL包选择类别目录分别追加B/C，operations B=gP20y-Y7Ql2VkSbg6cI-LQ、C=INEjWMjPRrKAC_VSb1CjHg均SUCCEEDED/COMPLETED，各12CREATE+1REUSE+3KEEP_TARGET、revision4/gen1。EX02以真实类别PARTIAL/ALL重复同内容，operations B=jkK3XLLPQ4aGW4TKkw4LTg、C=WqHTERSpQ9KG_gUBWRLKjw均成功，各13REUSE+3KEEP_TARGET、changed=false，4/gen1不增。EX03仍用同一FULL包选择申请目录分别追加，operations B=Olk8Uc82R1GVFZHm_P_MZg、C=SGaxUDjpSn2hFPVvUz04Kg均成功，各18CREATE+6REUSE+3KEEP_TARGET、revision5/gen2。六个import实际after计数精确等于原receipt appliedRevision/appliedGeneration，sentinel均保持；每笔保独立intent/dispatch/readback，未知不重放。B重复upload和C申请追加upload均曾多录SHA字符，被本地ValueError守卫拒绝，未产生dispatch/HTTP；随后C缺upload的prepare-plan又在发送前FileNotFound，未形成线上请求。70069窗口的stopped事件和原错误记录保持（bc-ex01-03.finished.json文件SHA `f9d1feabef98bf262311cfe3ec1e43bc2630cfbc01077aad7ba3e2cd7b055d6c`），随后按原正确摘要完成原上传/计划，不是线上重复或版本故障。
- B/C独立键/来源与完整SQL保护：EX01–03后独立只读SQL快照验证每项目12个映射对象、2个非common模块和10个主draft对象，B/C native主键及mapping独立，SOURCE_ID按实际source值保持，源值null才记录原native源主键；真实f_opt_info有SOURCE_ID而无TOP_UNIT，common模块为KEEP_TARGET，未要求虚构列或重写common。`ex01-03-independent-source-id-sql-proof.json` 文件SHA `cfdba132c87096628d1d21f7f272f95c76fb33fe13fde3a75e050f5074757c59`、proofDigest `097c70d76bcbd85b93c7858f4194c8617aea318e442519341a59dffa1a6e637b`；完整85对象digest已核、allSchemasUnchanged=true。`ex01-03-independent-full-database-review.json` 文件SHA `406d787ece53e23654a34e0bd720804a83ee592ff442e2b01461335b417dce39`、reviewDigest `08866fe69bd9716dd066278c2c9c60a8930cefd15c5cae95bd016bc329716947`，第5/6类protectedRowsStrictlyUnchanged=true。B/C本阶段各自合法追加使设计行变化，不宣称whole C unchanged；随后EX04差异阻断/显式确认更新操作已完成，C完整保持及精确正常登录增量已有保存snapshot对照；原最终verify尚未通过，不能宣称B/C全面验收。独立Git故障probe及浏览器验收尚未完成，S15未完成。
- EX04操作层完成与最终verify未通过：EX04已实际完成操作层差异阻断与单key显式确认：UserD仅正常修改B导入类别页，未经确认的原计划只阻断该类别PAGE，未发送其import；确认文件仅1个原kind/portableKey，文件SHA `2c14b063f6ba7104997910a4e12f806b4005bb6a229729d57828375d2d0abe56`。独立新意图单次导入operation `Eae92xkdRASWFhWf9o7Rbg` 已SUCCEEDED/COMPLETED、UPDATE1/REUSE12/KEEP_TARGET3、B revision7/gen3，sentinel保持；readback文件SHA `e9483b615557a9721360e361186f1a16a01e2211b4f75fba1dab5fd82957e953`。保存的bc-ex04-before/after完整snapshot文件SHA分别 `ce52bb075b5c585481b4061391da23cf6c0eaed5599134f1bffc6c6eee649b90`、`9ef4776a7ff5379e509b1eb35e49e9e68a47b8cae9f7380524a243cb8b752900`；纯离线全值比较allSchemasUnchanged=true、C exactRowsUnchanged=true，reviewDigest `9f6f25a67a9b16569bad7c31d7039fc28b730e80c46fe8c92c409f617323f892`。第5/6类比较不是全零变化：唯一保护差异为codefan已有Up2s66wx/local-mysql-version-t01登录行ACCESS_TOKEN和LOGIN_TIME正常更新，beforeRowDigest `834be4dac48e5f05f91656a86b0175d55f805ebd5b666f67a0bbffb1580b8fd6`、afterRowDigest `055196aa5b8e4b6c3d8c17661f86aa04dd20f6e5ae5600f4243df522913a8a5f`，无added/deleted；原行变化明示，不豁免或冒称protectedRowsStrictlyUnchanged=true。最终原verify仍抛ValueError，尚未形成B/C最终验收，具体原因待基于真实native/API/flow诊断；32368已finish，无重复import或授权改值来绕过守卫。
- 独立Git故障probe当前阻点：独立Git故障probe也已开始实际执行，但未到故障阶段：冻结planDigest `0bd0aa74c677177166c15ccb1a4afeb4cc5b09dab1e6410af31ac2863e302231`，隔离8字符项目Vgb81879的setup、初始A FULL snapshot已成功，operation `RpFs8NSZR7SJeGEo78wkNQ` 为SUCCEEDED/COMPLETED/REMOTE_VERIFIED、commit `c54dd6b8babe7c10ad2dca6b8219933447ea6e76`；B module CONTENT正常修改成功。随后原restore-plan明确code611/WORKSPACE_MISSING，原response文件SHA `167c8b1e84bb585c9c2296ccb06841706824c998aa5b121a5e75b5890d16a723`，Restore执行POST0、fault armed0，不能宣称Git故障/DB_APPLIED_GIT_PENDING/retry已验收。原plan/intent/dispatch/拒绝response与初始fixed commit保留，不重放旧阶段。原proxy PID19260经exact Python/原CLI/plan核验且fault.arm/consumed均不存在后已停止，端口19264无listener；未尝试503故障验收。下一工作仅准备完整workspace的新真实fixture，独立app/module/branch/keys/state/proxy与实际baseline，旧项目/票/状态不改或alias，不给旧generation重标。当前仅为进展保存，研发继续；B/C最终verify、独立Git故障闭合与浏览器验收仍未完成，S15未完成。
- Restore原预览拒绝：源Restore原预览明确611/PROTECTION_CONTENT_CHANGED，sourceKey为requestSubmit API `3wpuwktUQniVl-4utZUEjA`，原plan-intent/dispatch/response、登录后完整before及原拒绝后完整after均保留，该原拒绝阶段Restore执行POST为0。`source-restore-preview-rejected-exact-database-proof.json` SHA `e60ead04081f3f77cf58f6f09291b23307f0b1b26b73e9f55122365aa1de4dad`、proofDigest `49299b681e672a2c0a7a3cd6bb3a914bab22fbc281589a3aadc5249395de5bcd`：locotest82表+1视图和testapp两表的所有schema/typed rows精确不变，changedTables空、期间无新login/SQL写。两个snapshotDigest因标签等捕获元数据不同，不能以摘要不同误判数据变化；实际比较的是完整schema和typed rows。该拒绝不是未知写，不重标原任务，也不能写成Restore已成功。
- 旧部署纯离线精确复现：旧已部署JAR5921/corea138纯离线证明 `oa-runtime-diagnosis/final-jar-proof-5921f9fbba93afc0/restore-api-receipt-proof/actual-restore-api-proof.final.json` SHA `051e36752740d8f919b6bf7fcdadb136acd13046851a6729fa110929e83a15ab`：固定D1原生BODY与真实before API两状态各32列经完整PO hydration、实际source.of、NativeKeys.entity、loader定义构造和businessDigest验证，最终业务差异仅publishTime的字符串与Long毫秒类型；`2026-10-03 01:00:50`在实际Asia/Shanghai下精确等于1790960450000毫秒。raw字段、构造时null省略和最终差异分层保存，lastRunTime/nextRunTime的当前null在真实定义构造后两端均absent，不能将它们称为本次611原因；EXT_PROPS候选仅在原native序列化的typedSHA精确匹配后用于PO还原。无普通nullable删除或宽泛日期/嵌套字段忽略。
- Restore实现/保护边界：新实现仅在Restore内部业务比较统一已声明顶层API/page publishTime、flow flowPublishTime的Date表示，API另投影已声明lastRunTime/nextRunTime运行回执；原生BODY/PrettyFormat/SHA、SOURCE_ID投影及原CAS合同保持。API UPDATE从锁后实际existing复制两运行回执，CREATE仍剔入包伪回执；真实DAO测试覆盖非null、混合null及CREATE。原NativeTarget portable锁本就不覆盖publication日期/运行回执及已声明status/audit，不能宣称这类运行漂移被whole-column CAS拒绝；设计字段/sourceId锁内漂移仍拒绝；业务比较函数对未知/null/nested保持严格，不扩大既有.of构造时null省略合同。内部业务比较对不同毫秒值仍不等；原portable锁不承诺锁内publication/runtime时间漂移拒绝。新实现、68项测试和重新部署已完成；真实新Restore的一次POST已到DB_APPLIED_GIT_PENDING，该数据库应用窗口第5/6类完整保持已核，该数据库应用窗口结束时Git尚未完成；后续只补原Git阶段的真实闭合见接续记录。
- D2与下一阶段：随后UserD单会话61216仅将申请页标题D1→D1 D2，正常PUT已confirmed，实际source74/workspace24/generation字符串0；该窗口已finish。Git/Release原操作和四D1 intents仍保留原gen0，未用新计数重标。 原固定B0 release下载已完成；源独占Restore随后也已通过原operation闭合。新部署预览canExecute=true后，原计划一次Restore执行POST将数据库阶段应用：operation `ww8jFGehSIO2kd9Myt4s2g` 首窗口状态NEEDS_REVIEW/DB_APPLIED/DB_APPLIED_GIT_PENDING，source74/gen0仅一次推进至75/gen1，counts REUSE55/UPDATE2。该原窗口19244已finish，其冻结receipt和失败历史保持。修复同阶段artifact证据登记后，独立codefan单会话55079仅一次POST原operation的retries，现真实SUCCEEDED/COMPLETED/REMOTE_VERIFIED；固定前向commit/新head `028ced498fb4692b1fd54395ea1af68f4d8ba9b8`，sourceCommit仍原D1 `ee7821c99500a68e51fae29d7305a25b0289cd40`。原expectedRevision74/expectedGeneration0、input、幂等身份及冻结结果不变；只补原Git阶段，没有新plan、没有再次Apply，source75/gen1没有再推进。新窗口finished文件SHA `29a3918e0f3021caecda81a7985b86fa4cb7e449ca4aacd58ef8733432fcf097`，四项完整严格比较均true；全库除原operation行之外的所有typed rows/schema保持，原input、55项恢复树、3份ZIP和Apply结果保持，正常登录窗口间增量另列，未宣称原before到最终after全部runtime无变化。first窗口仍保持NEEDS_REVIEW历史，two-window证据已核；当前confirmed文件SHA `faa82ad38d018338cfb658a8b48198a70e453d9b3d05c00460cbb201926c7d33`，独立全行比较reviewDigest `a4aae4e0f255585325b36dfe7d8f40a85256c7de39c30fb24d5250d45ab55dba`。55079已finish退出，源服务独占before/after证明齐备；Restore闭合时B/C尚未绑定或导入，随后接续原定REUSE、FULL/PARTIAL APPEND、独立键、已冻结sentinel保护、重复/显式确认更新及独立Git故障验收。Restore已完成；B/C与浏览器验收尚未完成，S15未完成。
- Restore/B0独立远端bare树字节验收：随后另经授权以HTTP_TOKEN/oauth2原凭据provider合同完成独立远端bare只读验收：固定授权GitLab repo的开发分支前后均为 `028ced498fb4692b1fd54395ea1af68f4d8ba9b8`，B0 tag object前后均为 `0c42d8ab981ffb1b600c7adda57ac8401af240da`，annotated tag精确peel至 `99b77375e2558d06f42282d363a808f0332a9e63`。一次fetch到独立私有bare，两次ls-remote核前后refs；恢复提交55文件和B0提交43文件（均含project-manifest.json）文件集合及每个blob逐字节等于原restore/release ZIP，allNativeBodyBytesShaVerified=true。`restore-b0-independent-remote-read-state/verified.json` 文件SHA `a6884fea96efe600109d73abbae01259d779500a709224aca7cdc88855501776`、proofDigest `c45776013fde1754da157ce8a9a45a82d3db024af9ca7b50f8294dd413920a86`；Restore treeProofDigest `fe872288ed5202eecf49efb41b707c9b2ef78736df9136e3f875b8e6b25b63b1`、B0 treeProofDigest `db24d149caa3ed0b8b26420205bcb68ca6fe2f938366d6e923ec1153beb781f7`。仅3次只读Git网络命令、remote writes/app auth/business HTTP/DB calls/direct SQL writes均0；token仅内存env/askpass传递，无URL、argv、stdout或持久token。原dispatch一次、没有网络自动重放；此前B0类型误用PUBLISHED的离线prepare拒绝及旧helper保留，真实冻结类型RELEASE经窄更正后8/8离线守卫通过。
- 同会话已跨至2026-10-03；`f9f873603`（7文件）已推送，十工件实际新preview67GET/0写后均正常发布并独立核齐正式摘要。原failed preview与原completed tickets仍保留，不将域发布当运行验收。
- MySQL实际隔离probe原operation `fdGp2BJJQ66pi0mG8EWreA` 已完成SOURCE_ID占用漂移零写拒绝/原阶段重试恢复、原幂等receipt、旧generation/大小写目标冲突、共享资源旧map并发拒绝；SQL锁仅测试调度，无SQL DML/DDL/OA业务连接。原setup超实际varchar8的确定拒绝核37原生列作用域零残留，保留旧plan后新准确probe IDs完成。TestDB/B/C/OA全部保护hash一致，codefan窗口已释放。
- B/C真实UserD哨兵已完成：页面/节点B `pTocXuv_SnmwgvUFTplxOQ`、C `lgb-jM5DSZigRbiaaN840w`，各page+css单次confirmed并freeze，两项目revision2/gen0，未绑定源资源/未导入，证据 `bc-sentinel-acceptance.json`。manager事实来自独立GET `/app/info/manager/{app}`，不猜运行详情瞬态PM字段。
- OA session 修复已实际完成：九处运行 helper及九处编辑镜像使用 UserInfo.getUserCode；taskScope 的 PageQueryResult/PageDesc 使用实际getter；旧response使用模拟Bean输入的证明不适用真实QuerySql JSONObject，已由上述单API新phase精确改回Map字段读取并保留旧证明。原 codefan 首 PUT 明确403且零效果，原 plan/dispatch/proof 保留；合法 PM UserD 新 plan `d83f565ea622ca7b80bb55c45163ff958ae6e3aa8298795a27327c40ab40e45c` 下六次正常 PUT及六次新票发布均独立确认，原keys/gen0，workspace6→11、projectRevision39→51。最终 raw proof `oa-userd-session-repair-state/final-real-readback.json` SHA `782b65ab960afd76c646dc37968b19f840053157d7f78978bf4461cbf8c4dd80`。私有 publisher 旧entry路径 ENOENT发生于Client前、零ticket/dispatch/POST，失败原文件保留后新准确entry preview/pub成功，不复制旧phase确认。
- 历史失败的 A/B 只读 OA preflight（已修复并通过，原证据保留）：categoryQuery已code0空数组，requestMine明确800/REQUIRED_ANCHOR_MISSING，仍零业务POST。原响应不可变保存 `oa-baseline-state/preflight-scope-anchor-failure-original.json`，摘要 `28e75dff20079ad6e7d59bb42db245c43c79df99dab4d20fe4237de8127ac2d6`。已按实际严格数据范围合同补齐私有query/run SQL锚点及编辑镜像；保留A本人/启用类别与B待办/类别全量原语义，不放宽scope或重放成功发布。此历史preflight失败已修复；其后有效正式B0已按上述摘要冻结。
- freeze-b0私有helper原列GET数组断言已修为完整PageQueryResult，34/34离线守卫通过，真实两表3/11列/S/IDs/service与JDBC unquoted-case-fold证据均已保护保存。formal物理小写与draft请求大写只能按真实driverproof接受，不凭字符串忽略大小写；该helper修复没有重放表发布。
- 代码 `a6079ae7a`（51 文件）与发布路径修复 `f9f873603`（7文件）均已推送 origin/master；两份 task-histories 保留当前外部并行修改且未提交。
- 初始化仅一次：82 表+1原视图、十项核对全true；bootstrap planDigest `352cd7afcfdcac4c8b7ea699e38c7bd92bc16ad77a4809c43dda2a65059c1b81`。不要重放初始化。两库已经有正常测试配置和业务表，不能再按空库处理。
- 新租户 `Tydmpovh`，TestDB/B/C identity `SYKIIOc8S0KWxPoQ4AEXtw` / `lrly6iD3R4SjTYadmkep8w` / `MSytx2QWRh6qQ1R9ZEEFBw`。七账号 actual identity 在新私有 `identity-bootstrap-receipt.json`，密码不输出；新私有 client 拒绝原公司租户。
- 服务 `XUXxHkbcRa6ZzkZ0bmtX4w` 仅TestDB W，冻结 map `{TestDB:"0"}`。类别 draft/formal `rhLX5w_sRom_FSV8SOkyNg` / `rPH06bCfTzZQCY51VDLYNw`，申请 `Uzd4jTskRX2BMbpgJm7BOQ` / `jAY1eHD222z-2EgTC59KWg`，物理两表3+11列已核实成功。读新 `t01-table-live.json`，禁止已成功类别发布重放。
- 两业务 module、角色/成员及 flow context、3 scope/3 M、7 A、正式 MetaRelation、三份原生文档已正常创建/回读。十工件域发布和首轮六API修正时TestDB projectRevision51/gen0（后续真实阶段见上述最新74/0）；B/C哨兵后各2/0。实际十键见 `t01-artifact-bindings.json`，不得重新分配。
- 本机一次成功 commit：stage `locode-stage-mur4fmu5-b858b24ea7924`，previewDigest `2aa9d787bc21496594db53cb155057a2fdd1e2390fae024f02e61837f306772c`，preparedRequestDigest `aacb7d388656fc2adcaa45353e148a1ac94e618d6a84a8ce9d61676e0c630e05`；`resume-t01-stage-commit.json` completed/replayed=false/10committed/published=false/workspace1→2/gen0。前一本机preview因同账号登录使原认证失效，commit未调用、0写；十键未落库和workspace1/gen0只读证明保存在 `readonly-stage-aborted.*.json`，重新preview沿用相同十键，不改generation。原公司未知stage仍保留。
- SOURCE_ID core安装/API重新打包、pnpm frozen install成功；新独立app-home API PID13660已完整Started，七账号及5173认证代理验证通过。登录同账号会替换原session；交互stage/publish期间不可另行并发登录codefan。PID仅历史记录，停服务先核实际命令。
- 原发布preview40GET/0发布POST的三page引用误报已修：SDK使用既有context-aware校验，25/25定向/typecheck通过，缺失/403/网络错误/跨项目/方法不符无写拒绝。原failed preview保留；严格核独立0写证据后新preview67GET/0写，十原tickets正常发布完成。随后六API运行修正使用独立新票，新旧所有成功/失败记录均保留，不重发已完成票。
- 新Git配置revision1，开发 `dv-version-local-t01-20261002`、发布 `dv-release-local-t01-20261002`、tag前缀 `dv-local-t01-`；远端读及上述FULLDRAFT/正式B0产品commit/tag已实际确认，release ZIP完整下载验收已完成。私有 `version_acceptance_runner.py`、`db_baseline.py`、`bc_append_runner.py` 以最新usage/原intent为准；20项版本runner离线通过不代替线上。
- 接续：OA18步与完整第5/6类基线已完成；从原固定B0 release完整ZIP下载已验收；源独占Restore原operation已完成Git-stage retry闭合（原sourceCommit仍固定D1 SHA，前向commit028ced498fb4692b1fd54395ea1af68f4d8ba9b8）、完整5/6/独占证明已核→B/C绑定REUSE及EX01–03 APPEND/独立键/哨兵/重复已确认→EX04差异阻断/显式确认更新与C保存snapshot完整保持已核→接续最终verify失败诊断及严格运行增量报告→原阶段Git故障重试与产品远端验收。MySQL竞态已实际完成；Git pending独立probe已实际setup及初始A snapshot，原restore-plan611/WORKSPACE_MISSING、fault未armed/Restore执行0，尚未验收。D1和B冲突页正常草稿PUT须显式UserD，版本/Restore保持codefan；同账号登录替换session，Restore前后完整DB快照用单一登录窗口，正常登录增量单独报告，不豁免旧行变化。每个新VERSION阶段读其真实baseline，不重贴旧generation。当前B0/四D1/FULL Git与正式tag已确认，release下载已验完、Restore原Git-stage retry已闭合且source75/gen1不再推进、B/C的EX01–03已确认，EX04操作已完成但最终verify未通过，S15未完成；既有浏览器安全拒绝不可绕过，实际UI验收未验证。

## 原暂停交接（保留历史）

用户最新指示（2026-10-02）：因频繁上下文压缩，现在暂停研发，提交并推送本任务代码与文档，整理新会话首条提示词。已停止新业务写入；只收尾在途请求的只读核实与交接。不自动创建新会话。两份既有 task-histories.md 均保持原样并排除提交。

用户已明确批准在开发平台 locodetest 创建隔离 TestDB/B/C，并使用专用 test 库存放 OA 业务表；不再等待测试位置决策。代码检查点 `12746d1af`、`6c36664e4`、`76fdd8cba` 已推送，本次暂停提交以 Git log 为准。三类版本 DDL 已实际应用于 locodetest，当前 Java17 API 使用 local-mysql/H2 session 在本地 8080 部署，7 账号登录通过；结构化 generation header 的 XSS 转义缺陷已修复，20 项 Java 测试通过并重新部署。MCP 页面模块归属修复的相关 80 项测试及 type-check 通过。TestDB 模块、角色、用户角色、流程上下文、资源和 Git 配置已真实创建，类别表发布已由只读回读核实成功；申请表和十个 OA 工件尚未真实提交。完整 MySQL B/C、真实恢复及第5/6类运行基线、产品远端 commit/tag 与浏览器验收尚未完成，不能称一期交付。**以本页及[交接记录](session-handoff-20261002.md)为当前事实入口**；[新会话首条提示词](next-session-prompt.md)用于恢复研发。历史切片结果按当时记录保留，各轮有重叠，不代表当前全仓通过。

## 先读及用户确认

先读根 AGENTS.md、本记录和[当前进度](project-version-and-release-progress.md)。修改现代前端前读 locode-www/AGENTS.md。按需读[实施计划](project-version-and-release-plan.md)的 S08/S11/S12～S15、[方案](../Description/project-version-and-release-design.md)、四份 S01 合同、[写入口审计](s08-write-gates-audit.md)及[架构背景](../../platform/Description/architecture.md)。不要重做全仓审计。

- 一期管理第1～4类；第5～6类运行/业务数据不进包、不在恢复/追加时改动。
- Git保存、同项目恢复始终FULL；正式发布以已发布页面/API/流程及表元数据为准。开发内容和固定发布包可整体/部分导出，包可部分追加到现有项目；同包分别导入B/C主键独立也是一期验收。
- 产品无SSH，只HTTP/HTTPS Token。用户最新已授权业务代码提交并推送配置的代码 origin；这不改变产品 Git 传输能力。真实测试Git写入按隔离方案。Git远端不可达可记录跳过，仅实际访问必要时才检查VPN。
- 未上线，不加历史兼容、别名路由、旧格式读取或双实现。不合目标的接口可直接改造/删除，合适的已有实现优先复用。
- Git保持数据库原生JSON对象，最多JSON↔文本，不用业务codec、不拆React源码、不转换正文字符串；只有导入按声明类型/路径换主键及引用。
- 所有文件JSON，包括workspace其他JSON、表结构、元数据和manifest，统一Fastjson2 PrettyFormat。Git/ZIP使用同一份美化后的字节及SHA；内层字符串不二次解析。内部紧凑摘要不属于文件出口。
- workspace保持IDE层级和名称；非JSON文件名的原生JSON BODY追加.json，例如sample.page.tsx.json。固定.locode目录放workspace本身、节点、配置等。
- 控制投入，不新增后台worker、租约/自动恢复、跨标签协调等二期框架。已授权工作持续推进，只有必须用户决策才询问。

## 工作树、环境与秘密

- 仓库 D:\projects\centit\locode-platform，分支 master，检查点 **12746d1af**（305 文件）、**6c36664e4**（38 文件）、**76fdd8cba**（35 文件）已推送代码 origin/master。本次暂停提交的最新 SHA 以 Git log 为准。不要 reset/clean/重新检出，勿漏未跟踪实现。
- document/metadata/process/task-histories.md 是无关用户修改，保持原样、提交排除。版本任务的task-histories也有既有修改，两份历史均保持原样、排除提交，不为清空格整文件转码。
- 未pull/sync/切分支。当前Java17 API PID25944、http://127.0.0.1:8080/apis，使用local-mysql（领域MySQL、session H2），最新JSON header修复已双阶段构建部署。旧PID13204/1192/29184已停止；首次失败启动遗留的13548也已核实停止，解决其占JAR导致的打包失败。每次停服务前仍须核实当前实际PID/命令。流程定时任务关闭，不启动已删除5180独立IM。
- Java17路径 C:/Program Files/Eclipse Adoptium/jdk-17.0.18.8-hotspot；Maven3.9.8，本地repo D:/appdata/maven3/repo。Maven由根代理统一执行，防止代理争用target。
- 前端依赖此前正规修复，当前部署前又执行 pnpm install --frozen-lockfile 成功，58workspace，锁文件未变。不手工删/重建junction。
- API打包前核实并停止现有后端，先core reactor install再API package。pull/sync/切分支后重启还必须按AGENTS安装前端依赖。skipTests打包不算测试通过。
- 秘密、DB备份、日志在受ACL保护的 C:/Users/codef/.locode/version-work/2026-10-02/，包括git-token-input.private、git-credentials-key.private、db_connection.py、local_api_client.py。安全读取即可，不输出、不进文档/提示词/Git，不再让用户重复提供Token。
- 测试HTTP clone URL为 http://gitlab.centit.com/gitlab/ctm/projects/testlocorepo.git，曾只读验证项目703/main/读取权限；无远端commit/tag/push验收。
- 开发/平台MySQL为192.168.134.250:30308/locodetest；原89项目含隔离probe，本轮另外真实创建TestDB/B/C。有权5项目S02配置迁移已做，其他83保持不变；Git配置DDL已应用。
- **operation、import_mapping、release三个20261002新DDL已在真实库应用**。先只读预检/私有备份，克隆原结构的隔离演练中每脚本执行两次后才实际迁移；原89应用身份/计数和原版本0行保持，没有回填83项目。私有实际备份为 schema-applied-20261002-205454-009e49a8，隔离演练为 schema-20261002-205100-4bc106e1，均在上述private目录。MySQL8.0.30，max_allowed_packet50MiB；不能把256MiB包上限当实际DB传输容量证明。
- 隔离配置probe DVConfig_20261002真实HTTP配置验证通过，最终清凭据/禁用Git；不是TestDB/OA。测试扩展未知字段不可假定已分类可导出。
- 用户已批准在当前locodetest平台创建TestDB/B/C，已执行；专用业务库192.168.137.63:30308/test可创建/删除测试表。测试账号可用document/model-design/process/test-ontplogy-case.md中的现有账号。TestOnt01/02只作为既有对照，未覆盖其资源或项目。T01真实准备状态见下节。
- 浏览器曾被协议安全策略拒绝读取本地页面，未绕过；不能换浏览器/CDP/raw UI绕过同一拒绝。这是当时历史；本次用户授权后同一既有 IAB tab正常读取，无协议拒绝，实际只读结果见最新UI切片。DOM单元/API验证仍不等于实际UI验收。

## 实现及验证

### S03～S10 核心保持

ProjectSnapshotManagerImpl、DatabaseLoader、ProjectArchiveIO 和 manifest v2 保持原生 FULL/PARTIAL、typed 引用、依赖闭合及统一 PrettyFormat。旧 codec/artifact-index/源码拆分已删除。FULL 保存实际 workspace 文档原始 docContent 和原生节点，PARTIAL 不带全 workspace 覆盖体；恢复重建控制，不执行来源 outbox/archiveSources。

GitRepoManagerImpl 采用 identity/仓库地址定位 bare repo、物理锁、完整树内存提交、40 位 SHA、HEAD CAS、固定 tag、非 force 推送；无 checkout/reset/pull。冷仓库获取仅 HTTP/HTTPS Token 原远端对象，FULL原生身份/租户/类型验证后推进私有refs/locode-cache，刷新不改本地branch/HEAD；冷写从原远端head向前创建本地CAS。读/diff只返回manifest管理树，写保留非管理普通文件并拒绝碰撞。ProjectGitManager 有冻结快照/历史/原文/diff、持久 ZIP 及原产物重试；Release/Exchange 有正式包发布、CURRENT 独立 Git 交换和固定 RELEASE 部分选择。S03～S10 曾集中 159 项全通过，本轮未全量重跑；不代表当前全仓或实际环境验收。

新接口在 `/app/git/{applicationId}/...`、`/app/version/{applicationId}/...`。后者已有发布、导出/上传、导入计划/执行、恢复计划/执行及操作查询/重试；RESTORE 重试按原 operation 分派，执行严格七字段。

### S08 当前列明实际写入口已接线

- 共同 App 行锁、原 identity/generation/权限、同平台事务 scope：CONTENT 一次 revision+1，VERSION 一次 revision/generation+1，REUSE 不计数。嵌套不能扩展 App 或升级模式，并重新检查本次资源配置权限；BIGINT 按数值比较，已测大于 JS 安全整数的值。
- Workspace commit/reconcile、持久 outbox、页面/API/流程/ApplicationDocument 26 写入口、资源绑定与 migration 分块，均保留原代数。设置、Module 三写、FlowModule 十二写、OptScope/I18n 各三写及 ontology 六写已接。定位在 App 锁前 NOT_SUPPORTED，锁内重新核真实原键归属；H2 不是 MySQL read-view/gap/collation 证明。
- Role/RolePower 六组实际写使用 `X-Project-Generations`。租户全局角色锁实际租户全部 App，任一未迁移 App 拒绝，不自动迁移。只给真实受原生 A/M 权限、Flow RO 或 ontology policy/propertyRule role 引用影响的 App 计数；UserRole 为运行配置。新增真实角色/应用 writeState GET；前端授权读取时冻结 map。
- `ProjectResourceWriteManager` 覆盖 table/meta 增改删、批量列、回退、发布、结构同步及 relation 旧、新端点。按实际服务及绑定 App 集合锁 App→服务→表/meta/relation，重核原租户/权限/归属；只实际改变服务所关联 App 计数。基线 GET `/res/service/{serviceId}/write-state`，写入必需 `X-Project-Generations` 的 canonical string map，发送时不 GET。资源关联建立/移除也锁同一服务行；原生 LOB 参与摘要，成功或异常回滚后清缓存，防未提交内容泄漏。
- `updateViewSql`/`updateFromSql` 仅内存解析，不是 DAO 写。metadata 发布预览已删除 GET 自愈写；明确受门禁发布后才变 S。已有 DECIMAL precision 和缺失 PK 发布行为保留。正常发布仍有平台外 DDL 副作用，恢复/导入不调用它。
- 当前对应 Structural3、Ontology3、Resource5、Role5、Gate16 和 typed dynamic references4 均通过，详细集中轮见下表。Restore 编排/路由已接并有定向验证；S08 尚未完成真实环境跨入口验收，不称全部设计操作已上线安全。

### S11 导入收尾

- 原 Plan/DraftSource/DraftWriter/Apply/ImportManager 已接真实追加事务、typed 证明、原 mapping CAS、一次计数和 DB_APPLIED。计划八字段不变：uploadId、selection、targetDirectoryId、moduleBindings、resourceBindings、confirmedUpdateKeys、expectedRevision、expectedGeneration。执行五字段为 planId、fingerprint、idempotencyKey、expectedRevision、expectedGeneration。
- Apply 原七项已通过；fixture 补正常 tombstone 字段后，H2 DOC_CONTENT 改为真实 longtext 对应 CLOB，assert 对照捕获的完整原 tombstones，未削弱生产校验。真实 Configuration DAO 两项通过。
- 新增同一原生包分别真实规划并 apply B/C 的 H2 用例：模块/目录独立分配主键、真实 DAO/映射提交、各自一次计数、未选 sentinel 保留。资源授权证明仍是 fixture seam；仅是该范围的 H2 证据，不代替完整 1～4 类 MySQL/UI B/C 验收。Apply 现八项最终全通过。
- ImportManager 编排仍 NOT_SUPPORTED：相同幂等键先返回原操作，DB_APPLIED 重试只补回执，不重落库。APPEND 不删除未选内容、不扩大源包 W 授权、已有共享表/关系绑定只能 REUSE。

### Restore 原键事务、准确结果冻结与持久编排已接

`ProjectRestoreApplyManager/Impl`、`ProjectRestoreDraftWriter` 已编译。最新 H2 16 项全通过：同项目原键 CREATE/UPDATE/REMOVE/REUSE、普通草稿与 workspace 控制重建、一次 revision/generation、真实 DB_APPLIED 日记同事务、日记后异常完整回滚及原计划重试；保护包/目标漂移拒绝、真实 UserRole/正式模块/共享表阻断、来源新增绑定不能证明已有未授权表、先证明旧表再移除资源关联；仅 archive workspace 控制变化不制造业务变更，锁内配置 revision 严格复核。

`ProjectSnapshotManager.captureInVersionTransaction(appId,user)` 是内部 FULL DRAFT 采集入口：MANDATORY、要求已有 VERSION scope、复用真实 loader/assemble；markChanged 后按 gate.projectState 预计计数采集，读取自己的未提交原生正文。已在实际 Apply callback 内使用，并把准确 UTF-8 tree/树摘要/捕获计数与 DB_APPLIED 同事务存原 operation CLOB。普通 metadata/result 限额保留，大树不可变并受统一包限制；公开回执隐藏树/路径。原 capture 继续 REQUIRES_NEW 一致性只读，不能用它采未提交恢复结果。

`ProjectRestoreManager/Impl` 已固定历史 SHA、源/保护两包及配置/仓库 key/HEAD，先持久两包再实际 TX；DB_APPLIED 后以确切恢复结果创建 ZIP 和前向 commit。Git 失败派生 DB_APPLIED_GIT_PENDING，重试只补原产物/原 Git 阶段，不再次恢复或采后来编辑。已有树损坏、已登记 ZIP 缺失/损坏及配置/generation/HEAD 漂移拒绝测试；数据库事务没有 ZIP/Git/文件 IO。合同、公开路由、恢复预览/显式确认、基础双 SHA diff 与真实 clean replacement 已同步。未知回执仍保留原身份和冻结；恢复 DB 已应用与 Git 待补分开呈现。

### 前端与 MCP

- 版本工作台入口95和 Git/发布/导出/导入四页签保持；新增明确更新确认→用原 revision/generation 重新预检、逐对象动作及原操作状态核对。只有确认 FAILED 且未应用才允许结束本地 pending。已修 Git 状态读取与快速切换原文竞态。
- 真实 `withProjectReplacement` 已接 shell/VFS/editor/preview：POST 前 clean tabs、maintenance wildcard、持久 outbox.recover/冲突校验；DB_APPLIED 原回执 generation 校验后 snapshot 读取、IndexedDB CAS 原子替换正文/节点/代数，关闭 clean 文件 tab，保留工作台。原回执重试不重复替换；unknown/刷新失败冻结并保留原幂等信息。
- 成功 replacement 后轮换 native DB client/context epoch，旧异步任务保持原 client/map；新宿主读取建立新基线。资源读取响应跨 replacement 拒绝；缺实际服务/App 基线或旧、新端点证明，发送前拒绝且不发 GET 补值。Role、ontology 活动前端也已接原冻结 header。
- 前端 App.tsx 已确认完整并通过 Prettier；未恢复旧文件。API 过期 tracked context.js/index.js 保持删除，TS 为实际入口。
- MCP 剩余 stage fixture 按当前合同修复，generation/共享 map/receipt 保护、意义测试、README 与活动 skills 已同步。最终 **627：626 通过、1 既有跳过、0 失败**；typecheck、目标 Prettier、diff 检查通过。首轮 Windows stage lock EPERM 单独重跑通过，最终全套无该失败，没有放宽锁。
- 包外文件、资源/关系typed原键、精确版本及明确更新确认已接并测试；RolePower tuple明确区分roleCode和roleCode+optApiId。在线Locode旧gitlab-sync注册和可写删VFS adapter已移除，独立OAuth工程用途保留。实际浏览器/完整联调仍缺，不将源码/DOM测试当页面验收。

## 本次实际验证

Java 均 JDK17/UTF-8，Maven 显式 `-DskipTests=false` 与 `-Dsurefire.failIfNoSpecifiedTests=false`。root 统一运行；各轮有重叠，不汇总为最终全仓总数。除 MCP 外日志均在上述受保护 private 目录。

| 日志/切片 | 实际结果 |
| --- | --- |
| s08-s11-current-compile.log | core reactor 全源码 compile SUCCESS；随后测试编译覆盖本轮新增源码 |
| s11-apply-config-current-retest.log | Apply7 + ConfigurationDAO2，9/9、0 跳过 |
| s08-c-gates-final-tests.log | Gate14、Role4、Structural3、Resource5、资源绑定/原 Manager12，38/38、0 跳过；Gate/Role 后续新增以最新轮为准 |
| s08-metadata-current-retest.log | MetadataLayersH2 42 + Receipt1 + Index9，52/52、0 跳过 |
| s11-bc-s08-ontology-current-tests.log | Apply8 + Ontology3，11/11、0 跳过 |
| s11-restore-gates-final-tests.log | 当时35项中 Restore10/typed references4通过；Gate1 assertion、Role5 schema fixture失败，已修并重跑，不称该轮成功 |
| s08-gates-snapshot-final-tests.log | Gate16 + Role5 + SnapshotManager14 + DatabaseLoader7，42/42、0 跳过 |
| s11-apply-restore-config-final-tests.log | Apply8 + Restore13 + ConfigurationDAO2，23/23、0 跳过 |
| core/target/mcp-generation-final-tests.log | 627：626通过/1既有跳过/0失败；typecheck通过 |
| 前端定向 | shell7文件192通过；最后 native client/shared gates34再通过；editor-ui55、preview45、core/IndexedDB11通过；API18、permission88、授权binding24/host1、本体123通过（部分重叠） |
| 前端静态检查 | shell/preview、API/admin/permission/ontology等相关typecheck，23个replacement相关文件及11个授权相关文件Prettier通过；范围diff检查通过 |

此前三项 dev origin 失败已修复：本地 VITE_APPLICATIONS_ORIGIN 泄漏与非直接 import.meta.env 读取绕过测试变换；直接读取、显式隔离及两项优先级回归共 23/23。之后正确整包发现缺 FILE_TYPE_EXTENSIONS 的 mock suite 和漏 captureDatabaseGeneration 的参数断言，已补完整真实导出和原请求合同。恢复提交时 shell **43 文件/726 测试全部通过**（maxWorkers=4）；日志 `C:/Users/codef/AppData/Local/Temp/locode-s12-full-shell-20261002.log`。无需用户改环境或本地配置。恢复两轮 Maven 各 31/31，日志为 `restore-durable-tree-current-tests.log` 与 `restore-orchestration-current-tests.log`。后续最新修改仅补相应定向测试，未再声称shell整包或全仓Java通过；fixture没有通过削弱门禁解决。

### 最新连续收尾及实际部署验证

严格 no-op 已贯通后台和真实VFS：已知IMPORT/RESTORE DB_APPLIED、changed=false Boolean及原 expected/applied revision/generation全部吻合才释放clean guard，不重新读snapshot/adopt代数/关闭tab/轮换client。未知、缺字段、错类型或矛盾证据继续冻结；Git待补保留原operation marker。所有有变化的replacement继续要求原代数推进。

| 最新证据 | 范围/结果 |
| --- | --- |
| git-cold-restore-current-retest.log | Cold9、Git原生5、Restore编排12，共26/26、零跳过 |
| git-release-exchange-noop-retest.log | GitManager4、Release H2 7、Exchange5通过；本轮新no-op fixture错误已在下行纠正重跑 |
| operation-noop-current-final.log | Operation Manager10/10、零跳过，包括显式Boolean与原计数公开投影 |
| S14定向 | shell binding/VFS42/42，preview导入UI/registry/hook/adapter35/35，最后RolePower复合键DOM计划7/7；相关typecheck/Prettier通过，计数有重叠 |
| 应用构建 | shell/preview production build成功，仅已有chunk警告；在最后RolePower tuple小修前，之后已做7项定向及preview typecheck/格式检查 |
| SQL表达式回归/真实演练 | 23断言通过；保留精确CHECK语义，只规范实际MySQL反斜杠引号呈现。三脚本隔离执行各两次通过，7临时对象0残留 |
| 实际DDL/部署 | 三脚本已实际应用；core install/API package成功（skipTests非测试证据）；pnpm frozen install成功，新API PID1192 |
| 实际HTTP | 原授权登录，probe直连及5173代理12 GET通过；原键NOT_FOUND不算真实回执。Restore分支名/残缺执行、设置写缺generation拒绝且计数/名称保持 |

没有执行真实项目恢复/导入/发布、产品远端commit/tag或OA/B/C操作。上述本地probe与H2不替代这些验收。

## 暂停后的恢复顺序

用户明确要求当前暂停；本节供下一会话恢复，不在当前继续研发。详细最新起点见下节及[首条提示词](next-session-prompt.md)。

1. 读取AGENTS/本交接/当前进度，检查Git状态和真实服务；保留两份历史及所有私有记录。Apply/配置DAO/MCP/clean replacement/Restore持久编排已完成当前源码与定向验证，不重做审计或接线。
2. 先读`t01-table-live.json`核对类别发布证据，不重放已完成发布；只继续未创建的申请表。正常表发布有外部DDL，恢复/导入不可调用它。
3. 核齐正式metadata ID、实际scope字段容量/A-M权限、文档和原workspace baseline；修正私有stage入口错误地址后只读preview原十工件，审核冻结请求后原stage提交/回执核实，再正常发布/运行。
4. 建立完整B0/D1和第5/6类运行基线，TestDB源正向Restore先在独占服务时验收。之后准备B/C绑定、同包部分追加、各自主键和未选sentinel；不提前绑定B/C使源表恢复变共享阻断。
5. 完成MySQL竞态/故障原阶段重试、HTTP Token产品远端前向保存/tag/下载及浏览器验收。浏览器安全策略拒绝不可绕过。源码/离线/mock/H2/登录代理不等于这些验收。

## 暂停检查点：真实 T01 准备、H2 session 与 header 修复（2026-10-02）

本节覆盖前文较早“无TestDB/仅离线/PID1192/等待位置答复”的状态。用户已批准当前平台创建隔离项目，随后因频繁压缩明确要求暂停研发并提交推送；已停止所有新写，只读核实在途发布后各代理已停工。暂无必须由用户决策或手动执行的事项。

### 数据库、session 和本地部署

- 版本schema隔离演练及真实迁移使用开发库 **192.168.134.250:30308/locodetest**，不是专用test；operation/mapping/release三DDL已应用，原89项目行及原版本0行保留。
- 专用业务库 **192.168.137.63:30308/test** 两次实际连接验证通过（MySQL8.0.30），允许测试建/删表。其原6空表+3视图已备份并最终证明DDL/行摘要不变。3视图原查询已有1356错误，不修既有definer/依赖。实测建表、UTF8、事务insert/update/rollback与精确probe清理通过。期间发生TCP/SQL超时，最终两库只读连接又成功；不能声称链路永不重置。
- 用户明确允许H2保存session。新增 `locode-background-apis/src/main/resources/application-local-mysql.yaml`：关闭session Redis，使用现有H2SessionPersistenceConfig；本地Redis rate-limit也关闭，流程定时任务关闭。领域JDBC仍是locodetest，生产默认配置未改。实际H2文件位置 `D:/projects/RunData/locodeHome/dbs/locode-sessions`。
- 当前API **PID25944**、**http://127.0.0.1:8080/apis**；5173代理 `/apis/locode`。7个现有账号真实登录/currentUser/loginInfo/userPower通过；最后UserD代理与TestDB查询通过。core安装/API重新打包成功，skipTests不算测试；此前正规pnpm frozen install成功。停服务前须重新核实际PID，不把PID当端口。
- 首次H2启动的MySQL握手EOF使13548启动失败但仍占JAR；已核实停止。29184随后成功，再因header修复重建替换为25944。打包一次rename失败后清理已确认失败JVM并重试成功，不影响其他Java进程。

### 已真实创建的对象

| 对象 | 已存事实 |
| --- | --- |
| TestDB / B / C | 均在租户Toftxj8v，PM UserD；identity分别Ss0PwEnzQviyzayuRcTodw / DQtkiA7rR8Ss7qfMzcqOFw / F2NW7NYjRumZAM8j369EXg；generation创建为0，本轮只有CONTENT写，尚无VERSION操作 |
| TestDB模块 | common TestDB_common；类别wLBQmRWxS7ml-MuBN19yPQ；申请审批1QuNM-HzROi-jlx-8AjRAw |
| 项目角色/成员 | applicant R5g25tjpve、approver Rv9cj4fen5，UserA Urlk7ejo和UserB Uscubjwi按正常UserRole已分配；A/M权限及scope尚未创建 |
| 流程上下文 | request模块已创建dvOaApprover业务角色和leaveReview阶段；NodeInfo的BJ不是FlowRoleDefine字段。workTeam固定UserB，无真实流程实例 |
| 专用数据服务 | GMNv2cAOQp2jqIdX6zEuKA，连接专用test；正常testConnect与create成功，仅TestDB默认W绑定。B/C未绑定；TestOnt01/02未覆盖 |
| TestDB Git配置 | configRevision1，HTTP testlocorepo；开发dv-version-t01-20261002、发布dv-release-t01-20261002、tag前缀dv-t01-；最新连接READ_VERIFIED/VERIFIED，branchCount1，两隔离分支未存在、写NOT_VERIFIED，无产品远端commit/tag |
| 类别表 | 草稿L024uyIoRLKwsJi0YQ8BRw，正式metadata twJq9Y_AeqDc9ClRdTiISQ，publishStatus S；物理dv_oa_leave_category，3列CATEGORY_ID varchar32 PK NOT NULL、CATEGORY_NAME varchar80 NOT NULL、ENABLED varchar1 NOT NULL；正式propertyName为categoryId/categoryName/enabled，验证code0 |
| 申请表 | **未创建**：create从未发送，草稿/正式/物理均无；下一会话只继续它，不重建或重发布类别表 |

类别发布使用真实preview及原fingerprint；客户端60秒超时后，后台实际完成。已只读核实草稿/正式/物理，并将原pending转confirmed-readback，**没有重放publish**。正常平台建表具备外部DDL副作用；版本恢复/导入不可执行这种发布。

### 本轮代码修复与验证边界

| 变更/验证 | 结果 |
| --- | --- |
| 结构化header | 实际 `/res/table` 首次返回611，原因XssHttpServletRequestWrapper转义JSON引号。现在仅case-insensitive X-Project-Generations保留raw，由ProjectWriteTargetResolver严格解析；其他文本header/参数仍HTML转义 |
| Java定向 | `ProjectGenerationHeaderFilterTest,ProjectWriteGateManagerH2Test` **20/20，0失败/0跳过**；真实filter chain、非法/缺失map、大BIGINT、普通XSS行为均核对；随后重新部署，原冻结TestDB:'0'创建/发布实际成功 |
| MCP模块 | page/mobile/React page不再丢显式或原owner moduleId，原PageDraft与持久preparedRequest保留；相关4测试文件 **80/80**、type-check、4目标Prettier通过。原跨代拒绝、准确POST、未知原回执恢复回归没有放宽 |
| MCP历史全套 | 前一检查点627中626通过/1既有跳过；本轮只重跑相关80，不宣称最新全套MCP已再跑 |
| OA私有正文 | 三页/六API/单步flow共10份真实native草案，统一validation true/0 issues、离线HTTP0/写0；Gateway引用及11 VM/stub检查通过，未运行真实Nashorn/API |
| 私有stage入口 | guard mock31/31、十工件native模拟preview1/1（10upserts/4directories/owner/正式metadata引用/不可变原请求）；均模拟边界，真实stage/commit/发布/运行未执行 |
| 整包前端 | dev origin三失败已修，定向23/23；Restore提交时shell43文件726全过。本轮后续更改只定向测试，不宣称最新整包/全仓通过 |

私有stage helper尚有明确错误：`stage-t01-artifacts.mjs` hardcode **127.0.0.1:1192 + /locode2/api**，误用了旧PID；未真实执行，下一会话须先改为实际 **127.0.0.1:8080 + /apis** 并同步私有usage/guard。这不是产品源码缺陷。context尚缺实际baseRevision、正式申请表ID及confirmation；bindingsReady=false严格阻断。修正地址和填写baseline是新工作，不可借此给原未知/过期任务换generation。

### 私有材料与精确恢复起点

唯一私有根目录 `C:/Users/codef/.locode/version-work/2026-10-02/`，有ACL。凭据、tokens、密文、DB备份、API payload及日志不提交。用户账号来源为仓库 `document/model-design/process/test-ontplogy-case.md`，不要在新文档复写密码。

- `t01-table-live.json`、`t01-table-readonly-reconciliation.json`、`t01-category-formal-columns-final.json`：类别完成证据/原超时、request未发；原冻结service map仅TestDB:'0'。
- `t01-table-payloads/request.post.draft.json`、`column-readback-expectations.json`：申请14列；native fieldType string/decimal/datetime，U/N为UUID32，days decimal(8,2)。不能按旧意图S/N/D或UUID22生成。
- `t01-live-state.json`保存创建时回执，projectRevision会因后续CONTENT写增长，不能拿其旧revision当实时baseline。`t01-artifact-bindings.json`保存已分配十工件原键；**不重新分配**。其中source资源正式ID/baseRevision/confirmation仍需补齐；`t01-module-role-live.json`、`t01-flow-context-live.json`、`t01-user-identities.json`有实际回读。
- `t01-artifacts/`：10份JSON、validation evidence、stage-t01-artifacts.mjs和stage-entry-usage.md。MCP目录运行 `node --import tsx <私有entry> --help`/`--offline`；真实preview只通过stdin接受认证与原冻结事实，审核同一预览后原stage commit。不能把离线或mock通过解释成可运行。
- `db_connection.py`及`test_db_connection.py`用于两库；`t01_api_client.py`支持headers/代理和既有用户登录，返回包装与错误严格核对。服务密码仅在私有已建资源中；test用户粘贴的尾部HTML空格已按实际认证解决，不需用户再提供。
- `project-generation-xss-filter-tests.log`、`h2-session-auth-preflight.json`、`json-header-deployment-smoke.json`、`json-header-core-install.log`、`json-header-api-package-retry.log`、`json-header-backend.stdout.log`保存本轮证据。

恢复后：先读现有receipt→完成申请表→核实际OptDataScope列容量（注解16而生成UUID22，不猜/截断）和A/M授权→准备原要求文档、冻结真实workspace baseline→修私有入口地址、预览/提交10工件→正常发布并执行OA建立第5/6类基线及B0/D1。源正向Restore先保持TestDB独占业务服务，之后才准备B/C REUSE绑定/追加/独立键/sentinel。不要重做已完成S08/S11编排、重新采旧操作、提前共享资源或发送时GET新generation。
