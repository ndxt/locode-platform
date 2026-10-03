# 数据库表结构设计：MySQL 真实验收

日期：2026-10-03，Asia/Shanghai。本文Git保护状态截至13:34验收结束；用户随后明确授权提交并推送本轮两仓代码、文档及17张截图，范围和新授权见接续记录顶部，task-histories及IDE文件仍排除。本轮只补额外新项目绑定、页面文件删除/恢复和 MySQL 实库闭环，没有重跑全部历史测试或开发新功能。已读取两级 AGENTS、指定四份报告及 Description；沿用 [20261002 类型报告](20261002-database-design-field-type-validation.md) 的类型边界，原 H2 证据继续保留。

## 三项结果

| 指定项 | 结果 | 实际范围 |
| --- | --- | --- |
| 额外专用新项目绑定 | 通过 | codefan 正常页面创建 M1003，绑定现有 MySQL、连接测试、资源/设计读取、保存、重开、正常刷新、TestDB↔M1003 切换，独立回读目标与保护 |
| 页面文件删除与恢复 | 修复后通过 | 普通页面及 db 文件均从现有回收站“还原”；原身份/保存正文无重复，标签/列表/同步/重开/刷新正确，无关未保存输入保留；没有误删共享/正式/物理数据 |
| MySQL 实库闭环 | 修复后通过（下列支持范围） | 新草稿→保存→CREATE→实际回读；外部增删列/改类型→仅选 MAIN 反向→保存→原生 ALTER 恢复；MISSING 0行缺失→W/N→CREATE→清W；三测试表实际Diff收敛，数据保全/未选保护已完成 |

通过只代表 MySQL 8.0.46、本轮配置与所列能力。没有以 SQL 预览、API 成功、模拟回归或 H2 证据代替 MySQL 实测。

## 起点、环境及最新运行版本

- 起点 HEAD 76f605506576190e74b316ccd7c9625a3330dae7；12:19:11 其他会话提交原有 page JSON 改动，HEAD 变为 5f329880c849b91807513586de0a71d7158c8a80。起点31项既有修改保全。验收阶段没有拉取、切分支、整文件回退、暂存、提交或推送，13:34两仓 index 空。persistence HEAD b5be14dc0179de50256e0fde2341053daf9c0f97，原四个 IDE 修改未编辑/暂存；起点未登记其hash，不伪称hash前后一致。
- 两份用户 task-histories.md 严格只读，最终SHA与起点一致：metadata 23E0A4F37EDDB822FE3CD1EC66FC1C123502253E82558F5DFC4B608B3B00042B；delopAndVersion 22A02712CDB7ADDEA946E1A7265E8919D5155CAB53C129294E008E91335E9DA1。
- 复用原 MySQL PID25020/3306，实际 **8.0.46**；lower_case_table_names=1，utf8mb4/utf8mb4_0900_ai_ci，REPEATABLE-READ。SQL mode为 ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION。未初始化或停止MySQL，全程正常客户端在线回读。
- 平台库 locotest，设计资源目标 testapp，账号 locode，**Connector/J 8.2.0**。资源 XUXxHkbcRa6ZzkZ0bmtX4w / DV OA MySQL 20261002；脱敏URL：jdbc:mysql://127.0.0.1:3306/testapp?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=Asia/Shanghai。本机私有连接配置已核对/复用，读取私有连接配置时未输出凭据；历史检查范围疏漏另记下文。
- 初查8080/5173无服务，启动相关服务；后续先核当前进程身份再复用/停止。最终后端 **27740/8080**、Vite **28244/5173**，未启动5180 IM。JDK17、登录、前端代理及数据库模块、末次正常reload均实际验证。
- persistence 修后安装；相关重启均完成 core reactor install、API package、pnpm frozen install。最后core/API构建12:51:57/12:52:19成功，后端12:53:04 ready。core-restore-default-install.log / api-restore-default-package.log / pnpm-restore-default-install.log 中的 skipTests **只记构建部署成功**。
- 最新JAR SHA256 6517a8f5febbf9f3c32f1f33c13a5327d39ac910a172199b8f51c2b9b660b918；嵌入/安装 core同为 e3b5efad587686470d3506d0b3f4f10bc96c67b39544d8c7b04cdac788b5384f；centit-database同为856d191a1194fd9df06a8a3d22afe834bdeb1efd8ae76d34974d4e314922599d。restore-default-deployed-hashes.json、final-running-services-and-safe-hashes.json及embedded回执确认运行最新代码。
- 下列证据文件均位于仓库 .metadata/mysql-20261003/；完整业务快照保存在本机私有目录。报告、截图和留存证据按需脱敏，工具输出读取范围疏漏另记下文。

## 专用对象

| 对象 | 原身份/目标 |
| --- | --- |
| 新项目 | M1003 / TD_20261003_MYSQL_专用验收，默认绑定XUX…唯一；自动文档1248354c8e634784ae2e816fa070028f；workspace3906cf9349eb57a02ee45b26312c4217 |
| 普通页面 | TD_20261003_MYSQL_PAGE；文件/后端ID murwn59v2noz62 |
| db文件 | TD_20261003_MYSQL_UI.db.json；docId/nodeId/remoteId 91883b17b2794441a1bdb3d081d8047a；graph154951e0-8582-487f-99e2-817bc5bfb8db |
| MAIN | TD_20261003_MYSQL_UI_MAIN；共享ISE5TIW3Sgm5sRrWOQScqA；正式NgfoYilkndBw1I68KXSyVQ；canvas e2aedb1e-d884-42ec-b1ad-eb2bba3f6bc6 |
| GUARD | TD_20261003_MYSQL_UI_GUARD；共享2_u2KsOBR2OA2D4PfAv70A；正式bG12yqCpWWpZ1a3_uuotpw；canvas718ba7f0-1cbd-4d51-9808-cc4a80edba09 |
| MISSING | TD_20261003_MYSQL_UI_MISSING；共享kr0jGiseQLyHX-fYd1hGWA；正式jpYdufhEp48kiwZ0q5VtAA；canvas ec83d786-44e1-41ed-b6a7-8717bdaa6922 |
| 分组/连线 | group-5b92a423-4169-49ae-9318-6e780a6b1bc5 / TD_20261003_MYSQL_RECOVERY；edge TD_20261003_MYSQL_MAIN_GUARD_EDGE，ID→ID，1:1，仅图关系，未发布物理FK |
| JDBC对象 | TD_20261003_MYSQL_JDBC_A/B/C/D/E_*；与页面三表分列，对象数量不是测试数量 |

## 额外项目绑定与切换：真实流程

UserD创建新项目被tenantAdmin权限拒绝。用户正常完成验证码登录并切换codefan；没有绕过权限、获取令牌或自行授予权限。页面创建M1003（不勾本地库），绑定既有MySQL，第一绑定自动默认，自动应用级tableDesign文档唯一；重复绑定行禁用，没有复制文档。资源编辑“连接测试”实际成功，取消编辑不修改资源。

新项目打开设计、新建专用分组、保存、正常刷新，分组保留。切换验证覆盖各项目独立文件布局写入与共享引用读取；MySQL物理发布闭环在TestDB的新专用三表完成，没有声称在M1003重复执行DDL。TestDB→M1003通过项目下拉进入；“添加数据库/表”引用同一个MAIN共享草稿，保存、关闭标签/树重开，原资源/共享ID和该项目独立画布引用保持。切回TestDB，其文件图/读写目标保持。新绑定使此前打开的资源指纹失效，首次创建被“共享资源的项目关联或归属已变化，请重新读取并确认写入”保护拒绝；正常reload后成功，保留该拒绝事实。

独立证据 m1003-independent-file-write-and-dbgraph-protection.json、ui-main-before-first-publish-protection-project-bindings.json。截图见后表的项目组。

## 文件删除、恢复、输入保护：真实流程

普通页面保存正文 TD_20261003_MYSQL_SAVED_BODY_中文，再仅编辑器置入UNSAVED_KEEP。删除提示明确有未保存目标；首次取消后画布保留输入，但查看JSON仍返回旧SAVED，暴露查看器缓存bug；修后JSON重新打开确认当前输入，不能把首轮旧JSON说成输入已丢失或读取已正确。确认删除后标签关闭、列表移除；回收站右键 **还原** 原文件。确认丢弃的UNSAVED_KEEP没有旧缓存复活。

首次恢复后端记录成功，但打开/重试/正常刷新均报“远端文件持续变化，请刷新后重试；本地修改未被覆盖”。恢复manifest缺contentRevision，临时下载版本不稳定。最小修复部署后再次真实删除/还原：原ID唯一，nodeRevision/contentRevision稳定，首次打开、正文、重开和正常刷新通过。未通过改记录伪造恢复。

db文件删除前实际Ctrl+S存三引用，以 ui-dbfile-before-real-delete.json / dbfile-deleted-3ref-before-restore-full.json 为准确基线（较早两引用摘要不用作最终证明）。另一打开页面置入UNRELATED_UNSAVED。db删除后标签关闭/列表移除，其他页面输入仍在；独立在线核对所有共享草稿、正式表/列和物理结构、MAIN2行/GUARD1行完全不变。

回收站实际暴露两处既有类型遗漏：host只允许page/api/flow导致db不显示；补齐显示后core仍用旧集合，合法db目标被拒绝并报“fs.restoreRecycleFiles expects targets: { id, fileType }[]”。核对该次无远端写，软删除/manifest保持。两处补齐现有md/db/ontology/document类型，没有新增恢复入口/表/框架。

最终回收站正常“还原”成功，原918…唯一、IS_DELETED=F、node/remoteId不变、contentRevision=nodeRevision40、tombstone清除。服务器DOC_CONTENT与删除前保存正文逐字相同；浏览器graph精确一致：3canvasID、资源/共享引用、分组、位置、边和viewport无重复丢失。tables中的MISSING来源快照刷新既有formalID和当前共享配置，是实时投影，不是覆盖文件/共享记录。恢复成功后另一页面JSON仍为UNRELATED_UNSAVED。

HMR期间出现过createRoot/removeChild空白，正常reload恢复；reload后也核对受控输入，未将热更当作产品恢复证明。收尾将本轮受控页面恢复SAVED时旧会话保存触发版本保护，现有同步比较中本地/远端均为相同SAVED正文；正常“接受远端/确认”后无待处理问题，正常刷新仍SAVED。未覆盖用户输入，不宣称未保存内容已经服务端保存。

证据 page-restore-exact-record-node-comparison.json、dbfile-during-real-delete-summary.json、dbfile-after-local-restore-rejected-summary.json、dbfile-after-real-restore-summary.json、dbfile-real-restore-browser-structural-comparison.json、dbfile-restore-formal-column-protection.json、ui-page-dirty-after-db-real-restore.json。截图见恢复组。

## MySQL页面闭环与物理证据

1. 正常新建文件及MAIN/GUARD共享草稿；MAIN的ID identity非空PK、TITLE100/default 'seed'、AMOUNT decimal12,3/default12.345、TEMP_COL100。保存草稿前后无物理表；真实UI CREATE后在线SHOW CREATE/列/PK正确。仅新表插入MAIN两行和GUARD901。
2. 已有表把TITLE扩160/中文名含反斜线、中文、单引号，新增FLAG boolean/default true；保存deleteFLAG=0、checkVersion AMOUNT、操作日志T。两条原生ALTER实际执行后第一次回读因TRUE与1不收敛失败。在线确认5列/原2行/FLAG1且formal已更新，没有假定回滚、盲目重发。修后最终发布真实回读成功。
3. 正常客户端外部ADD EXTERNAL_COL64 DEFAULT 'external'、TITLE160→180、AMOUNT12,3→18,4；DROP TEMP_COL前保全原两行。真实Diff后仅选MAIN反向，formal跟随外部结构，原共享五字段/业务配置/文件图保留；未选GUARD全物理、草稿、正式行保持。
4. 反向后仅编辑TEMP业务备注并保存，独立确认物理仍为外部结构，保存不执行DDL。回读TITLE长度10、金额123.4500/987.6500第四位0、外加列external已保全，容量恢复安全。唯一选MAIN预览/实际发布4原生SQL：MODIFY TITLE→160、MODIFY AMOUNT→12,3、ADD TEMP_COL100、DROP EXTERNAL_COL；没有冗余FLAG默认ALTER。成功1/失败0/待核实0、已完成并核对。再正常客户端从原备份仅回填TEMP=temp-one/temp-two，原ID/TITLE/AMOUNT/TEMP精确相等、FLAG两行1。此为数据保全回填，不是伪造文件/metadata恢复。
5. MISSING正常CREATE，配置checkVersion ID/logT；在线确认0行/保全后仅DROP此新表。页面显示物理缺失；唯一选它反向，原共享N、formal TABLE_STATE W、原ID/配置保留，数据库与已发布表名仍禁改。真实CREATE恢复后ID BIGINT非空PK/0行；原草稿与formal S、清W。未选MAIN/GUARD完整物理、数据、草稿/正式/列均不变。
6. 原文件保存、关闭重开及最终正常reload，原三引用/组/边、登录与正文加载。13:31:04前端源码冻结后再次正常reload并从页面执行全资源Diff，完成后全资源仅1项元数据未对齐：既有REQUEST备注末尾D1的真实差异。本轮MAIN/GUARD/MISSING均synced；发布检查重新在线读取后，三表均已发布/没有待发布变更，可发布0。独立当前core canonical草稿↔formal、core physical formal↔实库均一致，DDLUtils+TableDdlDefaults三目标列DDL均0；最新五共享对象在线JDBC经过实际前端单资源聚合/规范化/比较也仅REQUEST不同（final-resource-all-five-shared-core-jdbc-final-readonly.json/log、final-real-jdbc-single-resource-aggregate-final.json/log）。真实页面证据为ui-final-postfix-full-diff-dom.txt及ui-final-three-tables-diff-and-no-pending-dom.txt，不以可发布0单独代替三层收敛。

物理证据 ui-external-*-mutation.json、ui-after-external-reverse-comparison.json、ui-main-saved-restoration-draft-before-publish-summary.json、ui-main-temp-values-restored-mutation.json、ui-main-recovery-published-independent-summary.json、ui-missing-drop-executed-mutation.json、ui-missing-after-physical-drop-and-ui-reverse-summary.json、ui-missing-restored-published-independent-summary.json。真实页面SQL/结果保存在 ui-main-recovery-*-dom.txt、ui-missing-*-dom.txt、ui-final-three-tables-diff-and-no-pending-dom.txt。

![最终真实Diff后本轮三表已发布且无待发布变更](assets/20261003-mysql/ui-final-three-tables-no-pending.jpg)

## Bug、最小修复、定向回归

| Bug与失败 | 职责落点 | 本轮回归证据，分列不累加 |
| --- | --- | --- |
| CREATE实成功，大写设计名元数据null | persistence JdbcMetadata按驱动identifier规则解析，保留catalog/schema/quoted/歧义边界 | JdbcMetadataTest7 + MySQL DDL2，最终9方法0fail/error/skip，persistence-case-comment-final.log；已建表回读复验 |
| COMMENT反斜线丢失/变换行 | persistence MySqlDDLOperations注释literal先转义反斜线再单引号 | 先红后绿，D_COMMENT真实CREATE/ADD/MODIFY/CHANGE，原2行SHA保持 |
| TRUE实际1，回读及前端不收敛 | core TableDdlDefaults + ER compare，只归一MySQL设计侧裸TRUE/FALSE，SQL/草稿/COLUMN_DEF不改，带引号'true'不改 | core7（新1/邻近6），core-boolean-default-final.log；ER范围由下方最终37项覆盖，不重复累计；E_BOOL_DEFAULT真实零MODIFY补证 |
| 还原文件缺稳定内容版本 | core WorkspaceSyncManagerImpl恢复原文件补contentRevision | JDK17独立javac/JUnit WorkspaceSyncManagerImplTest27，file-restore-targeted-green.log；原身份/正文/稳定版本/无关提交保护 |
| 查看JSON缓存旧getter结果 | editor-ui AppShell每次打开读当前schema/renderer | 页面/db两项，json-viewer-targeted-green.log；取消删除未保存输入真实复验 |
| 回收类型遗漏的显示/命令两层 | editor-ui useWorkspaceHost + editor-core create-editor补齐现有7类型 | host3/core5定向，recycle-document-filter-{red,green}.log / recycle-core-targets-{red,green}.log；非法目标拒绝/dirty session保护 |
| formal空备注被summary误填/旧来源覆盖；已有identity属性遗漏 | shell database-resources保留显式空tableComment，当前formal不取摘要，再解析保留空值；ER compare识别fieldType=identity | shell database-resources最终67/67，frontend-metadata-empty-reparse-final.log；ER含在下方37项，旧ER31/32不相加 |
| 全量Diff单资源聚合丢失MySQL方言，MAIN出现ID/TITLE/FLAG假差异 | ER resource-partitions保留唯一实时资源的databaseType；多资源仍按原分区比较，不取文件旧快照猜方言 | field-types-compare32 + multi-resource-design5，最终37/37，frontend-single-resource-dialect-final-v2.log；frontend-single-resource-dialect-er-typecheck-v2.log / frontend-single-resource-dialect-shell-typecheck-v2.log均通过；真实页面及五草稿当前在线JDBC聚合复验三新表synced |

后续JSON查看器sources.metadata中的旧摘要属于已保存来源快照，不作为当前资源比较失败证据；真实第二项假Diff来自MAIN单资源聚合丢方言。显式空备注投影修复及重新解析保全已定向验证，不添加通用恢复机制。

ER/shell/editor-core/editor-ui类型、改动格式和本轮路径diff检查通过。恢复27项未冒称标准Maven全包：初始标准testCompile曾被同期无关ProjectImportConvertedContentPlanTest阻断，未修改该测试；skipTests只算构建。意外AppShell全包其他失败不计定向或全包通过。宽范围空白检查（包含代理末次复查）误将只读历史连接敏感行带入工具输出；代理整块读取package.json也误带既有发布脚本敏感字段。这些疏漏违反本轮不输出凭据的要求，均未使用这些值或写入报告，已向用户说明；已停止宽范围检查，后续仅明确本轮路径及必要键，历史和发布脚本未改。

## 独立MySQL方言补证及限制

本节为当前安装DDL/JDBC的真实在线操作，补页面未逐类型展开的MySQL证据，不替代项目/文件/共享/选择性发布。

| 18类型 | 实际MySQL与数据范围 |
| --- | --- |
| identity | BIGINT AUTO_INCREMENT实际生成1/2，原生MODIFY INT后续生成3；PK/非空/反向识别和重建生成 |
| string/fileId/enum/boolean | VARCHAR128/64/64/1，中文/引号/64字符/T/F，默认/NULL/非空/适用索引验证 |
| integer/long | INT/BIGINT，含9223372036854775806完整；默认/约束/索引/反向重建 |
| decimal/money | DECIMAL20,4/24,4，大额12345678901234567890.1234经BigDecimal精确读写、默认/约束/索引/反向重建 |
| float/double | FLOAT/DOUBLE，小值123.125精确；较大FLOAT文本读取限制另列 |
| date/datetime/timestamp | DATE/DATETIME/TIMESTAMP，2026-10-03 12:34:56、默认及索引；秒精度 |
| text/object | LONGTEXT，105000字符中文全文/15012字符JSON完整，默认表达式/约束 |
| bytes/file | BLOB，40001字节含00/FF完整，默认表达式/约束 |

A_ALTER真实ADD DEFAULT7、MODIFY长度/默认/注释/decimal精度、DROP后恢复，原2行全列SHA cdc90742b042a3b6a789a04c4dc4124add1569daa7412cbd155c46c257033ff2，PK/CODE唯一索引保持。D_COMMENT真实CREATE/ADD/MODIFY/CHANGE中文/反斜线/引号/空白完整，原2行SHA不变。E_BOOL_DEFAULT裸TRUE/FALSE→1/0，带引号'true'仍文本；TRUE→FALSE原2行1、新行默认0、再次零MODIFY。证据 jdbc-native-final-readonly.log、jdbc-native-row-protection.json、jdbc-comment-fixed-physical.log、jdbc-boolean-default-native-final.log及最终29对象独立回读。对象数量不当测试数量。

仍然保留以下边界：

- 无索引非主键identity同次CREATE实际1075拒绝；当前产品不能同次CREATE供该普通索引，**非主键identity创建未通过**。主键identity/已有表适用行为通过，不模拟identity。
- 四种LOB无前缀普通索引不计通过。当前BLOB65535上限，65536严格模式真实1406拒绝/原行不变。FLOAT12345.125直接文本/getDouble为12345.1，CAST AS DOUBLE为12345.125；不改通用读取协议。
- 原始JdbcMetadata默认值不转换就直接再DDL的独立便捷重建路径，字符/日期裸值及LOB表达式真实失败；不能抹成通过或自动等同正常产品保存发布失败，未扩COLUMN_DEF协议。
- NO_BACKSLASH_ESCAPES、其他未测方言及合同外原生类型未验收。FileId→string、money→decimal、object→text等别名退化按要求忽略，List/void不测。
- 上轮高精度金额通用JSON Number页面显示丢位仍未修；大额页面写回未验证。JDBC/物理精确值不能覆盖页面限制。
- 中文名fieldLabelName为实际column COMMENT来源，“备注”和tableComment是业务配置；不为表备注新增物理DDL功能。

## 既有现场保护及留置

13:34:02最终在线只读核对final-frozen-online-safe-summary.json / final-frozen-after-ui-readonly-protection-comparison.json（前段保全见final-protection-safe-summary.json）：原平台表结构、原2资源配置、原5绑定、原10非workspace文件全行/正文、旧共享草稿/正式表/列/关系、原OA两表所有5行及结构索引均精确保持；未选GUARD独立全层保持。旧CLOSEOUT/历史对象未作修改目标。

不写“其他项目全行零变”：TestDB workspace/项目审计正常更新；共享资源写入按现有ProjectResourceWriteManager与gate合同递增绑定项目B/C的revision/审计，generation/业务数据保持（本轮终态B8→24、C6→22）；登录字段正常更新。12:28:24同期其他会话在TestDB新增gate probe绑定/文档，单列增量，不移除或误归写错库；本轮M1003绑定目标仍唯一XUX…。该计数是正常共享资源失效保护，不是业务数据损失。

专用项目、文件、表及保全数据留置便于复现；MySQL及前后端继续运行。截图只保留下表实际引用的17张；两张未捕到瞬时错误文字的图片已移除，失败事实及独立回读仍保留。历史报告/图片原样保留。验收结束时两仓所有本轮改动未暂存、未提交、未推送；随后提交/推送依用户新授权执行。

## 截图证据索引

| 实际断言 | 截图 |
| --- | --- |
| 重复绑定不可选 | [幂等](assets/20261003-mysql/project-bound-duplicate-disabled.jpg) |
| 连接测试与新项目正常刷新 | [连接](assets/20261003-mysql/mysql-connection-success.jpg)、[分组刷新](assets/20261003-mysql/m1003-refreshed-group.jpg) |
| 项目切换后的引用重开、旧指纹拒写 | [重开](assets/20261003-mysql/m1003-reopened-shared-reference.jpg)、[保护](assets/20261003-mysql/stale-binding-write-refused.jpg) |
| CREATE及首次ALTER回读失败 | [CREATE](assets/20261003-mysql/ui-create-readback-success.jpg)、[真实失败](assets/20261003-mysql/ui-add-modify-readback-failure.jpg) |
| 页面脏删除确认、初次还原加载失败、修后正文 | [删除](assets/20261003-mysql/page-dirty-delete-confirm.jpg)、[失败](assets/20261003-mysql/page-restore-load-conflict.jpg)、[修后](assets/20261003-mysql/page-fixed-restore-body.jpg) |
| db删除输入保护、原图恢复 | [输入](assets/20261003-mysql/db-deleted-unrelated-input-preserved.jpg)、[原图](assets/20261003-mysql/db-file-restored-original-graph.jpg) |
| 外部反向及原生恢复发布 | [反向](assets/20261003-mysql/ui-external-reverse-success.jpg)、[恢复ALTER](assets/20261003-mysql/ui-main-recovery-publish-success.jpg) |
| 缺表身份锁/配置、CREATE恢复、最终零待发布 | [待重建](assets/20261003-mysql/ui-missing-rebuild-locked-config.jpg)、[恢复CREATE](assets/20261003-mysql/ui-missing-create-recovery-success.jpg)、[最终](assets/20261003-mysql/ui-final-three-tables-no-pending.jpg) |
