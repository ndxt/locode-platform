# 数据资源验证与范围

## RES-01 定点字段显示和写回（2026-11-12）

**测试与演示租户（`Toftxj8v`）的 TestOnt01 内置 H2** 使用两张现有表，各插入一条独立测试记录。修复前，通过原生表数据接口分别提交十进制文本，更改末位后用主键重新查询。在同一次请求中比对 HTTP 响应正文和客户端解析结果，定位了第一个失真位置。

| 现有字段及业务意义 | 修复前的原始响应和 JavaScript 解析 | 新后台的真实设计器验收 |
| --- | --- | --- |
| `INBOUND_LINE.QUANTITY`，`NUMERIC(18,2)`，入库数量 | 响应先后为数字 `9999999999999999.98` 和 `9999999999999999.99`，JavaScript 均读为 `10000000000000000`。原始查询结果保留了两个分位。 | 在 `tableDesign → INBOUND_LINE → 表数据` 打开记录，输入框初显 `.99`。改为 `.98` 保存，重开输入框，再改回 `.99` 保存、重开。两次完整数值均与独立原生查询的十进制文本一致。 |
| `PURCHASE_BATCH.UNIT_PRICE`，`DECIMAL(12,2)`，采购单价（元） | 在该列合法范围内，客户端能区分 `9999999999.98` 与 `9999999999.99`。 | 同一设计器入口打开采购批次，单价从 `9999999999.99` 改为 `9999999999.98`，保存、重开逐位一致。再保存 `19.90`，重开输入框及独立查询均为 `19.90`。 |

修复位于 `/res/data/{tableId}` 的列表、单条读取和新增回显。后端将记录中的 JDBC `BigDecimal` 表示为十进制文本，ER 输入框按文本编辑并提交。此处的改动限于表数据接口。控制器和 H2 SQL 写入定向测试共 4 项通过；ER 面板和数据模型 40 项通过。[表数据接口](../../../locode-platform-core/src/main/java/net/locode/platform/resource/controller/MetaObjectController.java) · [ER 面板回归](../../../locode-www/packages/editor-plugins/database-er/src/components/TableDataPanel.test.tsx)

现场复验后，按主键删除了新增的 `INBOUND_LINE.lineId=RES01_261112_ER` 和 `PURCHASE_BATCH.batchId=RES01_261112_PRICE`，两个主键分别重查均为 0 行。全程沿用现有列。TestOnt01 的 23 张登记表中，金额语义的采购单价只支持 12 位精度。业务录入页对宽精度金额的显示、Gateway 提交和数据库回读，仍需具有该金额列及录入页的测试样本。[资源遗留工作](../backlog.md)

### 2026-11-13 核对 JDBC 类型与 JSON 精度

Java 17 与项目使用的 H2 2.3.232 在内存中执行 `SELECT CAST`，用 `ResultSet.getObject()` 取得 `DECIMAL(18,2)` 的 `9999999999999999.98`、`NUMERIC(18,2)` 的 `9999999999999999.99` 和 `DECIMAL(12,2)` 的 `19.90`。三项实际 Java 类型均为 `java.math.BigDecimal`，`scale()` 均为 2。用 Fastjson2 2.0.59 输出裸 JSON 数字再经 JavaScript `JSON.parse`，前两值均变成 `10000000000000000`，第三个显示为 `19.9`。以十进制文本传输时，三个值逐字保留。

ER 表数据接口已经用 `BigDecimal.toPlainString()` 处理列表、详情和新增回显。现有控制器测试 2/2 通过，ER 定点输入、保存和重开的定向用例 1/1 通过。普通已发布页面经业务 Gateway 读取响应，使用该接口声明的数据格式。本轮验证覆盖 H2 类型映射和 ER 传输；对确需精确宽金额的 Gateway，以其字段合同核对查询及提交是否保留十进制文本。业务页面验收随实际交付安排。[控制器与回显测试](../../../locode-platform-core/src/test/java/net/locode/platform/resource/controller/MetaObjectControllerTest.java) · [ER 输入用例](../../../locode-www/packages/editor-plugins/database-er/src/components/TableDataPanel.test.tsx) · [业务客户端 JSON 解析](../../../locode-www/apps/locode-shell/src/locode/client.ts)

### 已发布业务录入页的样本核查

2026-11-12，刷新应用目录后，按服务端返回的租户 `Toftxj8v` 逐个读取 8 个可见应用的绑定资源。6 个应用绑定数据库，完整目录共 35 张表。对其中有正式元数据的 34 张表逐表读取列定义，合计 325 列，按业务含义、定点精度和小数位筛选。

| 测试应用 | 有正式元数据的表数 | 与验收有关的发现 |
| --- | ---: | --- |
| TestOnt01 | 23 | 唯一的金额列是采购单价 `DECIMAL(12,2)`。可区分相邻分位的宽精度测试列为入库数量。 |
| TestImport01、TestOnt02、TestOnt03、Ptzdbrlx | 11 | 这里的定点字段表示请假时长或申请数量。TestImport01 另有一张仅存草稿的库存表。 |
| TestNewProj1、Pntkpkaw、DVConfig_20261002 | 0 | 第一个应用的绑定资源目录为空，后两个应用无绑定数据库。 |

**ER 表数据验收完成。已发布业务页验收待样本。** 现有正式金额字段均无法落入两个相邻分位被 JavaScript 读取为同一数值的区间。出现具备该精度的实际金额列、有权编辑的已发布页面及对应保存接口时，再记录接口原始响应、表单初显、两次提交值和按主键重新打开后的正式值。本次核查只读取目录和列定义。

## 内置 H2 补齐与目录刷新（2026-11-06）

资源已创建但绑定/设计文档失败时，原创建入口支持手动重试补齐；IDE 创建和解绑成功后拉取远端目录，本页刷新支持目录失败重试。Java 31 项、前端 9 项通过，覆盖身份/权限/代际保护、真实 H2 平台事务回滚、重复调用不增绑定或文档、目录失败不重放建库及跨项目迟到结果。类型、插件边界、格式检查通过；本轮未重启后台或写入真实业务项目。读取成本与范围见[修复记录](../process/local-h2-design-recovery-20261106.md)。

## 文件保存与结构读取隔离（2026-11-03）

普通表结构文件保存不合并全文件缓存来源；只读加载、Diff 及分组/布局操作不改写持久化快照。显式结构写入只采纳目标表来源，复用来源与列序列化；只有明确读取完整且已不存在的来源层才删除旧快照。实际本地保存正文和后台归一化确认随同正文传给 renderer，外部修改仍经过原刷新和冲突保护；后续来源修改按层保留，迟到保存不回退新正文或版本。分组撤销/重做保留来源未变表的运行时结构。

ER 整包 55 文件 664 项、Shell 宿主及 VFS 保存确认 141 项、资源转换 95 项、editor-core 文件命令 144 项和 AppShell 162 项通过；定向重跑与整包重叠不重复计数。覆盖真实分组侧栏到画布回显、原始回执早于保存完成、重复保存、同一工作正文连续收到不同归一化来源、新编辑及跨文件迟到结果、未核验状态跨保存保留、显式重试成功后再保存、真正外部正文仍刷新、改名迁库与来源扩展保留。ER、Shell、Preview、Core、Editor UI、插件 API 类型检查通过，改动 TypeScript 文件的现有 ESLint 检查与格式检查通过；现有 ESLint 配置不覆盖 TSX，TSX 由上述类型和组件测试验证。日志位于 `.metadata/runtime/save-structure-*`。

## 空表结构文件与默认分组（2026-11-03）

关联数据库自动建空文件和 Files 单独新建文件均初始化真实默认组 `default`，首次按 ID 选中；虚拟“全部表”仍是文件总览。单独创建不经过资源连接弹窗，不创建数据库资源；前端及本地模板共用 Schema 初始化，所选父目录继续透传。已有文件不补造组或覆盖有效选择。

Java 关联与 workspace 写入保护定向测试 13 项、Schema 初始化 2 项、editor-core 文件命令 138 项、Shell 宿主 135 项、workspace 宿主 86 项及 ER 整包 54 文件 646 项通过，交叠定向复跑不累计。Shell、Core、ER、Preview 类型检查通过。新增隔离 HTTP 浏览器验收 1 项通过：真实文件树到创建函数、HTTP 内存 VFS、默认组选中及总览切换，断言空表成员、零资源创建、零结构请求及零页面错误；未调用真实业务写入。

本机已按公司默认配置加载新后台；core/reactor install 与后台 package 成功（跳过测试，仅构建证据），嵌入 core 与本次产物哈希一致，依赖 frozen 安装成功。8080 `/apis/sys/auth/loginConfig` 及 5173 `/apis/locode/sys/auth/loginConfig` 均 HTTP 200/code 0，3100 Agent 和 8890 健康检查正常。日志及健康记录位于 `.metadata/runtime/default-group-*`。

## 文档读取范围与反向工程（2026-11-02）

分组本地更新补充：真实分组侧栏通过 `tab.syncState` 回传画布，首开已更新列和草稿指纹而宿主正文仍是旧快照时，新建、改名、删除分组及撤销/重做均不追加结构读取，比较结果、最新来源与位置保留，历史当前正文与宿主一致。跨 HMR 模块共用回显记录，失败回退不清除更新的记录，关闭文件清理记录。ER 整包 54 文件 643 项、类型检查及改动文件格式检查通过；定向回归与整包重叠不累计。日志位于 `.metadata/runtime/group-echo-*`。

同日补充候选范围修正：“仅数据库存在”（没有草稿和元数据）仅在按数据库反向工程候选中列出，当前分组/选中表候选及单表同步入口排除该状态；不把它改成有草稿的“元数据缺失”。真实三层来源回归验证两类元数据修复目标默认勾选，状态名称复用图例 helper。新增范围边界后的隔离 HTTP 浏览器验收 15 项全部通过；相关状态/节点回归 130 项、启动与操作面板回归 62 项及 Shell/Preview 类型检查通过。上述局部复跑与此前完整回归重叠，不累计测试数量。本轮浏览器控制连接不可用，未另行操作真实业务数据；浏览器回归报告为 `.metadata/er-batch-scope-final-report.json`。

ER 包完整回归 54 文件 636 项、`er-batch.spec.ts` 隔离 HTTP 浏览器验收 14 项全部通过；覆盖面板打开零结构读取、两种默认选择状态、按数据库仅列名且默认空选、视图/单表/同名多库范围、原范围重试、执行后复用回执、拖动正文回显不回读。Shell 的宿主、API 归一化及命令接线定向测试通过，Shell、Preview、ER 类型检查通过，改动文件格式检查通过。

Java 使用 JDK17 验证指定表 JDBC 读取、大小写/模式字符、缺失/视图、草稿业务配置保留、事务提交/回滚与相关资源缓存失效；四个定向测试类当前共 71 项通过，重叠复跑不累加。core/reactor install 与后台 package 成功，均跳过测试，仅作构建证据；后台嵌入 core 与新产物哈希一致。

本机公司默认后台已加载，8080、3100、5173、8890 与登录配置/Agent 代理正常。浏览器刷新恢复原登录；真实页面网络记录确认打开反向工程面板没有结构请求，选择“按数据库反向工程”后仅请求所选库表名清单一次，没有逐表详情。将当前视图搜索为单表后点击 Diff，只发出该表的 6 个三层读取请求，无其它表及全库列表请求，完成后已清除搜索恢复视图。真实页面检查未执行反向工程、发布或业务写入，实际同步效果由隔离自动测试覆盖。本机验收日志与截图在 `.metadata/runtime/table-scope-*`，浏览器回归报告为 `.metadata/er-batch-final-report.json`。

## DictManager 维护组件（2026-11-02）

`DictionaryManagerOperationTest` 3 项覆盖默认 item、六种操作分派及双语参数错误；`DictionaryManagerOperationH2Test` 3 项使用隔离内存 H2、真实 DAO 和事务，覆盖六种增改删、生成目录编码、未提供字段保持、显式 null、兄弟条目保护、重复或缺失目标、租户范围、目录删除保护及失败回滚。均已通过。

新维护入口不复用全量条目合并，不自动分配应用资源。前后端契约及构建的完整结果见 [增强方案实施记录](../../system/process/system-component-enhancement-plan.md#实施记录2026-11-02)。这次验证没有操作现有业务数据库，不等同于真实数据库方言或生产发布验收。

## 发布失败与批次继续

发布回归须覆盖真实 HTTP 业务错误的解包路径及当前后台 `failed/unknown/unverified` 回执，包括事务回滚时只有 `status + attemptId` 的情况；不得把未知结果当成未执行。批次验证失败或待核实只影响当前表，后续已选表继续，成功表不重放，待核实表核对前不能再次执行。布局使用实际宿主依赖在普通及窄视口验证正文滚动、错误详情与底部按钮可见，不能以组件测试或类型检查代替实际布局。见[2026-10-30 实施记录](../process/table-publication-feedback-2026-10-30.md)。

数值与主键回归覆盖：源精度不改写、H2 DDL/回读/canonical 收敛、其它方言负 scale 仍有意义；实际 JDBC 主键顺序与列展示/DAO 返回顺序不同；重复预览无多余 DDL，显式改主键顺序仍拒绝，预览后物理主键改序使指纹失效。SQL 预览错误使用真实 i18n 资源验证表名与具体原因，不能只断言通用失败消息。

## 控制台问题标签（2026-10-24）

本轮 ER 全量53文件564项、Schema15项、Shell205项、Console28项，共812项单元/组件回归及10项隔离HTTP浏览器回归通过；ER/editor-ui/preview类型检查通过。规则与报告复用、原始坏列、视图/主键/删除行、缓冲跨表保留、同名多库、本地定位取消/过期及原发布/恢复行为均有覆盖。

TestDB本机MySQL真实页面已重新验收三类异常状态、无字段/缺主键/缺名/缺类型诊断、按表拼接/计项、隐藏表选中及恢复。异常用浏览器响应模拟，草稿临时编辑已撤回，保留用户新建TABLE2。两次手动成员恢复均26次原结构请求；问题本地操作及定位后10.5秒静默期结构请求为0，未扩大读取范围或增加自动循环扫描。详见[方案与验收证据](../process/table-design-problems-review-20261024.md#9-问题标签实施与验收结果)，不将这次局部验证扩大为真实DDL或大库性能压测。

2026-10-01/02三方结构与H2现场、2026-10-03 MySQL现场为历史验收，不是本轮重跑。原失败、后续修复和所列范围分开，证据可由Git b9177d40d原metadata/process路径恢复。

## H2类型矩阵

自动矩阵为真实独立内存 H2 2.3.232，非模拟 API；每个非 identity 参数项实际 CREATE、JDBC 反向工程、反向结果重新 CREATE、数据写读、精确默认值、NULL/NOT NULL、主键重复拒绝及适用索引。页面与原文件 H2 的独立证据见后节。

| FieldType | H2 原生物理定义                         | 反向类型  | 核查重点及状态                                                                     |
| --------- | --------------------------------------- | --------- | ---------------------------------------------------------------------------------- |
| identity  | BIGINT GENERATED BY DEFAULT AS IDENTITY | identity  | 通过；实际生成、主键独立、H2 必非空                                                |
| string    | VARCHAR(n)                              | string    | 通过；长度、中文、默认值、空值及索引                                               |
| integer   | INTEGER                                 | integer   | 通过；值、默认值、主键及索引                                                       |
| decimal   | DECIMAL(p,s)                            | decimal   | 通过；精度、小数、默认值及索引                                                     |
| float     | DOUBLE PRECISION / 53 位                | double    | 通过；H2 原生 FLOAT 语义，数值保持                                                 |
| money     | DECIMAL(24,4)                           | decimal   | 物理/JDBC/Java读写通过；小数及容量，业务别名退化忽略；页面大额显示精度问题见剩余项 |
| double    | DOUBLE PRECISION / 53 位                | double    | 通过；实际数值、默认值及索引                                                       |
| long      | BIGINT / 64 位                          | long      | 通过；含接近 Long.MAX_VALUE 的值                                                   |
| boolean   | VARCHAR(1)                              | string    | 通过；T/F，业务别名退化忽略                                                        |
| date      | DATE                                    | date      | 通过；日期字面量、默认值及数据                                                     |
| datetime  | TIMESTAMP(6)                            | timestamp | 通过；微秒及默认值，物理同义归一                                                   |
| timestamp | TIMESTAMP(6)                            | timestamp | 通过；日期时间及默认值                                                             |
| fileId    | VARCHAR(64)                             | string    | 通过；按要求忽略别名退化                                                           |
| enum      | VARCHAR(64)                             | string    | 通过；字符串及默认值，别名退化忽略                                                 |
| text      | CHARACTER LARGE OBJECT / CLOB           | text      | 修复后通过；100,000 字符中文完整读回                                               |
| bytes     | BINARY LARGE OBJECT / BLOB              | bytes     | 修复后通过；65,537 字节完整读回                                                    |
| file      | BINARY LARGE OBJECT / BLOB              | bytes     | 修复后通过；二进制完整，别名退化忽略                                               |
| object    | CHARACTER LARGE OBJECT / CLOB           | text      | 修复后通过；JSON 文本完整，别名退化忽略                                            |

H2 不支持 LOB 普通索引，四个 LOB 参数不建立索引，不宣称 LOB 索引通过。额外现有原生 VARBINARY(256) 长度核查：256 字节写入通过、257 字节被真实数据库拒绝；仅用于 bytes 链路容量正确性。

## MySQL与恢复

MySQL8.0.46本轮支持范围曾完成专用新项目绑定、db/页面删除还原、CREATE、外部增删列/类型变化后反向、原生ALTER恢复、空表缺失W/N→CREATE清W及三表Diff收敛。OA与未选表/资源有独立保护回读；不称其它项目所有行零变，正常审计/revision另列。

H2大对象CLOB/BLOB、bounded binary长度、非主键identity、默认值/索引/视图预览指纹和共享草稿CAS均有相应回归。SQL预览、API成功或H2通过不能代替MySQL或其它方言实测。

MySQL其它sql_mode、NO_BACKSLASH_ESCAPES、未测方言和合同外类型不在既有验收范围；高精度金额页面显示/写回限制见 [backlog](../backlog.md)。Float/Integer等行为取实际类型合同，不把JDBC精确值升级为浏览器精确展示。

复验按TableStruct/PhysicalStructure/Metadata行为相关H2测试与database-er/Shell定向测试；真实DDL必须使用显式隔离资源与新目标。本轮没有访问或修改现有业务数据库。

## 三方主状态首轮（2026-10-24）

首轮修正把已有Draft↔Meta及DB↔Meta结果统一为六类主状态，保持后端同步/恢复及现有读取范围、频率与并发。现行口径见[三方比对](schema-comparison.md)，确认范围及实施结果见[首轮方案](../process/table-structure-state-plan.md)。

| 验证                                                      | 本轮实际结果                                |
| --------------------------------------------------------- | ------------------------------------------- |
| ER完整Vitest                                              | 50文件，504项通过                           |
| Shell database-resources/database-resource-host定向Vitest | 2文件，196项通过                            |
| preview er-batch Playwright                               | 6项通过，隔离HTTP夹具、真实ER组件           |
| MetadataLayersH2Test                                      | 42项通过，独立内存H2，显式-DskipTests=false |
| TypeScript                                                | ER、locode-shell、preview通过               |
| 定向ESLint/Prettier/diff空白                              | 通过；现有ESLint忽略TSX，不扩大宣称lint覆盖 |

用例覆盖三方关系/存在组合、DB漂移不能显示已一致、W/N重建及撤销完成、草稿字段拟删除、跨界面状态一致、失效引用只读与既有操作入口、同名多资源质量隔离、读取失败后局部恢复及分页截断不追加读取。请求/参数/并发/缓存测试证明没有增加扫描频率或读取范围；不将此等同于真实大库首开耗时压测。

全局插件边界检查仍报告ontology/src/plugin.tsx:514、ontology/src/validation-report.ts:438既有pluginContext.filesystem违规；两文件均与HEAD一致，未在本轮修改。首轮后端Java实现无改动，追加审查仅清理无调用代码及旧说明，同步与恢复行为保持；真实MySQL/其它方言与远程网络性能未重跑。

## 配色与真实页面追加验收（2026-10-24）

使用用户明确授权可任意修改的TestOnt01独立H2测试库，新建六张专属表与独立ER文档。三层真实结构独立回读、六类状态的画布/详情/发布面板一致性及发布限制均通过；浅深主题中库元数据不一致为红色，数据库缺表为紫色，缺表节点内草稿拟删除字段仍为红色。

定向TableNode/TableOperationPanel/TableManager共3文件82项通过。三组交替实测：首开核心三源请求76→76次，中位耗时3.93→2.48秒；完整Diff请求293→293次，中位耗时6.15→4.99秒。本机该项目未见明显性能退化，不将开发环境中的耗时下降归因于算法优化，也不扩大到大库/远程/其它方言。

测试数据保留供复查；后台仅为构造外部DDL短暂原样重启，后端同步、恢复和读取逻辑未改。身份、逐组数据、请求口径及证据路径见[真实页面验收记录](../process/table-structure-state-live-acceptance-20261024.md)。

## 全链路审查与清理后的最终回归（2026-10-24）

审查覆盖表结构设计、发布、反向工程、撤销及缺表恢复的前后端、测试和文档。删除确认无调用的辅助方法、类型、样式、翻译键及旧注释代码，替换按名称强制重置演示数据的过时断言，删除 ER 包中四份早期计划/演示文档及旧 TypeScript 错误输出。有效的数据迁移、同步、恢复及方言回归保留。

补充回归覆盖来源不完整时不推断字段新增/拟删除、真实同名文档不被误识别为演示数据，以及资源命令桥缺失/`Command not found` 时首开和 Diff 保留原图、显示未核验并禁止模拟发布/同步。七种真实绑定身份均不能凭 mock 快照 ID 伪造三源一致。

| 验证                        | 最终结果                                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| ER 完整 Vitest              | 50 文件，525 项通过                                                                                   |
| Shell 读取/宿主/i18n Vitest | 3 文件，199 项通过                                                                                    |
| 表结构后端相关测试          | 11 类，123 项通过，失败/错误/跳过均为 0；JDK 17，显式 `-DskipTests=false`                             |
| preview er-batch Playwright | 6 项通过，隔离 HTTP 夹具、真实 ER 组件                                                                |
| TypeScript                  | ER、locode-shell、preview 通过                                                                        |
| 静态与格式                  | 受影响 TS 文件 ESLint、TS/TSX/JSON/CSS/MD Prettier、暂存 diff 空白检查通过；ESLint 现有配置不覆盖 TSX |
| Skill 合同                  | 11 个 Skill 检查通过，bundle 4.1.0                                                                    |

后端测试包括 `MetadataLayersH2Test`、`MetaDataManagerH2MetadataTest`、`MetaDataManagerImplColumnBehaviorTest`、`TableMetadataPropertiesTest`、`TableIndexPublishTest`、`MetadataPublishReceiptTest`、`MetaDataVerificationControllerTest`、`TableDesignDocumentWriteGuardTest`、`TableDdlDefaultsTest`、`TableIndexPlannerTest`、`JdbcTableVerificationTest`。最终 OpenAPI 说明更新后又完成 core 及其 reactor 依赖编译；编译结果不计为测试通过证据。

本轮清理保持后端同步及恢复行为，不增加请求、扫描频率或读取范围。真实项目性能证据沿用上述 TestOnt01 同数据测量，不扩大到未测数据库、网络或规模。

## 读取失败提示与手动重试补齐（2026-10-24）

本次仅补齐 ER 读取反馈，复用现有提示条和“重试”按钮。部分快照伴随的具体错误不再被成功分支吞掉；已有质量标记按资源、DB/Meta/Draft 来源及表名显示读取失败或信息不完整。长错误可滚动查看，按钮保持可见。

首开重试只重复成员读取；Diff 重试重复原扫描和缓存资源范围。首次读取参数保持原样，重试保存当时的有效资源范围，当前设计随后新增资源也不会被带入。无自动重试、补页或新定时器；整体失败保留原比较和画布，完整重读成功后清提示。切文件期间的旧读取不更新新画布或启动旧文件扫描。

| 验证                        | 本次结果                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| ER 全量 Vitest              | 50 文件，535 项通过                                                                              |
| Shell 读取/宿主/i18n Vitest | 3 文件，200 项通过                                                                               |
| preview er-batch Playwright | 8 项通过，包含新增局部失败与同范围重试、长错误按钮可见性                                         |
| TypeScript                  | ER、locode-shell、preview 通过                                                                   |
| 静态检查                    | 受影响 TS 文件 ESLint、TS/TSX/JSON/CSS/MD Prettier、diff 空白检查通过；ESLint 现有配置不覆盖 TSX |

请求回归验证物理详情失败或缺字段数组后，原七次扫描请求不自动重发；手动重读仍使用相同参数。草稿分页截断与元数据 500 列上限不补页。20 张成员表局部失败前后均只读原成员和资源，额外资源不读、不发全库扫描或写入。浏览器回归验证提示、手动恢复、等待期间无自动重试，以及画布节点与位置保留。

本次没有修改后端或 Shell 生产读取实现，没有操作真实数据库，也没有重新进行真实项目性能测量；频率和范围约束由上述请求及交互回归验证。

## 读取异常真实页面复验（2026-10-24）

TestOnt01真实页面以单表物理详情HTTP 503及真实HTTP 200移除columns模拟两类故障，分别覆盖首开和Diff。发现并修复Diff反馈/重试归属被成员刷新覆盖，以及当前编辑器视口回显引发重复成员读取的问题；未改变后端、Shell生产读取、实际外部刷新、资源与分页范围。

最终四场景均通过：各静默10.5秒新增结构请求为0；首开76次、手动成员重试38次；Diff179次、手动原资源重试103次。正常首开仍76次，正常Diff本轮修复前217次、最终两轮均179次，完整资源扫描始终103次且逐请求路径与参数一致。提示、未核验、手动恢复、六类状态与节点/字段/布局保留均核对通过，无结构写入。

ER全量Vitest 50文件541项及ER类型检查通过，包含并发反馈归属、原范围重试、生命周期、显式定位保留新草稿、自身视口回显去重回归。临时浏览器拦截、日志点和网络采集已清理。方法、计数拆分、证据与环境限制见[真实页面验收记录第6节](../process/table-structure-state-live-acceptance-20261024.md#6-读取异常与手动重试真实页面复验2026-10-24)。

## 重复状态展示清理（2026-10-24）

按用户要求删除节点表头右侧状态文字及控制台“设计 → 表结构”整行状态摘要，并移除无用组件、样式和翻译键。状态判定、颜色、图标、悬浮/可访问说明、字段差异及操作门禁保留。

ER全量Vitest 50文件542项、ER类型检查及preview `er-batch.spec.ts` 8项浏览器回归通过；浏览器回归使用隔离HTTP夹具，不操作实际项目数据库。TestDB真实页面确认三表颜色和状态语义保持、两处重复展示消失、字段表格和操作区可用。问题列表新功能尚未实施；审核方案与本机服务准备记录见[问题标签审核方案](../process/table-design-problems-review-20261024.md)。
