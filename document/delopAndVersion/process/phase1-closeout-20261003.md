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
