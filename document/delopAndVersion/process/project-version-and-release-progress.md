# 项目版本与发布实施进度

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

## 当前暂停检查点与阶段入口（2026-10-03）

用户已要求暂停研发；本次仅收束证据、五份文档及提交推送。浏览器和现有Java/Vite服务保留，没有pull/sync/切分支或重启。本段覆盖下方旧“研发持续”时态；此前R7及5084记录按原字节保留。

权威S0～S15状态、一期必须/二期建议及严格证据见[精简检查点报告](s0-s15-checkpoint-20261003.md)；完整可复制内容见[新会话首提示词](next-session-start-20261003.md)。仅用户在新会话继续授权才解除暂停，不自动创建新会话；下一会话先读短报告和最新顶段，按需查旧历史。

最新夹具Uif90ce2为rev8/gen1/ws5/config1/dev9f773…；整项目Restore原ib8一次回执成功，但Page/API草稿publish_time源null未应用，严格目标验核FAIL，S08/S15仍PARTIAL。首工作为后续最窄语义修复及独立新意图验核，不能重放success或改变单文件导入元数据合同。

暂停文档提交前代码HEAD为3da8（外部tab样式）；本功能a30及此前017d/高度1d均已推送，本次最终文档提交另核实际Git。两份task-histories及全部其他工作区内容保持，绝不回滚/暂存/提交histories；本轮没有新增代码修复、测试或业务写。

## 最新进度：R7 正式版本发布已验，S15 仍部分完成（2026-10-03）

本段优先于下方旧记录。前一三文档提交 `5084ca6e6ff6122fe7a70022c9e2bd627a76725d` 已推送，新读远端master与当时本地HEAD一致，私有 repository-docs-push-5084ca6e.succeeded.json SHA `697b901dbd0535195e963e0b6c742ee11fbd8783a906c6a75c91fb69703fef9f`。该提交的原标题及全部旧suffix按字节保留；后续代码/文档提交的同步状态另核实际Git。两份task-histories保持原样且排除提交。

下载验收继续分列：用户系统浏览器的单页/单JSON及导出ZIP为用户报告PASS，本机尚未独立核路径/字节；工具IAB原6064字节canceled/0Bytes、无complete/path及原因未知保持独立NOT_VERIFIED，不能认定安全拦截。普通设置已确认完成；新TNMo预检已关闭，Download.click从未派发，不再继续下载代码调查或重试旧下载。

独立R7 release实际UI预检9对象/7payload/8依赖，只包含正式Page/API；Flow仍version0及其fileNode明确排除，不等于Flow发布。新意图明确确认一次，operation `VlQHqOiOQkG8-oOKmwG8rw` 为SUCCEEDED/COMPLETED，remoteVerified=true、dbApplied=false；version `fEOXX9hnSFevkGrg6Gxzaw`，固定发布commit `c547437b604390ff41a3aa2994d93a8ad0151357`。tag `s15-new-ui-f90ce2b9d638-S15-UI-FIRST-20261003-R7-b1cfc24f` 的object为 `884f2856b3f16d14f51c60ac3a181adab9541fce`。不得重放此次成功发布。

完整后审 `s15-ui-first-release-20261003-rev7-review-state/release-independent-proof.json` proofDigest `9beb5dd07220e363dd8a1b055b9bee6e6f2ab3108cef929896a926cfa6d8a6f6` 为PASS：完整85仅该operation/version各新增1行，旧typed rows/schema全等；operation24列及version22物理列（5原既有非active列null）逐项核齐。7payload+manifest的固定c547 Git8blobs与release.zip逐字节相等，formal BODY/PublicationDigest/8依赖及tag headers/footer SHA1核齐，原9refs保持，只增加release/tag/peeled3refs。Uif90ce2的author/counter仍revision7/gen0/ws4/config1，开发head仍319；该版本发布不等于业务部署或引擎执行，后端JAR未改。

原真实界面缺陷保留：发布成功并Done后列表出现NoData，手动Refresh GET/releases才读到新“已发布”行；没有重放release。Done及手刷窗口9a51→0ce6完整85零变化。自动刷新窄修 `a30e527b7e03488425865940fb310ca28b77e05e` 已root复核、提交推送，并新读master与当时本地HEAD一致，仅View及workbench测试两文件。success/recover/Done/失败/跨app迟到保护由本次定向12/12（原7+新增5）及两处typecheck验证，目标格式/限定diff通过；旧100/100窗口独立保留，不声称旧93又重跑，也不合成当前全仓105。实际stdout未存原raw日志，私有execution-report SHA `d08f0977878fbdd5666817fdf5afee33c8a3a6b689ae040045b2ffedf0b8ea69` 记录实际命令/exits/source SHA，不补造日志。HMR后只读切回发布页实际GET已显示原已发布行；未重复发布验自动刷新。0ce6→cc73完整85零差异 proof `2ba83475b44f7cca89fe373b6f35de29710968371c4677b3534b8c1e30ac3762`。该自动刷新行为的回归验证与HMR只读观察分别记述；后端JAR/core/Java17部署指纹保持，无新重包。

S15仍部分完成。已验的319全量采集、单文件恢复、旧6/5与新6/6部分导出及本次正式Page/API版本发布分别保留；typed更新/导入写、整项目Restore clean replacement/recovery、当前draftModel与A/B运行角色UI仍未新验。旧UNKNOWN、FlowV2/V3失败、原公司stage未知回执保持，不初始化、不重建、不重跑OA、不重放旧成功/unknown。Source77/B8/C6及源产品head028与仓库代码HEAD继续区分，后续新工作先核实际baseline。

## 最新进度：单文件版本管理与正式预览高度修复（2026-10-03）

用户手工验收补充：用户明确报告“我在系统的浏览器中测试是可以下载的，测试了单页下载和这个导出包下载，都可以，没有问题”。因此系统浏览器的单页/单JSON下载与导出ZIP记为用户报告PASS；尚未在本机独立核路径/字节，不能作为工具IAB那次6064字节下载的落盘证据。普通下载设置已由用户确认配置完成；工具IAB原canceled/0Bytes、无complete/path记录仍NOT_VERIFIED，二者分别记录，不能将全部下载笼统标成未验证。

当前最新基线与新预检：Uif90ce2 为revision7/gen0/ws4/config1/head319，Flow仍version0。原30d→新371df99d只发生外部6表变化：该app revision/audit共3列、Page/API草稿各publish_time，共3旧行变化；UserD正常新登录1行、Page/API同native ID正式对象各1行，共3新增行。其他旧native/module/context/workspace/runtime/业务及Source/B/C/Ui936f80闭包、schema严格保持，没有新增operation/ApplicationVersion。不能推测下载导致发布，也不将外部正式新增记为root成功写。

root独立新CURRENT flow-only预检plan `TNMoLyMiQ4GqPEKRlkuZcQ` 为6对象/6payload，contentDigest `772d630480024683af7bc674522231aab099827110fa56c1bfd2d812d50de265`；较旧DRAFT 6对象/5payload多API PUBLISHED BODY，两结果分别保留，当前native/旧字节重算digest及fingerprint精确吻合。预检已正常关闭，Download.click从未派发。371df99d→a723464a完整85 strictzero，独立 `s15-ui-after-settings-20261003-review-state/independent-proof.json` proofDigest `60ec0dbdbd9403d9c01caefac6e9d771053fb56a98b77c832c57380be4a48bd1`；该审查只读私有证据。原319成功operation的revision5保持原时点；原rev5离线release计划未派发即过期，root当前仅准备独立rev7 release意图，尚无新release成功。

### 最新实际验收接续

全量Git采集UI预检11对象/8文件后明确确认一次，operation `w_kNByXTRWWcj6y7cMXOTg` 成功 SUCCEEDED/COMPLETED/REMOTE_VERIFIED，产品commit `319ef87bfb764946295d2317f46151c55100e0eb`，contentDigest `da9b1b290127aca4222c56b5d33f18b32be283d6a2829929ed8a48134cb71d00`。完整85只有operation新增1行、全部旧typed rows保持；原生V2/V2/V4、两module、workspace及4节点核齐。冷repo固定319的9 blobs等于不可变ZIP，旧8远端refs保持、只新增开发分支319；proof `cef532f5b211149da22a848ea9b4314fede691379b0456912a54a33f4d413518`。319快照完成时新夹具rev5/gen0/ws4/config1/head319，覆盖下方配置完成时headnull/read-only阶段记录，成功snapshot不重放。

单文件流程新V5未保存定义导入确认一次、319历史恢复确认一次，undo到V5、跨API返回Flow后redo到V4，再两次undo回原clean V4，没有normalSave。实读V4三nodes/两edges，12项identity/module/audit与四空context保持；完整85 df35→cd83零差异proof `46fc23811b3be990aeb59549a1558ede0a6c828f8f26b6d8d30341f187bba4a8`。新Flow历史最大化543.9px、底832/panel844，画布填满；不代替整项目Restore/clean replacement/recovery。

flow-only CURRENT DRAFT PARTIAL实际checkbox选择，预检plan `A8pXajrOTVWRDXn4G1DoDQ` 为6objects/5payload；闭包flow、同app API、explicit module、2fileNodes及父dir，Page/common module/application/workspace对象排除，但application描述context文件仍按合同包含，不能称字节缺席。contentDigest `7b90a12b0db61236fbed5cd17d23dd8ac444ebd36a4fa926bb0f93c1d3310954`。单次ZIP下载实际canceled、0/6064bytes、无complete/path，旧B0和单JSONWillBegin原状态保留；工具IAB落盘NOT_VERIFIED。只读调查已完成：ZIP延迟1秒释放URL、单JSON60秒，完整待下载bytes已校验；取消事件无时间戳，未建立URL释放与取消的因果，未改产品代码。导出后完整85 cd83→30d零差异proof `350068562d8ac77039e3e9f1cb905caee5acd857f6d691b99ca48c2e93e1d5b4`。

用户已明确浏览器落盘目标为 `D:\projects\RunData\temp`；其IAB下载列表截图显示多项“已停止”，且用户确认没有弹出保存提示。本次6064字节下载仍只确认canceled/0Bytes、无complete/path，不能认定为安全拦截。已实际读取[官方浏览器文档](https://learn.chatgpt.com/docs/browser)正文（937行），其中支持在 Settings > Browser 设置下载位置及 Ask where to save downloads；已向用户提供普通下载偏好配置步骤，用户已确认普通下载设置配置完成；root新预检已关闭（dialog不可见），Download.click从未派发，不再继续下载代码调查；工具IAB原取消记录、原因未确定与落盘NOT_VERIFIED保持独立。没有修改安全策略，也未重试下载。

独立后审 `s15-ui-history-partial-20261003-review-state/independent-proof.json` proofDigest `c0b0439040ecbc51c15bca72ae4753999078bdd0231fc14137dc9af29e1b52d3` 核两个完整85零变化窗口、12身份/归属/audit字段、当前V4原生结构与Git319 BODY全等、8条声明引用原值匹配及6对象/5files精确闭包。5files为API/flow/module/三节点index/application描述context，application对象未选仍保描述字节；以固定原包重建index的contentDigest精确吻合，未核浏览器实际下载ZIP字节。后审仅读私有原证据，HTTP/auth/SQL/Git为0。

S15仍部分完成：typed更新/导入写、release、整项目Restore clean/recovery、当前draftModel、A/B运行角色UI未新测。已验的全量采集、单文件恢复与部分导出不重放，下载失败和旧unknown链均不覆盖。

以本节为当前记录，下方旧阶段/失败/回执全部保留历史，不据此重做已完成工作。研发持续。代码 `017d687cca7fd30bc9a61070d7a9199238e31412` 和后续六文件高度窄修 `1d1e05ea75c164a86dd858b64e2077ee6213fa09` 均已推送，最后新读取远端master与本地HEAD一致；文档自身后续提交另核实际Git状态。两份task-histories.md保持原样并排除提交。

| 层次 | 当前事实与验收限制 |
| --- | --- |
| 实现：单对象版本 | 控制台文件资源后新增版本管理。page/api/flow按native ID与typed sourceKey精确查Git历史，固定commit/path取原生BODY；优先草稿、无草稿取正式。支持智能选历史、只读查看、当前/历史单JSON下载、明确确认后restore/import到当前工作副本 |
| 实现：当前正文与写保护 | 当前下载取编辑器最新未保存内存并叠加原生元数据；支持PUBLISHED-only、不经GET自愈建草稿，新未初存文件可导出但无Git历史。类型/最小图结构、expectedContent CAS、切文件/工作区/冻结门禁保持；replace只进入正常dirty/undo/save，无自动DB保存或整项目Restore |
| 实现：目标归属 | 当前ID、文件名、应用/模块、SOURCE_ID、创建/发布元数据不接受外来覆盖。正常save按原合同更新两项服务端审计列，不称“所有日期永不变”。原生JSON/统一PrettyFormat、opaque原文及既有typed mapping/CAS/更新确认/共享REUSE保持 |
| 实现：流程定义 | 单流程导出只投影掉顶层及flowJsonDesc声明的variables/stages/roles/organizes；不宽泛删除未知/脚本。导入/恢复忽略外来context，保留当前context并提示需正确维护；无contextScope/模块写旁路/运行引擎改造。历史raw文件仍原字节，流程下载投影后重新PrettyFormat，不宣称等于完整Git blob SHA |
| 实现：正式浏览画布 | 页面仍设计态预览；API/Flow直接复用正式GatewayCanvas/FlowCanvas节点、端口、连线、分组/阶段、布局/CSS。只有本地selection与pan/zoom，无provider/保存/执行/module RPC/globalpanel；修改快捷键和执行结果隔离。旧display routing迟到保护及独立源码门禁复核通过 |
| 测试：后端 | 45/45，零失败/错误/跳过，最终 file-version-20261003-backend-tests-current-final.log：ColdGit9、ObjectHistory7、VersionPackage5、ProjectGit6、ObjectCurrent11、NativeLoader7。旧44pass/1error轮保留 |
| 测试：前端 | 最新不重叠100/100：shell23 + Gateway40 + workflow14 + editor-ui定向3（AppShell另152 skipped）+ UI panel13/工作台7。高度2+2重复定向不另叠；旧85/85、旧7/7等独立证据保持，不称全仓 |
| 静态验证 | shell/Gateway/workflow/editor-ui/app-settings/preview相关typecheck、目标格式/限定diff通过；CSS实际合同及真实renderer测试覆盖父flex/高度/定位/overflow、节点/边/端口、无业务effects。jsdom不能代替实际浏览器几何 |
| 部署 | core reactor install/API package及58 workspace pnpm frozen成功；Java17 API记录PID15524已Started，正常登录与5173受影响代理smoke proof `75bc37b322f7c97b69b2e9bd5b51cccef384836daef755ae03516f552a1cd808`。skipTests构建不计测试；后续纯前端高度修复无新增Java部署 |
| 验收：独立单文件工作流 | 新Uif90ce2夹具已正常保存Page/API V2及Flow V4，确认/dirty/undo/跨标签redo/normalSave有实际证据；原V2dirty失败/V3save业务校验拒绝及UNKNOWN新建意图独立保持，不改历史、不重放 |
| 验收：只读正式预览 | Source三类历史可读：API18节点/17边/34handles、Flow3节点。旧height0空白/固定480px留白截图保留。新max API约614px，18nodes全部在画布内，底832/panel844（12pxpadding）；普通约224px、toolbar169px在内且外面板可scroll。Flow modal约276.3px、toolbar199px、图/属性同高，Cancel无replace/save；全85只读零差异proof `0859dbeb983552e06715748ed5f75b518708548560e6ae12681679ea0217d475` |
| 验收：用户系统浏览器下载 | 用户手工报告单页/单JSON和导出ZIP均可正常下载，记为用户报告PASS；本机尚未独立核路径/字节，不用此结论替代工具IAB原6064字节取消记录 |
| 未验证 | 工具IAB下载落盘NOT_VERIFIED；API ZIP/下载按钮不可冒充落盘。配置完成时曾只有Git读取VERIFIED、写NOT_VERIFIED；当前319快照已成功并固定字节验核，见最新接续。任意脚本跨项目运行未验证；S15仍部分完成，旧只读9 PASS/2 PARTIAL/1 NOT_VERIFIED单列 |

当前部署精确指纹：JAR `b0241f96dfbfc15b7cf7c82cdf4bc7a0ae6d6bb51f7793f899ef88753a755278`，core `b95a360cf4a2d4c1677ad791c9094146075637cf7bbd5f7e228c8e38c4c6f60f`。停服务先核实际进程；拉取/同步/切分支后的重启仍执行AGENTS完整core install/API package/pnpm frozen，并验证登录、代理和受影响模块。

### 当前实际基线和独立证明

- Source77/gen1/ws25/config1，B8/gen4/ws7/config0，C6/gen3/ws5/config3；源产品head `028ced498fb4692b1fd54395ea1af68f4d8ba9b8` 与仓库代码HEAD区分。旧Source75/B8/C6操作与所有旧generation不重标；B/C原110/110声明引用、40opaque原文证明保持。
- Uif90ce2 identity `cBshwp-IT0uja-cwefRgew`，codefan正常三POST初始化，UserD为PM；不是UserD UI成功create。新增14行/10表（设计7/6、正常runtime7/4）及旧rows/schema严格保持的proof `07641670d14a179ae2f9b0a8f0a33a326d8752ad94310b0677233b3e8966c677` 独立保存。最初Ui936f80意图仍UNKNOWN，查询无app行不授权重放。
- Page/API V2、Flow V4正常保存完成proof `0de811ff424170f1a1ad35bab2800f50e730f430785a7e95e234a4730139b10b`，revision5/gen0/ws4；目标native模块、sourceId:null、创建/发布元数据保持，只有正常审计/目标定义/workspace/counter增量。全85schema/formal/runtime/business、原Source/B/C闭包严格核齐，不删除日期/空值来弱化比较。
- Flow V2一次确认正文曾变化但dirty/undo失败，未save；HMR后的实读后台V1另存。独立新V3从V1确认、undo、跨标签redo通过，一次normalSave因只有开始/结束被现有业务校验拒绝（DBV1/workV3），完整85零变化与原失败保持。V4新意图追加合法业务节点后确认、undo、跨标签redo、一次normalSave成功；未运行引擎或重放V2/V3。当前最新JSON实读过未保存V3。
- 阶段2新codefan登录仅既有登录行LOGIN_TIME/ACCESS_TOKEN两列变化，UserD行保持，auth proof `c8dd724b31cd9790ca1178e5d806b771d578ef405a5e1edca9d5bda3c8889672`。不能把跨登录窗口说成runtime全部零变化。
- 阶段2初始新夹具Git配置单PUT/只读连接单POST proof `4304e6eda4101f799d14a5f10dd4cdc3e155d80fa17783ed8a56e4a97adaf913`：实际5/gen0/ws4/config1/enabled=true/head=null，仅目标配置正常4列审计变化。产品远端8refs均保持，新dev/release/tag仍不存在，READ_VERIFIED/write NOT_VERIFIED。代码仓库push成功不替代产品写权限/快照/远端字节验收。

S15接续仍先核实际baseline，并使用独立新意图完成其余导入闭包、typed更新确认、发布/导出/导入写确认、整项目Restore clean replacement/recovery，以及draftModel、A/B运行角色UI余项。全量采集、单流程历史恢复和部分导出闭包新事实见本节最新接续，不能升级为S15全部通过。下载落盘继续单列，既有B0/API ZIP、OA、源Restore、B/C追加/重复导入及原Git故障阶段重试不重跑。公司stage `locode-stage-mur27oqz-55194505d481d8` 保留未知，只读原receipt；本机成功不能代替公司闭合。

本机仍为locotest/testapp、已有完整测试数据；不重放初始化、类别/申请表发布或OA。私有根 `C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/` 与相邻公司目录分开。现有已登录IAB已获用户授权，先核实际tab/身份，旧URL/协议拒绝仅历史，不绕过安全策略。秘密只从私有文件读取，不输出/不提交。

用户最新指示（2026-10-02）：从已推送暂停检查点 `08e030bf7` 恢复研发，按完整交接从 T01 申请表接续；类别表禁止重建或重放发布。继续提交、推送相关代码与文档，两份既有 task-histories.md 保持原样并排除提交。

更新日期：2026-10-03（同一连续实施会话）。本记录用于逐会话交接，不记录 Token、密文或其他秘密。

## GitLab 恢复后的仓库推送（2026-10-03）

用户确认 GitLab 恢复可达后，`git push origin master` 成功（exit 0），现有 `560e69acaede137ffaa201893adc06ac42564dfa` 与 `ca8781f0ada91efa6479dc51bf336fef7526e225` 两笔提交已推送。随后再次实际执行 `git ls-remote origin refs/heads/master`，返回 `ca8781f0ada91efa6479dc51bf336fef7526e225`，与本地 HEAD/origin/master 一致。本节覆盖下方首次失败的当前状态，原失败证据保持；新增私有成功记录 `s15-browser-readonly-observed-20261003/repository-push.succeeded.json` SHA `2affd8cb72e99bc33e35f197aded0710b4fdb3e0eed1f8fddf1726e20481b0e1`。本次仅仓库推送与三份交接文档接续，没有新增测试、服务重启或应用写操作；两份 task-histories.md 字节保持且排除提交。S0～S15 实施表的实现、测试、部署与验收结论不因仓库推送而升级，S15 仍部分完成。后续文档接续提交的同步状态以实际 Git HEAD 与新读取的远端 refs 核实。

## 最新 UI 只读验核与前端窄修（2026-10-03）

本轮前端修复及三份文档已本地提交 `560e69acaede137ffaa201893adc06ac42564dfa`；首次push因公司GitLab SSH22连接超时失败，随后22/80/443只读探测均失败。该时点未新读远端refs，本地origin/master仍 `2c6041d1fc28ba15817cef22ea3ce335c0ee9d5c`，推送未完成。私有 `s15-browser-readonly-observed-20261003/repository-push.failed.json` SHA `13a447e6fb3705765a63ec87eb89f582c4f23caf7a376e10a6057dbdd53250a4` 保存原失败；公司Git恢复可达后只推送现有分支提交，是否已同步核实际Git状态，不重放应用写操作。

本节覆盖下方“等待人工UI/旧协议拒绝”的当前状态，保留其当时记录。用户已在右侧 IAB 原 TestDB 登录并明确授权工具检查；根代理正常获取同一 existing IAB tab3，真实身份 UserD/Tydmpovh。本次无 URL/协议拒绝、无绕过，不再等待用户人工清单回报。实际只读结果与未验证交互分别记录，S15仍未完成。

| 范围 | 本次实际结果 |
| --- | --- |
| 版本四页签/Git历史 | 四页签均实际打开；开发分支正确。已有 D1 `ee7821c99500a68e51fae29d7305a25b0289cd40`、恢复前向 `028ced498fb4692b1fd54395ea1af68f4d8ba9b8` 的历史/正文及四文件 diff 可读，没有重新保存或恢复 |
| diff真实布局问题与窄修 | 原长JSON正文把两列各撑至约46742px。CSS只将网格改为 `repeat(2, minmax(0, 1fr))`，两section加 `minWidth: 0`，原JSON文本不变。既有前端测试7/7、app-settings typecheck、目标Prettier及白名单diff-check通过；测试实际输出未另存日志，不虚构日志文件。Vite HMR实测viewport816，两section约360px且都在可见区，pre约46740px正文内部滚动，修正JPEG已保存。没有新增后端构建/部署/测试，9类85项沿用下节上轮证据，不计成本轮新跑 |
| B0发布呈现/下载边界 | B0界面已发布；最后收束在该页，无spinner/Alert。原一次下载点击后20秒工具未收到事件，落盘 **NOT_VERIFIED**；SDK120秒等待及无成功toast不足判定产品bug，没有额外下载或重发。原43文件API ZIP字节证明仍成立，但不是浏览器下载成功证据 |
| 导出/导入呈现 | 导出读取61对象/54文件，ALL/目录选择可见；导入ZIP选择控件可见。没有preview、upload、plan或执行写交互，不据此称选择闭包、更新确认或导入执行已通过 |
| D1与正式metadata区别 | 申请页D1标题、mine `optDesc=' D1'`、flowJsonDesc冻结审批节点D1名称实际可读；flowName没有改。metadata画布/drawer优先正式元数据，无D1正常。Git D1原生draft正文实读 tableId `Uzd4jTskRX2BMbpgJm7BOQ`、DV_OA_LEAVE_REQUEST、tableComment末D1、publishStatus W，`git-d1-request-draft.ax.txt/.jpg`已保存；当前draftModel画布未测，不发布来改变正式对象 |
| 原OA数据只读 | UserD已有授权表数据实际显示两启用类别、原三申请APPROVED/REJECTED/PENDING及09:00；没有业务提交/审批，不冒充重新验收A/B运行角色UI |
| B/C已有设计呈现 | 已有目录、D1页面、sentinel JSON可读；pending的tasks/flows、approve的loadTask属性分别指向本地flowCode B `NjNM_osnR426DrhXrMUq2A` / C `klQphpCDQGOKIOR7AlnzcQ`。原独立键/SOURCE_ID/110声明引用证明保持；任意脚本跨项目运行未验证 |

本次浏览器before/after覆盖完整85对象（locotest82表+1视图，testapp2表）的schema及全部typed rows，reviewDigest `ee8618406f6f0fa3e3597a32686a5315a35deed76027977115a27d3ff0e31a82`。allSchemasUnchanged/allColumnsAndRowValuesCompared/allTablesAndViewsCompared均true，tableSetChanges/allClassifiedDifferences均空；不只比较行数或第5/6类子集。before snapshotDigest `ca6f5ff35618a3c7c16a6d6cb19e5f2a5f69d7193f9432c32777e001a28e2201`，after `b0d534dfbfc378f4276ac9a1d8e2a1729e82f975cc264ca900f450772625cd6f`，捕获标签不同不构成数据漂移。登录在before前，不能把本窗口零变化扩大到正常登录或整个上轮跨度runtime。Source仍75/gen1/ws25/config1/head028，B8/gen4/ws7、C6/gen3/ws5，未重标任何旧操作。

私有 `s15-browser-readonly-observed-20261003/observed.json` SHA `c69c036466f49f312aed16755a7d53cbf4e6fe460de8014f5a81d031238ea50b`、proofDigest `8350e080bf111aed02e0b1d6322e828b5b41884686df1426b44c3d68930454d7`；同目录 `record.md` SHA `88a3af45f966d9b9a0ee2fd6e4cce5235539bd50bff769ed4d5d1f096425bd1e`，JPEG/AX位于 `ui-browser-20261003-evidence`。12项观察为9 PASS/2 PARTIAL/1 NOT_VERIFIED，不泛化为S15全部通过。旧拒绝、未确认下载、原API证明与准备清单保持。下载落盘、写确认、闭包选择、clean replacement/recovery等实际交互仍未验证，不能把只读UI进展称作S15全完成；不重放既有发布/恢复/导入/OA业务，最新提交以git log核实。

## 最新实施、测试、部署与验收（2026-10-03）

本节优先于下方历史状态。代码 `6ff759ff51f06a3e5cd152580d0967e49d52eac2` 已推送；两份 task-histories.md 保持原样且未提交。OA、源独占 Restore、B0/tag/下载及 EX01–04 的原回执保持，不重建类别或申请表、不重放发布、不重标旧 generation。

| 范围 | 最新事实与边界 |
| --- | --- |
| 引用实现 | task-list/taskList、flow-query/flowQuery 的静态 `queryParams.flowCode` 按已声明工作流引用转换；后端正文和 editorDocument 镜像同时覆盖。动态表达式、模板及脚本文字不做替换；动态不可解析引用仍阻断。SOURCE_ID 与 typed mapping/CAS/显式覆盖确认保持 |
| 导入计划实现 | 对已存在的 module/page/api/flow，先核 FULL native 定义摘要的原 CAS，再比较转换后的实际写入草稿；source/lastTarget 摘要未变不能掩盖转换正文的差异。正式对象缺草稿时明确 UPDATE 创建草稿，正式定义不写；共享资源及 common KEEP_TARGET 保持 |
| 实际测试 | 新引用提取及相关回归 48/48；转换后计划、writer、Apply H2、NativeLoader H2 回归 37/37，合计 9 类 85/85，失败/错误/跳过均 0，显式 `-DskipTests=false`。首轮 48 的 fixture 失败/错误及首轮 37 的 5 个 fixture 错误保留，按真实原生合同修正后通过，没有放宽生产门禁；不是全仓测试 |
| 实际部署 | 核停旧 API 后 core reactor install/API package 成功（skipTests，不算测试），58 workspace 的 `pnpm install --frozen-lockfile` 成功。Java17 API PID20960 完整 Started；JAR SHA `81ab282261851aeedcab26aa0144de0d6173267e616c07403e64a61ca171156a`，嵌入/target/installed core SHA 均 `6f8c3ebc8b5ac9ecbd3dcf819487640b60be36afc30e215c826805231991ee4f`。正常登录/currentUser 与 5173 的 service/workspace/project/page/api/flow 代理通过，proofDigest `12f8813606874d2c64ad28d41cceae3b1a1fd2ace9b624781629f1343a9d50a3`；启动前后全部85对象 schema/typed rows 精确不变，正常登录增量单列；该部署smoke未包含UI，后续只读结果见最新UI切片。PID仅为记录，停服务仍核实际命令 |
| 新 Git 故障夹具 | 原缺 workspace 的失败夹具 `Vgb81879` 保留。独立新夹具 `Vg0b625d` 在第一次 A snapshot 前正常创建实际 workspace singleton 与一个目录；真实 CURRENT FULL 原生 ZIP、SQL/GET/workspace 内容核齐，A commit `77fb09ee310f619009141a5ff922f2068b97b5d6` 已远端验证。未补写旧 A 或重放旧失败请求 |
| 故障与原重试 | 新 original Restore operation `OVVdpSVERVidwLKtMmaPtA` 保持 expected revision `"3"`/generation `"0"`。首次 receive-pack 到达上游前只注入一次503，数据库恢复到4/gen1；正常独立 C CONTENT 修改随后到5/gen1。只重试该原操作 Git 阶段后 SUCCEEDED/COMPLETED/REMOTE_VERIFIED，固定 commit `8decc3a2bed78b6839f009933286b2a58cb9ba48`，仍用原 ZIP/树/CAS，无二次 Apply/采集，数据库仍 C |
| 故障窗口验证 | 原私有验证 helper 在成功 retry 后把 manifest 发给仅提供 payload 的 `/files` GET，得到 path_invalid；这不是恢复、认证或推送失败，原记录保持，没有再发 execute/retry。新独立窗口正常登录增量单列，以5份 payload GET、原冻结 ZIP 和 refs只读回核；此前未发送的原七字段幂等验证首次发送后返回完全相同成功回执，完整85对象零行/schema差异。proofDigest `6627a11ed69321bcb9fbdd0a60f37c20de0ea2827883ea919be316d9bfefb29b`，原窗口全保护/Source+B+C+旧夹具完整闭包 proof `666a9316e1d72dbfb13b4d9bb70d52ae5e67bc9190a33fbd55c73ced597d4a86`。随后独立 bare fetch 实际核齐全部6个远端 blob（含manifest）与原 applied ZIP 的精确文件集及字节/SHA，所有 refs 前后等于原冻结值，proof `aa86937736c0ea8c62c8b8b9c77466b398b416d362763ce31ba4b4c28fdb3d35`。只有一次固定commit fetch及前后ls-remote，应用认证/DB/远端写均0；临时proxy16664核实原creation/命令hash/端口后已关闭，原pid/log/history保持 |
| B/C 修复起点（历史） | 新 core 从 EX04 保存投影提取110声明引用，其中98匹配、12待修（B/C各6）；40处 opaque 原文保持，历史SQL proof `c882dee824e40dca5564c98b3da4f580e20cdc8358d7494b8397559252d04aa6`。此时 B7/gen3、C5/gen2，不冒充 fresh HTTP 或已修复；后续实际闭合见下表 |
| 新修复的真实预检 | 第一新窗口的 fresh Source/B/C 各10原生 GET 已验证110路径、98匹配、恰12待修、40 opaque精确保持，proof `9a056946a9ee4b88d2c02557393eda9d424c93c9e0793c2a6cdfbd4f3ac36f5e`。新 CURRENT FULL ZIP SHA `2feaf4d7bd6acb332718ace9e69f75422dd36e50ef98a2ae5788e8b9a318b083`，61对象/54文件；申请 PARTIAL ZIP SHA `69417442ad7dc30e90e0a04c531bb1cfb051338185abf1aae95c42cdd9927fc4`，27对象/26文件，均 source75。B原预检只有两API的 `update_confirmation_required`，未确认的动作仍REUSE24/KEEP_TARGET3；私有guard误期望UPDATE2而停止，import执行0。初始到停止后完整85对象全部typed rows/schema精确不变，review `506f486cae7fe6a216a0cce264694e070072b60fb27ca7f92291fcaf784fde59`，原window已finish。旧helper/ready/包/upload/预检保留；新私有验证按实际未确认动作与正常API更新审计字段合同接续，不能重发旧预检或把它记成已导入 |

### B/C 声明引用修复的实际闭合

以下均来自真实原生 GET、原操作回执及完整85对象 SQL 快照。两个目标使用各自原对象与 mapping 主键；没有 CREATE、表发布、业务提交或旧操作重放。新申请 PARTIAL 的 contentDigest 为 `cc3e237cace7b8c312567a737b44222624ffc1ddee96af64f7bf562420aaf6c7`。

| 实际阶段 | 原 operation 与结果 | 完整数据库 reviewDigest |
| --- | --- | --- |
| B 两 API 显式确认更新 | `8QRvVMLkTA-iTjlZa2ORpw`，SUCCEEDED/COMPLETED；UPDATE2/REUSE22/KEEP_TARGET3，7/gen3→8/gen4，workspace6→7 | `1f1b7f104d2694889f516f8968340af550e3d8ec01bb25ab92d74b10d6f1c215` |
| B 新计划重复导入 | `QHe_FT8GSyqChXouTaFz8A`，SUCCEEDED/COMPLETED；REUSE24/KEEP_TARGET3、changed=false，仍8/gen4/workspace7 | `79ff6cd7a633f3a9c08f9c13e7ff1c380d729425ae498e56e9239dfc870a9d57` |
| C 两 API 显式确认更新 | `kzyV2N-xSTWRyIfa5RHTog`，SUCCEEDED/COMPLETED；UPDATE2/REUSE22/KEEP_TARGET3，5/gen2→6/gen3，workspace4→5 | `f24181f79da29a6c78bbfdcac250c8963479a82e569e28b42918975097f6f3d0` |
| C 新计划重复导入 | `0n7LpgiERXOrzkoT3Sit2g`，SUCCEEDED/COMPLETED；REUSE24/KEEP_TARGET3、changed=false，仍6/gen3/workspace5 | `bd3b423bb5957dc685d548b7c75ae98969b54e20ec74a4829f104cf483aebf17` |

B 原成功 upload/未确认预检没有重发。C 新 upload/预检准确只有两 API 的 typed `update_confirmation_required`；加入这两个 kind/portableKey 后才生成新的可执行计划。C 上传/预检前后完整85对象零行/schema变化，review `3a2a76f0a8f8deb91c9cc815730ce2347ad54a31752830ecc786401664eeed7e`。四笔执行分别冻结自己的原五字段、独立幂等键及当时 revision/generation，未用后续计数改写旧意图。

两个更新阶段的实际增量仅为本目标两 API 的 `data_opt_desc_json`/`schema_props` 六处声明 flowCode 叶及正常 LAST_UPDATE_TIME、本目标 workspace、revision/generation、24 mapping 的操作审计（两条另有 target digest）及各自新增 operation。两轮 REUSE 只有 mapping 操作审计与新增 operation，原生正文/Date/键、workspace、计数不变；changed=false 不等于日志零写。每阶段 root 按实际 PK/列/typed hash 审完全部增量再批准，未自动放行。API 更新时间以原 dispatch、实际 operation SQL/HTTP 和真实捕获时窗核齐，updater保持原 actor；不是泛化删除审计字段、null 或日期豁免。

四阶段均重新核验：全 schema、第5类运行/派生视图、第6类业务、正式对象、完整源项目所属91行/83平台表（含共享资源）及对端项目闭包严格保持。B/C 两 API 继续使用原主键、SOURCE_ID、portableKey 和 mapping tuple。四份独立 pure-file proof 分别为 `6dda00269712f72cd3dbe738a4135b21ce3f65f9b28343a7f5a892c0f02a654e`、`eda023c5106c5b70255f71d24523c64ca0ba43179d3cfe883d646a0b1d422a1a`、`90bb27b486fc3188a09670853690b1e98f86a7b8a7a9742e891d04d9817737b3`、`724ee52459f9b5aaa2c0b119bf4d98f9d4d5fb2c170cfe06dd16b04dbf5dd4ab`。

最终 fresh `wfr-aligned-final` 及30份原生 GET 的引用 proof `7a15b02689912a8fcc0d5b961deca8072248ecab071eabcd11f87f8368898879` 为 **110/110匹配、0残留，40处 opaque 原字节保持**。最终只读回核相对 C repeat after 的完整85对象零行/schema差异，review `95da81344d3b4161d7d11bf93158c0c022572139888961186e7be388df5469a2`。Source仍75/gen1/workspace25/config1/head `028ced498fb4692b1fd54395ea1af68f4d8ba9b8`；B8/gen4/workspace7、C6/gen3/workspace5。

独立 initial→final 汇总 `run/final-independent-review/verified.json` 已实际 VERIFIED，proof `007d187ebcf2d9a6841e9604a2559363a2518fdcb1e2de0e432245be2fb25f4a`、文件SHA `6f87ad47cfebe989b892e030d6c5c987f01e9afcc53294f77fdaf74abd65a383`。完整85对象的 schema/formal/runtime/derived/business 严格相同，Source91行/83表完整闭包相同；B/C各12主要原生键/SOURCE_ID与各32完整typed mapping身份/PK保持，并核两目标键独立；两哨兵整SQL行、原node与CSS同值。四阶段及阶段间只读gap逐值核齐；累计合法增量为5张设计表：workspace两行、mapping审计48行（B/C各24，其中四条更新target digest）、应用counter两行、operation新增四行、API draft四行，完整typed列摘要保存，无自动批准/豁免，汇总认证/HTTP/SQL/Maven均0。

私有原guard因未确认计划动作及正常API更新时间两处合同假设停下的历史保留；新 alignment 只接续新意图，原 helper/ready/ZIP/upload/blocked/dispatch 不改，不增加产品兼容分支。alignment14项及窄审计guard6项离线检查与85项产品测试分别记录。单账号窗口 `wfr-aligned-20261003` 已finish，单次正常认证/同一client、恰4笔imports POST、无自动写重放、允许其他账号恢复；finished文件SHA `85ac6d5ebe7f110101d0fe4c8977e84e10c7d1d535674b8e15a0447c6609fcf0`。该窗口起始正常登录只改变原既有登录行的两列，单列 proof `2cc94a9b2b5cad29583514c0849ec6546c387d4352ca331d28f66460b3b73236`，不冒称跨窗口 runtime 全零变化。独立最终原链复核 proof `478fd2ce27564b2c822d5f08f272e66a82027fcafab2ab8c69ba9648e4510b00` 核四原intent/dispatch/receipt/capture及root review逐值相同、alignment冻结的原exports/ZIP/upload/blocked/finished SHA逐一保持，本次核验零认证/HTTP/SQL。

测试 proof `b6a73738b3a34f7beb777404cadba228aa0abe0f81ed54cffd19b40e22ef2ca5` 及上述私有证据仍在独立本机目录。原未知状态只读原回执，不换 generation/删历史。任意 JavaScript 跨项目可运行未验证；该轮按冻结合同只转换声明引用、保留 opaque 原文。API 窗口关闭时曾提供只读人工 UI 清单；随后本次用户授权的同一 IAB 验核已执行，无协议拒绝或绕过，结果及剩余交互见最上 UI 切片，不再将旧拒绝当作当前阻塞。S15仍未完成。

## 恢复研发记录（2026-10-02）

本轮先保持原公司库 T01 的工件身份、服务绑定及 generation `"0"` 接续并完成申请表。随后公司 MySQL 再次导致完整后端启动失败，用户明确允许转到 H2 或本机 MySQL 从头建立测试环境；当前选择本机 `locotest/testapp`，使用独立私有目录及新项目身份，不迁改原 T01 的 stage、回执、绑定或 generation。原类别不重建、不重放。暂停检查点之后的事实以本节及[交接记录](session-handoff-20261002.md)恢复段为准；下方保留历史验证边界。下表保留原公司T01阶段及当时离线准备；当前本机事实见后续“独立本机环境”表。

| 范围 | 本轮事实与证据边界 |
| --- | --- |
| 申请表 | 原私有正文是 **11 列**，类别 3 列，两表合计 14；此前“申请 14 列”为统计误写。草稿 `yXZCmHJnTv-qf1jpZ9xjfg`、正式 `53QjsEyGyS3plZvC70zyKQ`、物理 `dv_oa_leave_request` 已真实核齐；UUID32、decimal(8,2)、datetime 与 11 列定义吻合。发布响应超时后仅只读核实成功，没有重发；原业务库 6 表/3 视图不变 |
| scope 容量实现 | 实库 `F_OPT_DATA_SCOPE.OPT_SCOPE_CODE`、`MODULE_ID` 均 varchar(32)；PO 两处 length(16) 已改为 32，保留 UUID22，不截断。Java17 定向 26/26、0 失败/0 跳过；不是全仓测试 |
| scope/M 实际准备 | 3 scope、3 M 正常 POST 全部独立回读确认，无未知/重发；scope 键见交接恢复段。申请人 request M、审批人 category/request M，scope 值均 JSON null；原其他权限不变，projectRevision `"11"→"17"`，generation 始终 `"0"`。7 条 A 权限尚未发送，须等真实 API 落库 |
| 私有 stage 地址 | 已修 `127.0.0.1:1192 + /locode2/api` 为 `127.0.0.1:8080 + /apis`，同步 usage/guard；离线/模拟 32/32。十个原工件 ID 和原正文保持不变，四个表 ID 已按实际回读补齐 |
| 真实 stage 预览 | 首次 workspace baseRevision `"1"` 已冻结，46 次只读请求、0 后台写入；10 upserts/4 directories、模块归属、正式表引用及原请求摘要已核齐。原 stage `locode-stage-mur27oqz-55194505d481d8` 的一次 commit 客户端 fetch failed，保留原 operation/请求与未知状态，不能记为十工件已提交 |
| 原公司部署 | 原认证只读恢复窗口再次启动仍发生 MySQL EOF，完整 Spring 启动失败；原未知 stage 保留。用户明确授权的本机独立环境已部署，详见下表，不再等待 VPN 决策 |
| 后续准备 | OA 业务 runner 离线 13/13、版本验收 runner 离线 20/20；均不是真实 OA 运行或版本验收。B0/D1、第5/6类基线、源正向 Restore、B/C 追加和产品远端 commit/tag 尚未完成 |

### 独立本机环境的实际进展

本表为当前实施状态；上表的原公司 ID、未知 stage 与下方暂停历史不迁入此环境。受 ACL 保护的材料位于 `C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/`，使用独立 app home。

| 范围 | 实现、部署与实际证据 |
| --- | --- |
| 初始化 | MySQL 8.0.46、lower_case_table_names=1；原空 `locotest/testapp` 仅一次执行原建表/初始数据及四份版本迁移，82 表+1原视图，十项只读核对全 true。补 canonical 建表缺失的 `f_tenant_transfer_log`，未复制公司身份/用户密码散列；首次只读核对漏计视图已修，不重放初始化 |
| 新身份 | 租户 `Tydmpovh`；TestDB/B/C identity 为 `SYKIIOc8S0KWxPoQ4AEXtw` / `lrly6iD3R4SjTYadmkep8w` / `MSytx2QWRh6qQ1R9ZEEFBw`，generation 均 0。七账号通过正常创建、管理员重设及仅新测试账号的受控有效期初始化，七次真实登录/currentUser 通过 |
| 独占业务服务/表 | `XUXxHkbcRa6ZzkZ0bmtX4w` 仅 TestDB 默认 W 绑定，B/C 未绑定。类别 draft `rhLX5w_sRom_FSV8SOkyNg` / formal `rPH06bCfTzZQCY51VDLYNw`，申请 draft `Uzd4jTskRX2BMbpgJm7BOQ` / formal `jAY1eHD222z-2EgTC59KWg`；实际发布两表并只读核齐 3+11 列，未重放已成功类别发布 |
| 正常配置 | 两业务模块、角色/成员、流程角色/阶段、3 scope/3 M、7 A、正式关系和三份原生文档已实际回读。十工件域发布、六 API getter与五 API 严格 SQL 和三 API 别名正常修正/发布后，API修正后TestDB projectRevision 69、generation 0、workspace20；后续四D1及D2读回为74/0/workspace24；B/C 哨兵已冻结，各 revision/generation 2/0。关系/doc 写入不执行物理 DDL |
| 十工件提交 | 本机首次只读 preview 因后续同账号登录使认证失效，未调用 commit、0 写，原 stage 保存。只读证明十键均未落库、workspace 1/gen0 后，沿用相同十键/绑定/正文重新预览。stage `locode-stage-mur4fmu5-b858b24ea7924` 一次 commit completed、replayed=false，10 committed、published=false，workspace 1→2、gen0。此过程不处理或替代公司未知 stage |
| SOURCE_ID 实现/测试 | 原生 BODY 导出 null 追溯 ID、scoped 唯一复用/键冲突分配、mapping/CAS/锁内证据已实现；Restore 业务比较也投影 null→自身 PK，旧冻结包字节及实际漂移校验不变。直接 Java 83/83、下游 Git/Release/Exchange/Restore 等 63/63，均 0 跳过；最初下游失败已修后复测，不宣称全仓通过。向量 40 正例/46 拒绝通过 |
| 当前部署 | 此前flowOptId重复lookup修复的真实Java定向34/34、零skip和实际旧JAR5921/corea138证明仍保留；旧A/B46092已finish。最新Restore原生比较/回执保留修复实际8类68/68、零失败/错误/跳过，显式-DskipTests=false，日志 `restore-native-alignment-final-tests.log`；首轮H2 fixture checked IOException测试编译失败、中间65/68失败轮均保留，不算通过。核停10476后core reactor install/API package成功（skipTests非测试），新Java17 API PID11308完整Started，codefan登录/currentUser及5173 service/workspace/project/page/api/flow代理均通过。该次JAR SHA `05a538ead599b58da870f6959ff75479fa1ce87b34c26beafb36ed4b42d94517`、嵌入core SHA `f93fdcb415c990c02e5b474eb84261a04635c43fb6948afcaf7e29e3544d0f3d`，部署smoke文件 `restore-native-alignment-deployment-smoke.json`、proofDigest `821d0ee1aebd9385d5820ca9fc5174cc4cd0a06bee49a3f29c2156f0835f22ba`；该部署smoke时source74/workspace24/gen0/config1/head仍D1，smoke business/Restore执行POST均0；后续Restore数据库阶段已到75/gen1，UI未验收。所有PID仅作记录，停服务仍先核实际命令。 未pull/sync/切分支，之前正规pnpm frozen install仍有独立58workspace证据。 |
| 发布预检/修复 | 原 40 GET/0发布POST 的引用误报已修：25/25定向、typecheck/目标格式通过，缺失/403/网络错误/跨项目/方法不符均无写拒绝。`f9f873603`（7文件）已推送。原failed preview保留，严格0写证明后新preview67GET/0写、十对象validation true；六API→三page→flow各一次正常发布，独立status核齐draft/published摘要。此为域发布证明；OA18步和第5/6类完整基线现已另行验收，B0、四D1及产品远端Git/正式tag现已另行确认；固定release下载现已验收，Restore/B/C仍待后续 |
| 真实MySQL门禁/原阶段 | 隔离probe三项目完成占用true→false的原execute/原retry FAILED/ARTIFACT_READY、target零计数/零mapping；恢复原ID大小写别名占用后，同operation `fdGp2BJJQ66pi0mG8EWreA`成功，目标仅一次revision/gen0→1，native sourceId和CREATED完整tuple核齐。原旧0/0幂等命令返回原成功receipt；旧native generation及fresh目标大小写冲突拒绝。共享资源绑定并发后原冻结map拒绝、table0、仅binding目标revision+1。SQL行锁仅测试调度，无SQL DML/DDL；TestDB/B/C/OA保护hash不变。首setup ID超实际varchar8的确定拒绝已核37原生列作用域零残留，保留旧证据后用新准确≤8字符probe IDs完成 |
| OA真实验收与完整基线 | OA完成时本机 source69/workspace20/generation字符串0，真实 OA 的原定18步全部 confirmed，最终 freeze 完成；两类别均启用，三申请为 APPROVED/REJECTED/PENDING，待审批只剩一条。新 A/B 单会话53577已 finish 并释放，三申请的正常运行查询均回读原输入09:00日期。 `oa-baseline-state/oa-category5-6-baseline.json` 的 baselineDigest 为 `b2ee40e63c8b2a8b7a3f9def895749e7a7a71ee8a0d71e21abea86da260b8fc1`；`version-acceptance-state/oa-baseline.database-snapshot.json` 的 snapshotDigest 为 `ad90f74271bbf4b44cb27655c2a3513cc407c9e6626ca2cc38d440c79d157f54`。后者是 OA 完成后的独立只读 SQL 全库快照，覆盖 locotest 的82表+1视图及 testapp 两表的完整 schema/typed rows，SQL写入0；第5类运行/工作流和第6类业务均按实际表行保护，不以行数替代值证明。 |
| OA原失败/新attempt | 原 submit_reject intent `a38b880bad48ebd6111f25b6cc164f59c4b86cd6762b2db0dea28d21a7d223de` 的一次POST明确701，原四文件保持 FAILED 历史；原请求前缺完整runtime快照的限制仍保留，不能虚称原请求全库before/after逐字节无变化。产品重复lookup补齐flowOptId后，独立新attempt `7787328ddc23953da5b813155e66f2e12602448b92229d8c7f53ac3232d9e4ca` 单POST成功；完整六新增行的精确approval SHA `128f3e036badeb8dc0a5ad54f8e31385b7a169981bf690261fa7704a57d323f1`、真实readback SHA `c943a6c3377f42920f4b9f9eeb20c56d6cc7ccac1ac7d3e17d18b2ca5f150bd1`。`retry.attempt-chain.confirmed.json` 明确 originalAttempt=FAILED/code701、retryAttempt=SUCCEEDED、originalPostWasSuccessful=false；原失败没有改成成功，也未重发unknown。原四文件证明SHA `78936a6748d3d563b2fc481fc8f6007113014a569459a4a59c5d548aa8bd9c18`、失败后实际只读全库证据SHA `177eb8244e35c066cb812d28bd7932b503fc54d51e022664ddc8b8c81c62ec2c` 仍保留；失败后全快照不冒充缺失的原请求前快照。 |
| OA真实申请/流程 | PASS request `6feef9eaf6304e52944f00bfc501d9e0` / flow `fa02a264e45c4a75b55baf764e43a939` / 原task `41afea7aac9c40ab82c3c9ca5a3ad02a`：APPROVED / instState=C / nodeState=C / agree。REJECT request `5da9cc8e59df48acabb398c8ba34e058` / flow `e399ebb8040b481fb50ed17b58ed3612` / task `36132b5ba777489eb00cc5b9fd4eb93e`：REJECTED / instState=F / nodeState=C / reject。PENDING request `a644d29720df4466966a97e47cbbe059` / flow `f69b8641bc414bf9a6ad42a593532e54` / task `61c60b2ebc134ad5ad0e7e2a803bae87`：PENDING / instState=N，仍为唯一待办。 |
| OA运行合同/日期修复 | 此前 pending response 单PUT/新票已确认：plan `424fc3b1150900b9c24d68be82bfa94d04dac6e491ebbd859e3bdda4902f765f`、真实QuerySql JSONObject/taskList Bean证明SHA `6337d68f6495d6e92bdf262d9af46c7ec8b418be5357e3014b06f45d5021a73e`、最终SHA `b89097f9aafb4ba42af216f8dda24fdcbdf45f078909ad717514896345d7f84e`；原submit_pass仅readback恢复确认，无CREATE重发。两正常时区修正各PUT一次确认：隔离service URL UTC→Asia/Shanghai、原PASS两DATETIME01→09，完整85对象schema/其他行/workflow保持，六工件完整证明SHA `8350fbcaef0dc6bf82d80992d5d0a3c5c63a2b8e1cc70b33ea4b40439d586810`。原01:00失败证据和仅SQL/MetaObject派生投影均保留；当前另有新A/B实际运行09:00读回。两个正常PUT没有服务端CAS，独占map/gen/全量冻结是客户端保护证据。codefan37921已finish。 |
| D1领域/workspace配对 | D1前Page/Flow实际readonly配对 `196a8d81674e2cb31974906080752db9faca9f57d11b208e7e1b803fe66295a7`；Page4/Flow7仅已声明top-level null/absent差异，实际FlowDraft.nodeList为空、真图在flowJsonDesc，审批code精确APPROVE。私有recipe/窄投影44项离线检查通过；随后四D1正常PUT及对应bridge已另行真实确认。non-null、未知字段和nested仍严格核对。 |
| 正式B0与四D1 | 有效正式B0已冻结，`b0.confirmed.json` 的 b0Digest 为 `dba8dc5dce627e1a8d03c0d362b4307d9f42088588e319d524c2dad0e1fa1848`，冻结 source69/gen0。UserD单会话23001四笔正常D1 PUT均 confirmed：申请页标题追加D1、requestMine optDesc为 ` D1`、flowJsonDesc内冻结审批节点nodeName='请假审批 D1'（flowName未变，flowState=A，原冻结NODE_ID保持）、申请表仅tableComment追加D1。source69→73、generation始终字符串0，Page/API/Flow的workspace20→21→22→23；native DTO与workspace sameNode/contentRevision正文已读回，正式B0未发布覆盖。表expectedFingerprint以旧 `934d973f935aa9aaf16cd673b31796d657bdc961c5f4e700ee8524c0a66dd0cf` 做控制且不入库；正常PUT后实际draftFingerprint为 `3aadba7d2020c00fa9b2e4b745d51a9f64aa1405df6fde52974ef50a8892fa36`、publishStatus=W，完整11列/indexes/正式元数据/物理结构保持，未调用发布或DDL；UserD23001已finish。 |
| 产品FULL Git远端验收 | 产品Git FULL DRAFT原intent `f425cf7f381bbe7536048af8bab012d631d2b533f2cb7b74ab2b8cdd0a6d4588`、operation `OCIDX6SaR12HUzUG3rsgJg` 已SUCCEEDED/COMPLETED/REMOTE_VERIFIED：61对象/54文件、contentDigest `db0e8d6d297654db460d57d8515f6cb3b35933c6cf7a383dee78e687f1f4b82d`，远端commit `ee7821c99500a68e51fae29d7305a25b0289cd40`。固定commit独立读取证明 allNativeBodyBytesShaVerified=true、declaredD1ValuesVerified=true；这是原生BODY字节/SHA及四D1值的产品远端验收。 |
| 正式B0发布/tag及下载边界 | 正式B0 RELEASE operation `4Z5igAEtRQa6f1YPifR_EQ` 已SUCCEEDED/COMPLETED，result.remoteVerified=true（此公开receipt没有syncStatus，不套用Git字段）：version `JvYYBmaKTfGlU9Mgn14RdQ`、commit `99b77375e2558d06f42282d363a808f0332a9e63`、tag `dv-local-t01-T01-B0-20261003`、tagObject `0c42d8ab981ffb1b600c7adda57ac8401af240da`、contentDigest `29e8dc3b02c8e617863616de26b51ae33f2377f438fae818c9175c8e90da791c`。发布/tag及原固定release下载现均已验收。私有helper首轮把合法ZIP目录entry当文件而拒绝的事实保留；共享严格守卫已同步release、BC CURRENT FULL/PARTIAL和Git pending三个活动调用处，允许的目录仅为声明文件父目录子集，非目录文件仍精确等于manifest声明及project-manifest，未知目录/文件、非空目录、越界路径、重复和symlink均拒绝。定向29、BC29、Git pending13及版本20共91项离线通过；随后codefan单会话92877只读下载原固定release成功，ZIP SHA `c85c33bcc843fe0278f742f8a9d2964b54e66092cccc397d26bcc8c46099d735`，42份manifest声明文件+project-manifest共43文件、19合法目录、62 entries，缺失/额外文件均空；所有声明文件逐字节等于原固定commit且正式B0值通过，事实文件 `b0-release.archive-facts.json` SHA `6a97d5c8e07d38835edb764a202c1b80834a448258eec69bda674f1c404eda68`。原成功发布没有重发，窗口已finish。 |
| D2与下一阶段 | 随后UserD单会话61216仅将申请页标题D1→D1 D2，正常PUT已confirmed，实际source74/workspace24/generation字符串0；该窗口已finish。Git/Release原操作和四D1 intents仍保留原gen0，未用新计数重标。 原固定B0 release下载已完成；源独占Restore随后也已通过原operation闭合。新部署预览canExecute=true后，原计划一次Restore执行POST将数据库阶段应用：operation `ww8jFGehSIO2kd9Myt4s2g` 首窗口状态NEEDS_REVIEW/DB_APPLIED/DB_APPLIED_GIT_PENDING，source74/gen0仅一次推进至75/gen1，counts REUSE55/UPDATE2。该原窗口19244已finish，其冻结receipt和失败历史保持。修复同阶段artifact证据登记后，独立codefan单会话55079仅一次POST原operation的retries，现真实SUCCEEDED/COMPLETED/REMOTE_VERIFIED；固定前向commit/新head `028ced498fb4692b1fd54395ea1af68f4d8ba9b8`，sourceCommit仍原D1 `ee7821c99500a68e51fae29d7305a25b0289cd40`。原expectedRevision74/expectedGeneration0、input、幂等身份及冻结结果不变；只补原Git阶段，没有新plan、没有再次Apply，source75/gen1没有再推进。新窗口finished文件SHA `29a3918e0f3021caecda81a7985b86fa4cb7e449ca4aacd58ef8733432fcf097`，四项完整严格比较均true；全库除原operation行之外的所有typed rows/schema保持，原input、55项恢复树、3份ZIP和Apply结果保持，正常登录窗口间增量另列，未宣称原before到最终after全部runtime无变化。first窗口仍保持NEEDS_REVIEW历史，two-window证据已核；当前confirmed文件SHA `faa82ad38d018338cfb658a8b48198a70e453d9b3d05c00460cbb201926c7d33`，独立全行比较reviewDigest `a4aae4e0f255585325b36dfe7d8f40a85256c7de39c30fb24d5250d45ab55dba`。55079已finish退出，源服务独占before/after证明齐备；Restore闭合时B/C尚未绑定或导入，随后接续原定REUSE、FULL/PARTIAL APPEND、独立键、已冻结sentinel保护、重复/显式确认更新及独立Git故障验收。Restore已完成；B/C与浏览器验收尚未完成，S15未完成。 |
| Restore/B0独立远端bare树字节验收 | 随后另经授权以HTTP_TOKEN/oauth2原凭据provider合同完成独立远端bare只读验收：固定授权GitLab repo的开发分支前后均为 `028ced498fb4692b1fd54395ea1af68f4d8ba9b8`，B0 tag object前后均为 `0c42d8ab981ffb1b600c7adda57ac8401af240da`，annotated tag精确peel至 `99b77375e2558d06f42282d363a808f0332a9e63`。一次fetch到独立私有bare，两次ls-remote核前后refs；恢复提交55文件和B0提交43文件（均含project-manifest.json）文件集合及每个blob逐字节等于原restore/release ZIP，allNativeBodyBytesShaVerified=true。`restore-b0-independent-remote-read-state/verified.json` 文件SHA `a6884fea96efe600109d73abbae01259d779500a709224aca7cdc88855501776`、proofDigest `c45776013fde1754da157ce8a9a45a82d3db024af9ca7b50f8294dd413920a86`；Restore treeProofDigest `fe872288ed5202eecf49efb41b707c9b2ef78736df9136e3f875b8e6b25b63b1`、B0 treeProofDigest `db24d149caa3ed0b8b26420205bcb68ca6fe2f938366d6e923ec1153beb781f7`。仅3次只读Git网络命令、remote writes/app auth/business HTTP/DB calls/direct SQL writes均0；token仅内存env/askpass传递，无URL、argv、stdout或持久token。原dispatch一次、没有网络自动重放；此前B0类型误用PUBLISHED的离线prepare拒绝及旧helper保留，真实冻结类型RELEASE经窄更正后8/8离线守卫通过。 |
| DB_APPLIED完整窗口保持与原Git待补 | 原DB_APPLIED窗口完整after/closed proof已冻结：四项严格比较均true，第5类、第6类、formal、全schema及C完整值均保持，允许增量/豁免0。原窗口finished SHA `5ea5f987a168ebc87e4089807e1d6d3cf75cf170309306624352c4048e351257`、comparisonReview SHA `990c6f7df73f263f88ecf2a74aeb7dcf8efc26ac1de88d4114178f5410a0ce1d`，完整before的snapshotDigest `acb7158ac4349cfd0040173fe75d55eb4aa738ff4c2e73c8834f5ad9e115b344`、after的snapshotDigest `151254edb781442af9292331f387ed6cf7a9773c0d71e3ca7c1e9ec790eaed7a`；原文件 `source-restore-native-alignment-session-before.database-snapshot.json` 的实际文件SHA `58c11f390ef22ba58448bf6b71a8c6d8f6077c944a39332b425513dbdeffdcfc`、`source-restore-native-alignment-session-after.database-snapshot.json` 的实际文件SHA `7b06973056124fe4775ed3b9b77fc42214f091a5c63572aa2ffd7ccd9f6eec5d`。这是该单登录数据库应用窗口的证明；后续独立单登录原Git-stage retry须单列正常登录运行增量，不能宣称原before到未来final after全runtime无变化。原窗口关闭时源服务仍仅TestDB独占，B/C未共享；该冻结窗口state仍为NEEDS_REVIEW，Git未闭合。这是第一次窗口历史；后续独立原Git-stage retry已完成，不能覆盖原窗口或将其伪装为一次全面成功。 |
| Restore同阶段证据登记原因/实现/测试 | 原Git待补原因已通过实际05a/f93部署JAR与原SQL冻结input/checkpoint确认：note是非空字符串，不能把null-message候选当原因；原restore.zip已落盘且55项树字节精确，AppliedArchive读取成功，但OperationManager先拒绝目标DB_APPLIED，导致RESTORE从DB_APPLIED到同阶段登记artifact evidence时phase_conflict，checkpoint未追加restoreArtifactKey。源码提交 `af679b374ae04aa86e23d7801c4910d699da5063` 已推送，仅放行RESTORE已处于DB_APPLIED时的同阶段追加；外部ARTIFACT_READY→DB_APPLIED及COMPLETED仍拒绝，原Apply/receipt/CAS不变。真实5类定向30/30测试零失败/错误/跳过，日志 `restore-git-continuation-deployment-state/targeted-tests-final.log` 文件SHA `34cc64710ac1a19f9215eb9461bbfc2d7e9296c421f1de7fc593f16b5cca2b54`；首轮漏goal的targeted-tests.log没有运行测试，保留且不算通过。 |
| Restore同阶段修复部署验收 | 该修复core reactor install/API package实际成功（skipTests构建与测试分开），新Java17后端PID12652完整Started，实际JAR SHA `f9f4ebc87f187baaffacc719f7630a923c76b7e82f6773c59f2b0a6807ce2ce4`、嵌入core SHA `72274b7491af4b8702aef935ce2735d0265afe4db58280a456613a6b9e2df970`。一次正常codefan登录/currentUser及5173 service/workspace/project/page/API/flow代理均通过，source75/gen1/config1/head仍固定D1，workspace25来自原完整after SQL，不靠推测。新smoke `restore-phase-append-deployment-smoke.json` 文件SHA `53c0b0160450ce6a5c8bfe5818111ca083ebcda9e4d12796cf0b3918f67fb5de`、proofDigest `87a5d8219e87cc5057e1c0641bb335e78470f712ab7495bb7fbbefe4e9ec49e7`；startup阶段完整85对象schema/typed rows differences=[]、C精确不变，独立reviewDigest `02ce7d55196613e40aef60756eefdb3783a0766f3a69cf7d9128a0d2d11a2def`。新正常登录增量单列：已有Up2s66wx/local-mysql-version-t01登录行仅ACCESS_TOKEN和LOGIN_TIME变化，其余全行/全schema严格保持，reviewDigest `f462770862cba31913ba53922eaff92838ca9d2ab4b78110ac4f6d954586a087`；不能将它冒充原Restore窗口全runtime零变。smoke business/Restore/retry POST均0、direct SQL写0，UI未验收，会话已退出；该smoke结束时尚未执行Git-stage retry；其后原操作已闭合，详见独立原Git-stage retry窗口证据。B/C与UI验收仍待完成。 |
| B/C资源绑定与EX01–03真实追加 | Restore真实闭合和独占证明齐备后，codefan单会话70069正常REUSE绑定B/C至既有服务XUXxHkbcRa6ZzkZ0bmtX4w（associationType=W），各到revision3/gen0，未重建业务表。三个真实CURRENT原包冻结同一source75：FULL ZIP SHA `9edc5cdd51507e88670a74c028bf138f476ad84d689f7dc739134edbfc81a7dd`、contentDigest `2b6acf806b16eb23e7cf595325babd1f2ae4f08bd7ff04d53d69594e15a69f6f`，61对象/54声明文件，四D1开发值已核；类别PARTIAL ZIP SHA `a1eb56560e2787d0a0763f30c91bc7aeff96d17e4595be87b7c0020ffe391549`，16对象/14文件；申请PARTIAL ZIP SHA `7d07d61194ee85ee60c946c2b5c6c43a091660c06ca1320ee469a8378f6bbff2`，27对象/26文件，作为FULL请求选择的闭包见证。EX01同一个FULL包选择类别目录分别追加B/C，operations B=gP20y-Y7Ql2VkSbg6cI-LQ、C=INEjWMjPRrKAC_VSb1CjHg均SUCCEEDED/COMPLETED，各12CREATE+1REUSE+3KEEP_TARGET、revision4/gen1。EX02以真实类别PARTIAL/ALL重复同内容，operations B=jkK3XLLPQ4aGW4TKkw4LTg、C=WqHTERSpQ9KG_gUBWRLKjw均成功，各13REUSE+3KEEP_TARGET、changed=false，4/gen1不增。EX03仍用同一FULL包选择申请目录分别追加，operations B=Olk8Uc82R1GVFZHm_P_MZg、C=SGaxUDjpSn2hFPVvUz04Kg均成功，各18CREATE+6REUSE+3KEEP_TARGET、revision5/gen2。六个import实际after计数精确等于原receipt appliedRevision/appliedGeneration，sentinel均保持；每笔保独立intent/dispatch/readback，未知不重放。B重复upload和C申请追加upload均曾多录SHA字符，被本地ValueError守卫拒绝，未产生dispatch/HTTP；随后C缺upload的prepare-plan又在发送前FileNotFound，未形成线上请求。70069窗口的stopped事件和原错误记录保持（bc-ex01-03.finished.json文件SHA `f9d1feabef98bf262311cfe3ec1e43bc2630cfbc01077aad7ba3e2cd7b055d6c`），随后按原正确摘要完成原上传/计划，不是线上重复或版本故障。 |
| B/C独立键/来源与完整SQL保护 | EX01–03后独立只读SQL快照验证每项目12个映射对象、2个非common模块和10个主draft对象，B/C native主键及mapping独立，SOURCE_ID按实际source值保持，源值null才记录原native源主键；真实f_opt_info有SOURCE_ID而无TOP_UNIT，common模块为KEEP_TARGET，未要求虚构列或重写common。`ex01-03-independent-source-id-sql-proof.json` 文件SHA `cfdba132c87096628d1d21f7f272f95c76fb33fe13fde3a75e050f5074757c59`、proofDigest `097c70d76bcbd85b93c7858f4194c8617aea318e442519341a59dffa1a6e637b`；完整85对象digest已核、allSchemasUnchanged=true。`ex01-03-independent-full-database-review.json` 文件SHA `406d787ece53e23654a34e0bd720804a83ee592ff442e2b01461335b417dce39`、reviewDigest `08866fe69bd9716dd066278c2c9c60a8930cefd15c5cae95bd016bc329716947`，第5/6类protectedRowsStrictlyUnchanged=true。B/C本阶段各自合法追加使设计行变化，不宣称whole C unchanged；随后EX04差异阻断/显式确认更新操作已完成，C完整保持及精确正常登录增量已有保存snapshot对照；原最终verify尚未通过，不能宣称B/C全面验收。独立Git故障probe及浏览器验收尚未完成，S15未完成。 |
| EX04操作层完成与最终verify未通过 | EX04已实际完成操作层差异阻断与单key显式确认：UserD仅正常修改B导入类别页，未经确认的原计划只阻断该类别PAGE，未发送其import；确认文件仅1个原kind/portableKey，文件SHA `2c14b063f6ba7104997910a4e12f806b4005bb6a229729d57828375d2d0abe56`。独立新意图单次导入operation `Eae92xkdRASWFhWf9o7Rbg` 已SUCCEEDED/COMPLETED、UPDATE1/REUSE12/KEEP_TARGET3、B revision7/gen3，sentinel保持；readback文件SHA `e9483b615557a9721360e361186f1a16a01e2211b4f75fba1dab5fd82957e953`。保存的bc-ex04-before/after完整snapshot文件SHA分别 `ce52bb075b5c585481b4061391da23cf6c0eaed5599134f1bffc6c6eee649b90`、`9ef4776a7ff5379e509b1eb35e49e9e68a47b8cae9f7380524a243cb8b752900`；纯离线全值比较allSchemasUnchanged=true、C exactRowsUnchanged=true，reviewDigest `9f6f25a67a9b16569bad7c31d7039fc28b730e80c46fe8c92c409f617323f892`。第5/6类比较不是全零变化：唯一保护差异为codefan已有Up2s66wx/local-mysql-version-t01登录行ACCESS_TOKEN和LOGIN_TIME正常更新，beforeRowDigest `834be4dac48e5f05f91656a86b0175d55f805ebd5b666f67a0bbffb1580b8fd6`、afterRowDigest `055196aa5b8e4b6c3d8c17661f86aa04dd20f6e5ae5600f4243df522913a8a5f`，无added/deleted；原行变化明示，不豁免或冒称protectedRowsStrictlyUnchanged=true。最终原verify仍抛ValueError，尚未形成B/C最终验收，具体原因待基于真实native/API/flow诊断；32368已finish，无重复import或授权改值来绕过守卫。 |
| 独立Git故障probe当前阻点 | 独立Git故障probe也已开始实际执行，但未到故障阶段：冻结planDigest `0bd0aa74c677177166c15ccb1a4afeb4cc5b09dab1e6410af31ac2863e302231`，隔离8字符项目Vgb81879的setup、初始A FULL snapshot已成功，operation `RpFs8NSZR7SJeGEo78wkNQ` 为SUCCEEDED/COMPLETED/REMOTE_VERIFIED、commit `c54dd6b8babe7c10ad2dca6b8219933447ea6e76`；B module CONTENT正常修改成功。随后原restore-plan明确code611/WORKSPACE_MISSING，原response文件SHA `167c8b1e84bb585c9c2296ccb06841706824c998aa5b121a5e75b5890d16a723`，Restore执行POST0、fault armed0，不能宣称Git故障/DB_APPLIED_GIT_PENDING/retry已验收。原plan/intent/dispatch/拒绝response与初始fixed commit保留，不重放旧阶段。原proxy PID19260经exact Python/原CLI/plan核验且fault.arm/consumed均不存在后已停止，端口19264无listener；未尝试503故障验收。下一工作仅准备完整workspace的新真实fixture，独立app/module/branch/keys/state/proxy与实际baseline，旧项目/票/状态不改或alias，不给旧generation重标。当前仅为进展保存，研发继续；B/C最终verify、独立Git故障闭合与浏览器验收仍未完成，S15未完成。 |
| Restore原预览拒绝/完整零变化 | 源Restore原预览明确611/PROTECTION_CONTENT_CHANGED，sourceKey为requestSubmit API `3wpuwktUQniVl-4utZUEjA`，原plan-intent/dispatch/response、登录后完整before及原拒绝后完整after均保留，该原拒绝阶段Restore执行POST为0。`source-restore-preview-rejected-exact-database-proof.json` SHA `e60ead04081f3f77cf58f6f09291b23307f0b1b26b73e9f55122365aa1de4dad`、proofDigest `49299b681e672a2c0a7a3cd6bb3a914bab22fbc281589a3aadc5249395de5bcd`：locotest82表+1视图和testapp两表的所有schema/typed rows精确不变，changedTables空、期间无新login/SQL写。两个snapshotDigest因标签等捕获元数据不同，不能以摘要不同误判数据变化；实际比较的是完整schema和typed rows。该拒绝不是未知写，不重标原任务，也不能写成Restore已成功。 |
| 旧部署纯离线精确复现 | 旧已部署JAR5921/corea138纯离线证明 `oa-runtime-diagnosis/final-jar-proof-5921f9fbba93afc0/restore-api-receipt-proof/actual-restore-api-proof.final.json` SHA `051e36752740d8f919b6bf7fcdadb136acd13046851a6729fa110929e83a15ab`：固定D1原生BODY与真实before API两状态各32列经完整PO hydration、实际source.of、NativeKeys.entity、loader定义构造和businessDigest验证，最终业务差异仅publishTime的字符串与Long毫秒类型；`2026-10-03 01:00:50`在实际Asia/Shanghai下精确等于1790960450000毫秒。raw字段、构造时null省略和最终差异分层保存，lastRunTime/nextRunTime的当前null在真实定义构造后两端均absent，不能将它们称为本次611原因；EXT_PROPS候选仅在原native序列化的typedSHA精确匹配后用于PO还原。无普通nullable删除或宽泛日期/嵌套字段忽略。 |
| Restore实现/测试/部署边界 | 新实现仅在Restore内部业务比较统一已声明顶层API/page publishTime、flow flowPublishTime的Date表示，API另投影已声明lastRunTime/nextRunTime运行回执；原生BODY/PrettyFormat/SHA、SOURCE_ID投影及原CAS合同保持。API UPDATE从锁后实际existing复制两运行回执，CREATE仍剔入包伪回执；真实DAO测试覆盖非null、混合null及CREATE。原NativeTarget portable锁本就不覆盖publication日期/运行回执及已声明status/audit，不能宣称这类运行漂移被whole-column CAS拒绝；设计字段/sourceId锁内漂移仍拒绝；业务比较函数对未知/null/nested保持严格，不扩大既有.of构造时null省略合同。内部业务比较对不同毫秒值仍不等；原portable锁不承诺锁内publication/runtime时间漂移拒绝。新实现、68项测试和重新部署已完成；真实新Restore的一次POST已到DB_APPLIED_GIT_PENDING，该数据库应用窗口第5/6类完整保持已核，该数据库应用窗口结束时Git尚未完成；后续只补原Git阶段的真实闭合见接续记录。 |

本机 Git configRevision1、读取 READ_VERIFIED，开发分支 `dv-version-local-t01-20261002`、发布分支 `dv-release-local-t01-20261002`、tag 前缀 `dv-local-t01-`。产品FULLDRAFT commit与正式B0 commit/tag已有成功公开receipt及上述实际证据；release ZIP下载验收已完成；代码/交接里程碑 `9748444f1` 已推送，最新origin状态仍核git log。

代码提交 `a6079ae7a`（51 文件）已推送 origin/master，包含 SOURCE_ID、OptDataScope 容量对齐、canonical 建表缺表及本段真实交接。两份 task-histories 均未纳入提交，保留并行外部更新后的当前内容；发布校验修复及后续实际验收另行提交。

### 测试环境的明确区分

| 环境 | 配置/项目 | 使用边界 |
| --- | --- | --- |
| 全 H2 | `application-local-h2.yaml`；`http://localhost:5173/?id=TestDB` | 用户说明的测试用例准备目标环境；不能将公司库 T01 的已冻结 ID、回执、绑定和数据直接当成此库事实 |
| 公司 MySQL | `application.yaml`；既有 `TestOnt01`，见 `document/model-design/process/test-ontplogy-case.md` | 常规复用既有接口/页面/流程，依赖 Centit VPN。本 T01 是此前明确批准并已创建的公司库隔离 TestDB/B/C，按原交接接续，不覆盖 TestOnt01/02 |
| 本机 MySQL | 3306；开发库 `locotest`、业务库 `testapp`；utf8mb4 / utf8mb4_0900_ai_ci | 用户已授权公司连接再中断时从头重建。已初始化并正常建立新 TestDB/B/C、两业务表和十工件；当前真实事实见上表，不作为原公司库未知回执解决的证据 |

用户补充 SOURCE_ID 合同已实现并定向测试、部署：导出只在原生 BODY 内存中将 null 填成自身 ID（流程为 flowCode），不回写源库、不改 Git objectKey；导入先核 typed mapping，再在目标项目/租户内按唯一 sourceId 复用，未命中则保留未占用入包 ID、有真实键冲突才生成新 ID，落库保留入包 sourceId。差异覆盖仍需明确确认，共享资源仍 REUSE，反向映射及锁内证据不能绕过。MySQL 占用/大小写/资源并发已实际验证，完整 OA B/C 追加仍待源独占 Restore 后完成。

## 暂停检查点状态（保留历史）

用户已明确批准在开发平台 locodetest 创建隔离 TestDB/B/C，并使用专用 test 库存放 OA 业务表；不再等待测试位置决策。代码检查点 `12746d1af`、`6c36664e4`、`76fdd8cba` 已推送，本次暂停提交以 Git log 为准。三类版本 DDL 已实际应用于 locodetest，当前 Java17 API 使用 local-mysql/H2 session 在本地 8080 部署，7 账号登录通过；结构化 generation header 的 XSS 转义缺陷已修复，20 项 Java 测试通过并重新部署。MCP 页面模块归属修复的相关 80 项测试及 type-check 通过。TestDB 模块、角色、用户角色、流程上下文、资源和 Git 配置已真实创建，类别表发布已由只读回读核实成功；申请表和十个 OA 工件尚未真实提交。完整 MySQL B/C、真实恢复及第5/6类运行基线、产品远端 commit/tag 与浏览器验收尚未完成，不能称一期交付。**以本页及[交接记录](session-handoff-20261002.md)为当前事实入口**；[新会话首条提示词](next-session-prompt.md)用于恢复研发。历史切片结果按当时记录保留，各轮有重叠，不代表当前全仓通过。

## S0～S15 当前状态（2026-10-03）

S0 为方案确认，原实施表从 S01 开始。源码、测试、部署和验收分别记录；步骤未满足实际验收前不标为整步完成。

| 阶段 | 源码/测试与实际进展 | 未完成的验收 |
| --- | --- | --- |
| S0 方案 | 完成：一期范围及核心规则已确认 | 无待决策业务规则 |
| S01 契约 | 完成：原生包/命令/持久化合同及执行向量，恢复七字段已同步 | 随实现维护 |
| S02 配置 | HTTP Token/设置测试、迁移和MySQL门禁通过；TestDB Git配置、FULLDRAFT、B0/tag与固定远端读取实际通过；浏览器只读分支呈现已核 | 设置写确认 UI |
| S03 采集 | 原生/typed依赖测试；正式B0、FULLDRAFT、CURRENT FULL/PARTIAL真实包及B/C原生回读已核；导出界面只读61对象/54文件已核 | 浏览器采集preview/选择闭包交互 |
| S04 项目包 | PrettyFormat、FULL/PARTIAL/ZIP严格守卫通过；B0固定ZIP逐BODY及新CURRENT包API下载通过 | 实际导出执行 UI；B0浏览器下载落盘NOT_VERIFIED |
| S05 Git | 产品FULLDRAFT/B0/Restore固定远端字节、真实503原retry/后来C/幂等/6blob闭合；浏览器已有历史/正文/四文件diff可读 | Git写确认/恢复/retry UI |
| S06 映射 | SOURCE_ID/typed mapping/CAS测试及真实MySQL占用/并发通过；B/C原生与mapping独立键、来源和重复保持已核；已有目录/sentinel JSON只读可见 | 导入计划/typed确认 UI |
| S07 引用/资源 | 实际服务/table绑定和授权保持；110声明引用全匹配、40 opaque原文保持；B/C工作流查询属性指向本地flowCode已在UI实读 | 绑定写交互；任意脚本跨项目运行未验证 |
| S08 恢复/门禁 | 源独占Restore到75/gen1、原Git-stage retry和完整保护通过；独立新夹具503/DB_APPLIED/后来C/原retry/幂等闭合；浏览器当前D1恢复结果可读，旧WORKSPACE_MISSING保持 | 恢复preview/写确认/clean replacement UI |
| S09 发布 | 正式B0 commit/tag/43文件API ZIP通过，浏览器B0行已发布可见 | 发布写确认 UI；原一次浏览器下载落盘NOT_VERIFIED，未重发 |
| S10 交换 | CURRENT FULL/PARTIAL API下载/目标上传/计划通过；浏览器导出ALL/目录选择与导入ZIP控件可见 | preview/upload/计划/选择闭包/执行 UI |
| S11 追加 | EX01–04及新B/C修复/REUSE24重复/完整SQL保护通过；浏览器B/C已有D1页、目录/sentinel JSON可读 | 追加范围选择/冲突确认/执行 UI |
| S12 Git 工作台 | Restore/diff/clean replacement已接；已有历史/正文/diff实读，长JSON溢出CSS窄修7测试及HMR呈现通过；旧GitLab VFS入口已移除 | 实际恢复/clean replacement/recovery交互 |
| S13 发布/导出 UI | 四页签实际打开；B0已发布与导出只读61对象/54文件呈现通过 | 发布/导出写交互及浏览器下载落盘 |
| S14 导入 UI | 资源/包外依赖/版本/确认/缓存/no-op已接并测试；ZIP选择控件可见 | upload/范围闭包/更新确认/执行/缓存替换 UI |
| S15 全链路 | 部分完成：原OA/B0/D1/D2/Restore/EX01–04/B/C110引用/Git故障及固定远端证明保持；新增UserD真实IAB只读UI、CSS窄修和前后85对象全值零变化已核；上轮85后端测试与本轮7前端测试分别记录 | 下载落盘、写确认、闭包选择、clean replacement/recovery交互仍未验证，不标整步完成 |

用户进一步确认：现有 Git/版本接口没有真实投入使用、没有其他调用。两控制器按新目标直接改造，废弃接口及旧合同直接删除，不保留兼容路由、旧格式读取、旧来源映射迁入或双实现。能满足目标的 Git 与原生领域读取、导入主键替换实现优先改造复用；归档不使用业务 codec 格式转换，其他活动领域行为和用户数据仍须保护。

## S01 交付

| 交付 | 文件及内容 |
| --- | --- |
| 归档/API 合同 | [s01-archive-and-api-contract.md](../Description/s01-archive-and-api-contract.md)：全量 Git、CURRENT/RELEASE 交换、选择与依赖闭合、固定计划执行、授权及下载 |
| 领域/引用矩阵 | [s01-domain-and-reference-matrix.md](../Description/s01-domain-and-reference-matrix.md)：1～4 实体与状态、真实引用路径、复合主键、5/6 排除断言、后续领域验证入口 |
| 持久化/操作合同 | [s01-persistence-and-operation-contract.md](../Description/s01-persistence-and-operation-contract.md)：identity/revision/generation、状态、幂等回执、来源映射、最小迁移位置与真实长度约束 |
| 替换/写入清单 | [s01-active-callers-and-write-gates.md](../Description/s01-active-callers-and-write-gates.md)：旧接口替换、活动 Workspace/领域/MCP 写入口、Outbox 门禁、OAuth 独立用途、文档和技能清理 |
| 机器格式 | [manifest schema](../../../locode-platform-core/src/main/resources/project-version/manifest-v2.schema.json)、[command schema](../Description/contracts/version-command.schema.json)，采用 formatVersion 2 |
| 合成向量 | [fixtures README](../../../locode-platform-core/src/test/resources/project-version-v2/README.md)、FULL/PARTIAL 两包、commands/expectations；不是 TestDB OA 或生产 codec 输出 |
| 校验工具 | [validate-s01-contracts.mjs](scripts/validate-s01-contracts.mjs)，使用已有前端 Ajv 8 与 Node 标准库，无新依赖 |
| 主文档同步 | [详细方案](../Description/project-version-and-release-design.md)、[分会话计划](project-version-and-release-plan.md)，已同步用户确认、直接接口替换与最终状态合同 |

FULL 向量有 29 个对象、33 个清单文件、30 条依赖；PARTIAL 有 10 个对象、14 个文件、14 条依赖。覆盖草稿/正式差异、未引用正式页面、无节点 API/表、循环调用、角色 A/M、scope 特殊值、字典树、本体精确版本、React 源码、表关系、空目录、长节点 ID、普通正文及外部文件引用。外部文件仅记录引用，不归档文件实体或附件字节。B/C 主键独立目前是预期映射向量，真实分配/落库待 S07/S11 验证。

矩阵内的扩充 fixtures 表是 S03/S07 的后续领域验收目标；本次最小向量不能替代完整字段提取、实际 codec 正文验证和运行保护测试。

## 冻结决定与源码发现

1. Git 保存/恢复/正式发布始终 FULL；开发交换支持 ALL/SELECTED，CURRENT 无需 Git，RELEASE 按固定 commit。导入始终向当前目标追加合并，不覆盖应用容器或删除未选内容。同包分别导入 B/C 是一期独立验收要求。
2. 一个稳定 typed objectKey 只有一个对象，草稿/正式放 definitions。来源身份用独立 projectIdentity，不能由 applicationId、名称或 Git URL 推断。
3. projectRevision、generation、configRevision 用 BIGINT；HTTP 非负十进制字符串，上界为 9223372036854775807。现有 workspace revision/baseRevision 保持独立语义。门禁必须覆盖实际领域/MCP 直写和持久 Outbox。
4. 应用 ID 允许现有自定义 32 字符，不能假定总是 UUID22 或七位。通用模块使用 applicationId + `_common`，可达 39 字符；现有 SQL 多处模块/引用列为 32、模块 applicationId 为 8，后续须核实真实 DDL 后统一容量。OptDataScope 注解长度 16 与 UUID22 生成器的差异也需核验，不能猜测已有实库已截断。
5. Flow 配置和 i18n 的真实复合键可超过 128；Workspace 节点 ID 接受 160。portableKey/targetId 的 128 是索引容器上界。复合、合法长标量及占用保留 `sha256:` 前缀的键用规范 `{kind,sourceKey}` 摘要；同表 sourceKeyJson/targetKeyJson 保留完整原生键，命中后比较完整 tuple，不截断、不把摘要当业务主键。
6. 版本状态为 PREPARING/SYNC_PENDING/RELEASED/FAILED，操作 state/phase 独立。本地 commit/tag 是操作阶段，不另设版本 LOCAL_READY。
7. 持久操作只含 SNAPSHOT/RESTORE/RELEASE/IMPORT。EXPORT_PLAN 是 30 分钟只读冻结计划，不建持久操作回执、版本或 Git 动作；未决写操作产物不按此 TTL 清理。
8. Git 只支持 HTTP/HTTPS Token。gitConfig 保存 Git 专有公开字段及服务端密文，不建设凭据引用表；appSetUp 接收运行字段。现有解码入口不能证明加密写入已完成，S02 必须实证密钥、写入、脱敏输出和一次性迁移。
9. 正式流程需按现有可运行状态判定；审批页面读取 C 节点 optCode，查看页面读取 optParam.viewPageId；Gateway 字典字段是 config.catalog。不可沿用旧最大正版本或宽泛 JSON 字段搜索。

## 实际验证与环境操作

| 项目 | 结果与范围 |
| --- | --- |
| `node document/delopAndVersion/process/scripts/validate-s01-contracts.mjs` | 最终通过 **23 项正向、28 项拒绝断言**。schema、文件 bytes/SHA、封套摘要、引用闭合、精确版本、JSON pointer、范围、复合/长键、BIGINT 溢出及负面命令 |
| 生成过程 | 首轮扩充发现原合成 modules 文件为单对象，按聚合配置合同统一 FULL/PARTIAL 为数组后生成完成；随后文件 SHA/摘要与全部校验通过 |
| Python jsonschema 环境探测 | 系统与内置 Python 均未找到该库；未安装，改用仓库已有 Ajv 8 完成 schema 校验 |
| 文档/格式检查 | 通过：63 个文件的 UTF-8/无 BOM/LF/尾换行/尾空格检查，51 个 JSON 解析、114 个本地 Markdown 链接、代码块闭合；`node --check` 与 `git diff --check` 均 exit 0。格式统计不含既有 task-histories.md |
| Maven、前端功能测试/构建 | 未运行：未修改业务 Java/活动前端实现。上述契约脚本不代表这些测试通过 |
| 数据库迁移、GitLab、TestDB | 未执行；没有新增配置、commit/tag、operationId、测试对象、运行行或远端验证结果 |
| 服务与工作树 | 未 pull/sync/切换分支或重启服务。既有 `document/metadata/process/task-histories.md` 改动保留；本步只改版本文档、schema、脚本和新增测试资源 |

## 下一会话：S02

2026-10-02 S02 已连续开始：并行实现后端配置、一次性迁移及前端唯一表单。真实测试库 MySQL 8.0.30 的 application_id/top_unit 为 varchar(32)、git_config 为 varchar(2000)、app_set_up 为 longtext；88 个项目原始行及列元信息已保存到用户目录受 ACL 保护的私有备份。14 个项目需迁移运行字段，未发现 gitConfig 未知 owner；appSetUp 的 im/mobile/optAgent 等扩展须原样保留。尚未 apply DDL 或数据迁移。

GitLab 项目 API 只读验证成功：项目 703、HTTP clone URL `http://gitlab.centit.com/gitlab/ctm/projects/testlocorepo.git`、默认分支 main、Token 读取有效；没有 commit/tag/push。系统代理访问曾超时，直连请求成功。用户要求不例行检查 VPN，仅在实际 Git 访问必要时检查或重连；不可达可记录并跳过远端验证。

当时历史：本机 8080/5173 服务尚未启动。浏览器读取 TestDB 被工具安全策略拒绝，原文原因是 URL 协议限制；未换浏览器或绕过限制。该阶段继续用后端 API、定向测试及独立测试宿主验证，当时所连 locodetest 未找到 TestDB，并已异步向用户核实测试位置。S02 当时尚未完成。后续迁移、部署及本次用户授权后同一IAB正常只读验核见最新切片；原拒绝不改写，也不作为当前阻塞。

先读本记录及四份 S01 合同，再按计划 S02 实现 HTTP Token 配置、运行字段迁移、唯一配置表单与 TestDB 设置；不重做全仓审计，不受旧公开接口约束。优先完成可验证的秘密保管和单一 appSetUp 运行读取，再设置用户已授权的测试 Git 配置。核实真实 HTTP clone URL；GitLab 页面地址不能直接当 clone URL，不使用 SSH。

最小起点：`ApplicationInfo`、`ApplicationController`、`ApplicationManagerImpl`、`GitRepoManagerImpl`；前端 `app-settings`、shell 的设置命令及应用运行设置消费者。改变活动前端前读取 `locode-www/AGENTS.md`。实际迁移前查询真实表结构并备份受影响 JSON，不使用生产猜测 DDL，不输出 Token 或密文。

T01 可另一个会话独立执行，按 [请假 OA 准备规范](../Description/leave-approval-test-fixture.md) 用现有平台能力创建真实样例，和 S02 协调 TestDB 写入。当前合成包不得上传 TestDB。S05/S09 才开始隔离真实 Git 写入验证。

最小验证入口：本步契约脚本；S02 中受影响 Git/config Java 定向测试显式加 `-DskipTests=false`，前端使用真实测试宿主和实际 package.json 命令，不能以跳过测试的构建充当通过。若后续 pull/sync/切换分支再重启，严格执行根 AGENTS.md 的后端双阶段构建与前端依赖安装流程。

S01 后仍维持 32～50.5 人日的初始总估算，尚无实际导入/联调性能证据可据此缩减。键容量和直写门禁是已明确的实施成本；后续各步按真实修改与验证再校准，不为旧接口兼容或二期框架计费。

## 连续实施记录：S02～S06（2026-10-02）

S02 后端专用配置、AES-GCM、白名单与 CAS、前端唯一 HTTP Token 表单和 appSetUp ownership 已实现。首轮 11 类 Java 定向测试 **33/33 通过，0 跳过**；前端 shell 27＋preview 10，合计 **37/37 通过**，三处类型与插件边界检查通过。首轮 Java 包含之后删除的旧单对象内部测试，只记其当时结果；新接口能力不以这些旧用例代替验收。

真实 MySQL 结构迁移已执行 `20261002_application_git_config_schema.sql`：git_config 扩为 TEXT，新 identity ASCII binary 可空，三个 BIGINT 默认0及 identity unique 索引。先在独立自建 probe 表验证异常定义拒绝、正常执行与重复执行，再清理该 probe；真实执行前按主键逐字段比较私有备份，执行后 **88 行全部原字段不变**。备份实际文件 SHA256 为 `449be7f3401eb3f0ef5fb8c1a814eca0ca3dd410d1488fc16e7388e707fe483e`，早先人工记录摘要不作为执行依据。

后端 core 安装、API 打包和本机启动已成功，PID记录在受保护目录，8080登录和5173 API代理均有真实验证。当前运行的是该次 S02 打包；之后 S03/S04/S05 源码更新尚未再次打包部署。无 pull/sync/切分支。测试进程禁用流程定时执行，不启动旧独立 IM 服务。

当前文档测试管理员只有主租户维护权限。跨租户预检返回403后，没有绕过权限或更换账号越权：显式维护 **5 个有权项目，其中2个运行配置项目**，其余83项目原字段、身份空值和零计数器均保持不变。5个项目 identity 唯一，按实际变更核对计数器；运行 JSON 等价、IM/未知扩展保留、再次apply不变均已通过数据库与HTTP核验。其他租户须由其管理员显式迁移，现有身份列不能据此收紧NOT NULL。

S02 真实 TestDB 设置仍未做：当前连接库无此项目，来源确认问题尚未收到答案。独立配置接口 probe `DVConfig_20261002` 已创建并完成真实 HTTP 验收：REPLACE 密文保存且公开响应无秘密、KEEP 不变、CLEAR 清除、过期/数字修订拒绝、SSH 拒绝、普通设置与扩展保留、runtime secret ownership 拒绝、5173 代理一致均通过。最终清除凭据并禁用 Git，保留隔离 probe 供后续检查；它不是 TestDB OA。连接测试读取 VERIFIED/READ_VERIFIED，写入 NOT_VERIFIED。HTTP GitLab API读取曾验证项目703/main/clone URL/读取权限，无远端commit/tag/push。

S03 新统一采集Manager、只读loader、选择及typed引用扫描已进入源码，mixed collector验证进行中。S04 新统一ProjectArchivePackage/IO/Schema、目录与ZIP完整预检及有效领域codec正在验证；唯一schema通过 Maven resource 引入，无资源副本。旧 ApplicationVersionController/Manager、GitVersionService、WorkspaceVersionArtifacts、GitObjectVersion 及旧格式测试已删除；新应用版本控制器将在新链路接入时建立，没有兼容路由或format1 reader。源码中 WorkspaceArchive 引用已清零，底层有效codec改用WorkspaceArtifact。

S05 Git底层已改为按projectIdentity＋repositoryKey定位的bare仓库、相同物理路径锁、in-core完整树提交及expectedHead CAS，固定完整40位SHA读取/历史/diff不checkout；删除pull/reset/force/文件库克隆通道。4个本地Git测试已通过，覆盖目录内容、旧文件移除、只读状态不变、原操作重试与并发首写单一成功。持久operation和项目Git外部接口尚未完成，不称S05整步完成。S06 typed来源映射实现开始，尚未运行或迁移新表。

第一轮S03～S05集中测试编译成功，**68项执行，56通过、12归档错误、0跳过**；错误均来自schema检查时Fastjson省略required version:null，已修序列化并重测。Node合同脚本在修正真实sourceKey和React类型后 **24正向＋28拒绝**通过。S04实际结果以随后JUnit重测记录为准。

T01已交付[离线准备目录](../fixtures/leave-approval/README.md)：意图清单、环境绑定、只读盘点入口与8个纯Node预检测试；没有真实OA正文、表发布或审批运行记录，不等于TestDB OA验收。

前端依赖曾因vendor子工作区安装而产生错误junction，代理停止手工修复。root发现当前pnpm11.19的optimistic-repeat-install快速检查即使--force也提前退出；正规执行 `pnpm install --frozen-lockfile --force --optimistic-repeat-install=false` 完成1806包安装，schema tsc实体入口再次可用。未手工删除或改写用户目录指针，锁文件未改；恢复后的类型检查与T01入口验证继续执行。

冻结补充：旧archiveSources来源运行映射不进新包、不迁入映射；仅FULL研发快照保留真实tombstones，交换导入不执行删除。appSetUp只按已证明非秘密配置白名单归档，不能整对象导出或把所有配置误当第5类运行数据；PARTIAL追加保留目标全局设置。未分类mobile/optAgent等字段仍须明确诊断和源码核对。

## 本地提交检查点（2026-10-02）

按用户要求保存当前阶段源码与文档，不推送。提交包含 S01 合同、S02 已验证配置实现、S03～S07 已落源码及待集中执行测试、T01 离线准备；并不代表一期全部完成。无关的 metadata 任务历史改动保留在工作区。Token、加密密钥、数据库备份、登录信息与测试私有记录不纳入仓库。提交后继续集中 clean 测试和新 API 接入；不因提交暂停后续工作。

## 提交后继续及原生正文调整（2026-10-02）

已本地提交 `b7ac9f7ca`（180文件），未推送；metadata任务历史改动保留。随后clean实际执行139项，102通过/37错误/0跳过：S03真实采集器17项通过，归档合成样例15错误、引用正则17错误、H2参数5错误。修正后再次执行81项，80通过/1错误/0跳过，剩余为H2的1000个UNION解析StackOverflow；已改参数批量表达，待复测。该轮也验证root新增裸Git标签及快照操作链，但不是TestDB完整验收。

用户指出Git不需要业务文件格式转换，当前实现正在直接改为原生JSON BODY，并删除不再使用的codec、artifact-index和源码拆分；这不是历史兼容或新增版本分支。Git保持全量原主键，导入才转换主键。先前codec相关通过结果只记当时执行，不能替代调整后的测试。S05状态/历史/diff/快照预览、执行和操作查询已接新API源码，尚未重新打包部署。

原生正文调整后实际执行141项，139通过/2错误/0跳过：剩余分别是新编写的无workspace样例仍引用已移除节点，以及目标读取将原生时间戳误读为数字；这两项不涉及历史格式兼容。前者仅修正样例为引用完整的当前对象，后者按实际JDBC类型修正。用户新增PrettyFormat要求已落实到统一采集BODY出口与manifest输出，Git/ZIP保留相同字节；已补相应格式和往返断言，待下一轮执行。

S09发布管理与S10当前/固定发布版本整体和部分导出、上传预览已继续落源码并接入新路由；冻结下载不重读当前项目正文。新功能尚未重新打包部署，不能视为TestDB或远程GitLab验收。

随后 JDK17 集中执行 **159 项全部通过，0 失败、0 错误、0 跳过**：覆盖原生采集/依赖、归档读写与 PrettyFormat、Git 全树与固定读取、发布状态和重试事务、整体/目录导出和上传冻结、来源映射与真实目标证明、持久 ZIP 产物边界。此次计数包含新增发布 H2 7 项、开发交换 5 项、产物存储 17 项；包构建跳过测试不能替代这些实际测试。现代前端独立 JSON 下载出口已使用 `JSON.stringify(..., null, 2)`，表/元数据归档统一走后端 PrettyFormat 出口；HTTP JSON 响应与内部摘要不作文件格式化改造。

继续推进 S11 的真实追加事务和 S08 的共同写入门禁。审计发现普通 Workspace/页面/API 等写入口还未统一接入项目行锁与 generation，因此当前不能声称恢复或导入已具备完整并发安全，也未接未完成的恢复执行入口。下一切片优先补真实 Workspace 请求/持久队列的 expectedGeneration 和服务端事务门禁，再补其他活动写入口。

新增资源关联 context 保留规则及 ER 每个实际 canvas 的原生版本证明后，再定向执行引用转换 21 项、真实目标 H2 9 项，**30 项全部通过**。来源包中的 W 关联不授予目标 W 权限，APPEND 不新建或扩大资源授权；列与表的版本证明分别核对实际来源位置，不能借用同 ID 的另一 canvas 摘要。此轮不重复无修改的已通过测试。

## 前一续接切片：S08/S11 收尾与恢复内部事务（2026-10-02）

最近本地提交仍为 b7ac9f7ca，未提交/推送本轮变更。所有既有未提交与未跟踪成果保留，无关 metadata/task-histories.md 未动；无 pull/sync/分支切换、服务重启、真实库迁移或远端 Git 写入。8080 仍为此前 S02 包。

实际门禁补齐 Role/RolePower、ontology 六写和共享 table/meta 保存、批量、关系旧/新端点、回退、发布、元数据同步。共同 scope 按真实 App 排序锁定，保持原权限；共享请求使用读取时冻结的 X-Project-Generations canonical string map，发送时不补值。租户全局角色保护真实租户 App 集合，只给有 typed 定义影响的 App 计数。资源 scope 按实际服务/关联重核、完整 LOB 摘要及提交/回滚缓存失效；资源绑定也锁同一服务行。metadata GET 发布预览自愈 DAO 写已删除，明确发布才变 S，已有 precision 与缺失主键恢复行为保持。详情见[当前门禁核对](s08-write-gates-audit.md)第 8 节。

前端实际 clean replacement 贯通 shell/VFS/editor/preview：POST 前干净编辑器/maintenance/outbox/conflict保护、原幂等请求，DB_APPLIED 回执核验后原子 IndexedDB CAS、正文重载与关闭 clean 文件 tab；未知结果继续冻结。成功 replacement 后新宿主轮换 native client，旧异步请求保留原代数/map。工作台更新确认后使用原 revision/generation 重新预检，pending 只能在核实原操作 FAILED 且未应用后结束。MCP 原 generation、shared map 和 receipt 保护、README/活动 skills 已同步。

Restore 已验证同项目原键增改删/无变化、一次计数和 DB_APPLIED 同 TX、异常回滚、保护/目标漂移、UserRole/正式模块/共享表阻断、资源证明顺序和 workspace 控制重建。新增 captureInVersionTransaction 必须平台 TX + VERSION scope，复用同一原生 collector 读取自己的未提交正文，使用本事务预计 revision；不是 REQUIRES_NEW 的 capture。此内部采集尚未接 Apply/外部编排，准确结果持久关联原操作仍待落实，恢复路由未公开。

| 本轮验证 | 结果/范围 |
| --- | --- |
| core reactor compile | SUCCESS；后续 Maven test 阶段编译覆盖本轮新增源码，不是 skipTests 测试证据 |
| Apply7 + ConfigurationDAO2 | 首次复跑 9/9；fixture 采用真实 CLOB 与完整原 tombstones，未削弱校验 |
| 门禁/资源绑定集中 | 38/38；后续 Gate/Role 新增回归以最新集中轮为准 |
| metadata/回执/索引 | 52/52，0 跳过 |
| B/C Apply8 + ontology3 | 11/11；同包真实规划/分配/DAO/映射，权限为fixture seam，不是全范围实际验收 |
| 最新 Gate/Role/collector | 42/42：Gate16、Role5、SnapshotManager14、DatabaseLoader7；typed references4另轮通过 |
| 最终 Apply/Restore/config | 23/23：Apply8、Restore13、ConfigurationDAO2，0 跳过 |
| MCP 全套 | 627：626 通过、1 既有跳过、0 失败；typecheck/目标格式通过 |
| 前端定向 | shell192、最后native client/shared34、editor-ui55、preview45、core11，API18、permission88、授权binding24/host1、本体123通过；计数有重叠，不相加 |
| 静态检查 | 相关shell/preview/API/admin/permission/ontology typecheck与目标Prettier通过；任务范围diff检查通过，既有两份task-histories不改格式 |

完整日志名及失败后复跑经过在[交接记录](session-handoff-20261002.md)。Restore10 首轮 fixture scope/诊断读取失败已按真实合同修，最终13项通过；中间 Gate assertion/Role重复建表 fixture失败已复跑通过。一次误传 pnpm 参数触发 shell 整包测试，在 application-runtime-url.test.ts 出现3个dev origin断言失败后取消，未改该无关文件。不得称全仓前后端测试通过。

下一起点为固定历史 SHA、source/protection 双包持久、准确恢复结果与 DB_APPLIED 同事务冻结、向前 Git 与原产物阶段重试，然后合同/Controller/UI接线和必要故障测试。实际 MySQL read-view/gap/collation、运行数据完整基线、TestDB/OA、B/C全范围、正式tag/下载与浏览器验收尚未完成。真实迁移/部署遵循根AGENTS，不以当前源码和H2结果冒充验收。

## 当前连续实施：已推送与恢复编排接线（2026-10-02）

用户后续明确授权提交并推送，且要求持续在本会话执行，不按小切片切换会话。`12746d1af` 已提交 305 个任务文件并推送配置的代码仓库 origin/master；两份既有 task-histories 修改保留在工作树，未纳入该提交。代码仓库既有传输配置不构成产品 Git 的 SSH 能力；产品继续仅 HTTP/HTTPS Token。无 pull/sync/分支切换，无关 metadata 历史未动。

Restore 计划固定 40 位 sourceCommitId 和源/保护 FULL DRAFT 包、原身份/租户、revision/generation/configRevision、仓库 key 与双 HEAD。执行严格七字段，先持久原源包及保护包，再在实际 VERSION/App 锁内重核配置 revision 并原键 Apply。准确原生结果树通过 captureInVersionTransaction 在同一数据库事务内写入原 operation checkpoint CLOB，与回执、领域写和计数一起提交/回滚，不在数据库事务内做 ZIP/Git/文件 IO。普通字段限额保留，大树独立受统一包总量/条目/UTF-8 检查；后续 phase 追加不能修改树，公开回执不暴露树或路径。

DB_APPLIED 后只物化确切结果 ZIP、生成前向 commit 并验证原树字节和 HEAD；Git 失败派生 DB_APPLIED_GIT_PENDING，显式重试只补原结果/原阶段，不重新 Apply 或采后来编辑。配置/generation/HEAD 漂移、准确树损坏以及已登记 ZIP 缺失/损坏拒绝继续；没有 worker/自动恢复。公开 restore-plans/restores、原操作查询/重试和严格七字段合同已同步。工作台固定历史 SHA 提供恢复预览、保护摘要、增改删清单及显式确认，并接真实 clean replacement；已知 DB_APPLIED 待补 Git 与未知回执继续保留原身份和冻结保护。

| 当前实际验证 | 结果 |
| --- | --- |
| restore-durable-tree-current-tests.log | 31/31，零跳过：Apply H2 16、Operation Manager 9、原 DAO H2 3、checkpoint decoder 3 |
| restore-orchestration-current-tests.log | 31/31，零跳过：真实 ZIP/bare 编排 12、Artifact 18、实际大树 CLOB/SQL CAS/原子回滚 H2 1 |
| executable Restore 合同向量 | Node 31 正例/44 拒绝通过；不代替 Controller/实际环境验收 |
| dev origin 定向 | 23/23，包括两项优先级回归；shell typecheck 通过 |
| Restore 前端定向 | shell 3 文件 65、真实 VFS 11、preview DOM/registry 9 通过；与其他轮重叠 |
| shell 整包最终复跑 | 43 文件/726 测试全部通过，0 失败；maxWorkers=4；日志 C:/Users/codef/AppData/Local/Temp/locode-s12-full-shell-20261002.log |
| 恢复前端静态检查 | 最后 shell/preview typecheck 均通过，8 个触及 TS/TSX Prettier 通过 |

此前三个 dev origin 断言失败来自本地 `.env.local` 的 VITE_APPLICATIONS_ORIGIN 泄漏到测试，且 `(import.meta as ...)?.env` 绕过 Vite 对 import.meta.env 的测试变换。已改为直接读取 import.meta.env 并显式隔离测试环境、增加优先级回归；未修改本地配置或 URL 选择规则。无需用户决策或手动操作。shell 整包第一次正确复跑为 677/678：另一个 suite 缺真实 FILE_TYPE_EXTENSIONS mock 导出、一个 DB read 参数断言漏 captureDatabaseGeneration；均已按实际合同修测试，最终恢复全部 suite 后 726/726 通过。

当前工作顺序继续 S05 冷缓存远端历史、S12～S14 资源/精确版本交互和旧在线 GitLab 同步清理；不因记录本段结束会话。实际联调必须确认 TestDB 所在环境，当前 locodetest 无该项目，已请求选择在当前库新建隔离 TestDB/B/C 或提供已有后端。新 DDL 未实际应用，新接口未部署；真实 MySQL/OA/B/C/远端/浏览器验收仍待完成。

Restore 缓存窄核对完成：页面/流程草稿及本体文档每次直接读 DAO，API 缓存只加载未被恢复改动的正式定义，data-scope 每次读取实际权限/范围；RolePower 的提交后失效同时清角色与 scope-configured 缓存。ontology/relation 聚合是正式证明，只 REUSE；本体草稿及 ER 关系原生正文归 document，仍按原 docId 恢复，不写 OntologyDefine/MetaRelation 或物理库。没有为此新增缓存框架或正式写入。

## 当前后续收尾与本地部署（2026-10-02）

恢复提交 `6c36664e4`（38 文件）也已推送 origin/master。此后持续在同一会话推进 S05/S12～S15，没有创建新会话。冷 bare 缓存从仅 HTTP/HTTPS Token 的原远端拉取对象，验证 FULL 原生身份/租户/类型后才推进私有 refs/locode-cache；只读刷新不修改本地 branch/HEAD。冷写从原远端 head 向前建立本地 CAS，读取/diff 只返回 manifest 管理树，写入保留原非管理普通文件并拒绝碰撞。没有 force/checkout/pull 或历史格式兜底。

导入 UI 已补包外文件、资源/关系明确原键和精确版本映射，修正 ruleId 与 typed 原键选项，不再猜首字段。上传的依赖路径/必需性/版本及后端最终 bindings/requiredAccess/exactVersions 显示在预检中；仍用原八字段、原 revision/generation，闭包与授权由现有后端证明。在线 Locode 不再注册旧 gitlab-sync 或构造可写删的 VFS adapter；独立 OAuth GitLab 工程用途保留。

补齐实际 no-op 语义：Apply 的 changed Boolean 公开到原回执，原 appliedGeneration 同样显式投影。只有已知 IMPORT/RESTORE DB_APPLIED、changed=false、原 expected/applied revision/generation 全吻合的回执才释放真实 clean guard，不读新 snapshot、不 adopt generation、不关闭 clean tab、不轮换 native client。缺字段、字符串false、未知/错误阶段/类型、错计数或矛盾嵌套证据仍阻断；Git 待补保留原操作 marker，不再错误要求所有操作必增 generation。

| 当前实际验证 | 结果及边界 |
| --- | --- |
| git-cold-restore-current-retest.log | 26/26、零跳过：Cold Git9、原生 Git5、Restore 编排12；首轮 byte[] parse 编译错误已修 |
| git-release-exchange-noop-retest.log | GitManager4、Release H2 7、Exchange5 均通过；新 no-op test fixture 两次错误完成入口/空回执已纠正，未削弱生产校验 |
| operation-noop-current-final.log | Operation Manager10/10、零跳过，包含公开 no-op 原计数及显式 Boolean |
| S14 shell / preview | bindings20 + 实际 VFS22 共42/42；导入 UI/registry/hook/adapter35/35；最后 RolePower 复合键 DOM/八字段计划回归7/7；shell/preview typecheck及目标Prettier通过；与此前测试重叠 |
| 受影响应用构建 | shell/preview production build 各成功，仅已有大 chunk 警告；构建在最后 RolePower tuple 小修前，之后已做7项定向测试、preview typecheck及格式检查；打包不作为测试证据 |
| SQL 表达式静态回归 | validate-version-schema-checks.mjs 23项通过；只针对实际MySQL CHECK引号转义呈现，不放宽表达式语义 |
| MySQL 隔离演练 | 三脚本各执行两次，精确列/索引/CHECK验证通过，7临时对象0残留；原表结构/行保持；两次早期SIGNAL失败已定位/修复 |
| 真实增量迁移 | operation/mapping 新建、F_APPLICATION_VERSION增量已成功；89应用原身份/计数保留、原版本0行保留，不回填83未迁移项目、不提升旧版本 |
| 双阶段后端构建 | current-core-install.log、current-api-package.log SUCCESS；均skipTests，不计测试通过 |
| 前端依赖 | pnpm install --frozen-lockfile SUCCESS，58 workspace，pnpm11.19.0；锁文件未改 |
| 实际本地部署 | 核实/备份并停13204旧API，新Java17 API PID1192在8080启动；5173开发服务继续使用活动源码，不启动5180 |
| HTTP smoke | 既有授权登录及probe直连/5173代理12 GET全部通过；不存在的操作键明确NOT_FOUND，非真实操作回执验收 |
| 实际拒绝检查 | Restore计划分支名/执行残缺字段、设置写缺generation均code611拒绝，probe项目计数/名称不变；非真实恢复/导入验收 |

实际迁移私有备份/原DDL/精确行摘要在 `C:/Users/codef/.locode/version-work/2026-10-02/schema-applied-20261002-205454-009e49a8/`；隔离演练记录在 `schema-20261002-205100-4bc106e1/`，旧JAR及启动/HTTP日志同属私有目录，秘密不进仓库。MySQL8.0.30、lower_case_table_names=1、max_allowed_packet=50MiB；超大恢复结果的数据库传输容量与统一包256MiB上限有区别，当前小样例不需调全局参数，不宣称任意256MiB结果可写成功。

接下来在本会话做真实 TestDB/OA、部分追加、B/C独立键/未选哨兵、运行第5/6类基线、恢复与Git故障、发布tag/下载及浏览器验收。当前TestDB位置选择仍待用户回答；只需确定在现locodetest新建隔离TestDB/B/C还是提供已有后端，不需要用户修dev origin测试或手动执行构建/迁移。上述本地部署/拒绝检查不能替代这些验收，S08/S11/S15不标整步完成。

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
