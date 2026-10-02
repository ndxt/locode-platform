# 数据库设计重构验证记录

## 最新验证：2026-10-02 10:33 +08:00 字段类型专题

S10的H2创建/反向、18种FieldType（List除外）真实读写与约束、identity原生合同及外部改类型组合已完成本轮验证，两目标页面Diff synced。中文CLOB首发回读失败、多库generic假差异及同类映射bug都有保留的red、原因、最小修复和定向green；完整矩阵、真实页面/原H2/部署证据与两仓库文件清单见 [字段类型验证报告](20261002-database-design-field-type-validation.md)。下方“暂缓”属于此前历史，不替代本轮结论。

自动回归按测试身份列本轮范围：core11个唯一方法、frontend70个独立定向用例，persistence参数与横向修正各最新重叠范围分列；不累加历史或skipTests构建。原文件物理全数据CSV及未选目标全记录hash一致，旧CLOSEOUT九份CSV不变。其他方言完整实库未验证，SQLite仅最小identity；业务别名退化忽略，未知/不支持操作明确报错，无触发器模拟。大额money页面显示精度问题仍未修、其页面编辑写回未验证，物理/JDBC/Java精度保持。

## 最新补充：2026-10-02 08:20 +08:00 孤立引用验收通过

用户新增范围仅三层均缺的文件引用：创建前结构/属性只读，允许移除当前文件引用；正常 Save/reload 后原三成员及布局保持。正常导入已有保全文件恢复同四成员，显式创建共享草稿成功，描述/字段标签保存及文件刷新通过。新服务器 ID `eVjCo29BTY6uzwedmUqiZQ` / N、独立回读指纹和原 node/352,352/groups/字段 raw/四 ORM 保留，旧 `lW0` 未恢复，sources 仅 draft。确认端口及原 H2 锁释放后离线新草稿唯一1、正式0、两库目标物理0，未执行 DDL。用户决定不继续追溯旧缺记录原因，历史失败不删除；不扩展已有 physical/meta-only 导入、non-T/view 或暂停的类型专题。

TableManager 3/3、Canvas 最新5/5、Shell14/14为各自筛选定向，分别42/23/156跳过，不累计历史或写成全包。ER/Shell类型及9文件格式/diff通过。原IAB旧标签焦点timeout与saved permission拒绝不同，正常同IAB新tab操作成功；没有换浏览器或绕过。后端20416于08:18:42.109 ready，前端12148复用，08:19–08:20正常reload恢复管理员登录态/实际设计四成员，REFRESH可编辑、无创建按钮、保存描述保留且仍N。截图 `assets/20261001-database-design/closeout-orphan-readonly-actions.jpg` / `closeout-orphan-created-editable-reload.jpg`，JSON、离线及最终自动日志见收尾报告末节。tab4保留交接，旧tab1/tab3未关闭或主动刷新，00:51 B输入现态不可确认。HEAD/index/task-histories hash再次核对不变，未暂存、提交或推送。

## 截至 00:51 的验收历史

以下状态是新增孤立引用需求之前的快照，不将此前“未创建同名草稿”“仍禁Save”或旧B留置状态作为当前结论。

日期：2026-10-01。本报告记录首次实现与核心验收的历史结果；本轮指定非类型收尾已完成；额外F03/F04未实测及S10暂缓等限制见收尾报告。扩展场景的实际覆盖及限制见下文。

最新状态（2026-10-02 00:51）：S01–S09 本轮非类型范围已完成，S10 及外部改类型组合继续暂缓。S04 23:53 真实 A/B 旧编辑保存拒绝且当时保留 B 原输入、跨文件实时共享 A 新描述；S02/S08 页面及离线唯一身份/目标物理回读通过。S07 多文件/多组独立布局、两库外加列/删列分别选择反向工程/未选保护、缺表重建/配置和身份锁保留、最终物理与正常刷新均通过。实跑 Diff 两目标 synced，发布只读预览无待发布变更；全局2项确认为原 PARENT 与本轮有意未发布 S04，不能写全局0。后文接续失败、权限拒绝和阶段未完成状态保留为当时快照，不代表当前仍受权限阻断。

对应计划：20261001-database-design-refactor-plan.md。用户澄清已落实：新建且从未发布时表代码及关联数据库可改，首次发布后两者只读，缺表待重建也不解锁；表代码与字段代码自动大写。

S04 输入保留证据限23:53真实拒绝旧编辑时的DOM原值及截图；后续开发测试文件修改触发Vite自动page reload，开发reload后原冲突输入现态不可确认。源码稳定后已正常读A新描述并重新键入同文、未Save，两次DOM与 `assets/20261001-database-design/closeout-b-final-unsaved-input.jpg` 确认最终新留置（基线A新版本），不当成原冲突测试/新增次数；未主动刷新/关闭B，不扩展开发期刷新修复。

00:43:25 canonical-save 缓存不完整时保留现代文件成员的窄修已稳定：新 single/multi 回归先红丢 missing-a，最终定向 5/5（56 skip）、Shell 类型/两文件格式/diff exit0，证据 `.metadata/closeout-canonical-members-{targeted,typecheck,format}-final.log`。保留旧文件 source/extensions 的纯转换/helper不写共享草稿/数据库或扩大资格；正常UI仅保存已有设计文件、不写共享草稿、不执行DDL，恢复REFRESH文件引用、Save到后台、reload及跨文件重开已通过（4成员/身份/完整graph与布局一致），共享行仍缺失、原REFRESH详情Save/Publish仍禁用；仅保全文件snapshot、不创建同名草稿或资格扩大。证据 `.metadata/closeout-auto-reference-after-{save,reload}.json`、`assets/20261001-database-design/closeout-refresh-reference-restored.jpg` / `closeout-refresh-reference-disabled.jpg`；不累加00:41同5项重复。

最终已授权页面收尾无待继续项；S10/外部改类型继续暂缓，F03/F04额外重复页面步骤明确未做，非H2实测边界与历史共享记录变化原因未证实的限制保留。

本记录对应首次完整验收及提交 `d35b3a853`。随后代码梳理的删除依据、数据保留回归与最终页面复查见 [数据库设计代码梳理与简化记录](20261001-database-design-simplification.md)。

后续共享草稿 CAS、自动 Diff、通用字段类型及新增分组切换的验收见 [审计收尾验证](20261001-database-design-closeout-validation.md)。以下为当时历史结果；T02 的原 H2 用例只覆盖改列长度/非空/默认值，不能代替已有表增、改、删列完整发布，补测结果以收尾记录为准。

本次接续已补齐 T02 的真实 TestDB ALTER/ADD/DROP 与 TestDB2 同名表首次 CREATE：同批成功 2 项，20:08 离线物理回读保留主键，两库各有一份共享草稿。用户随后清空会话 denied，正常 IAB 读取/操作已恢复，已有登录态、代理实际读取及 ER 模块确认成功。22:51–23:08 已有 REFRESH 冷刷新详情仍禁用；23:09–23:11 停服只读核对发现当前平台库 CLOSEOUT 草稿/正式记录为 0，两资源全量仅有一条 PARENT 草稿、正式记录为 0。物理两库 CLOSEOUT_UI 列及主键仍同 20:08；平台数据变化原因未证实，不能直接归因源码。历史证据及失败截图保留，S02/S04/S07/S08/S09 尚未完成，自动计数未增加，字段类型专题继续暂缓。最新运行及核对日志见收尾报告。

## 实现结论

保存权限历史补充：本轮只读找到 `.codex/browser/sessions/01a0f7d8-34ec-7680-932e-73f41d1cdf57.toml` 中 `denied = ["http://localhost:5173"]`，本机实现确认会话拒绝优先于全局允许。用户手动清空后正常访问已恢复，当前不再以权限拒绝标记页面受阻；条目为何此前写入仍未证实。代理未修改权限记录。完整路径、恢复及当前数据核对见最新交接顶部和收尾报告末节。

新的独立 `TD_20261001_CLOSEOUT_S02_R` 已在 TestDB2 自动文件中指向 TestDB 创建，未保存文件时切换返回后可保存字段标签“刷新后字段”。首次预览为单表 CREATE，但确认发布被“设计文件有未保存修改”拒绝，成功 0、失败 1，未执行 DDL。该真实失败与旧 REFRESH 缺记录分开保留；最小 host 修复及修复后真实复测尚未完成，不能将结构保存成功写成 S02 全部通过。

最新补充：表发布的未保存保护及成员回填已窄修；未保存保护为 ER/Shell 合计 3 文件 8/8（各 4 项），ER 成员保留为 3 文件 7/7，证据见本轮工具记录，未生成磁盘日志。正常 UI 比较、确认后显式恢复工作区基线及正文缓存标记已修复，Shell recovery/outbox 51/51、core IndexedDB 55/55、core/Shell 类型与格式检查通过。23:45:29 真实“保留本地并同步”成功，主文件两组/S02_R 保留、同步计数全部 0；随后正常保存、冷刷新、三组切换、跨文件返回重开及图标提示全部通过，S09 完成。S02 实际发布、S04/S07/S08 仍待验收，S10 暂缓。新定向范围与历史总数分开记录，不将自动回归写成页面通过，先前失败保留。

跨日补充（2026-10-02）：TestDB2 自动文件尚未首次保存时，唯一的 TestDB:H2 S02_R 正常页面首发成功（1 成功、0 失败、0 待核实），显示已发布/已完成并核对；随后才 Ctrl+S 文件。正常刷新、切主文件再重开自动文件通过，3 成员及布局不变；S02 draft ID `2ny2drvWR9iWZVzyyW0Amw` 保留，正式 ID `q9FYs6-vSwhtyl6Sx-ll1w`，draft/metadata/physical 来源齐全。证据 `.metadata/closeout-s02-r-after-refresh.json`、`assets/20261001-database-design/closeout-s02-r-publish-success.jpg`、`closeout-s02-r-refresh-reopen.jpg`。S02 页面闭环已通过，原 H2 离线物理回读仍待完成；此前两次阻断及旧 REFRESH 失败继续保留。

S08 真实迁库保存及冷刷新保留 `JRDG1MSeQIm_MfnA0bmczQ`，来源为 TestDB2:H2，原节点及 288,352 布局、字段标签/flags 均保留，状态 N（`.metadata/closeout-s08-r-after-migration.json`）。目标首次发布被“本地尚未稳定同步”拒绝、失败 1，Files 自动文件有同步冲突（`assets/20261001-database-design/closeout-s08-r-sync-blocked.jpg`）；实际原因及恢复后首发尚待核对，S08 未完成。

00:06:41 正常 UI 核实自动文件原因为“文件版本已经变化”；比较本地完整 3 成员/迁库与远端空正文，再保留本地确认成功，同步计数全部 0、备份 3。随后只选 S08_R，TestDB2 首次 CREATE 页面成功 1、失败 0，正式 ID `d_rA7quzlj8qK8wfbRZOgQ`，首发后所属库/表名均禁用。截图 `closeout-s08-r-sync-compare.jpg`、`closeout-s08-r-sync-recovered.jpg`、`closeout-s08-r-publish-success.jpg`、`closeout-s08-r-identity-locked.jpg` 位于同一 assets 目录。即时 JSON 状态仍 N/未回填 physical，冷刷新及原 H2 物理核对待完成；不提前结项，不将此次文件版本冲突写成工作区 revision ahead，旧拒绝保留。

2026-10-02 00:13:42/43 补齐原 H2 离线核对：核实并停止18396后端、确认8080及原3个 mv.db 锁释放后，S02/S08 各唯一共享草稿 S 与正式 ID q9/d_r 对应，物理只在各自目标库（TestDB:S02、TestDB2:S08），源库无 S08、另一库无 S02；均 BIGINT 非空主键、记录 0。日志 `.metadata/closeout-0017-{Platform,TestDB,TestDB2}-baseline.log` 及 `closeout-0017-testdb{,2}-count.log`（0017 是文件标签，内部实际时间00:13）。S02/S08 已完成，上述即时状态保留为历史。00:14 对两新专用表各外部 ADD `CLOSEOUT_EXTERNAL INTEGER DEFAULT 0` 并回读两列，S07 进行中；此阶段未改字段类型。服务7284恢复尚待ready，不计新增自动测试。

- 自动绑定文件与 IDE 新建“表结构”使用相同 V2 文件格式。已确认的错误空文件修复保留资源及扩展字段，未知内容不当作空文件覆盖。
- 同库同表只有一份共享 F_TABLE_STRUCT。文件保存资源、成员、分组、布局和连线；groupIds 支持多分组，draftTableId 跟踪新建草稿改名或迁库。
- Diff 共用物理结构比较；发布前检查真实列结构与正式元数据。反向工程更新正式结构，保留已有草稿及业务配置；物理缺表保留元数据并标记 W/N，发布重建。
- 表属性与字段配置沿用现有存储。字段业务配置更新同步到已有草稿的同名列，保留未提交配置及待发布结构。新建配置首次发布带入正式元数据。
- 连线属性只保存文档，同库连线经独立发布写 F_META_RELATION；重复发布更新原关系。表结构发布不覆盖已独立发布的关系。
- 没有新增产品数据库表；保留用户对 task-histories.md 的修改。

## 自动检查

| 检查                                        | 已取得结果                  | 范围与证据                                                                                                                                                                                     |
| ------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Java17 定向测试                             | 56 通过，无失败、错误或跳过 | ApplicationResourcesManagerImplTest 9、MetadataLayersH2Test 29、TableMetadataPropertiesTest 5、MetaDataManagerImplColumnBehaviorTest 13；core/target/metadata-final-tests.log 与 Surefire 报告 |
| ER 全包回归                                 | 336 通过，40 个文件         | 最终源码完整回归；database-er/.metadata-final-er-tests.log                                                                                                                                     |
| Shell 数据库回归                            | 206 通过，5 个文件          | resources、host、table-properties、admin-command-bindings、table-data；locode-shell/.metadata-final-shell-tests.log                                                                            |
| editor-core 文件创建                        | 117 通过                    | create-editor.test.ts                                                                                                                                                                          |
| Files 文件菜单                              | 68 通过                     | FileExplorer.test.tsx                                                                                                                                                                          |
| 共享草稿保存回读                            | 2 通过                      | 允许服务端规范化代码大小写，仍拒绝身份错误、缺列及类型变化                                                                                                                                     |
| IndexedDB 文件元信息                        | 6 通过                      | 实际创建、重命名、普通保存、CAS 保存及重新读取；canonical 文件不再按数据库名派生文件名                                                                                                         |
| VFS 同步及协议                              | 38 通过                     | synced-vfs 与 synced-vfs-v2，真实文件名、树、远程 docName 保持一致                                                                                                                             |
| App 工作区生命周期                          | 3 通过                      | 实际 host 命令：同工作区保存/服务刷新、真实切换/旧 scope 不复活、StrictMode/卸载                                                                                                               |
| ER / Shell / Preview / editor-core 类型检查 | 通过                        | 最后受影响源码核对通过                                                                                                                                                                         |
| 插件边界检查及测试                          | 通过 / 5 通过               | 未绕过现有插件命令访问接口                                                                                                                                                                     |

Java 测试实际命令（JAVA_HOME 使用 JDK17）：

```powershell
mvn -f locode-platform-core/pom.xml test '-DskipTests=false' '-Dtest=ApplicationResourcesManagerImplTest,MetadataLayersH2Test,TableMetadataPropertiesTest,MetaDataManagerImplColumnBehaviorTest' -B
```

ER 全包使用 `node node_modules/vitest/vitest.mjs run --maxWorkers=3`。首次与 Maven 等检查同时运行时两例触发 5 秒超时，控制并发后全包通过；未放宽断言或超时。

core install 与 API package 均成功，命令使用 skipTests，仅记为构建成功。最后后端修复已重新构建并通过现有 local-h2 配置启动；真实页面复用正常 admin 会话。

## TestDB 页面结果

直接访问 `http://localhost:5173/?id=TestDB`，进入“测试数据库表结构设计【内置文件数据库】”设计页，未停在登录页面。

| 编号               | 前置、操作与实际结果                                                                                                                                                                      | 结论                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| F01                | 自动文件从“不存在或格式不支持”恢复有效画布，并显示 TestDB 操作入口                                                                                                                        | 页面通过                                                                                   |
| F02                | IDE 新建菜单提供“表结构”；创建 TD*20261001*独立表结构.db.json，可打开有效空画布；保存、切换重开及冷刷新后仍有效，完整文件名稳定、后台已同步                                               | 页面通过                                                                                   |
| F03                | 自动文件格式及重复绑定不复制文档                                                                                                                                                          | 后端测试通过；未新建额外真实项目验收                                                       |
| F04                | 新建文件使用普通 VFS 流程，删除不操作数据库或共享草稿                                                                                                                                     | 实现及定向回归覆盖；未在页面删除用户文件                                                   |
| G06                | 添加已有表目录中选择本轮已有草稿；复用原草稿，不复制或执行 DDL                                                                                                                            | 页面通过                                                                                   |
| P01 / P04 / P06    | 新建主表代码及数据库可编辑；输入 td_20261001_parent_a 自动变成 TD_20261001_PARENT_A，草稿 ID 不变；发布后及缺表待重建时两项只读                                                           | 页面改名/锁定通过；迁库、冲突及绕过接口由自动测试覆盖                                      |
| T01 / T02 / P06    | 新建 TD_20261001_CHILD，输入 parent_id 自动变 PARENT_ID；ID BIGINT 主键及 PARENT_ID VARCHAR(100) 保存后仍可见；预览 CREATE 与实际建表一致，成功 1、已完成并核对                           | 页面首发及首发前增列通过；当时 H2 仅验证既有列长度/非空/默认值变化，增改删列闭环见收尾记录 |
| T03 / G01          | SQL 创建 TD_20261001_EXTERNAL（ID、NAME、VERSION）；页面按数据库从实时目录选择后反向工程并加入设计，成功 1、已完成并核对                                                                  | 页面通过                                                                                   |
| T04                | SQL 删除已发布主表；Diff 显示物理表缺失；反向工程显示待重建，保留 ID/VERSION 及描述；预览 CREATE 后重建成功，状态恢复一致                                                                 | 页面完整流程通过；全部业务配置保留由 H2 补充                                               |
| T05 / T06          | SQL 对 EXTERNAL 增 NEW_FLAG、删 NAME；Diff 显示物理结构变化；反向工程更新正式元数据，原草稿 NAME 保留，并显示 NEW_FLAG 比较字段                                                           | 页面通过                                                                                   |
| T07                | 上述缺表与外部改列时打开发布面板，目标不可发布，未执行 DDL                                                                                                                                | 页面阻止通过；列级后端强制校验由 H2 覆盖                                                   |
| T08                | 对 EXTERNAL 撤销，预览无 DDL；确认成功，草稿恢复为 ID/NEW_FLAG/VERSION，NAME 移除，画布显示 0 项元数据未对齐                                                                              | 页面通过                                                                                   |
| T09 / T10          | 新建无正式表撤销不丢草稿；W 后物理表重新出现不盲目 CREATE                                                                                                                                 | 自动测试通过                                                                               |
| P01 / P02          | CHILD 发布后描述设为“数据库设计重构测试：发布后保留属性”，操作日志开启；保存成功，正式记录与草稿均保留                                                                                    | 页面属性保存通过；发布前全部配置及反向工程/重建保留由 H2 覆盖                              |
| 保存 / 重开 / 刷新 | 添加三张表并保存到后台；切换文件及冷刷新后仍保留全部成员、最新 CHILD.PARENT_ID 与布局，原 TestDB 名称正确，0 项元数据未对齐，无工作区失效错误                                             | 页面通过                                                                                   |
| R01 / R03          | 页面创建主表到子表同库实线，编辑名称 TD_20261001_PARENT_CHILD、明细 ID→PARENT_ID；先保存文档，再独立发布，显示“已发布”；保存、冷刷新后关联仍在，再次发布成功并保持相同 metadataRelationId | 页面编辑、首次/重复发布及刷新通过；数据库记录数稳定由真实 H2 回归补充                      |

实际 SQL 外部变化仅作用于本轮可丢弃测试表：

```sql
DROP TABLE TD_20261001_PARENT_A;
ALTER TABLE TD_20261001_EXTERNAL ADD COLUMN NEW_FLAG INTEGER DEFAULT 0;
ALTER TABLE TD_20261001_EXTERNAL DROP COLUMN NAME;
```

## 页面发现问题及修复范围

- Boolean 写入 LAZY_FETCH CHAR(1) 失败：改为真实存储格式 T/F/null，真实 DAO/H2 回归及 CHILD 首发已通过。失败时页面明确标记待核实并禁止自动重放，未将部分 DDL 成功冒充完整发布。
- 改名或保存字段后网格变空：编辑状态采用实际草稿成员，刷新只装饰比较信息，不替换字段；保存后无需关面板重开，页面已验证。
- 业务配置与独立关系丢失：明确已有草稿同步的业务配置白名单；结构状态及发布不吞入文档关系。配置更新→结构发布→删表反向工程→重建，以及关系重复发布→反向工程→表结构发布的真实 H2 回归已通过。
- 文件保存误报成功、缺少版本、旧回读覆盖其他文件：改用实际文件内容及版本，保留 CAS 校验；按文件保护迟到响应；首次打开读取最新共享草稿，同工作区保存保持命令绑定有效，真正切换及卸载仍拒绝旧操作。最终保存、重开及冷刷新已通过。
- 设计文件名按数据库名错误派生：canonical 文件沿用普通文件名及明确重命名，缺省图身份采用已解析的稳定身份，单资源保存保留资源身份；普通/CAS 保存、VFS 同步及页面冷刷新均已通过。

## 扩展覆盖及限制

| 范围                 | 实际覆盖                                                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 默认值、类型与比较   | 中文 Unicode 字面量、引号、数字、空默认值与表达式；业务配置不算物理漂移；各入口共用相同规则                                        |
| 多库、共享草稿及分组 | 多库同名、资源拆分、同表多组、跨文件成员/布局隔离及稳定草稿身份：文档、host 和组件覆盖；未宣称全部经过真实页面                     |
| 批量属性及草稿字段   | 定向后端/前端测试覆盖白名单、不修改未提交项、幂等及无 DDL 边界                                                                     |
| 连线编辑及发布       | 同库编辑、文档保存、首次发布及刷新已有真实页面结果；跨库样式及正式端点限制由组件/host 覆盖；关系去重与后续表发布保留由真实 H2 覆盖 |
| 失败、迟到结果与保护 | 输入保留、版本核对、换文件隔离、部分成功与待核实结果、数据暂存回归覆盖                                                             |
| 方言                 | 真实页面为当前 H2 文件数据库，集成测试为独立 H2；其他数据库方言未实测                                                              |

## 测试残留

- TestDB 留下三张测试表：TD_20261001_PARENT_A（ID、VERSION）、TD_20261001_EXTERNAL（ID、NEW_FLAG、VERSION）、TD_20261001_CHILD（ID、PARENT_ID）。
- 独立文件 TD*20261001*独立表结构.db.json 保留，便于复查新建入口。
- 留下测试关联 TD_20261001_PARENT_CHILD（ID→PARENT_ID）；只写现有正式关联表，不创建物理外键或新产品表。
- 未清空原有数据库、文档或用户修改。本轮物理删表/删列仅用于上述测试表。

## 最终结果补充

最终 ER 336、Shell 206、后端 56 项通过。插件边界检查与 5 项测试通过；本轮代码/文档格式检查通过，git diff --check 排除用户原有 task-histories.md 空白问题后通过。

页面 JSON 核对：root resourceId 为 TestDB:H2，三张表引用完整；关联只有一个文档成员，首次及重复发布均引用正式关联 7MVe96mGRXCpvybrg_62Rw，明细为 ID→PARENT_ID。最后画布无重叠，显示 0 项元数据未对齐。

当前任务保存两张页面证据：

- [冷刷新后三表与关联](assets/20261001-database-design/testdb-final.png)
- [关联重复发布成功](assets/20261001-database-design/testdb-relation-published.png)
