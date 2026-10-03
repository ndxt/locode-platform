# 数据库表结构设计：新会话接续记录

## 最新指令：2026-10-03 提交并推送MySQL验收变更

用户在三项真实验收完成后明确授权“提交 并推送”。本次授权覆盖locode-platform本轮代码/测试/README、计划/接续记录、独立MySQL报告及17张实际引用截图，以及centit-persistence四个MySQL源码/测试文件。两份task-histories.md、persistence四个用户IDE文件、无关document/delopAndVersion及本机.metadata/私有配置继续排除。下方未提交/不推送描述是验收阶段快照，已被本条授权更新；严格只读和数据保护要求仍适用。

提交前远端origin/master与本地HEAD同为5f329880c849b91807513586de0a71d7158c8a80，origin/jdk17与本地HEAD同为b5be14dc0179de50256e0fde2341053daf9c0f97。本次仅正常提交与快进推送，不拉取、合并、改写历史或强制推送，不重启服务。提交SHA及推送结果以本次Git返回为准。


## 最新接续：2026-10-03 MySQL 实库验收完成

当前用户仅授权真实验收、最小修复、复验与文档更新，明确禁止本轮自行拉取、暂存、提交或推送；下方历史提交授权不适用于本轮。两份task-histories严格只读、起点与终态SHA一致。原persistence四个IDE修改保留；起点未登记其hash，不能声称hash前后相同。

此前未测三项现已完成，详见 [独立MySQL验收报告](20261003-database-design-mysql-validation.md)：F03专用M1003新项目正常绑定/连接/资源读取/独立设计文件写入/重开/刷新及项目切换通过；F04普通页面与db文件从产品现有回收站“还原”修复后通过；TestDB新专用三表MySQL闭环在所列支持范围修复后通过。没有新增恢复功能/产品表/通用框架，H2证据保留。

- M1003 / TD_20261003_MYSQL_专用验收绑定XUXxHkbcRa6ZzkZ0bmtX4w，资源目标testapp；自动设计文件1248354c8e634784ae2e816fa070028f。M1003不重复做DDL，物理闭环在TestDB完成。
- 普通页面TD_20261003_MYSQL_PAGE原ID murwn59v2noz62；db文件TD_20261003_MYSQL_UI.db.json原ID91883b17b2794441a1bdb3d081d8047a，3引用/原分组/位置/边保全，原保存正文与恢复正文精确相同；无关UNRELATED_UNSAVED跨删除/还原仍保留，收尾受控页面恢复SAVED并正常同步。
- 表TD_20261003_MYSQL_UI_MAIN/GUARD/MISSING：新共享草稿保存、CREATE回读、原生ADD/MODIFY/DROP、外部增删列/改类型→仅选MAIN反向→原生恢复发布、MISSING零行DROP→W/N→CREATE清W均真实执行。数据恢复仅由在线客户端回填已保全TEMP原值，未伪造恢复记录；未选GUARD与原OA五行等保持。
- 13:31:04前端最终冻结后正常reload+真实全资源Diff，三新表均synced/零待发布，全资源唯一旧REQUEST备注D1差异保留。最新在线JDBC通过实际前端聚合链亦一致，不能把JSON保存来源旧摘要当当前比较失败。最终DOM与截图均已更新。
- 最小修复和必要定向证据分列登记报告。persistence9、core默认7、恢复27、ER37、shell67、查看器2、回收host3/core5是各末次范围，不累计重叠/历史；skipTests不计测试。已安装依赖并重建core/API，前端最终修复经HMR后正常reload真实复验。
- 仍有边界：无索引非PK identity同次CREATE实际1075拒绝；大额金额页面JSON Number精度/写回未解决，LOB索引和容量/native默认便捷重建等限制如实记录；List和其他未测方言仍未验收，不扩别名恢复功能。没有本轮三项范围内待续步骤。

最终复用MySQL8.0.46/PID25020，平台locotest/目标testapp/ConnectorJ8.2.0；后端27740/8080、Vite28244/5173仍运行，本轮未初始化MySQL、不用H2停服离线、不启动5180。起点HEAD76f605506576190e74b316ccd7c9625a3330dae7；其他会话page JSON提交后HEAD5f329880c849b91807513586de0a71d7158c8a80，persistence HEADb5be14dc0179de50256e0fde2341053daf9c0f97。两仓index为空；无本轮Git写。专用对象与17张报告使用截图留置，原历史尾部按字节保留。宽范围工具检查误带出历史敏感字段的疏漏已披露并停止，报告不写其值。

## 最新用户指令：提交并推送本轮两仓库代码及文档

用户在字段类型验证完成后明确授权提交并推送本轮更新。提交范围为验证报告中的locode-platform代码/文档/9张验收截图及centit-persistence六个源码/测试文件；继续排除严格只读的 `task-histories.md`、四个用户IDE文件和无关的 `document/delopAndVersion/`。目标为现有 `origin/master` 和 `origin/jdk17`，仅正常快进推送。locode远程仍为d22828d0c，因此会一并带上已有本地25abe572c；不拉取、合并、改写历史或强制推送。实际提交/推送结果以本次Git操作返回为准。

## 最新补充：2026-10-02 10:33 +08:00 字段类型及组合验证

本轮从核实的 `25abe572c` 接续 S10，仅使用新 `TD_20261002_TYPES_` 对象。FieldType 18类型（List除外）的H2创建/反向、草稿/SQL/物理定义/实际读写、identity原生生成及约束、外部ALTER→选择性反向→草稿保存→恢复发布已完成；正常页面forceDiff两目标synced。实际bug已最小修复并有先红后绿回归；保留中文CLOB首发核验失败及逐段诊断记录。数据全CSV、未选GUARD全行和旧CLOSEOUT九份CSV均独立核对无损。

当前结论、部署证据和两仓库文件清单见 [本轮字段类型验证报告](20261002-database-design-field-type-validation.md)。core本轮11个唯一方法；前端70个独立定向用例，persistence各最新重叠范围分列，不与历史或意外82项相加。非H2仅列出的自动/SQL验证，SQLite只实测原生identity最小范围；业务别名退化忽略，数据库特有类型不强行覆盖，不模拟identity。金额大数在通用JSON Number页面显示丢精度仍未修、编辑写回未验证，物理/JDBC/Java值完整。

此前10:33验证阶段没有提交授权，当时未拉取、暂存、提交、推送或整文件回退；本轮之后的新授权见顶部指令。下方旧“授权提交”是上一轮历史。`task-histories.md`严格只读且hash不变；persistence四个用户IDE文件及中途出现的 `document/delopAndVersion/` 保留。下方S10暂缓是历史，本轮完成范围/剩余限制以上述新报告为准。

交接日期：2026-10-01。用户因上下文频繁压缩结束先前会话，要求继续计划中的未完成工作。下方保留原交接快照，当前进度以顶部补充和最新收尾报告为准；不应从头重构或把计划矩阵当作已通过证据。

## 最新用户指令：图片清理及本地提交（暂不推送）

用户在本轮验收完成后授权提交所有变更。此前“不暂存/不提交”属于历史阶段；`task-histories.md` 的严格只读及不暂存要求仍保留，提交范围排除该用户修改。

`document/metadata/process/assets` 原有 46 张图片，其中 42 张仍被仓库文档引用，保留作为真实验收证据。已删除 4 张无引用的未跟踪补充截图：`closeout-s09-revision-ahead.jpg`、`closeout-s09-groups-before-save.jpg`、`closeout-s02-r-unsynced-publish-blocked.jpg`、`closeout-members-after-new-draft.jpg`。相关失败事实和日志继续保留，未删除仍被引用的历史图片。下方 HEAD/index/未提交描述均为提交执行前的 08:20 快照；后续以实际 Git 状态为准。

## 最新补充：2026-10-02 08:20 +08:00 孤立文件引用处理已完成

用户新增要求已实现并取得真实页面、原 H2 离线及服务恢复后的正常刷新证据：三层均缺失的 REFRESH 文件引用创建前结构/属性只读，提供“移除当前文件引用”和“创建共享草稿”；创建成功并独立回读后才开放保存。用户决定不继续追溯旧共享记录缺失原因，历史失败与未证实事实保留。此次明确创建新 `F_TABLE_STRUCT` / N，不恢复旧 ID，不执行 DDL；已有 physical/meta-only 导入、non-T/view 创建和字段类型/identity 专题不扩展。

- **08:11–08:16 页面通过**：原 IAB tab1/tab3 的 `Emulation.setFocusEmulationEnabled` timeout 不是 saved permission 拒绝；按正常工具流程在同一 IAB 建立 tab4 操作，没有换浏览器或绕过。REFRESH 属性全禁、结构勾选及配置不可修改。移除当前文件引用、正常 Save/reload 后仅原 S02/S04/S08 三成员，ID/布局保持；正常导入已有保全文件并 Save 恢复同四成员，显式创建共享草稿成功。描述“显式创建共享草稿后修改验证”及字段标签“创建后字段验证”分别保存成功，文件 Save/reload 仍有四成员。
- **新身份及原文件布局保全**：新服务器草稿 `eVjCo29BTY6uzwedmUqiZQ` / N，回读指纹 `87dcdd2bcd1a492b3be8cdbd3127c6715d8c30620fc2878483771174c9f605e9`；原节点 `a43ed60b-a42a-454c-b880-70163dccaf85` / 352,352 / groups=[] / TestDB:H2 保留，旧 `lW0rogq4SG6tjhag2pRfzw` 未恢复。sources 仅 draft，ID long 非空主键及 raw 配置保留，四 ORM 值为空/空/F/F。JSON `.metadata/closeout-orphan-after-delete-reload.json`、`closeout-orphan-created-after-reload.json`；截图 `assets/20261001-database-design/closeout-orphan-readonly-actions.jpg`、`closeout-orphan-created-editable-reload.jpg`。
- **08:17:52 原 H2 离线回读通过**：停止后立即检查曾短暂仍有 8080 占用并中断；重新确认无监听、三个原 mv.db 独占锁释放及 initialized 标记保留后才 JDBC Inspect。平台只有一条上述新草稿 N，正式元数据 0；TestDB/TestDB2 的 REFRESH 物理表/列/约束均 0。证据 `.metadata/closeout-orphan-offline-lock-verification.log`、`closeout-orphan-{platform,TestDB,TestDB2}-final.log`。仅创建/修改共享草稿、保存已有文件，未执行发布 SQL 或外部 DDL。
- **自动证据分列，不累计**：TableManager 定向 3/3（42 skip）、Canvas 最新 busy 定向 5/5（23 skip，替代此前重叠 3/4 项）、Shell 创建链路 14/14（156 skip）；ER/Shell 类型及相关 9 文件格式/diff 检查通过。host 在写 lease 内 fresh 三层判重，已有来源或读取失败不写入；创建采用新服务器 ID/独立回读指纹并替换目标旧缓存，保全字段 raw 和四 ORM。创建 pending 全画布 busy 防重复，不承诺跨客户端全局原子唯一。失败日志保留，模拟 API 不作为页面证据。
- **最终恢复及交接**：原脚本启动后端 PID20416，于08:18:42.109 Started/8080；前端 PID12148/5173 复用。08:19–08:20 tab4 正常 reload 恢复管理员登录态和实际设计读取，四成员正确；REFRESH 属性可编辑、创建按钮消失、保存描述保留，未发布仍 N。tab4 markDeliverable 保留，原 tab1/tab3 未关闭或主动刷新，其00:51 B新缓冲状态仅为历史，不能断言现在仍在。HEAD `d22828d0c9e4f8a1b2add7ed6a4d9a545a02e49c`、index 空、`task-histories.md` SHA256 `23E0A4F37EDDB822FE3CD1EC66FC1C123502253E82558F5DFC4B608B3B00042B` 再次核对不变；未拉取、暂存、提交或推送。S10、F03/F04及非 H2 限制沿用，本轮新增范围无待继续项。

本轮末次标签保留：tab1.markHandoff 成功；原 tab3.markHandoff 返回“不属于当前 browser session”，没有读取其内容或关闭，不能宣称本轮已 handoff B，也未恢复或重写 B 旧输入。新 tab4.markDeliverable 成功并保留最终 REFRESH 可编辑页面。

## 截至 00:51 的接续补充历史快照

下列结项及“未创建同名草稿”均为新增孤立引用需求之前的事实；当前 REFRESH 已按用户新增要求显式创建新 ID，以上方最新补充为准。

- **末次A/B展示已完成**：A停留主文件最终验收组的发布摘要，实际Diff扫描进度9/9、4/4完成，3行仅S02/S08已发布且无待发布变更、S04未发布；全局2项仍为原PARENT+S04。选择已清空为0，没有执行DDL，`closeout-final-targets-synced.jpg`已更新为最终截图。B留置新缓冲未Save，两标签markHandoff。上述9/9、4/4是页面扫描进度，不是新增自动用例计数。
- **最终交接（2026-10-02 00:51 +08:00）：本轮已授权页面收尾无待继续项**：S01–S09 本轮非类型范围及 canonical-save 文件保全均已完成；S10 字段类型/identity和外部改类型继续暂缓，F03/F04额外重复页面步骤明确未做，非H2实测边界沿用。历史平台共享记录变化原因仍未证实，原REFRESH仅恢复文件引用、共享行仍缺失且禁保存/发布，没有创建同名草稿。B最终为读取A新版本后重新键入的未保存缓冲，不冒充23:53旧冲突版本。HEAD仍 `d22828d0c9e4f8a1b2add7ed6a4d9a545a02e49c`，index空，task-histories原SHA256不变；未拉取、暂存、提交或推送。末次监听8080/5173分别PID18156/12148，下次操作前重新核对。
- **00:43 后 canonical-save 成员保全窄修及正常UI文件复测通过**：现代 docId 文档先走现有 serializeDesignDocument，再按资源+规范表名回填 live sources；共享 cache 缺少成员时保留文件旧 source/extensions，移除不可达旧 docId filter。纯转换/helper不写共享cache或数据库，不扩大缺失草稿的管理资格。single/multi 新回归先红实际丢 missing-a，最终 Shell `database-resources.test.ts` 定向 5/5、56 skip；类型/两文件格式/diff exit0。证据 `.metadata/closeout-canonical-members-{targeted,typecheck,format}-final.log`（00:43:25 最终定向），00:41:13 同5项重复不累计。`.metadata/closeout-auto-restored-reference.import.json` 为当前3成员+历史REFRESH引用的文件输入保全，不带localRevision、不创建共享草稿；源稳定后正常UI仅保存已有TestDB2设计文件至后台、不写共享草稿、不执行DDL；导入后Save已同步，再正常reload及主文件→自动文件重开均保留4成员。`.metadata/closeout-auto-reference-after-{save,reload}.json` 的docId、完整graph/4IDs/各draftID及布局一致，历史REFRESH节点 `a43ed60b-a42a-454c-b880-70163dccaf85` / `lW0rogq4SG6tjhag2pRfzw` /352,352保留；没有恢复缺失共享行、同名新草稿或授予资格。REFRESH详情Save/Publish仍禁用，截图 `assets/20261001-database-design/closeout-refresh-reference-restored.jpg`、`closeout-refresh-reference-disabled.jpg`。
- **最终 B 为源码稳定后的新留置输入，区别于23:53原冲突版本**：S04 23:53 的真实保存拒绝和当时 textarea 原值保留/截图证据有效。后续 B 的旧未确认同步请求经正常 retry 归零，关闭恢复 modal 后没有 textarea，S04 抽屉出现后又消失；未主动 reload 或关闭B。前端 `.metadata/closeout-2232-frontend.stdout.log` 明确记录00:31:37 ErCanvas HMR及00:36:35/45、00:38:35 测试文件修改触发 Vite page reload。不扩展产品修复。源码稳定后正常打开S04读取服务端A新描述，再键入同样文字“B页面旧版本输入必须保留”、未Save，两次连续DOM原值和 `assets/20261001-database-design/closeout-b-final-unsaved-input.jpg` 确认最终新缓冲（基线A新版本）。它不是原旧版本冲突输入或新增一次冲突测试，原23:53证据保持；A/B均markHandoff且未关闭。
- **00:24 最终正常刷新通过，S01–S09 本轮非类型范围已完成**：后端 PID18156 于00:24:23.506 ready，前端12148复用。只在 A 页面正常 reload，admin 登录态、设计3成员和主文件最终组正确；实跑 Diff 后 S02/S08 DOM class synced、S04 draft_only。全局发布仅打开只读预览未执行，S02/S08 均已发布且无待发布变更，截图 `assets/20261001-database-design/closeout-final-targets-synced.jpg`。切数据库范围确认顶部2项为原 PARENT 未发布和本轮有意保留的 S04 未发布，历史 CLOSEOUT_UI 仅物理项未操作，截图 `closeout-final-summary-scope.jpg`。**目标2表差异为0，不是全局差异0**。S07 非类型组合已完成，字段类型/identity及外部改类型继续归S10暂缓。23:53 S04 拒绝旧编辑后当时 DOM 原值保留证据有效；后续开发页自动 reload 后，最终 B 输入不能确认为原冲突输入仍在，未主动刷新或关闭B。旧 REFRESH 历史文件引用已正常UI保全，不创建同名草稿，最终证据见上方canonical-save条目。
- **00:22–00:23 S07 外部删列/缺表/恢复与物理收敛通过，最终页面复查待完成**：先只选 S02 执行删列后的反向工程，成功 1，S08 未选保持缺失结果“—”；再明确选 S08 反向工程成功并标待重建。仅 S08 恢复 CREATE 成功 1、失败 0，显示已完成并核对；原 `JRDG1MSeQIm_MfnA0bmczQ` / `d_rA7quzlj8qK8wfbRZOgQ` 保留，库名/表名仍锁定，描述、字段标签及 ORM 空值/F 配置保留。截图 `assets/20261001-database-design/closeout-s07-r-drop-unselected-missing.jpg`、`closeout-s07-r-missing-marked.jpg`、`closeout-s07-r-rebuild-success.jpg`、`closeout-s07-r-restored-properties.jpg`。00:22:43–45 再次停服释放原 H2 后离线最终回读 S02/S08 各唯一 S/原正式 S，各目标物理仅 ID BIGINT 非空主键，TestDB 无 S08，历史 CLOSEOUT_UI 未变；最终两表记录 0。证据 `.metadata/closeout-0021-{Platform,TestDB,TestDB2}-final.log`、`closeout-0023-platform-final-config.log`、`closeout-final-drafts.csv`、`closeout-0023-{TestDB,TestDB2}-final-count.log`。全局 Diff 实跑结束，两目标 DOM 状态 synced；顶部剩余 2 项范围待审计解读，不宣称全局 0。S04 为有意未发布 N，未主动刷新或关闭 tab3；原冲突输入保留仅依据23:53当时证据。后端 PID18156 启动中，前端12148复用，最终页面刷新待完成。
- **00:17 当前 S04 已完成，S07 多文件/两库选择通过，缺表恢复组合进行中**：真实 IAB tab1 A/tab3 B 同主文件编辑草稿 `e67ZOZkjRoOkUjRAQKt0rw`；B 先输入“B页面旧版本输入必须保留”不保存，A 随后保存“A页面已保存的新版本”成功，B 再保存被明确拒绝且 DOM 输入原值未变。截图 `assets/20261001-database-design/closeout-s04-r-stale-edit-preserved.jpg`；保留 tab3，不刷新。A 切自动文件后实时共享标题已是 A 新描述；主文件/自动文件共享草稿 ID，分组成员唯一但布局独立（主 S02 0,0/S04 176,208/S08 600,0；自动分别 300,0/512,208/288,352），JSON `.metadata/closeout-shared-main-layout.json`。文件 raw sources 是保存快照，不当成当前 live 草稿。S07 两库外部 ADD 后先只选 S02 反向工程成功 1，S08 显示未执行；再只选 S08 成功（累计显示 2），截图 `closeout-s07-r-one-db-selected.jpg`。首次 pull 曾因另一页原同步请求未确认失败 1，正常 retry 核对同步全部 clean 后重试成功，失败保留。00:17:34 再核两表均 records0 后，00:17:49 对 S02 DROP 外加列、对目标 S08 DROP 空表并离线回读确认；日志 `.metadata/closeout-0019-*-before-drop-count.log`、`closeout-0018-*.log`。后端 PID12872 恢复待 ready，缺表/业务配置/恢复发布及最终 Diff 待完成，S07 未结项。
- **2026-10-02 00:13 S02/S08 已完成，S07 外部漂移进行中**：核实后端 PID18396 身份后停止，8080 释放且原 3 个 mv.db 的独占锁确认释放，再离线回读。S02 TestDB 草稿 `2ny2drvWR9iWZVzyyW0Amw`、S08 TestDB2 草稿 `JRDG1MSeQIm_MfnA0bmczQ` 各唯一、S，正式 ID 分别 `q9FYs6-vSwhtyl6Sx-ll1w` / `d_rA7quzlj8qK8wfbRZOgQ`；只有目标库有对应物理表，TestDB 无 S08、TestDB2 无 S02，均 BIGINT 非空主键、记录 0。日志 `.metadata/closeout-0017-{Platform,TestDB,TestDB2}-baseline.log` 内实际时间为 00:13:42/43（文件名 0017 是标签），记录数见 `closeout-0017-testdb-count.log`、`closeout-0017-testdb2-count.log`。S02 页面闭环及 S08 迁库/目标首发/身份锁定均补齐物理证据。00:14 对两新专用表各外部 ADD `CLOSEOUT_EXTERNAL INTEGER DEFAULT 0` 并回读 2 列，证据 `.metadata/closeout-0014-*-{add,after-add}.log`；S07 进行中，字段类型未变。恢复后端 PID7284 尚待 ready，不构建或初始化；PID 为此时快照。
- **S08 同步恢复及目标库首发通过**：自动文件实际冲突原因为“文件版本已经变化”，不是工作区 revision ahead。正常比较本地完整 3 成员/迁库内容与远端空正文，00:06:41 保留本地并确认成功，同步全部计数 0、备份 3。明确清空选择后仅选 S08_R，TestDB2 首次 CREATE 成功 1、失败 0，显示已完成并核对，正式 ID `d_rA7quzlj8qK8wfbRZOgQ`；首发后所属库与表名均禁用。草稿 `JRDG1MSeQIm_MfnA0bmczQ`、节点 `f7623872-d102-4623-9b29-77b8044d49ac` / 288,352、字段和 flags 的迁库保存证据见 `.metadata/closeout-s08-r-after-migration.json`。截图 `assets/20261001-database-design/closeout-s08-r-sync-compare.jpg`、`closeout-s08-r-sync-recovered.jpg`、`closeout-s08-r-publish-success.jpg`、`closeout-s08-r-identity-locked.jpg`。首发即时 JSON N/缺 physical 为当时快照，最终由上条物理证据结项；之前同步保护拒绝保留。
- **2026-10-02 S02_R 页面闭环通过**：00:00 附近 TestDB2 自动文件尚未首次 Ctrl+S，选中唯一的 TestDB:H2 草稿 `2ny2drvWR9iWZVzyyW0Amw`，正常预览并发布 `TD_20261001_CLOSEOUT_S02_R`，CREATE 含 ID BIGINT NOT NULL、标签“刷新后字段”及主键 ID。页面成功 1、失败 0、待核实 0，显示已发布和“已完成并核对”。随后才保存自动文件；正常刷新、切主文件再重开自动文件均通过。JSON `.metadata/closeout-s02-r-after-refresh.json` 确认 3 成员及布局不变，S02 位于 300,0，draft ID 不变，正式 ID `q9FYs6-vSwhtyl6Sx-ll1w`，draft/metadata/physical 来源齐全，资源为 TestDB2:H2+TestDB:H2，groups 为空。截图 `assets/20261001-database-design/closeout-s02-r-publish-success.jpg`、`closeout-s02-r-refresh-reopen.jpg`。最终物理证据由00:13补齐；此前两次保护拒绝及旧 REFRESH 缺记录失败保留。
- **S09 已真实完成**：23:45:29 正常比较确认后“保留本地并同步”成功，两组及 S02_R 保留，同步全部计数为 0。随后主文件正常保存、冷刷新、三组切换，再切到 TestDB2 并重开主文件均正确：group `76a...`/`428c...`、node `452...`、position 0,0、草稿 `2ny2drvWR9iWZVzyyW0Amw` 的身份/成员一致，各组节点唯一；顶部、左侧、画布一致。重命名校对后还原准确组名且 ID 不变，普通组按钮仅图标、title/aria-label 准确。截图 `assets/20261001-database-design/closeout-s09-recovery-success.jpg`、`closeout-s09-reopen-refresh.jpg`，文件 JSON 前后快照 `.metadata/closeout-s09-main-{before,after}-reopen.json`。旧平台记录变化原因仍未证实；S09 当前新两组的通过不改写旧失败。
- **本轮新窄修与定向证据**：ER 的表结构发布保护区分表编辑缓冲与文件成员/布局 dirty，仍保护真实未保存表输入；资源 schema 回填保留同一草稿新加的文件成员。已确认的 `WORKSPACE_REVISION_AHEAD` 经正常比较确认后，现有恢复事务同时 CAS 检查旧工作区版本、备份两版、写入正文/替代队列及确认基线；锁内内存及其他标签发送前采用持久确认基线。普通 configure 单调规则、不确定请求的原 ID/载荷重放保持。正文真实写入后更新 contentCached，避免旧 false 隐去已保存正文。Shell recovery/outbox 最终 51/51、core IndexedDB 定向 55/55，core/Shell 类型与相关格式通过；未保存保护合计 3 文件 8/8（ER 4、Shell 4），ER 成员保留 3 文件 7/7。后两组证据在本轮工具记录中，未生成磁盘日志；范围交叉，不合成总数，也不追加到历史 ER435/host102/H2默认值17。

### 本轮前段历史快照（保留实际失败及当时状态）

- **23:30 停服核对与服务快照**：核实并停止 PID8076 释放 H2 锁后，离线只读确认 TestDB 的 S02_R 草稿 `2ny2drvWR9iWZVzyyW0Amw`、S08_R 草稿 `JRDG1MSeQIm_MfnA0bmczQ` 各唯一、N，正式记录为 0；两库物理只见旧 CLOSEOUT_UI，没有新 S02_R/S08_R，两次 S02 发布失败均未执行 DDL。S08 字段标签“迁库保留字段”保存成功，迁库尚未操作。日志 `.metadata/closeout-2334-{platform,testdb,testdb2}-inspect.log`。原脚本/AppHome 恢复后端 PID18396，23:30:29 Started、Tomcat `/apis`、Hikari 原平台库确认 ready；当时监听 8080/5173 分别为 18396/12148。无构建、初始化或外部 DDL。
- **新独立 S02 流程仍有发布失败，未结项**：在 TestDB2 自动文件中创建目标为 TestDB 的 `TD_20261001_CLOSEOUT_S02_R`，文件尚未保存时切到 TestDB 再返回；字段标签改为“刷新后字段”后，详情结构保存成功。首次预览仅 1 条 CREATE（ID BIGINT NOT NULL 主键），确认发布却被“设计文件有未保存修改”保护拒绝，成功 0、失败 1，未执行 DDL。截图 `assets/20261001-database-design/closeout-s02-r-create-preview.jpg`、`closeout-s02-r-unsaved-publish-blocked.jpg`；与旧 REFRESH 缺记录分开记录。已交只读审计代理定位最小 host 修复，修复后未取得真实通过结果前 S02 仍未完成。
- **23:12 +08:00 最新实况：浏览器访问已恢复，平台测试记录与历史快照不一致**。用户手动清空当前会话 `denied` 后，正常 IAB 工具已能读取和操作 `http://localhost:5173/?id=TestDB`；页面保有 admin 登录态，ER 模块与代理实际读取成功，当前不再因浏览器权限拒绝而受阻。下面 22:36 及保存权限定位条目保留为历史记录。
- **S02 冷刷新实际失败与后续核对**：22:51–23:08 正常刷新、打开已有 `TD_20261001_CLOSEOUT_REFRESH` 后，详情保存/发布仍禁用并提示“当前表没有表结构草稿”。文件 JSON 保有 TestDB:H2 来源及草稿 ID `lW0rogq4SG6tjhag2pRfzw`，但实际按名称读取返回空 `objList`、按 ID 读取返回非对象。失败截图为 `assets/20261001-database-design/closeout-refresh-existing-disabled.jpg`。用于核对响应的临时 console 诊断已完全移除，诊断本身未留下产品代码 diff；仅凭文件残留引用不能证明共享草稿当前存在，也不能直接将此次缺记录判为源码缺陷。
- **原 H2 停服离线只读核对**：先确认后端 PID `2580`、8080 及原 AppHome 正确，再停止该进程并确认进程与监听释放；23:09 平台库 CLOSEOUT 前缀草稿/正式元数据均为 0。23:10 TestDB/TestDB2 物理 `TD_20261001_CLOSEOUT_UI` 的列与主键仍同 20:08 证据：TestDB 为 ID INTEGER + CLOSEOUT_FLAG VARCHAR(100)，TestDB2 为 ID BIGINT，两库均保留主键。23:11 对两资源的全量平台记录核对只见一条 TestDB 的 `TD_20261001_PARENT` 草稿，正式元数据为 0。日志 `.metadata/closeout-2311-platform-inspect.log`、`closeout-2309-testdb-inspect.log`、`closeout-2309-testdb2-inspect.log`、`closeout-2312-platform-resource-rows.log`；未初始化、复制运行中的数据库或执行外部 DDL。历史 20:08 的 3 条草稿/2 条正式记录证据保留，记录变化原因未证实；已异步询问用户是否恢复过平台库文件，不能据此断言发生了恢复。
- **23:11 服务恢复**：沿用原启动脚本、JavaHome 和 AppHome，后端 PID `8076` 的 Tomcat 8080 `/apis`、Hikari 原平台库及 Started 日志确认 ready，监听已核对；前端 Vite PID `12148`/5173 继续复用。没有同步代码、重复构建或重跑历史自动测试。PID 只代表当前快照，下次仍须重新检查。
- S02/S04/S07/S08/S09 仍未完成，S10 仍暂缓，自动计数不变。保留已有 REFRESH 文件引用与历史 ID，不创建第二份同名草稿；首次流程已使用新的独立 CLOSEOUT_S02_R 名称继续验收。当前缺失的历史共享记录不可当作存在的编辑基线，最终对象以本轮实际创建/回读证据为准。

- **保存记录已定位（本轮最新，只读）**：用户追问存储位置后，找到 `C:/Users/codef/.codex/browser/sessions/01a0f7d8-34ec-7680-932e-73f41d1cdf57.toml`，45 字节，最后写入时间 22:26:01 +08:00，完整内容为 `[origins]` 和 `denied = ["http://localhost:5173"]`。本机 Browser 实现确认会话级 denied 优先于全局 allowed；因此当前会话确有可定位的拒绝输入，不再仅是无法定位的设置不一致。不能从文件判断它为何重新写入或归因于用户此次未授权。全局 `browser/config.toml` 只有 full_cdp 开关及 never_ask 审批模式，主 config 当前无 browser_use origins 条目；先前主 config allow 是重装前历史。未修改任何权限文件，也未重试被拒绝操作；已向用户说明完全退出 Codex 后备份该会话文件、手动清空 denied 列表，再正常复查。页面验收仍未恢复。
- **22:36 +08:00 用户重装后的再次复查（最新）**：用户说明已重新安装 Codex、清理当前用户 `.codex` 目录，右侧 TestDB 已打开并显示黑色箭头。正常 `cua.getState()` 现已列出 IAB browser 2 / tab 1，标题“测试数据库表结构设计 — 本地开发”，URL `http://localhost:5173/?id=TestDB`；但随后 `cua.getTab({ url: 'http://localhost:5173/?id=TestDB' }, { browser: '2' })` 仍返回 `A saved user permission setting blocks this action`。现在是用户可打开页面、工具可枚举标签，但工具读取/操作仍被拒绝；黑色箭头不能证明智能体访问权限恢复。未重读或修改权限配置，根因仍未确认，没有新增页面验收结果；下条“没有现存标签”仅为之前的快照。
- **22:31 +08:00 新会话复核（优先于下面的运行快照）**：HEAD 仍为 `d22828d0c9e4f8a1b2add7ed6a4d9a545a02e49c`；启动时已有 13 个修改文件和 3 张未跟踪页面截图，保留全部现有修改。未拉取、切分支、暂存、提交或推送；`task-histories.md` 严格只读。
- 正常 `cua.getState()` 当前列出 IAB browser 2，但没有现存标签；随后直接调用 `cua.createBrowserTab('iab', 'http://localhost:5173/?id=TestDB', { visible: true })`，仍被 browser security policy 拒绝。工具措辞为 user declined/denied permission；这不改变用户已授权测试、界面及配置允许访问的事实，也不能据此确认根因。没有换浏览器、原始 CDP、脚本或模拟验收绕过，未新增页面通过证据。
- 22:27 实际检查 8080/5173 都无监听，原后端/前端 PID 已不适用；原平台库、TestDB/TestDB2 H2 文件及 initialized 标记均存在。核对上轮 core install/API forceCreation package/pnpm frozen install 成功日志，本会话无代码同步及产品源码编辑，复用这些产物恢复服务，没有重新初始化数据库或重复构建/测试。
- 后端用原 `start-local-h2.ps1`、`JavaHome=C:/develop/java/jdk17`、原 AppHome 恢复；22:28:48 启动成功。22:31:38 的最新监听：后端 Java PID `2580`/8080，前端 Vite PID `12148`/5173、launcher `5592`。前端最终为 `localhost` 预设，target `http://127.0.0.1:8080`、rewrite `/apis/locode` → `/apis`；只核对日志和进程，认证登录、代理实际响应及设计模块仍未验收。证据 `.metadata/closeout-2232-service-state.json`、`.metadata/closeout-2232-frontend.stdout.log` 及 `locode-background-apis/target/local-h2/backend.stdout.log`；旧后端日志已保留到 `.metadata/closeout-2228-previous-backend.{stdout,stderr}.log`。
- 本轮只读审查现有跨库 Canvas/host 修复未发现明显遗漏，未新增产品修复或自动测试。同步报告中的历史范围与权限表述；S01/S03/S05/S06 已完成，S02/S04/S07/S08/S09 仍未完成，S10 暂缓。继续顺序为 S02 → S09 → S04/S07 共享引用与双页面冲突 → S08 迁库目标首发 → S07 双库外部漂移；保留 REFRESH 草稿 ID `lW0rogq4SG6tjhag2pRfzw`，不创建同名副本，不重复双库发布。

- 起点 `d22828d0c`，没有拉取、切分支、暂存、提交或推送；`task-histories.md` 只读并保留用户改动。
- 跨库来源修复已落盘：按实际 schemaBundle 资源覆盖补齐脏文档缺少的资源分区，保持单库激活刷新；等待补全发生新编辑则丢弃旧结果。另修 host 模块快照读取迟到覆盖新缓存，写入必须带读取起点版本。最终完整 ER 44 文件 435/435、startup 23/23、host 102/102，Shell 类型检查通过。接口/VFS 为内存夹具，不是页面通过。
- 真实页面两库同名 `TD_20261001_CLOSEOUT_UI` 在 `UI_1001_切换验证` 同批发布成功 2、失败/待核实 0：TestDB 原生 ALTER ID→INT、ADD CLOSEOUT_FLAG、DROP NAME；TestDB2 CREATE ID BIGINT 主键。20:08 +08:00 离线只读 H2 核对实际列、主键及两库唯一共享草稿/正式状态 S，未做新的外部 DDL。
- 新增 `UI_1001_最终验收`，即时选择、空画布和保存通过；最终冷刷新/重开仍待验收。TestDB2 自动文件新建目标为 TestDB 的 `TD_20261001_CLOSEOUT_REFRESH`，共享草稿 `lW0rogq4SG6tjhag2pRfzw`、N，无物理表/正式元数据；开发 HMR 状态下仍出现详情禁用，冷刷新复测不能跳过。其文件引用尚未确认持久化，不能重建第二份共享草稿。
- 用户已明确授权全部测试。用户截图确认 Browser 已开启、智能体默认浏览“始终允许”；最新第 4 张截图确认已实际新增 `http://localhost:5173` 独立网站例外，浏览“始终允许”。该截图后以原有 IAB browser 2，使用 `cua.getTab` 按精确 TestDB URL 正常重试，仍返回“saved user permission setting blocks”，访问未恢复。界面允许设置与浏览器工具权限判断不一致，根因未确认；不能断言用户保留禁止项、要求查找阻止列表或以自动回归替代未完成的冷刷新页面验收。
- 用户随后明确要求读取 `D:/projects/centit/centit-persistence/centit-database` 变更并替换原生 ALTER 接口。外部仓库只读；当前 `DDLOperations` 的接口是 `makeModifyColumnSqls(tableCode, oldColumn, column)` / `modifyColumn(...)`，最新 `DDLUtils` 已走此链。平台的两个 obsolete reconfiguration 转发与仅供其使用的 oldTable 参数已清理，保留其他类型修改，无兼容分支。
- 当前接口适配后的 Unicode 默认值重复 DDL 也已窄修，最终 H2/默认值 17/17（12+5）通过。core 安装、API 打包和 pnpm frozen install 均成功；20:42 +08:00 后端已恢复 PID `21740`、8080，日志在 `locode-background-apis/target/local-h2`；前端 PID `20004`、5173。只做无会话认证接口 401 探测，未确认重启后的正常登录/页面代理。
- 用户随后已重启机器并授权恢复服务。重启后 `cua.getState` 能列出原 IAB browser 2 / tab 1（`http://localhost:5173/`），正常 `cua.getTab` 仍报保存权限阻断，页面访问未恢复。只读确认 `C:/Users/codef/.codex/config.toml` 已有 `[browser_use.origins."http://localhost:5173"]` 的 `access="allow"`、`full_cdp_access="allow"`；`C:/ProgramData/OpenAI/Codex/requirements.toml` 与 `C:/Users/codef/.codex/managed_config.toml` 均不存在。未改配置，仍无法排除未暴露的上层或其他策略，根因未确认，不能据此断言 Codex 产品缺陷。
- 机器重启后服务已恢复：core reactor install 于 21:19:44 +08:00 成功，重新编译 801 个主源码类/281 个测试源码类；API package（forceCreation）及 pnpm frozen install 成功。日志为 `.metadata/closeout-reboot-core-build.log`、`.metadata/closeout-reboot-api-build.log`、`.metadata/closeout-reboot-pnpm-install.log`；Maven 使用 `-DskipTests`，未增加测试通过计数。后端 Java PID `13820`、8080，21:21:30 +08:00 的 Started、Tomcat `/apis`、Hikari 启动日志在 `locode-background-apis/target/local-h2/backend.stdout.log`，原 AppHome 不变；前端 Vite Node PID `13148`、5173，launcher PID `4136`，日志 `.metadata/closeout-reboot-frontend.stdout.log` 确认 ready 及 target `http://127.0.0.1:8080`、rewrite `/apis/locode` → `/apis`。前述 20:42 PID 仅为机器重启前记录。当前只有构建/监听/日志/代理配置证据，重启后认证登录、代理实际响应及页面仍未验收。
- 最新测试、构建/运行状态及待完成项继续记录在收尾报告；下方原运行 PID、历史总数和“修复已撤下”描述仅是上次快照，不能作为当前事实。

## 用户约束与工作目标

- 先读根目录及 `locode-www/AGENTS.md`，再读执行计划、两个验证报告和相关 Description；需求记录 `task-histories.md` 的 127 行后是主要范围。
- 保持整洁、简单，不新增产品数据库表、通用状态框架、历史兼容别名或重复草稿。表结构唯一共享于 `F_TABLE_STRUCT`；文件保存引用、分组、布局与连线，正式元数据保存在原有表。
- 当前优先完成：ShenBi 实际加载的 `locode-db` 技能与大写代码约束、共享草稿刷新及编辑冲突保护、剩余必要验收、无效代码清理和最终计划状态。
- **字段类型专题暂停**：用户明确说 centit-persistence 正在重构，稍后另建会话；本会话及接续会话先解决其他问题。已有混合在工作区内的类型修改保留，不继续扩展类型/identity/list/方言映射能力，不大范围撤销以免丢失非类型修复，不编辑外部 centit-persistence 仓库。
- 表代码/字段代码自动大写；表代码和关联数据库在首次发布前可改，首次发布后锁定，物理缺表后也不能解除锁定。
- “全部”是跨分组总览，无重命名/删除；普通分组只显示两个操作图标，悬停有提示。新增成功后立即切换到新分组。
- 直接访问 `http://localhost:5173/?id=TestDB` 做页面验收。已有正常登录态；用户此前说明刷新即可恢复。不要用脚本读取令牌或绕过验证码；正常刷新仍有验证码时由用户接手。
- Git 不推送。先审查未提交范围；用户自己的 `task-histories.md` 修改不得编辑、格式化、暂存或提交。当前没有新建 PR/分支/工作树要求。

## 当前仓库与运行状态

- 仓库 `D:\projects\centit\locode-platform`，分支 `master`。
- 交接时 HEAD `d3b9141a2 feat(editor): remember project navigation and default to files`；前一提交 `ac0f8b6d3 fix(editor): truncate title bar application and tenant names`。这两个是会话期间已有的其他工作，保留。
- 之前的本地 UI 提交 `189fcde24` 已完成图例右移及新建表数据库选择框宽度修正。提交前快照约 90 个变更文件，含本轮非类型和暂停的类型工作；用户随后要求本地提交，最新状态以 Git 日志及状态为准。
- 后端端口 8080、PID 4736；前端 5173、PID 19820（交接时 netstat 已确认）。新会话必须重新确认 PID，不能直接按旧号停止。
- 后端 Java17，已完成 core reactor install、API package 后运行，构建使用 `-DskipTests`，不算测试通过。
- 后端启动配置：`--spring.profiles.active=local-h2 --framework.app.home=C:/Users/codef/.locode-local-test`；API 基础路径 `/apis`。
- JDK 构建路径 `C:\develop\java\jdk17`；运行 Java `C:\Program Files\Eclipse Adoptium\jdk-17.0.18.8-hotspot\bin\java.exe`；Maven `C:\develop\maven-3.9.8\bin\mvn.cmd`。
- JAR `locode-background-apis/target/locode-background-apis-1.0-SNAPSHOT.jar`；服务日志 `.metadata-closeout-types-backend-out.log`、`.metadata-closeout-types-backend-err.log`；构建日志 `.metadata-closeout-types-core-build.log`、`.metadata-closeout-types-api-build.log`（仅本地日志，不提交）。
- 前端通过 `apps/locode-shell` 的 Vite 正常运行。`pnpm install --frozen-lockfile` 已完成；Admin 新增 schema 依赖，锁文件只有相应 importer 的 3 行链接变化。Git 同步或切分支后重启，必须遵循 AGENTS 的完整 core/API/前端依赖恢复流程。
- 嵌入式 H2 被后端独占；不得并行 JDBC、启用 AUTO_SERVER、复制数据库代替真实验证。要离线查询/DDL，先核对并停止服务，完成后按要求恢复。
- 浏览器当前只有 TestDB 一个 IAB 标签，交接前 tab id 11/browser id 2；新会话从实际浏览器状态重新选择，不依赖旧 JS 变量。保留用户使用的标签。

## 最高优先级：跨库新建草稿失去保存资格

真实复现：在 TestDB 设计文件的 `UI_1001_切换验证` 分组创建 TestDB2:H2 的表 `TD_20261001_CLOSEOUT_UI`（标签“收尾跨库验证”），与 TestDB:H2 的同名表并存。创建接口成功，画布和详情显示新表，但保存/发布按钮禁用，保存 title 为“当前表没有表结构草稿，请先同步到元数据或创建草稿表。”

已定位的链路：新建后当前 Tab 增加第二库成员，文件尚未保存；focus/正文刷新 `openResourceDraft` 读 VFS 中旧的单库文件。hydrate 保留本地新节点，却用旧单库 schemaBundle 重算 compare，第二库节点丢 `draftTableId`，导致 TableManager 判定不能保存。资源+大写表名的匹配本身正确，不能用裸表名或人为补资格解决。

**已撤下的修复尝试**：曾在 `locode-www/packages/editor-plugins/database-er/src/components/ErCanvas.tsx` hydration 中，确定 `comparisonDocument` 后，按本地资源与 VFS 旧快照的差集调用 `readCachedSchemaBundle` 补全来源。提交前运行 startup 回归发现：runtime normalize 为单库补出的 resource 与 host raw document 没有 resources 的形态被误判为新库，阻断正常激活刷新（原有 window focus 用例期望 read-1，实际 undefined；当次 18 通过、1 失败）。因此只撤下这处新补丁，保留此前所有有效修改。**本地提交不包含这个失败补丁，跨库根因仍待解决**。

下一步根据 schemaBundle 的真实资源来源判断是否缺分区，不能仅比较文档 resources；审查刷新/缓存边界，再补真实 Shell host 创建/读取结果驱动 Canvas→TableManager 的回归：跨库同名创建、focus 读旧 VFS、正确资源保存目标、新旧成员及布局保护。之前尝试添加该测试的 patch 没匹配 import，**整个新测试 patch 未落盘**。

最后页面操作：撤销新表详情内本地未保存的类型/新列实验，关闭详情，点击文件“保存 (Ctrl+S)”；当时出现“数据库筛选”、加载数据库结构及保存中提示。保存最终完成与新草稿来源恢复尚未确认。不要假设刷新已经治好问题；验收必须覆盖创建后尚未保存文件的过程。

## 其他已落盘工作与验证边界

1. **后端共享草稿与 CAS**：`TableStruct.draftFingerprint` 排除发布/审计噪声；PUT 必须带编辑起点 `expectedFingerprint`，锁内拒绝旧编辑；删除缺草稿时隐式 upsert；正式属性镜像合并也锁草稿。前端/Agent 不得保存前 GET 后换新基线伪装旧编辑。
2. **刷新与异步保护**：打开/激活/focus/显式 Diff 读取共享结构，保留未保存输入/布局；host 写入前后及等待完成后检查现有版本/活动文件，旧结果不能清理新任务或回写新缓存。Shell host 回归已覆盖，但真实跨文件页面组合尚待补证。
3. **默认值/索引/视图**：无默认值、SQL 空字符串、字面量/表达式分清，保留 Unicode/转义/数值/MySQL 返回形式；沿用索引增量发布和现有视图 SQL 比较，不新增索引持久化基线。既有 getRealTable 同连接 enrich 索引/视图/库类型，显式投影列以免 Fastjson 反射 Class[]。
4. **迁库冲突**：真实 H2 DAO 验证同名冲突拒绝后身份、配置、指纹和记录数不变；空目标迁移复用同一个草稿 ID。迁移后仅目标库实际发布仍缺独立证据。
5. **H2 发布主键保护**：旧预览通过改名/加列/复制/删列修改主键类型，可能丢主键，root 未执行。已修原生 ALTER，真实含数据和索引的回归证明保留；仍需当前运行版本页面发布收敛。这个缺陷由原有 T02 已有表增改删列验收发现，不代表暂停的类型专题已完成。
6. **分组**：图标操作/成功后选中新组已实现。真实页面又发现开发 HMR 产生两个 Zustand 实例：ErCanvas 与 GroupPanel 导入相同路径不同时间戳。`store.ts` 只在开发环境复用 `import.meta.hot.data.databaseErStore`，未引入生产全局/ID 兼容。store/group/startup 定向 32/32 通过；刷新后点击已有分组页面同步。还需要新增分组、保存、重开最终验收，不能只看左侧高亮。
7. **清理**：已删除无调用的 `DiffOverviewDrawer.tsx`（299 行）及其专用 CSS（272 行），保留共用样式与普通分组 24×24 图标操作样式。
8. **ShenBi**：canonical `locode-www/skills/locode-db` 技能、参考、校验器更新；物理代码 `[A-Z][A-Z0-9_]*`，propertyName/标签/默认值不改写。MCP 草稿上下文返回指纹，save 使用开始编辑的预期指纹，缺指纹不 PUT，旧指纹不被保存前 GET 替换。Skills 79 项通过。
9. **暂停的类型修改**：schema 新增 18 类型合同、ER/Admin/批量/MCP/后端字段逻辑类型与物理类型分层等已部分落盘且测试；与非类型 CAS/默认值/DDL 修复混在文件中。后续专题统一审查，当前不能继续扩展，也不宜直接整文件回退或把它们无差别提交。

### 已运行的自动验证（最后跨库修复之前）

- Shell host：5 文件 214/214；同组两库同名、多文件共享、冲突、独立布局、外部组合属于模拟接口测试，**不等于真实双库页面已测**。
- ER：全包 43 文件 427 项通过；随后删除本地伪 DDL 预览的 TableManager 定向 42 项通过；分组 HMR 定向 3 文件 32 项通过；撤下失败 hydration 补丁后 startup 最终 19/19 通过（本地 Temp/locode-er-hydration-reverted-startup-tests.log）。不可把多个重复运行计数相加作为唯一用例总数。
- Admin：2 文件 10 项；schema：2 文件 4 项；Shell 类型相关 2 文件 61 项。类型专题暂缓，这些只是历史已执行结果。
- Skills：79 项；MCP 最终 594 项（593 通过、1 原有跳过），typecheck/格式通过。最后类型诊断已冻结。
- Backend：最终 9 类 87 项（86 通过、1 MySQL 环境跳过），0 failure/error；含 CAS/默认值/冲突/H2 发布保护与类型工作测试。
- ER、Shell、Admin、MCP 受影响包 typecheck 与格式检查通过；直接插件边界脚本及其 5 项测试通过。最后跨库 hydration 尝试触发 startup 回归，已经撤下，不属于交付代码；新修复仍需定向回归和真实跨库页面验证。
- 测试曾受 Windows spawn EPERM，必要时用授权工具升级执行。技能构建结束后再运行 MCP 测试，避免 dist 清理竞态；现场验收时源码/技能生成清单变更会触发 HMR 或刷新，避免打断对话框。

## 真实测试数据与待闭环场景

保留原有表、业务配置、分组和文档，仅写本轮专用 `TD_20261001_CLOSEOUT_` 前缀对象。

| 项目               | 当前已知状态                                                                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| TestDB 主设计文件  | ID `cb313f8abf244675b24014f10954a912`，标题“测试数据库表结构设计【内置文件数据库】”，resource `TestDB:H2`                                           |
| TestDB2 自动文件   | ID `bce02d894ab748debc7d08d705ae9061`，标题“测试数据库2【内置文件数据库】”，resource `TestDB2:H2`                                                   |
| 当前测试分组       | `UI_1001_切换验证`，主文件中可见两库同名节点；另有 `UI_1001_收尾` 测试空组；用户原组不删                                                            |
| TestDB 同名测试表  | `TD_20261001_CLOSEOUT_UI`，标签“收尾页面验证”，草稿 `pov09rXvRC6tP0Sclotnyw`，正式 ID `V24SiGueABBrYfByqYr-Lg`                                      |
| TestDB 草稿        | 已保存待发布 `ID integer` 主键非空 + `CLOSEOUT_FLAG string(100)`，删除 `NAME`；物理最后只读检查仍 `ID BIGINT` 主键 + `NAME VARCHAR(100)`，没有 FLAG |
| TestDB2 同名测试表 | 标签“收尾跨库验证”，新草稿初始 `ID long` 主键非空；尚未首次发布；本地 identity/NEW_COLUMN 实验已撤销，未保存进共享草稿                              |

下一会话的建议顺序：

1. 检查当前 Git diff、运行服务和 TestDB 页面；继续修复并测试/验收上述跨库草稿来源问题，同时保留单库激活刷新。新建不依赖先保存文件才能管理共享草稿。
2. 最终确认普通分组图标提示、新增立即切换、全部总览、保存/重开；当前分组的表集也必须随之变化。
3. 完成已有 TestDB 表增改删列 T02，以及 TestDB2 首次发布；预览对应原生 ALTER/ADD/DROP 和另库 CREATE，实际发布后物理/元数据/草稿 Diff 收敛。暂停类型能力扩展，不增加 identity/money 等专题实验。
4. 再做真实两库同组反向工程/外部漂移和未选目标保护。原计划外部组合是 TestDB 自有表改列、增 `CLOSEOUT_EXTERNAL`、删 `CLOSEOUT_FLAG`，TestDB2 同名表删除；按当前暂停约束优先增删列/删表，字段类型能力专题另行处理。先只读记录，再精确授权并执行本轮对象操作，重启后走页面 Diff→反向工程→缺表重建→Diff 收敛，保留业务配置/原始表。
5. 以独立文件引用同草稿，必要时双页面验证旧编辑冲突与独立布局；核对唯一 F_TABLE_STRUCT 身份。若不做某些页面步骤，明确只有模拟回归证据及暂缓原因，不写“全部完成”。
6. 汇总真实结果、测试范围、暂缓原因，更新计划 S01–S09 状态及报告；S10 按用户要求维持暂停。清理仅确认无用逻辑，避免为了验收创建新框架。

可用离线 helper `.metadata/closeout-jdbc.ps1`（本地忽略，不提交）：Database Platform/TestDB/TestDB2，Operation Inspect/AlterType/AddColumn/DropColumn/DropTable；写操作限制 CLOSEOUT 表前缀、禁止写 Platform。真实 DB 路径 `C:/Users/codef/.locode-local-test/dbs/h2/TestDB`、`TestDB2`，平台库 `dbs/locode-platform`。只在服务停止后使用，先审查脚本和对象，不能当作无条件写库授权。之前 `.metadata/closeout-*-before.log` 是只读证据，未做外部 DDL。

## 最终交付与暂缓

- `20261001-database-design-refactor-plan.md` 已标 S10 暂停；S01–S09 还未按最终结果逐项结项。
- `20261001-database-design-closeout-validation.md` 部分自动计数仍是早一轮，下一会话按上面记录与实际输出统一更正；旧报告 T02 过度表述已补正。
- F03 额外新项目绑定、F04 重复文件删除恢复暂不重复页面测试：已有后端格式/重复绑定及 VFS 恢复回归，额外项目和重复操作收益低；明确标注未实测。
- 非 H2 方言没有真实数据库验收；不新增索引物理删除恢复、持久化基线或新视图生命周期能力，超出现有需求。
- 当前截图 `assets/20261001-database-design/testdb-new-group-selected.png` 来自较早一次新组成功；建议补最终真实页面截图，不能用旧截图证明尚未完成的跨库修复。
- 交接后用户明确授权提交当前相关代码，保存本轮工作进度，不推送。已落盘且通过既有验证的类型修改随本轮相关代码保存，但后续类型专题继续暂停，不宣称完成。提交排除用户自己的 `task-histories.md`；最新提交号以 Git 日志为准。
- 本会话对 centit-persistence 只做读取核对，没有源修改或提交。交接时该仓库存在 `GeneralJsonObjectDao.java` 的 SQL NULL 合同修改、`SelectedNullContractTest.java` 及四个 IDE 配置变更；作者无法从工作区 Git diff 确认，不能当作本轮修改一并提交。该仓库 HEAD 为 8beafc1，现有修改保持原样。

从已有工作继续，先完成最小可验证修复和剩余验收。不要重新执行全部历史矩阵，也不要只给计划后停止。
