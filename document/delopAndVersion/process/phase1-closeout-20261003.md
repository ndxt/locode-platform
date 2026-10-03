# 项目版本与发布：一期有限代表收尾（2026-10-03）

用户授权的一期必须代表路径已实际通过并收尾。**S15仍为PARTIAL，不称一期交付。** 本报告区分实现、定向测试、部署和真实验核；完整原始回执、UI/net、全85及hash见下列私有证据索引。

| 必须代表路径 | 实际验核 |
| --- | --- |
| Restore null/LOB | 新Ui562a9f操作A5QbItdxRhm2-t0xwJw3nw，rev6/gen0/ws3→7/1/4；源V1显式null、完整native正文和fixed ZIP/Git精确匹配，正式V2/runtime/Flow四context、全85严格保护（c9cff445…）。 |
| dirty/clean、模式与Done | gap12真正unsaved拒绝、0 Restore POST，Undo clean全85零（34f2f8b7…）；新plan明确确认，3clean资源标签关闭、树替换、重开V1。原receipt GET/Done零（d8ba75ac…）；草稿V1/publishTime null与正式V2实际预览、全85零（f79b6fa7…）。 |
| ZIP CREATE/REUSE | first CREATE7/REUSE1/KEEP3，rev3/gen1/ws2，strict b554e285…。新意图REUSE8/KEEP3、changed=false、计数不推进，strict639e1bb4…。O模块显式绑定/common保持，native/映射/workspace及全85通过。 |
| typed UPDATE | 普通workspace Save仅Page modelComment及正常审计，rev4/gen1/ws3（91e25754…/dc183f0a…）。未确认canExecute=false、0 imports POST、全85零（c167fb3d…）。明确确认Page key后仅1 imports POST：Rkebxk2XSiy2EtF6rLEMgQ，UPDATE1/REUSE7/KEEP3，→5/2/4，strict `62cdd7822c0a2a6a0255afd56b1d0c5e03627088fba5a5fb2acb58e5667cfae1`。3clean标签关闭、真实after workspace GET、重开iframe V1；原receipt手工GET+Done共2GET/0POST、全85零（a4acc4f2…）。 |
| A/B允许/拒绝 | UserA Mine code0/3行、Pending响应code403；UserB Pending code0/1行、Mine响应code403。四次只读API及身份窗口全85零，登录审计另列，满足本轮有限代表项。 |

Java17 Restore6类56通过，failure/error/skipped均0；因无关Java21 switch-pattern测试源阻断完整JDK17 testCompile，本轮仅选择编译6类及helper再实际Surefire执行。前端4命令退出0、61通过（3/12/42/4，另134筛选未执行）。旧85/45/100/列表12各窗口独立，不称全仓。

已核停后端并实际完成required core install/API package（均BUILD SUCCESS）及pnpm frozen（退出0），再启动验证登录、前端代理与受影响模块12项code0。构建日志见私有phase1-deploy-20261003；因上述无关测试源编译阻断，实际构建额外使用-Dmaven.test.skip=true，跳过测试编译和执行；skipTests不是测试。

```
mvn -pl locode-platform-core -am install -DskipTests -Dmaven.jar.forceCreation=true -Dmaven.test.skip=true -B
mvn -f locode-background-apis/pom.xml package -DskipTests -Dmaven.jar.forceCreation=true -Dmaven.test.skip=true -B
pnpm install --frozen-lockfile
```

代码c51bd422e0706b14d5247433de9d7e7db38210bd已推送，root约11:22新读origin/master同值。当前core JAR `b98d254815ab195cc6d36301cba1e9240716fbe96ea5d33165060554fcfa08db`/API JAR `de3474a77fe22fb004128719fe2d3488c17db75f2c6352dc9f61c352f73d8593`与部署记录匹配，API PID36540、Vite5173 PID18656、runtime8890 PID37532、MySQL PID25020保留，无5180。产品源`f3c2e7402cf6a53ace13ee38f02e518fd029a402`/Restore前向`174b8bbad1c21632e7e81b54215e74399c170e69`与代码HEAD分别登记；文档最终本地提交/新读远端另存`phase1-final-repository-user-deferral-proof-20261003.json`，避免报告自hash。

first/reuse/update native读取proof分别72eb38e8…/41dbb87d…/027cee47…，正常auth与4GET全85零各自分窗。reuse仅native/workspace不变，8mapping刷新+新operation，不称零DB；其snapshot为READ_BEFORE_PLAN、3标签仍clean。首次ZIP后workspace GET/clean sentinel关闭有真实证据。

UPDATE初始弹窗关闭原因UNKNOWN，保留原plan，再开新只读plan，合计3只读plan/1 imports POST，无success/UNKNOWN重放。原target POST的日期guard失败及后续只读证明分别保留。first/reuse proof未改，b344源码SHA精确关联before-rounded-datetime-epoch备份；私有最终b7e3验核器只纠正captured DATETIME(0)取整，所有first/reuse/update离线guard通过，native null/LOB保护不放宽。

最终quiet全85零3cce3606…：Ui562a9f7/1/4/config1、target5/2/4/config0、Source77/1/25及旧Uif90ce2 8/1/5保持。旧ib8 SUCCEEDED与strict FAIL、Ui936f80 UNKNOWN/失败历史、公司旧stage未闭合保留。系统浏览器JSON/ZIP为用户报告PASS，IAB6064字节取消/无路径/原因未知独立保留。

两份histories与5个外部workflow文件保留且不暂存，秘密只在内存。二期仍保留复杂跨会话/断线recovery、角色/依赖矩阵及低频性能专项，本轮无新增强制任务。服务和UserD登录保留。

私有证据根：`C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/`。总索引为`phase1-closeout-evidence-index-20261003-prepared-v4.json`；ZIP最终独立索引为`phase1-zip-target-20261003-09fe0c0db251/zip-phase1-final-independent-proof-index-20261003.json`（digest `eeaf3a57b0446f458f973242c1bf304c9e7a1ff66cefd24684eeedab14c2739e`）。

Done原proof的actualNetworkSha256字段实际保存UTF8原文字符串的JSON hash，并非文件字节hash；独立补充`zip-update-done-network-string-hash-supplement-20261003.json`（digest `687b3d603538669b55a5f84aafb5f83039f50819e647d7d39d2cfa194db45816`）分别精确核两种hash及全85零链。原proof与网络一字节未改，补充已接入ZIP最终索引。

文档提交前共享分支另出现外部admin提交 `3689ea4f761532a3d2e2a4cf9ed219405a5af0cc`，不属本轮实现或验收；本轮只暂存/提交此报告与五个最新入口。推送前须先新读远端，避免随同发布尚未授权的外部提交。

用户最终选择“文档保留本地，暂不推送”。本轮代码修复c51已推送，文档仅本地提交；外部admin提交3689不由本轮推送，不自动续推。最新本地HEAD/新读远端和服务状态见私有`phase1-final-repository-user-deferral-proof-20261003.json`。

## 追加增强：页面 JSON 对象与 Git 行级比较

本节是上述收尾之后追加的变更，原一期验核和部署记录保持原结论。本次目标是让页面对象文件中的 `pageDefinition`、`appPageDefinition`、`dataStructure` 展开为 JSON 对象，通过既有 PrettyFormat 按行比较。

### 方案选择与影响

实际链路为 `ProjectSnapshotDatabaseLoader` 通过类型化 DAO 读取数据库、转换为 PO 原生正文，再由 `ProjectSnapshotManagerImpl` 格式化为文件；不是直接把 JDBC 原始文本列写入 Git。三个字段原来在 `PageDraft`、`PageDefine` 中为 String，因此外层 PrettyFormat 仍将它们写成带转义的长字符串。

仅在归档层解析这三个字段也能达到显示目标，但需要单独维持页面归档正文、导入/恢复及原生摘要的转换约定。结合用户补充的一致性要求，最终采用两个页面 PO 的三个字段统一为 Fastjson2 `JSONObject`，与接口和流程定义一致。Git/ZIP 继续保存既有原生正文格式，不增加页面专用归档转换器。

数据库表、列类型和文本存储方式不变，无 SQL 迁移。Centit ORM 已支持从文本/CLOB 读取 JSONObject；页面 DAO 的写入补齐 `WriteMapNullValue`，保留默认更新忽略未选空值、显式选定字段可清空的原有语义，以及 ID/审计生成。读取、页面查询和导出不回写已有行。后续保存/导入/恢复可能规范化外层 JSON 的空白与键顺序；保留 JSON 数据语义、业务数组顺序、脚本/React 源码及模块字符串内的 CRLF，不承诺原数据库 JSON 文本逐字节不变。固定 Git 提交和冻结 ZIP 的既有文件字节不重写。

此次同步调整发布摘要直接消费对象、原始 SQL 元数据查询先解析文本，以及发布时三个对象的深拷贝，避免草稿与正式定义共享可变对象。工作区保存深拷贝、请求幂等指纹、导入定义/原生证明/引用转换的序列化保留嵌套 null，确保 null 与缺失成员仍是不同内容。

现有现代前端和 ShenBi Agent 已按对象提交页面正文，读取也接受对象；生产代码无需调整。新增测试覆盖页面新建、修改、重新读取、React 源码更新，以及三个字段的多行导出。Agent 未提供移动定义时仍省略该字段。

离线检查原收尾的 `phase1-final-quiet.database-snapshot.json`：15 条草稿、5 条正式定义，三个字段均为合法 JSON 对象文本或数据库 null，没有空白、数组、标量或损坏 JSON。本次检查使用已有快照，**不是新查询当前 MySQL**。检查输入 SHA-256 及逐字段计数见私有 `C:/Users/codef/.locode/page-json-20261003/stored-page-shape-audit.json`。

### 最终验证与交付范围

| 验证范围 | 最终结果 |
| --- | --- |
| Java 17 core 页面、快照、导入、恢复、归档和工作区相关 37 个测试类 | 325 项通过，0 failure/error/skipped。正常 Maven 编译完整 core 生产源及测试源后，执行所选相关范围，不称全仓测试。 |
| 实际 MVC FastJsonHttpMessageConverter 请求/响应契约 | `PlatformJsonContractTest` 4 项通过；页面新建/修改对象绑定、正式定义、null/空对象和源码/模块 CRLF 均验证。 |
| Shell 页面 payload、运行读取、React、文件下载和同步 VFS | 5 个文件、86 项通过。 |
| ShenBi Agent MCP 包完整测试 | 639 项：638 通过、1 跳过、0 失败；唯一跳过为 Windows 无符号链接创建权限的 localFiles 测试。 |

新 H2 测试通过真实 Centit DAO 的 LONGTEXT/CLOB 映射检查已有文本读取、新建、更新、发布/再发布、显式选定字段清空、空对象、嵌套 null、正常 ID/审计生成及仅更新发布元数据。真实工作区事务链路检查创建→修改→发布→读取与同一 operationId 的三字段 null-only 冲突；相同原请求复放不写库、不推进修订。快照测试核新文件三个字段多行对象、导出前后数据库原文本不变、Git/ZIP 同字节；导入/恢复测试核 CREATE/UPDATE、对象定义、引用变换及源码保真，原固定归档字节测试继续保留。

最终执行命令如下，Maven 均显式使用 JDK 17。安装 core 的 `-DskipTests` 仅为让 API 契约测试使用新 core，**该构建不计作测试证据**。

```powershell
mvn -pl locode-platform-core -am test '-Dtest=Page*Test,RecycledPagePreviewTest,RecycledArtifactPublishTest,OneTimePageDeletionTest,ProjectSnapshot*Test,ProjectObjectCurrentTest,ProjectImport*Test,ProjectRestore*Test,ProjectArchiveIOTest,Workspace*Test' '-DskipTests=false' '-Dsurefire.failIfNoSpecifiedTests=false' -B
mvn -pl locode-platform-core -am install '-DskipTests' '-Dmaven.jar.forceCreation=true' -B
mvn -f locode-background-apis/pom.xml test '-Dtest=PlatformJsonContractTest' '-DskipTests=false' -B

# 以下从 locode-www 执行
pnpm --filter @shenbi/locode-shell test src/locode/runtime-api.test.ts src/locode/page-draft-payload.test.ts src/locode/react-page-draft.test.ts src/locode/file-version-bindings.test.ts src/locode/synced-vfs-v2.test.ts
pnpm --filter @local/claude-code-agent-locode-mcp test
```

最终日志、37 类 Surefire XML 与汇总、离线存量检查及证据索引保存在私有 `C:/Users/codef/.locode/page-json-20261003/`。本次没有重新查询或改写当前 MySQL，没有现场浏览器验核，也没有重新打包/部署 API、重启服务、提交或推送；代码和文档保持本地待审查状态，原一期现场验核不代替此次增强的部署验核。

后续用户要求“提交并推送”，按当前 `master` 执行，取消上述暂不推送状态。推送前新读远端仍为 `c51bd422e0706b14d5247433de9d7e7db38210bd`，当前分支已有 admin 修复 `3689ea4f7` 和两条一期文档提交 `bfa45e63d`、`76f605506`，随本次增强提交一并推送。两份既有 histories 的工作区修改继续保留且不提交；提交哈希、推送结果与新读远端证明另存私有 `page-json-enhancement-git-push-proof.json`，不在本报告内记录自身提交哈希。本次仍未部署或重启服务。
