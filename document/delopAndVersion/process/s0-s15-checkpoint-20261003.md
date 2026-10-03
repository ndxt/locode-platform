# S0～S15 暂停检查点（2026-10-03）

## 2026-10-03 一期必须范围收尾（最新）

用户已主动授权续接，本次限定的一期必须代表路径现已完成并严格验核：Restore 明确 null/LOB；草稿 V1 与正式 V2；独立 ZIP CREATE/REUSE/逐项 typed UPDATE；dirty 拒绝、clean 工作区刷新；原 receipt 读取与 Done；A/B 四次只读 API 允许/拒绝。Java 17 定向 56、前端定向 61 按独立窗口通过，打包跳过测试不计测试证据。**S15 保持 PARTIAL，不称一期交付；二期组合与矩阵不自动续做。**

详见[一期必须范围收尾报告](phase1-closeout-20261003.md)。新源 Ui562a9f 为 rev7/gen1/ws4/config1，新 ZIP 目标 Ui09fe0c 为 rev5/gen2/ws4/config0。新 Restore A5QbItdxRhm2-t0xwJw3nw 与 ZIP 首次 X_wqP_nDTqyHM3xMj2oRiA、全复用 54Z88wO2Q56LcC9NWpKCHg、单页面更新 Rkebxk2XSiy2EtF6rLEMgQ 各有独立真实 baseline/原回执/严格全85证据，不重放旧操作。

代码修复 c51bd422e0706b14d5247433de9d7e7db38210bd 已推送且当时新读远端一致；其后外部 admin 提交 3689ea4f761532a3d2e2a4cf9ed219405a5af0cc 不属本轮验收；本报告与入口文档另行提交，最终 HEAD/远端复核见私有 phase1-final-repository-proof-20261003.json。浏览器 UserD 登录和现有 Java/Vite/MySQL 服务保留。原 ib8 strict FAIL、Ui936f80 UNKNOWN、公司旧 stage、用户下载 PASS 与 IAB 独立取消仍按原结论保留；两份 task-histories 与外部改动不纳入本轮提交。

下方全部原文是历史检查点，按原字节保留。本次限定必须项没有待自动续做的工作；后续追加或新会话须由用户主动授权，不自动创建会话。历史首提示词中的“先修复 null”不再作为当前待办。

用户最终选择“文档保留本地，暂不推送”。本轮代码修复c51已推送，文档仅本地提交；外部admin提交3689不由本轮推送，不自动续推。最新本地HEAD/新读远端和服务状态见私有`phase1-final-repository-user-deferral-proof-20261003.json`。

用户已要求暂停研发。本次只收束证据、文档及提交推送，不继续修复或执行写操作；浏览器和现有 Java/Vite 服务保留，没有拉取、切分支或重启。此报告为当前权威入口，下方旧交接按当时时点保留；**一期尚未完成，S08/S15仍为 PARTIAL**。

## 当前检查点

- 本暂停文档提交前的代码HEAD为外部样式提交 `3da8b71d776f63910250fd26c4ed32da261575ff`，已推送并新读远端一致；它不属本轮版本功能测试/验收。本功能代码 `a30e527b7e03488425865940fb310ca28b77e05e`、此前功能017d/高度1d及文档5084也已推送。本次暂停文档最终提交另核实际Git，不重置到旧提交。
- 本机 MySQL 为 locotest/testapp。Source77/gen1/ws25/config1、B8/gen4/ws7/config0、C6/gen3/ws5/config3保持；源产品 Git head `028ced498fb4692b1fd54395ea1af68f4d8ba9b8` 与源码 HEAD 区分。
- 独立夹具 Uif90ce2（identity `cBshwp-IT0uja-cwefRgew`）当前 **rev8/gen1/ws5/config1**，开发 head `9f773c5edc7d9a6c59e6bcf4702a12e7e49baa23`。旧319快照及R7发布仍使用原rev5/rev7，不追补新计数。
- 用户系统浏览器单页/单JSON与导出ZIP：**用户报告 PASS**，未独立核路径/字节。普通下载设置已确认完成，目标为 `D:\projects\RunData\temp`。工具IAB旧6064字节下载为 canceled/0Bytes，无complete/path，原因未确定；这是独立 NOT_VERIFIED，不覆盖用户手工PASS，IAB下载调查已暂停。

## S0～S15 权威状态表

“主链已验”只覆盖已记录的实现及代表路径，不表示全仓、全部错误组合或一期整体完成。

| 阶段 | 实现/定向验证 | 实际验收及边界 | 暂停结论 |
| --- | --- | --- | --- |
| S0 方案 | 一期范围、全量Git/部分交换/追加及数据保护规则确认 | 无新增设计决策；不重新审计或设计 | 完成 |
| S01 契约 | 原生BODY、PrettyFormat、typed key、CAS、操作/包合同及向量已交付 | 维持现有合同；新Restore缺陷是实现不符，不能靠放宽合同通过 | 完成 |
| S02 配置 | HTTP Token、迁移、唯一设置及权限门禁已实现/验证 | 新夹具正常API配置保存/只读连接已验，未验设置UI；Git UI写另列S05，不推广到未授权租户 | 主链已验，设置UI边界保留 |
| S03 采集 | FULL/PARTIAL、DRAFT/PUBLISHED及typed依赖闭包已实现 | 新全量11对象/8文件；旧部分6/5、新部分6/6分别核齐，应用描述context仍可在包中 | 主链已验 |
| S04 项目包 | 原生JSON、PrettyFormat、ZIP/路径/限额守卫已验证 | 固定原生包/Git字节已核；系统浏览器下载用户报告PASS，IAB落盘字节未核 | 主链已验 |
| S05 Git | bare repo、固定SHA、HEAD CAS、持久产物和原阶段重试已实现 | 319全量保存、历史/diff、原503重试和固定字节已验；不重放原成功操作 | 主链已验 |
| S06 映射 | SOURCE_ID、typed mapping、独立键/CAS及MySQL占用/并发已验证 | B/C独立键、重复REUSE、确认UPDATE已后端验；基本绑定UI纳入剩余导入代表路径 | 后端已验，UI联合待验 |
| S07 引用/资源 | 声明引用转换、共享REUSE及权限/资源保护已验证 | B/C 110/110声明匹配、40 opaque保持；不承诺任意脚本跨项目安全运行 | 后端已验，UI联合待验 |
| S08 恢复/门禁 | 原Restore/原Git重试、generation及保护门禁已有验证 | 新整项目Restore回执成功，但两草稿publish_time源null未恢复；保护状态和持久产物成功不等于目标完整匹配 | **PARTIAL：一期缺陷未闭合** |
| S09 发布 | 正式来源、不可变tag/版本状态与固定包实现/测试通过 | 原B0及新R7一次发布通过；新R7仅正式Page/API，Flow version0被排除，不是业务部署 | 主链已验 |
| S10 交换 | CURRENT/RELEASE导出、上传/预检API及选择闭包已实现 | 部分导出闭包、用户手工下载已验；项目ZIP正常完整导入UI链仍待 | **PARTIAL** |
| S11 追加 | 追加事务、未选保护、REUSE/CREATE/显式UPDATE已实现/后端验 | B/C追加、重复/更新及完整数据库保护已验；对应项目导入UI链未完整闭合 | **PARTIAL：后端已验/UI待验** |
| S12 Git工作台 | 历史/diff、恢复与宿主replacement已接，三类单文件版本管理已验 | 新恢复有3个clean标签关闭、host reload及8/gen1/ws5一致观察；恢复语义缺陷、基础recovery仍待 | **PARTIAL** |
| S13 发布/导出UI | 正式预检/确认、选择导出及列表窄修已实现 | R7一次发布与部分导出已验；列表本次12定向/HMR只读通过，未重复发布验自动刷新 | 主链已验 |
| S14 导入UI | 包选择/依赖/绑定/typed确认与缓存协调已接/测试 | 单对象JSON导入/undo/save已验；不能替代项目ZIP REUSE/CREATE/确认UPDATE及工作区刷新验核 | **PARTIAL** |
| S15 全链路 | OA、原Restore/B/C/Git故障、单文件版本及新采集/发布证据已保存 | 新null缺陷与导入UI、状态/权限代表路径仍未闭合；不合并历史测试为全仓 | **PARTIAL，不能称一期交付完成** |

## 最新整项目 Restore：成功回执与未闭合缺陷

原 operation `ib8_U98fTVOQO2hNFrwklw` 为 SUCCEEDED/COMPLETED/dbApplied=true；开发前向commit为9f773…、parent为319ef87…。独立proof `s15-ui-project-restore319-20261003-rev7-saved-review-state/post-independent-proof.json` digest：

`234bf6487f6f0a91e01d20c2b1a170351fa3ca81399df623cab8812b36e4b204`

结论为 **FAIL_NATIVE_NULL_RESTORE_ACCEPTANCE_WITH_PROTECTED_STATE_AND_DURABLE_SUCCESS_RECEIPT**。Page/API两草稿的publish_time仍09:13:01，来源319中为null，普通updateObject跳过null，目标未完整恢复。候选withNullField尚未实现/测试；须先核Restore允许字段及LOB语义，不能全局放宽普通更新。

这是**整项目Restore**问题，不能改动用户单文件import/restore保留当前模块、身份及元数据的合同；正常Save既有服务端审计列仍单列。不得SQL补值、重放此次success，或给旧operation追补新generation。

完整85实际差异仅新operation1及app/workspace/Page/API四既有行，4行差异逐列列证：app计数/时间、workspace正文/时间、Page sourceId/时间、API sourceId/时间及三处JSON键序；JSON语义完全相等，不能称字节不变，也不能将prepared目标不符自动豁免。其余旧rows、DDL、正式Page/API、Flow/modules/四context、runtime/business、旧ops/versions、Source/B/C保持。source319的8payload+manifest共9文件、protection10payload及实际恢复产物分别保留；9f固定11blobs等于actual applied/restoreZIP，其他11remote refs保持。自动3次原receipt GET200，没有手动核对/Done。1649→暂停3028全85 strictzero；宿主replacement计数与SQL一致，基础recovery仍部分验核。

## 一期必须与二期取舍

| 安排 | 后续范围 | 必要性 |
| --- | --- | --- |
| 一期必须 | 最窄修复整项目Restore明确null写入，并在独立新夹具/新意图验证目标字段、LOB、固定产物及全85保护 | 核心恢复正确性，不能延期或用成功回执替代内容验收 |
| 一期必须 | draftModel/正式状态的代表只读验核；独立项目ZIP完整导入覆盖REUSE/CREATE、typed UPDATE明确确认、基本绑定与工作区刷新 | 用户正常使用主路径；单文件JSON成功不替代项目追加 |
| 一期必须 | 基础dirty拒绝、clean明确确认与replacement、幂等/原回执读取及Done代表路径；A/B一组允许/拒绝路径 | 防旧正文回写、未知写重放及权限误用；不重跑原OA |
| 二期可延后 | 低频设置表单专项回归、断线/跨会话/故障recovery组合穷举、复杂依赖与角色矩阵、额外大规模专项/性能优化 | API配置/权限及Git主链已有证明；先完成一期代表路径与既有限额/保护，不降低权限及基础安全门禁 |
| 暂不承诺/不新增 | 任意opaque脚本自动跨项目改写及运行安全承诺；单Flow外来context注入或engine改造；高级merge/分支图/自动恢复框架 | 超出当前合同；单Flow只定义、忽略外来context是用户明确选择 |
| 本次可省略 | 继续诊断工具IAB下载取消或重复已成功操作以制造新截图 | 用户系统浏览器已手工PASS；IAB原因未知独立记录即可 |

上述调整不把S15改成完成。用户在新会话继续授权后，先处理Restore null缺陷，再按一期表补代表验核；低频功能不提前实施。

A/B运行角色账号依据用户授权的 `document/model-design/process/test-ontplogy-case.md` 及既有私有文件读取，口令只在内存使用、不打印。它们与B/C目标项目及ROLE_POWER的A/M分类是不同身份；优先复用原UserD浏览器并核实际登录，不重跑已完成OA。

## 测试、部署与工作区

后端旧85/85与单文件本轮45/45为独立定向窗口。前端旧100/100独立保留；列表窄修本次12/12（原7+新增5），两处typecheck/格式/限定diff通过，不称旧93重跑或当前全仓105。没有为本次暂停新增修复/测试。列表实际stdout未保存，execution-report SHA `d08f0977878fbdd5666817fdf5afee33c8a3a6b689ae040045b2ffedf0b8ea69` 记录真实命令/exits/sourceSHA。

Java17 API记录PID15524，JAR `b0241f96dfbfc15b7cf7c82cdf4bc7a0ae6d6bb51f7793f899ef88753a755278`，core `b95a360cf4a2d4c1677ad791c9094146075637cf7bbd5f7e228c8e38c4c6f60f`，部署smoke `75bc37b322f7c97b69b2e9bd5b51cccef384836daef755ae03516f552a1cd808`。后端未变，不重包；暂停不是停服务。以后pull/sync/切分支后的重启完整执行AGENTS，skipTests构建不算测试。

保留全部未提交/未跟踪内容。先前EditorTabs.tsx及preview-ide.css外部改动现已由另任务提交推送为3da8，不再是未提交改动；本轮不复测或归为版本功能验收。本次只提交这五份检查点/交接文档，其他工作区状态保持。两份task-histories本暂停实际SHA（不声称与更早一致）：

- delopAndVersion/process/task-histories.md：`7ac65b2bc418f497f57b3611fc1f85849411bebde67313b5fb4bd053f3b4444e`
- metadata/process/task-histories.md：`23e0a4f37eddb822fe3cd1ec66fc1c123502253e82558f5dfc4b608b3b00042b`

两文件绝不回滚、暂存或提交，写者未证实。私有根为 `C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/`；公司原stage `locode-stage-mur27oqz-55194505d481d8`仅只读原receipt，本机成功不代替闭合。Ui936f80 UNKNOWN、FlowV2 dirty失败/V3校验失败及旧全部证据不变；不初始化、不重建、不重跑OA、不输出/提交秘密。

实际R7发布完整PASS proof `9beb5dd07220e363dd8a1b055b9bee6e6f2ab3108cef929896a926cfa6d8a6f6`、列表HMR零变化proof `2ba83475b44f7cca89fe373b6f35de29710968371c4677b3534b8c1e30ac3762`及详细历史见[交接最新段](session-handoff-20261002.md)。下一会话使用[完整首提示词](next-session-start-20261003.md)，先读本短报告与三交接顶段，按需取旧证据，不重读全部巨大历史。
