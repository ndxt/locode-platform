# 新会话首条提示词

当前已恢复研发；此提示供接续，不表示再次暂停。最新事实以进度与交接的恢复段及实际 receipt 为准。

2026-10-03同会话最新：代码 `ea94a8ab9`、当前交接 `216bd86a1` 及此前检查点均已推送，研发持续未暂停。OA完成时本机 source69/workspace20/generation字符串0，真实 OA 的原定18步全部 confirmed，最终 freeze 完成；两类别均启用，三申请为 APPROVED/REJECTED/PENDING，待审批只剩一条。新 A/B 单会话53577已 finish 并释放，三申请的正常运行查询均回读原输入09:00日期。

`oa-baseline-state/oa-category5-6-baseline.json` 的 baselineDigest 为 `b2ee40e63c8b2a8b7a3f9def895749e7a7a71ee8a0d71e21abea86da260b8fc1`；`version-acceptance-state/oa-baseline.database-snapshot.json` 的 snapshotDigest 为 `ad90f74271bbf4b44cb27655c2a3513cc407c9e6626ca2cc38d440c79d157f54`。后者是 OA 完成后的独立只读 SQL 全库快照，覆盖 locotest 的82表+1视图及 testapp 两表的完整 schema/typed rows，SQL写入0；第5类运行/工作流和第6类业务均按实际表行保护，不以行数替代值证明。

原 submit_reject intent `a38b880bad48ebd6111f25b6cc164f59c4b86cd6762b2db0dea28d21a7d223de` 的一次POST明确701，原四文件保持 FAILED 历史；原请求前缺完整runtime快照的限制仍保留，不能虚称原请求全库before/after逐字节无变化。产品重复lookup补齐flowOptId后，独立新attempt `7787328ddc23953da5b813155e66f2e12602448b92229d8c7f53ac3232d9e4ca` 单POST成功；完整六新增行的精确approval SHA `128f3e036badeb8dc0a5ad54f8e31385b7a169981bf690261fa7704a57d323f1`、真实readback SHA `c943a6c3377f42920f4b9f9eeb20c56d6cc7ccac1ac7d3e17d18b2ca5f150bd1`。`retry.attempt-chain.confirmed.json` 明确 originalAttempt=FAILED/code701、retryAttempt=SUCCEEDED、originalPostWasSuccessful=false；原失败没有改成成功，也未重发unknown。原四文件证明SHA `78936a6748d3d563b2fc481fc8f6007113014a569459a4a59c5d548aa8bd9c18`、失败后实际只读全库证据SHA `177eb8244e35c066cb812d28bd7932b503fc54d51e022664ddc8b8c81c62ec2c` 仍保留；失败后全快照不冒充缺失的原请求前快照。

此前 pending response 单PUT/新票已确认：plan `424fc3b1150900b9c24d68be82bfa94d04dac6e491ebbd859e3bdda4902f765f`、真实QuerySql JSONObject/taskList Bean证明SHA `6337d68f6495d6e92bdf262d9af46c7ec8b418be5357e3014b06f45d5021a73e`、最终SHA `b89097f9aafb4ba42af216f8dda24fdcbdf45f078909ad717514896345d7f84e`；原submit_pass仅readback恢复确认，无CREATE重发。两正常时区修正各PUT一次确认：隔离service URL UTC→Asia/Shanghai、原PASS两DATETIME01→09，完整85对象schema/其他行/workflow保持，六工件完整证明SHA `8350fbcaef0dc6bf82d80992d5d0a3c5c63a2b8e1cc70b33ea4b40439d586810`。原01:00失败证据和仅SQL/MetaObject派生投影均保留；当前另有新A/B实际运行09:00读回。两个正常PUT没有服务端CAS，独占map/gen/全量冻结是客户端保护证据。codefan37921已finish。

flowOptId重复lookup修复的真实Java定向34/34、零skip；首轮默认跳过仅算编译。core install/API package成功（skipTests非测试），Java17 API PID10476完整Started及登录/5173三代理通过；当前JAR SHA `5921f9fbba93afc0f4515b286a9aa94688efe8148cfe7986851b0a8c6763c842`、实际类加载/不同业务独立证明SHA `f0ca5453dc0282d69898809d226233dd0f990742354b671d60de5cf99eed7799`。旧A/B46092已finish，所有历史PID仅作记录，停服务仍先核实际命令。

D1前Page/Flow实际readonly配对 `196a8d81674e2cb31974906080752db9faca9f57d11b208e7e1b803fe66295a7`；Page4/Flow7仅已声明top-level null/absent差异，实际FlowDraft.nodeList为空、真图在flowJsonDesc，审批code精确APPROVE。私有recipe/窄投影44项离线检查通过；随后四D1正常PUT及对应bridge已另行真实确认。non-null、未知字段和nested仍严格核对。

有效正式B0已冻结，`b0.confirmed.json` 的 b0Digest 为 `dba8dc5dce627e1a8d03c0d362b4307d9f42088588e319d524c2dad0e1fa1848`，冻结 source69/gen0。UserD单会话23001四笔正常D1 PUT均 confirmed：申请页标题追加D1、requestMine optDesc为 ` D1`、flowJsonDesc内冻结审批节点nodeName='请假审批 D1'（flowName未变，flowState=A，原冻结NODE_ID保持）、申请表仅tableComment追加D1。source69→73、generation始终字符串0，Page/API/Flow的workspace20→21→22→23；native DTO与workspace sameNode/contentRevision正文已读回，正式B0未发布覆盖。表expectedFingerprint以旧 `934d973f935aa9aaf16cd673b31796d657bdc961c5f4e700ee8524c0a66dd0cf` 做控制且不入库；正常PUT后实际draftFingerprint为 `3aadba7d2020c00fa9b2e4b745d51a9f64aa1405df6fde52974ef50a8892fa36`、publishStatus=W，完整11列/indexes/正式元数据/物理结构保持，未调用发布或DDL；UserD23001已finish。

产品Git FULL DRAFT原intent `f425cf7f381bbe7536048af8bab012d631d2b533f2cb7b74ab2b8cdd0a6d4588`、operation `OCIDX6SaR12HUzUG3rsgJg` 已SUCCEEDED/COMPLETED/REMOTE_VERIFIED：61对象/54文件、contentDigest `db0e8d6d297654db460d57d8515f6cb3b35933c6cf7a383dee78e687f1f4b82d`，远端commit `ee7821c99500a68e51fae29d7305a25b0289cd40`。固定commit独立读取证明 allNativeBodyBytesShaVerified=true、declaredD1ValuesVerified=true；这是原生BODY字节/SHA及四D1值的产品远端验收。

正式B0 RELEASE operation `4Z5igAEtRQa6f1YPifR_EQ` 已SUCCEEDED/COMPLETED，result.remoteVerified=true（此公开receipt没有syncStatus，不套用Git字段）：version `JvYYBmaKTfGlU9Mgn14RdQ`、commit `99b77375e2558d06f42282d363a808f0332a9e63`、tag `dv-local-t01-T01-B0-20261003`、tagObject `0c42d8ab981ffb1b600c7adda57ac8401af240da`、contentDigest `29e8dc3b02c8e617863616de26b51ae33f2377f438fae818c9175c8e90da791c`。发布/tag已成功；release-archive下载验收当前仅因私有helper把合法ZIP目录entry当文件而拒绝，尚未完成。只修精确目录守卫并读原固定release，不重发发布、不新增operation/generation，不能将发布成功写成下载验收完成。

随后UserD单会话61216仅将申请页标题D1→D1 D2，正常PUT已confirmed，实际source74/workspace24/generation字符串0；该窗口已finish。Git/Release原操作和四D1 intents仍保留原gen0，未用新计数重标。

下一步先完成原固定B0 release的ZIP下载与manifest/文件字节验收，再源独占Restore固定恢复D1 commit `ee7821c99500a68e51fae29d7305a25b0289cd40`，严格比较第5/6类完整schema/typed rows；之后CURRENT为D1、RELEASE仍为B0。真实Restore成功和独占before/after证明之前，B/C不得绑定源服务；之后再完成REUSE、FULL/PARTIAL APPEND、独立键、已冻结sentinel保护、重复/显式确认更新、原阶段Git故障重试与其产品远端验收。Restore/B-C与浏览器验收当前未执行，release下载未验完，S15未完成。

~~~text
继续 D:\projects\centit\locode-platform 的“项目版本与发布”。先读根 AGENTS.md、document/delopAndVersion/process/session-handoff-20261002.md、project-version-and-release-progress.md；改前端前读 locode-www/AGENTS.md。按完整交接接续，不重新审计或设计。最新提交/推送核git log/status，恢复起点08e030bf7已推送。保留全部未提交/未跟踪文件，两份task-histories.md保持原样且绝不提交。已授权持续实现、提交、推送，只在必须用户决策时提问。

原公司T01申请表已完成（申请11列+类别3列=合计14），类别禁止重建/重放。原stage locode-stage-mur27oqz-55194505d481d8 一次commit fetch failed/workspaceCommitPending，原请求/绑定/gen0/私有证据C:/Users/codef/.locode/version-work/2026-10-02/保留，只查原receipt，不重放未知写，不用新环境stage代替它。

VPN稳定答复后公司MySQL仍再次EOF，用户明确允许H2或本机MySQL重建。当前独立本机3306 locotest平台/testapp业务，MySQL8.0.46、utf8mb4_0900_ai_ci。私有根C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/有ACL，runtime-private.yaml/独立app-home，秘密从私有文件读，不输出/提交或再索取。全H2/TestDB、公司日常既有TestOnt01和本机新fixture区分，不混用身份/回执。

本机初始化已一次成功：82表+1原视图，十项只读全true；现在两库非空，禁止重放初始化。租户Tydmpovh，TestDB/B/C identity SYKIIOc8S0KWxPoQ4AEXtw / lrly6iD3R4SjTYadmkep8w / MSytx2QWRh6qQ1R9ZEEFBw，generation均0。新七账号身份在identity-bootstrap-receipt.json，正常创建/重设后仅新测试账号受控有效期初始化，七登录/currentUser已过，无公司密码散列复制。

服务XUXxHkbcRa6ZzkZ0bmtX4w仅TestDB W，expected map {TestDB:"0"}，源Restore前不绑定B/C。本机类别draft/formal rhLX5w_sRom_FSV8SOkyNg / rPH06bCfTzZQCY51VDLYNw，申请Uzd4jTskRX2BMbpgJm7BOQ / jAY1eHD222z-2EgTC59KWg，两表3+11列已发布核实，不重放。两模块/角色/成员/流程上下文、3scope/3M、7A、正式关系和3文档已真实完成；TestDB最新D2读回projectRevision74/workspace24/gen0，B/C哨兵各revision2/gen0；每个真正新阶段先读实际计数，不重标原请求。

本机十工件真实commit已成功：stage locode-stage-mur4fmu5-b858b24ea7924，resume-t01-stage-commit.json completed/replayed=false/10committed/published=false/workspace1→2/gen0；十键冻结t01-artifact-bindings.json，不重新分配。前一本机preview因同账号登录使认证失效，commit从未调用、0写；保存只读未落库证明后以相同十键/绑定/gen重新preview，没有重标旧任务。并发登录codefan会替换session，交互stage/publish保持同一个内存session，勿并发该账号smoke。

SOURCE_ID已实现/部署：原生BODY导出null→自身PK（流程flowCode），不回写源库/改objectKey；typed mapping/CAS优先，scoped唯一sourceId复用，无命中/全局键空闲保留ID，冲突新分配，入库sourceId始终入包值。差异覆盖明确确认，共享资源仍REUSE，严格lineage/锁内证明。Restore业务摘要同样投影null→自身PK，旧冻结包字节/实际锁内漂移证明不改。Java直接83/83、下游63/63零跳过，最初失败已修复测；向量40正例/46拒绝通过，不称全仓测试。

当前core install/API package/pnpm frozen install成功，skipTests非测试。Java17 API PID10476完整Started、登录/5173认证service/workspace/project代理通过；停服务先核实际PID/命令，pull/sync/切分支重启严格按AGENTS双构建及pnpm安装。不启动5180旧IM/定时agent。

原发布preview40GET/0发布POST的3page引用误报已修：SDK使用既有context-aware validation，25/25定向/typecheck过，缺失/403/网络错误/跨项目/方法不符无写拒绝。原failed preview保留，严格0写证明后新preview67GET/0写与十票正常发布完成；六API后续getter修复用独立新票全部发布，原新旧票均保持。原SQL required锚点、真实别名与pending分页合同均已修，OA18步及完整运行/业务基线已完成；有效正式B0已冻结、四D1和产品FULL Git/正式B0 Release tag已确认；从原release下载验收接续。

接续：原固定B0 release ZIP下载完整验收→源独占Restore D1 commit ee7821c99500a68e51fae29d7305a25b0289cd40→B/C REUSE绑定、整体/部分APPEND、独立键/哨兵/重复/确认更新→原阶段Git故障重试→产品HTTP Token远端commit/tag/download验收。OA18步与第5/6类完整基线已完成，禁止重新创建或重发这些业务。D1/B冲突页正常DRAFT使用显式UserD，版本/Restore用codefan，intent冻结actor且本地前置校验在登录前；不并发同账号登录。每个新VERSION工作冻结其实际新baseline，旧D1/gen0/原operation不重标。Restore单登录窗口于登录后采before、同client execute/readback、after严格全行/全schema对照，零变更豁免。MySQL竞态已真实通过；Git pending私有plan/13离线守卫尚未执行。Git配置revision1，开发dv-version-local-t01-20261002、发布dv-release-local-t01-20261002、tag前缀dv-local-t01-，产品FULLDRAFT commit ee7821c99500a68e51fae29d7305a25b0289cd40与正式B0 commit/tag已确认；release ZIP下载未验完，不能重发已成功发布。

保持原生JSON、统一PrettyFormat、Git全量、交换部分追加和B/C独立键；未知写保留原请求/幂等键只读原receipt，不能重标旧generation。浏览器协议安全拒绝不可绕过，实际UI验收未验证，S15未完成。约60秒简短进展，明确实现/测试/部署/验收；持续执行，不自动创建新会话或停止研发。
~~~
