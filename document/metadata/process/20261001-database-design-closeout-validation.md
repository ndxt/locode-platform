# 数据库表结构设计审计收尾验证

## 最新收束：2026-10-02 10:33 +08:00 S10类型范围

本轮仅接续字段类型/identity及外部ALTER组合，专用对象为 `TD_20261002_TYPES_ALL`（TestDB）和 `TD_20261002_TYPES_GUARD`（TestDB2）。18种FieldType（List除外）H2创建/反向/实际读写及适用约束通过；真实选择性反向→保留草稿保存→恢复发布通过，两目标forceDiff synced。未选GUARD全草稿/正式表/列和数据全CSVhash保护通过；旧CLOSEOUT九份平台记录、物理定义及数据CSV逐字节不变。没有删除旧失败、没有重做历史测试、没有模拟identity。

详细bug证据、定向回归、真实页面/原文件回读、最终部署状态及两仓库文件清单见 [字段类型验证报告](20261002-database-design-field-type-validation.md)。金额大数在通用JSON Number页面显示丢精度仍未修，页面大额编辑写回未验证，物理/JDBC/Java数据完整；非H2完整实库矩阵未验证，SQLite仅最小identity。F03/F04及旧共享记录缺失原因沿原范围未扩。

HEAD保持本轮起点，未拉取、暂存、提交、推送；task-histories严格只读且hash保持，用户四个IDE文件和其他新增文档目录保留。下方S10暂缓是历史，当前边界以本轮新报告为准。

最新收束（2026-10-02 08:20 +08:00）：此前 S01–S09 非类型范围完成后，用户新增孤立文件引用只读、移除当前引用及显式创建共享草稿也已完成真实页面、原 H2 离线和服务恢复后正常刷新验证。REFRESH 新草稿 `eVjCo29BTY6uzwedmUqiZQ` / N 唯一，正式/两库目标物理均0，未执行DDL；旧 `lW0` 未恢复。用户决定不追溯旧记录缺失原因，保留历史失败。最新产品、自动和页面证据见本文最后一节；下方“最终”“未创建同名草稿”及旧B输入留置属于此前历史。S10、F03/F04及非H2边界沿用，不宣称全局差异0。

## 截至 00:51 的收尾历史

日期：2026-10-01。对应执行计划 S01–S10，补充本目录先前验证报告。下面分别记录自动回归与真实页面证据；模拟 API 结果不能代替真实双库验收。测试使用独立 `TD_20261001_CLOSEOUT_` 前缀，保留已有表、分组及用户文档修改。

前段历史快照（2026-10-01 23:12 +08:00）：用户清空会话 denied 后正常 IAB 访问恢复，已有登录态、代理实际读取和 ER 模块确认。已有 REFRESH 冷刷新仍失败；停服离线核对发现当时平台 CLOSEOUT 草稿/正式记录缺失，物理两库 CLOSEOUT_UI 仍同 20:08。变化原因未证实；当时 S02/S04/S07/S08/S09 未完成、S10 暂缓、自动计数不变。权限拒绝及平台记录数均保留为发生当时的证据，不能套用为当前状态；最新状态见下一段和末节。

最终收束（2026-10-02 00:51）：S01–S09 本轮非类型范围已完成，S10 及外部改类型组合暂缓。S02/S08 页面及物理闭环、S04 真实双页面旧编辑拒绝/保留输入、S09 分组最终保存/刷新/重开通过；S07 非类型外部增删列/缺表/重建、未选保护、业务配置/身份锁和最终物理及正常页面刷新通过。两目标 Diff synced/无待发布变更；全局余2项确认为原 PARENT 与有意未发布的 S04，不能写全局0。旧权限拒绝、REFRESH 缺记录、S02 两次保护拒绝和文件同步失败均保留。新增窄修仅跑必要定向回归（Shell 51、core 55、ER/Shell 未保存保护 8、ER 成员 7 交叉范围），不累加历史总数。完整证据见末节。

## 已确认的实现

- 页面和 ShenBi 的草稿创建/保存接口使用 `F_TABLE_STRUCT`；设计文件保留成员、分组、布局及连线。普通更新携带开始编辑时的 `expectedFingerprint`，后端在锁内检查共享草稿，拒绝过期覆盖；页面和 Agent 保留输入，不盲目换新指纹重试。
- 打开、重新激活设计页及显式 Diff 读取最新共享结构；本地未保存的列、属性和布局受保护。旧扫描或旧文件读取在异步写入前后检查现有版本，迟到结果不能回写新缓存。
- 默认值区分无默认值、SQL 空字符串、字面量和表达式；中文 Unicode、转义及数值有前后端回归。索引采用现有增量发布规则，物理删除索引不自动补回；视图按当前已有 SQL 比较规则处理，未添加历史结构基线。
- 分组重命名/删除只保留图标、悬停提示和可访问名称。新增分组保存成功后立即选中新分组；失败或页面已关闭时不切换。“全部”继续作为跨分组总览，不提供重命名/删除。
- 删除没有调用或导出的旧 `DiffOverviewDrawer`，保留当前画布 Diff 入口。未新增产品数据库表或通用框架。

## 接续前自动回归历史结果

本表保留接续前的运行范围；最新 ER 全包为下文的 44 文件 435 项，startup 23 项包含在其中。Shell 214 项是历史五文件范围，最新 host 102 项是定向范围，不能替换成全 Shell 总数或相加。后端最新 H2/默认值 17 项覆盖此前重复用例，不能累计。以下历史结果不证明本次页面收尾已完成。

| 验证           | 实际结果与范围                                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Shell host     | 5 文件 214 项通过；含同组两库同名表发布/反向工程、两文件共享草稿及旧编辑冲突、独立布局/成员、组合删表/改类型/增删列、旧扫描写入时序 |
| ER 共享草稿    | 最后完整运行 43 文件 427 项通过；后续 TableManager DDL 定向 42 项通过；打开/激活刷新、脏内容保护、编辑基线、默认值及索引/视图 Diff  |
| 分组交互       | store/group/startup 定向 3 文件 32 项通过；撤下最后失败补丁后 startup 再次 19/19 通过；含选择/失败/关闭保护、图标与 HMR store 复用  |
| ShenBi Skills  | 79 项通过；canonical 技能打包、文档身份及大写物理代码；属性名保持 lowerCamelCase                                                    |
| ShenBi MCP     | 最后 594 项：593 通过、1 项原有跳过；旧编辑基线、缺指纹不写入及写入后回读；已运行类型合同回归仅作历史证据，专题暂停                 |
| Java 结构/发布 | 最后 9 类 87 项：86 通过、1 MySQL 环境跳过；0 失败/错误；包括迁库冲突与 H2 主键、索引及数据保留                                     |
| 类型检查       | ER、Shell、Admin、MCP 受影响包通过；插件边界及其 5 项测试通过。暂停的字段类型能力仍待专题验收                                       |

打包使用 `-DskipTests`，只证明构建成功，不计为测试通过。技能打包必须先结束再运行依赖它的 MCP 测试，避免构建时清理 dist 造成测试读取竞态。

## 接续前真实 TestDB 页面历史快照

本节是双库发布之前的页面与物理结构快照，保留当时发现的问题和未执行的预览。原生 ALTER/ADD/DROP 及 TestDB2 CREATE 已在下文“真实页面及持久化证据”完成，不再将本节的待验收或旧物理列作为当前状态。

直接访问 `http://localhost:5173/?id=TestDB`，使用已有登录会话。后端重启后的登录提示通过用户正常刷新恢复，没有绕过验证码或读取会话凭据。

| 场景             | 实际结果                                                                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 新分组切换       | 新增 `UI_1001_切换验证` 后，左侧选中及顶部当前分组同步切换，空画布显示正确；随后新建表归入该分组                                                         |
| 大写与草稿保存   | 输入小写表代码，得到 `TD_20261001_CLOSEOUT_UI`；输入小写字段，得到 `NAME`；保存、关闭/冷刷新后成员和列仍在                                               |
| 首次发布         | `TD_20261001_CLOSEOUT_UI` 的 `ID long` 主键及 `NAME string(100)` 发布成功，界面完成并核对；发布后数据页按正式列显示 `ID`、`NAME`                         |
| 增/改/删列准备   | 将草稿改为 `ID integer`、新增 `CLOSEOUT_FLAG string(100)`、删除 `NAME` 并保存；发布前数据页仍为 `ID`、`NAME`，说明草稿保存未执行 DDL                     |
| 发布预览发现问题 | 旧 H2 预览使用改名、加列、复制、删旧列，会丢失原主键约束；未执行该预览。已窄修为原生修改类型，并用真实含数据主键、索引回归验证保留；待新运行版本页面验收 |

后端释放嵌入式 H2 锁后只读核对：TestDB:H2 的 `TD_20261001_CLOSEOUT_UI` 只有一条共享草稿，ID 为 `pov09rXvRC6tP0Sclotnyw`，状态 W；正式 ID 为 `V24SiGueABBrYfByqYr-Lg`，状态 S。草稿包含待发布 `ID integer`；物理表仍是 `ID BIGINT NOT NULL`（有主键）及 `NAME VARCHAR(100)`，没有 `CLOSEOUT_FLAG`。TestDB2 当时没有 CLOSEOUT 前缀物理对象。核对只读取本轮对象，未执行外部 DDL。

新增分组页面证据：

![新增分组自动选中](assets/20261001-database-design/testdb-new-group-selected.png)

## 本轮补正与明确暂缓

- 先前报告 T02 的 H2 用例只验证改列长度/非空/默认值，不等于已有表增、改、删列完整发布；本轮记录闭环的真实结果后再标记该页面项完成。
- 迁库同名冲突现已用真实 H2 DAO 验证：拒绝冲突后源/目标 ID、资源、代码、配置、指纹和记录数保持；空目标迁移成功且复用原 ID。迁库后只在目标库实际发布仍需独立证据。
- F03 额外新项目绑定、F04 页面文件删除恢复暂不重复执行。已有后端格式/重复绑定及 VFS 删除恢复回归；创建额外项目和反复文件操作收益较低。本轮不据此新增功能，明确不把这些页面步骤算作已测。
- 非 H2 方言未进行真实数据库验收；现有方言代码和自动回归不能替代生产前目标数据库实测。
- 不新增索引持久化基线、不做物理索引删除恢复或新视图生命周期能力：超出现有发布职责，需要独立明确需求。

## 会话交接，未完成项

字段类型及 identity 专题按用户要求暂停，原因是 centit-persistence 正在重构，用户将另建专题会话；已有未提交修改保留，不继续扩展或据此标记完成。

上次会话停止前，后端运行版本已重建，发现并修复开发热更新产生两个分组 store 实例的问题，定向 32 项通过，页面点击已有分组已同步切换。随后真实跨库同名新建发现：未保存文件新增的数据库成员，在读取旧 VFS 文件后保留了节点，却失去对应共享草稿来源，表详情保存/发布禁用。补齐来源的当时尝试在提交前检查中触发单库激活刷新回归（18 通过、1 失败），已撤下这一处补丁；下节记录本次接续的新修复及验证边界。

上次留下的待验收项以本次接续结果更新，不能再把历史矩阵或多次重复运行计数当作新增通过证据。详细对象与运行环境见 `20261001-database-design-session-handoff.md`。

## 本次接续：2026-10-01

此前接续的起点 HEAD 为 `d22828d0c`，当时仅 `task-histories.md` 有用户未提交修改；后续修复和报告已留在工作区。未拉取、切分支、暂存、提交或推送；用户文件只读。字段类型专题及外部 centit-persistence 源码继续不扩展、不回退。最新新会话复核见报告末节。

### 跨库刷新修复与自动证据

`ErCanvas` 根据返回 bundle 的实际资源分区判断来源是否齐全：多库读取 `byResource` 的键，单库使用 `result.resource.serviceId`，不比较 raw 文档与运行时 normalize 产生的 resources 形态。保留脏文档时，仅为缺少的资源覆盖读取当前全部资源的聚合 bundle，再计算三方比较。补全等待期间发生新布局或编辑则丢弃旧结果。没有用裸表名匹配或人为补保存资格。

进一步审查真实 host 后确认第二个缺口：模块快照读取在创建前启动、创建后迟到时，原来在写入时才取当前版本，旧空快照可以覆盖刚创建的共享草稿缓存。`readResourceSchemaBundle` 现在在读取起点捕获资源版本，普通写入及关系 backfill 都提交该起点版本，创建后迟到的旧读取被拒绝。修复前回归实际失败，修复后通过；不据此推断它就是现场唯一原因。预声明双库且目标分区为空的自动文件也有真实 host 驱动回归。

新增回归调用真实 Shell host 创建、打开旧 VFS、聚合读取与草稿保存函数；后端 API/VFS 为内存数据，**属于自动回归，不是页面通过**。标准 V2 文件及宿主内容/dirty echo 覆盖：空单库文件跨库新建、两库同名新建、文件未保存时自动刷新及 focus 刷新、正确目标资源和起点指纹保存、原库列与分组/布局保护、补全等待时的新布局保护。

| 本次检查                 | 结果                                                     | 证据范围                                                                   |
| ------------------------ | -------------------------------------------------------- | -------------------------------------------------------------------------- |
| ER 全包                  | 最终 44 文件，435/435 通过，`--maxWorkers 3`             | `locode-www/.metadata-crossdb-er-final.log`                                |
| 加强宿主 echo 后 startup | 最终 23/23 通过                                          | 含预声明空目标分区；与全包重复，不能相加                                   |
| Shell host               | 102/102 通过，Shell type-check 通过                      | `.metadata-crossdb-host-stale-before.log` 失败证据及 `-after.log` 通过证据 |
| ER 类型及格式            | type-check、修复两文件 Prettier 和差异空白检查通过       | 未改类型合同                                                               |
| H2 非类型定向            | 初次 8 项中 7 通过、1 夹具错误；校正后 8/8，通过且无跳过 | `locode-platform-core/target/metadata-20261001-closeout-nontype-tests.log` |

H2 夹具错误来自 `PREVIEW_VIEW` 被旧辅助函数声明为普通表且带伪主键；当前依赖不允许自动改变主键列，反向工程因此拒绝。仅将该夹具声明为视图、设置真实 SQL 并取消伪主键，未改断言、产品行为或依赖实现。通过的 8 项覆盖 CAS、迁库冲突、缺表重建、业务配置保留、外部增删列、预览后物理变化失效及反向工程保留草稿。

### 最新 DDL 接口适配与服务恢复

用户进一步明确要求读取 `D:/projects/centit/centit-persistence/centit-database` 的当前变更并适配原生 ALTER 接口。外部仓库只读，未改其源码或现有 IDE 配置。当前接口用 `makeModifyColumnSqls(tableCode, oldColumn, newColumn)` 生成 SQL 列表，直接执行入口是 `modifyColumn(...)`；最新 `DDLUtils` 的既有列变更都走前者。平台删除已移除的两个 reconfiguration 转发及只供其使用的 oldTable 参数，沿用原生方言生成、预览确认及 SQL 列表执行，不新增旧接口别名。

重新编译也暴露 Unicode 默认值等价仍生成 DDL 的问题，初次 16 项为 15 通过、1 失败，未隐去。现有默认值归一规则复用于原生 modify：语义等价时只将旧列副本的默认值文本对齐新列，原元数据/草稿和业务配置不修改，真实新默认值仍按原 SQL 生成。Unicode H2 夹具先用已有撤销读回完整结构，再只更换等价默认值，避免无关标签/长度变化；保留零 SQL、真实发布成功、状态 S 原断言。新增测试同时断言真实标签变化仍生成注释、真实不同默认值 `'桶'` 保留、两输入不变。

最终 **17/17 通过**（H2 12、默认值 5，0 失败/错误/跳过），主源码 801 类和测试源码 281 类真实重新编译；日志 `locode-platform-core/target/metadata-20261001-native-default-tests.log`，结束 20:22:57 +08:00。此结果覆盖此前重复用例，不与历史 8/87 相加。没有继续统一类型/identity 专题。

只读核对完成后，依次 core reactor install（forceCreation、skipTests）、API package（forceCreation、skipTests）、`pnpm install --frozen-lockfile` 均成功；前端依赖安装在后端构建期间独立完成，API 在 core 安装成功后执行。构建不计为测试通过。20:42 +08:00 后端已恢复为 PID `21740`，原 local-h2 AppHome 不变，8080 正常监听；前端 5173 PID `20004`。运行日志 `locode-background-apis/target/local-h2/backend.stdout.log` 显示 Tomcat `/apis` 和 Hikari 本地库启动成功；后端认证接口无会话请求返回预期 401。浏览器仍受工具权限状态阻断，**没有把该无会话探测写成登录、代理或设计模块页面验收通过**。

### 真实页面及持久化证据

直接访问 `http://localhost:5173/?id=TestDB`，正常刷新恢复已有登录态。页面在 `UI_1001_切换验证` 分组显示两库同名表，第二库已保存草稿详情有发布资格。

| 场景               | 本次实际操作与结果                                                                                                                                                                                           | 状态                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| T02 / S07 双库发布 | 同一批选择 TestDB/TestDB2 的 `TD_20261001_CLOSEOUT_UI`；TestDB 预览原生 ALTER ID→INT、ADD CLOSEOUT_FLAG、DROP NAME，TestDB2 预览 CREATE ID BIGINT 主键；确认后成功 2、失败 0、待核实 0，两项均“已完成并核对” | 页面及物理回读通过                             |
| S09 分组           | 新增 `UI_1001_最终验收` 后立即切换到该组，画布空，顶部当前分组与左侧一致；保存结束后按钮恢复；全部没有重命名/删除按钮，普通分组保留图标可访问名/帮助文本                                                     | 即时切换及保存通过；冷刷新重开未测             |
| S02 未保存跨库新增 | 在 TestDB2 自动空文件新建目标为 TestDB 的 `TD_20261001_CLOSEOUT_REFRESH`，代码自动大写，共享草稿创建成功；开发热更新状态下详情仍出现“没有表结构草稿”禁用                                                     | 页面失败证据保留；修复后的正常冷刷新复测未完成 |

双库发布 SQL：

```sql
-- TestDB:H2
alter table TD_20261001_CLOSEOUT_UI alter column ID set data type INT;
alter table TD_20261001_CLOSEOUT_UI add column CLOSEOUT_FLAG varchar(100);
alter table TD_20261001_CLOSEOUT_UI drop COLUMN NAME;
-- TestDB2:H2
create table TD_20261001_CLOSEOUT_UI (ID BIGINT not null comment 'ID', primary key (ID));
```

20:08 +08:00 核实并停止原 local-h2 后端释放嵌入式文件锁，使用已有 helper **仅 Inspect**，没有执行新的外部 DDL。实际 TestDB 为 ID INTEGER NOT NULL + CLOSEOUT_FLAG VARCHAR(100)，NAME 已不存在，主键 `CONSTRAINT_9` 保留；TestDB2 为 ID BIGINT NOT NULL，主键也保留。两库各有一条 `TD_20261001_CLOSEOUT_UI` 草稿和正式元数据，状态均 S：

| 资源       | 草稿 ID                | 正式 ID                |
| ---------- | ---------------------- | ---------------------- |
| TestDB:H2  | pov09rXvRC6tP0Sclotnyw | V24SiGueABBrYfByqYr-Lg |
| TestDB2:H2 | ynkyurIeQ3-QsSkJM-V77Q | YLy51U5S0Ory7_XfwmiWGg |

`TD_20261001_CLOSEOUT_REFRESH` 仅在 TestDB 有一条草稿 `lW0rogq4SG6tjhag2pRfzw`、状态 N；两库均未创建其物理表，也没有正式元数据。未保存文件的成员/布局仍需恢复读取后核对，不能假设已经持久化。只读日志在 `.metadata/closeout-{TestDB,TestDB2,platform}-after-dual-publish.log`，本地忽略不提交。

页面截图：

- [双库 SQL 预览](assets/20261001-database-design/closeout-dual-publish-preview.png)
- [双库发布成功并核对](assets/20261001-database-design/closeout-dual-publish-success.png)
- [新组即时切换与空画布](assets/20261001-database-design/closeout-new-group-empty.png)

![双库发布成功并核对](assets/20261001-database-design/closeout-dual-publish-success.png)

### 尚未完成与受阻原因

用户已明确授权全部测试操作。用户截图确认 Browser 已开启、智能体默认浏览为“始终允许”；最新第 4 张截图还确认已实际新增 `http://localhost:5173` 独立网站例外，浏览权限为“始终允许”。该截图后再次通过原有 IAB browser 2，使用 `cua.getTab` 按精确 URL `http://localhost:5173/?id=TestDB` 正常重试，工具仍返回“saved user permission setting blocks”，访问未恢复，无法读取或冷刷新。当前事实是**界面允许设置与浏览器工具权限判断不一致，根因未确认**；不能据此断言用户仍保留禁止项或需要查找阻止列表。没有用换浏览器、脚本或模拟测试替代页面验收；工具权限判断恢复后继续相同 URL。

用户随后已重启机器并授权恢复服务。重启后 `cua.getState` 能列出原有 IAB browser 2 / tab 1（`http://localhost:5173/`），但正常 `cua.getTab` 仍被同一保存权限错误拒绝，尚未恢复页面操作。只读核对 `C:/Users/codef/.codex/config.toml`，确认已有 `[browser_use.origins."http://localhost:5173"]`，其中 `access="allow"`、`full_cdp_access="allow"`；`C:/ProgramData/OpenAI/Codex/requirements.toml` 和 `C:/Users/codef/.codex/managed_config.toml` 均不存在。未修改任何权限配置；这些证据仍不能排除未暴露的上层或其他策略，根因未确认。

机器重启后的服务恢复已完成：core reactor install 成功结束于 21:19:44 +08:00，重新编译 801 个主源码类及 281 个测试源码类；API package（forceCreation）成功结束于 21:20:16 +08:00，`pnpm install --frozen-lockfile` 也成功。构建日志分别为 `.metadata/closeout-reboot-core-build.log`、`.metadata/closeout-reboot-api-build.log`、`.metadata/closeout-reboot-pnpm-install.log`。Maven 使用 `-DskipTests`，只证明编译和打包成功；没有重跑或累计历史自动测试。

8080 后端 Java PID 为 `13820`，21:21:30 +08:00 的 `Started IdePlatformApplication`、Tomcat `/apis` 及 Hikari 日志确认启动，原 AppHome `C:/Users/codef/.locode-local-test` 不变；日志为 `locode-background-apis/target/local-h2/backend.stdout.log`。5173 Vite Node PID 为 `13148`，launcher PID 为 `4136`；`.metadata/closeout-reboot-frontend.stdout.log` 确认 Vite ready 及 localhost preset：target `http://127.0.0.1:8080`，rewrite `/apis/locode` → `/apis`。这些仅为构建、监听、启动日志及代理配置证据；**重启后正常认证登录、代理实际响应和设计模块页面均未验收**。此前 20:42 的 PID 仅为重启前记录；浏览器权限判断问题可能涉及 Codex，但现有证据不能确认产品缺陷，根因仍未确认。

- S02：冷刷新后的未保存跨库新建与保存/发布资格仍待真实复测。自动回归通过不能覆盖本次页面失败记录。
- S04/S07：真实双库反向工程、外部漂移组合、未选目标保护、多文件共享刷新及双页面旧编辑冲突未做；本次没有新增外部删表/删列动作。
- S08：迁库同名冲突及 ID 保留有 H2 DAO 证据，迁库后仅目标库实际发布仍未实测；F03/F04 额外重复页面步骤继续暂缓。
- S09：最终分组冷刷新/重开未完成，不能只凭即时切换结项。
- S10：字段类型/identity 和外部改类型组合按用户要求暂缓，既有修改保持；非 H2 方言仍未实测。

本次残留新增 `UI_1001_最终验收` 分组和 TestDB 的未发布 REFRESH 草稿，保留便于复查。原有表、文档和用户修改未清空。

## 22:31 新会话复核与服务恢复（最新）

先读取两级 AGENTS、交接顶部和四份计划/验证记录。Git HEAD 仍为 `d22828d0c9e4f8a1b2add7ed6a4d9a545a02e49c`，启动时保留 13 个修改文件及 3 张未跟踪截图。未拉取、切分支、整文件回退、暂存、提交或推送；`task-histories.md` 严格只读。只读审查现有 Canvas/host diff 未发现明显遗漏，未新增产品代码修复；审查结论不能代替页面结果。

正常浏览器复查：`cua.getState()` 列出 IAB browser 2，无现存标签；随后按用户指定 URL 调用 `cua.createBrowserTab('iab', 'http://localhost:5173/?id=TestDB', { visible: true })`。工具在访问页面前以 browser security policy 拒绝，返回 user declined/denied permission 的措辞。用户已授权全部测试，先前界面和配置允许访问的证据仍有效；本轮无法确认拒绝根因，不能归因于用户未授权或断言 Codex 缺陷。没有换浏览器、原始 CDP、脚本或模拟测试绕过，也没有把访问尝试写成页面通过。

22:27:56 +08:00 的实际进程检查发现 8080/5173 均无监听；原 Java 13820、Vite 13148/launcher 4136 已不是运行服务。只读确认平台库、TestDB/TestDB2 原 H2 文件及 initialized 标记均存在。核对上轮 core install 21:19:44、API forceCreation package 21:20:16 和 pnpm frozen install 成功日志；本会话无 Git 同步及产品源码修改，复用既有产物启动，没有重建或重跑测试，也没有数据库初始化或新的外部 DDL。

后端使用 `locode-background-apis/scripts/start-local-h2.ps1`，JavaHome `C:/develop/java/jdk17`，AppHome `C:/Users/codef/.locode-local-test`。22:28:48 日志确认 Started、Tomcat `/apis` 及原 H2 Hikari 正常启动。前端使用既有 Vite 启动器，初次 `local` 预设解析到相同代理目标；随后核对并只替换本轮前端进程，最终使用交接指定的 `localhost` 预设。22:31:38 的运行证据：

| 服务     | 当前进程与证据                                                                         | 验证边界                                                                                                                     |
| -------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| API      | Java PID `2580`，8080；`locode-background-apis/target/local-h2/backend.stdout.log`     | 启动与监听确认；正常登录未验收                                                                                               |
| Shell    | Vite PID `12148`，5173；launcher `5592`；`.metadata/closeout-2232-frontend.stdout.log` | Vite ready；preset=localhost，target `http://127.0.0.1:8080`，rewrite `/apis/locode` → `/apis`；代理实际响应及设计模块未验收 |
| 当前快照 | `.metadata/closeout-2232-service-state.json`                                           | PID 仅是此时快照，下次必须重新核对                                                                                           |

旧后端 stdout/stderr 已保存到 `.metadata/closeout-2228-previous-backend.{stdout,stderr}.log`，未复制运行中的数据库。未启动 5180 IM。本节只新增服务恢复、监听、启动日志及只读审查证据，**没有新增自动测试、真实页面或物理发布/反向工程结果**。

完成状态保持：S01/S03/S05/S06 已完成，S02/S04/S07/S08/S09 未完成，S10 暂缓。待正常浏览器工具恢复后，按 S02 未保存跨库首次流程 → S09 三分组切换/保存/重开/正常刷新 → S04/S07 多文件、多分组及双页面旧编辑冲突 → S08 迁库目标首发 → S07 双库外部增删列/删表组合继续。已有双库同名发布不重复；REFRESH 草稿 `lW0rogq4SG6tjhag2pRfzw` 保留，不创建同名副本。字段类型/identity、外部类型变化、F03/F04 额外重复页面步骤及非 H2 实测边界维持原记录。

### 22:36 用户重装后再次复查（最新浏览器状态）

用户说明已重新安装 Codex、清理当前用户 `.codex` 目录，右侧浏览器 TestDB 已打开，并出现黑色箭头。由于用户提供了外部状态变化，本轮再次使用正常浏览器工具核对：`cua.getState()` 返回 IAB browser 2 / tab 1，标题“测试数据库表结构设计 — 本地开发”，URL `http://localhost:5173/?id=TestDB`。随后 `cua.getTab({ url: 'http://localhost:5173/?id=TestDB' }, { browser: '2' })` 仍被 browser security policy 拒绝，精确原因 `A saved user permission setting blocks this action`。

当前事实更新为：用户可打开页面，工具可枚举该标签，但读取和操作仍被拒绝；前节“没有现存标签”是此前快照。黑色箭头不作为工具权限恢复或页面验收通过证据。没有重读/修改权限配置、反复要求用户检查禁止列表，或换浏览器/脚本绕过。用户授权仍有效，工具判断根因未确认；S02 等页面项未执行，完成状态与自动计数均不变。

### 保存权限记录定位（本轮最新，只读）

用户追问“保存在哪、如何删除”后，只读检查本机配置与已安装 Browser 实现，找到当前聊天的会话文件 `C:/Users/codef/.codex/browser/sessions/01a0f7d8-34ec-7680-932e-73f41d1cdf57.toml`。文件 45 字节，最后写入 22:26:01 +08:00，完整内容如下：

```toml
[origins]
denied = ["http://localhost:5173"]
```

本机实现的 `maybeAutoAnswerBrowserUseRequest` 先检查当前会话的 denied，再考虑全局 allowed；`browser-use-persisted-state` 拒绝映射为此前原始错误。因此当前工具拒绝已有具体的会话配置输入可解释，不能继续仅称找不到拒绝记录。为何它在重装/清理后写入、是谁或哪次交互触发，仍不能仅凭该文件确定；不归因于用户此次未授权。

当前全局 `.codex/browser/config.toml` 仅有 full_cdp 开关、`approval_mode="never_ask"` 和下载审批模式，没有 localhost 禁止条目；当前主 `.codex/config.toml` 也没有 browser_use origins 条目，先前主 config 中 allow 是重装前历史。官方文档说明手动 IAB 与智能体 Browser Use 属于不同权限检查，且 config 的 allow 不独立授予审批权限：[Configuration Reference](https://learn.chatgpt.com/docs/config-file/config-reference)。官方 UI 清除入口为 Settings > Browser，但未公开此会话文件的手动重置合同：[Settings](https://learn.chatgpt.com/docs/reference/settings)。

未修改或删除任何权限配置，也未用本机实现发起隐藏接口或重试被拒绝操作。已向用户说明：完全退出 Codex 后，备份此会话文件、手动将 denied 列表清空；重新打开后再正常工具复查。这是依据已核对文件内容提供的本机处理建议，恢复效果尚未验证。数据库页面项和测试计数保持不变，现有 REFRESH 草稿未新增或修改。

## 23:12 权限恢复、冷刷新复测及当前平台记录核对（最新）

用户手动清空当前会话文件的 denied 列表后，正常 IAB 工具已能读取和操作同一 `http://localhost:5173/?id=TestDB` 页面。页面保留 admin 登录态，真实 ER 成员及来源读取成功，代理实际响应可用。当前不再因浏览器权限拒绝受阻；前节保存权限拒绝、定位及处理说明仍是历史证据，代理没有编辑权限配置或使用其他浏览器/CDP/脚本绕过。

### S02 已有 REFRESH 冷刷新实际结果

22:51–23:08 对现有 TestDB2 自动文件正常刷新、重开 `TD_20261001_CLOSEOUT_REFRESH` 详情，等待结构加载结束后，保存/发布仍禁用，提示“当前表没有表结构草稿，请先同步到元数据或创建草稿表。”显式 Diff 后也没有恢复。没有执行发布、重建同名草稿或编辑表输入。

文件 JSON 仍保留 TestDB:H2 来源、草稿 ID `lW0rogq4SG6tjhag2pRfzw`、字段及布局引用；文件引用不代表当前平台共享记录存在。通过临时 console 诊断核对实际接口结果，按名称读取返回空 `objList`，按该 ID 读取返回非对象。诊断已完全移除，诊断本身未留下产品代码 diff；本次失败不能仅凭旧文件来源判定为跨库源码缺陷。

证据：文件 JSON 快照 `.metadata/closeout-refresh-before-reload.json`；[正常刷新后详情禁用](assets/20261001-database-design/closeout-refresh-existing-disabled.jpg)。

![正常刷新后详情仍无草稿资格](assets/20261001-database-design/closeout-refresh-existing-disabled.jpg)

### 原 H2 停服只读核对

先核对运行后端 PID2580/8080 的原 AppHome `C:/Users/codef/.locode-local-test`，停止该进程并确认进程及 8080 监听均已释放，再用现有 helper 离线 Inspect 原文件。没有并行打开、复制运行中的数据库、重新初始化、修改数据或执行外部 DDL。

| 时间（+08:00） | 实际核对结果                                                                                                                                                                    | 日志                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 23:09          | 平台库两资源存在，但 CLOSEOUT 前缀共享草稿为 0、正式元数据为 0                                                                                                                  | `.metadata/closeout-2311-platform-inspect.log`                                              |
| 23:10          | TestDB 的 CLOSEOUT_UI 为 ID INTEGER NOT NULL + CLOSEOUT_FLAG VARCHAR(100)，主键 CONSTRAINT_9 保留；TestDB2 为 ID BIGINT NOT NULL，主键 CONSTRAINT_9 保留，与 20:08 物理结构相同 | `.metadata/closeout-2309-testdb-inspect.log`、`.metadata/closeout-2309-testdb2-inspect.log` |
| 23:11          | 两资源全量平台记录仅见 TestDB 的 TD_20261001_PARENT 草稿，ID `bj0m_LuPSn6KD5NzMGPvAQ`、N；两资源正式元数据为 0                                                                  | `.metadata/closeout-2312-platform-resource-rows.log`                                        |

20:08 的 3 条 CLOSEOUT 草稿、2 条正式记录及双库实际发布证据保留。当前平台记录与该历史快照不一致，变化原因尚未证实；已异步询问用户是否恢复过平台库文件，问题尚无结论，不能断言恢复发生或把缺记录直接算作产品源码缺陷。旧 REFRESH 文件引用和历史 ID 保留，不创建第二份同名草稿；首次流程将使用新的独立 CLOSEOUT 名称获得当前证据。

23:11:16 使用原启动脚本、JavaHome 及 AppHome 恢复后端，PID8076 的 Tomcat 8080 `/apis`、Hikari 原平台库及 Started 日志确认 ready，监听已核对；前端 Vite PID12148/5173 继续复用。没有 Git 同步、重复构建、初始化或重跑自动测试。PID 是此时快照，后续停止或重启前仍须重新核对。

完成状态保持：S01/S03/S05/S06 已完成；S02 未保存跨库首次流程、S04 双页面冲突、S07 多文件/多组及双库反向工程/外部漂移、S08 迁库目标首发、S09 三分组切换/重开/刷新仍未完成；S10 字段类型/identity 继续暂缓。ER 435/435（含 startup 23）、Shell host 102/102、H2/默认值 17/17 的最新自动计数不变，不累加重复范围。当前页面失败与历史权限限制均保留，不用自动回归替代真实验收。

### 新独立 S02_R 未保存跨库流程：结构保存成功，首次发布失败

在 TestDB2 自动文件中创建目标为 TestDB 的 `TD_20261001_CLOSEOUT_S02_R`，保留旧 REFRESH 引用及历史 ID，没有创建第二份同名草稿。文件未保存时切换到 TestDB 再返回，详情可编辑；字段标签改为“刷新后字段”，结构保存成功。

首次发布预览只含当前新表 1 条 CREATE：ID BIGINT NOT NULL、主键 ID。确认发布被“设计文件有未保存修改”保护拒绝，结果成功 0、失败 1，尚未执行 DDL。这是新对象的独立真实失败，与此前旧 REFRESH 的平台记录缺失分开记录。已交审计代理定位最小 host 修复，修复后尚无真实通过证据，S02 保持未完成；没有为失败重复创建该草稿或绕过保护发布。

- [新表 CREATE 预览](assets/20261001-database-design/closeout-s02-r-create-preview.jpg)
- [未保存文件导致发布拒绝](assets/20261001-database-design/closeout-s02-r-unsaved-publish-blocked.jpg)

自动计数不变。后续仅运行修复所需定向回归，并重新验证未保存文件发布及文件保存后的正常刷新/重开。

## 最新：文件恢复窄修与 S09 真实通过

### 本轮对象及未执行 DDL 的核对

23:30 核实后端 PID8076 后停服释放锁，用原 H2 文件离线 Inspect：TestDB 的 `TD_20261001_CLOSEOUT_S02_R`（草稿 `2ny2drvWR9iWZVzyyW0Amw`）与 `TD_20261001_CLOSEOUT_S08_R`（草稿 `JRDG1MSeQIm_MfnA0bmczQ`）各只有 1 条共享草稿，状态 N，正式记录为 0。两库物理均只有旧 CLOSEOUT_UI，没有 S02_R/S08_R，证明两次 S02 发布拒绝都未执行 DDL。S08 字段标签“迁库保留字段”已保存，迁库尚未操作。日志 `.metadata/closeout-2334-{platform,testdb,testdb2}-inspect.log`。

原脚本/JavaHome/AppHome 恢复后端 PID18396；23:30:29 Tomcat 8080 `/apis`、Hikari 原平台库及 Started 日志确认 ready，前端 PID12148/5173 继续复用。没有构建、初始化、复制运行中数据库或外部 DDL。PID 为此时快照。

### 文件同步失败、修复及真实恢复

当前主文件后台正文为空，创建 `UI_1001_切换验证`、`UI_1001_最终验收`，将同一个 S02_R 添加到两组；“全部”及两组切换各只显示一个节点。正常文件 Save 结束后，Files 状态为“存在同步冲突”；正常同步面板确认原因是“客户端版本高于服务端版本”。本地 JSON 已保全到 `.metadata/closeout-s09-main-before-reopen.json`，未接受远端空正文。

正常重开主文件保有两组/S02_R，形成本地编辑后，恢复面板可比较完整本地与远端空正文；选择“保留本地并同步”并正常确认备份两版，仍报相同版本错误，23:34:11 已形成 1 条恢复副本。失败截图：[两版比较](assets/20261001-database-design/closeout-s09-conflict-compare-local.jpg)、[确认恢复后仍版本超前](assets/20261001-database-design/closeout-s09-recovery-revision-ahead.jpg)。这些失败保留，不将本地 Save 当成后台成功。

本轮修复职责：

- ER 表发布保护只看真实表编辑缓冲；文件成员、分组、布局的 dirty 不冒充未保存表输入。资源 schema 回填仍保留同一草稿新加入的文件成员，不丢后续发布目标。
- Shell 对已有 `WORKSPACE_REVISION_AHEAD` 的显式恢复，在恢复发送锁内取得确认快照。editor-core 现有恢复事务 CAS 检查旧 workspace revision，同时提交两版备份、正文、替代队列和确认基线；其他标签发送前采用持久确认基线。普通 configure 单调、不确定请求的原 operation/transaction ID 与载荷重放保持。
- IndexedDB 真正写入正文时更新 contentCached，修正旧 false 元信息使恢复面板隐藏已保存正文的问题。缺少正文时不假造内容。

定向验证边界：

| 检查                  | 实际结果                                                                                                      | 证据                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 恢复基线先红          | 新增 3 项实际失败；确认恢复仍超前、另一标签旧内存基线、恢复事务未拒绝基线并发变化                             | `.metadata/closeout-recovery-revision-before.log`        |
| Shell recovery/outbox | 最终 2 文件 51/51；含两版正文、后续 Save、旧标签、未知请求精确重放、Pending 离线正文可读、并发 CAS 和取消回滚 | `.metadata/closeout-recovery-revision-final.log`         |
| core IndexedDB        | 受影响 3 文件 55/55                                                                                           | `.metadata/closeout-recovery-indexeddb-tests.log`        |
| 类型/格式             | editor-core 与 Shell type-check，相关 6 文件 Prettier/diff 空白检查通过                                       | `.metadata/closeout-recovery-{core,shell}-typecheck.log` |
| ER/Shell 定向         | 未保存保护合计 3 文件 8/8（ER 4、Shell 4）；ER 成员保留 3 文件 7/7，交叉范围不相加                            | 本轮工具记录；未生成磁盘日志；不是页面通过               |

中间 47/47 与最终 51/51 重复，不累计；本节各定向范围不追加成历史 ER435、host102 或 H2默认值17 的总数。没有重跑全部历史测试。

未保存保护的 8 项分别为 ER `edit-sessions.test.ts` 3/3、23:31:45 的 `ErCanvas.search-guard.test.tsx` 中 `keeps dirty design protection separate` 1/1，以及同刻 Shell `synced-vfs-v2.test.ts` 的 4/4（筛选 `coordinates database table maintenance|database design operations ignore|allows saved table operations|keeps conflicted and uncertain`）。23:33:56 校正测试 helper 后复验 Shell `allows` 1/1 属于重复。成员保留的 7 项来自 23:39:27 的 ER `adapters.test.ts`、`multi-resource-design.test.ts`、`design-members.test.ts`。这些命令没有重定向到磁盘，证据为本轮工具记录；ER/Shell 类型检查及对应未保存保护 5 文件、成员保留 2 文件的 Prettier 和 diff 检查均通过。

23:45:29 正常刷新后主文件两组/`S02_R` 仍在，将最终验收组临时加 `_校对` 后恢复准确原名以形成可核对输入；正常比较本地完整两组/同一草稿与远端空正文，再选择“保留本地并同步”及确认。页面显示“已保留本地并确认后台草稿”，待同步、同步中、失败、冲突、待恢复均为 0，文件云图标显示已同步到后台，恢复副本共 2 条。证据：[恢复成功](assets/20261001-database-design/closeout-s09-recovery-success.jpg)。

### S09 最终正常保存、刷新与重开

恢复后主文件正常 Ctrl+S，等待后台 clean；正常冷刷新后依次切换“全部”、`UI_1001_切换验证`、`UI_1001_最终验收`，再切到 TestDB2 并重开主文件，顶部、左侧及画布保持一致。两组和全部各只显示同一节点。`.metadata/closeout-s09-main-after-reopen.json` 与前快照身份、成员和布局一致：

- 分组 ID `group-76a3c44d-472d-4bff-8bbc-7a183fe5ef24` / `group-428cab60-75dc-4911-9ffd-ea33c232526c`，组名准确。
- 节点 `45256775-2184-4015-81a1-8b1f1805ff67`、位置 x=0/y=0、两个 groupIds，引用同一 TestDB 草稿 `2ny2drvWR9iWZVzyyW0Amw`。
- 普通分组重命名/删除按钮 textContent 为空、仅图标；title 为“重命名分组”/“删除分组”，aria-label 包含准确组名。正常重命名校对再还原保留原 ID。

证据：[正常刷新并跨文件重开](assets/20261001-database-design/closeout-s09-reopen-refresh.jpg)。S09 已完成，依据当前重新建立的两组和本轮真实证据；之前平台记录缺失原因仍未证实，不改写历史失败。S02 实际发布、S04/S07/S08 仍未完成，S10 暂缓；旧 REFRESH 引用继续保留，没有创建同名副本。

### 2026-10-02 S02_R 页面闭环通过，物理核对待完成

00:00 附近，在 TestDB2 自动文件尚未首次 Ctrl+S 的状态下，只选择当前 S02_R，发布预览的数据库列为 TestDB:H2；正常确认发布成功。SQL 为 `create table TD_20261001_CLOSEOUT_S02_R ( ID BIGINT not null comment '刷新后字段',primary key(ID));`。页面显示成功 1、失败 0、待核实 0、已发布及“已完成并核对”。截图：[未保存自动文件时首发成功](assets/20261001-database-design/closeout-s02-r-publish-success.jpg)。

成功后才 Ctrl+S 自动文件，正常刷新及切主文件再重开自动文件通过，3 成员仍在。`.metadata/closeout-s02-r-after-refresh.json` 确认 S02 草稿 ID `2ny2drvWR9iWZVzyyW0Amw` 不变，正式 ID `q9FYs6-vSwhtyl6Sx-ll1w`，draft/metadata/physical 来源齐全；S08/S04 仍为 N，资源为 TestDB2:H2+TestDB:H2；自动文件 3 个节点 ID 及布局与前一致（S02 300,0；S08 288,352；S04 512,208），groups 为空。证据：[保存后刷新并重开](assets/20261001-database-design/closeout-s02-r-refresh-reopen.jpg)。详情通过正常单击打开；此前双击触发画布缩放属操作选择，不作为新增缺陷。

S02 本轮页面闭环已通过；原 H2 停服离线物理回读尚未执行，页面结果不提前作为物理通过证据。此前两次保护拒绝、23:30 无物理表证据和旧 REFRESH 缺记录失败均保留。

### S08 迁库后保存/冷刷新通过，目标首发被同步冲突拒绝

`TD_20261001_CLOSEOUT_S08_R` 从 TestDB 迁到 TestDB2 后，正常保存及冷刷新所得 `.metadata/closeout-s08-r-after-migration.json` 保留草稿 `JRDG1MSeQIm_MfnA0bmczQ`；资源为 TestDB2:H2，节点仍为 `f7623872-d102-4623-9b29-77b8044d49ac`、位置 288,352，原“迁库保留字段”标签、主键/非空配置和 flags 均保留，状态 N。

随后目标库首次发布实际被“本地尚未稳定同步”拒绝，S08 失败 1；Files 的 TestDB2 自动文件显示“存在同步冲突”，主文件已同步后台。证据：[迁库目标首发被同步冲突保护拒绝](assets/20261001-database-design/closeout-s08-r-sync-blocked.jpg)。须从正常同步详情/恢复面板核对实际原因并处理，不能只凭图标认定同一版本问题，也不能把保存迁库当成发布通过。S08 仍未完成，目标实际首发、源库无物理表及首发后身份锁定待验收。

正常同步详情核实该自动文件原因为“文件版本已经变化”，不是工作区 revision ahead。比较面板展示本地完整 3 成员/迁库结果与远端 resource-binding 空正文；00:06:41 选择保留本地并正常确认成功，待同步、同步中、失败、冲突、待恢复均为 0，恢复备份共 3 条。证据：[自动文件两版比较](assets/20261001-database-design/closeout-s08-r-sync-compare.jpg)、[保留本地后已同步](assets/20261001-database-design/closeout-s08-r-sync-recovered.jpg)。没有接受空正文或通过脚本绕过冲突。

明确清空选择后仅选 S08_R，S04 不选，目标 TestDB2 首次 CREATE 页面成功 1、失败 0，显示“已完成并核对”，正式 ID 为 `d_rA7quzlj8qK8wfbRZOgQ`。首发后属性所属库与表名均 disabled。证据：[迁库目标首次发布成功](assets/20261001-database-design/closeout-s08-r-publish-success.jpg)、[首发后身份锁定](assets/20261001-database-design/closeout-s08-r-identity-locked.jpg)。即时文件 JSON 仍为 N、metadata 已有但 physical 尚未回填，冷刷新及停服物理核对待完成，S08 不提前结项；上述发布拒绝保留。

### 00:13 原 H2 离线回读补齐 S02/S08 闭环

核实后端 PID18396 身份后停止，确认8080监听释放，并分别以独占锁核对原3个 mv.db 已释放，再离线读取原平台、TestDB、TestDB2。没有复制运行中的数据库或初始化。

| 对象  | 平台唯一身份                                                                 | 实际物理目标及结构                                                  | 记录数   |
| ----- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------- |
| S02_R | TestDB 草稿 `2ny2drvWR9iWZVzyyW0Amw` 唯一、S；正式 `q9FYs6-vSwhtyl6Sx-ll1w`  | TestDB 有表，TestDB2 无同名表；ID BIGINT 非空、主键 CONSTRAINT_C    | 0        |
| S08_R | TestDB2 草稿 `JRDG1MSeQIm_MfnA0bmczQ` 唯一、S；正式 `d_rA7quzlj8qK8wfbRZOgQ` | TestDB2 有表，源 TestDB 无同名表；ID BIGINT 非空、主键 CONSTRAINT_C | 0        |
| S04_R | TestDB 草稿 `e67ZOZkjRoOkUjRAQKt0rw` 唯一、N；无正式记录                     | 两库无物理表                                                        | 尚未首发 |

证据 `.metadata/closeout-0017-Platform-baseline.log`、`closeout-0017-TestDB-baseline.log`、`closeout-0017-TestDB2-baseline.log` 和 `closeout-0017-testdb-count.log`、`closeout-0017-testdb2-count.log`；文件名前0017是标签，日志内部实际时间为2026-10-02 00:13:42/43。S02/S08 已完成，依据页面闭环与本次物理回读；旧失败与首发瞬时 N/缺 physical 保留为历史。

00:14 在两张新专用表各外部 ADD `CLOSEOUT_EXTERNAL INTEGER DEFAULT 0`，离线回读均为 ID+CLOSEOUT_EXTERNAL 两列且原主键保留；记录数为0已先核对。日志 `.metadata/closeout-0014-testdb-add.log`、`closeout-0014-testdb-after-add.log`、`closeout-0014-testdb2-add.log`、`closeout-0014-testdb2-after-add.log`。此为 S07 外部漂移组合准备，反向工程、未选目标保护、删列/缺表/恢复及最终 Diff 收敛仍进行中，字段类型未改。恢复后端 PID7284 尚待 ready，前端继续复用。

S04 双页面冲突截图 `assets/20261001-database-design/closeout-s04-r-stale-edit-preserved.jpg` 已保全，B 输入通过 DOM 确认未变；正常浏览器 tab3 不刷新以保留输入。完整 A/B 保存顺序及拒绝结果待本轮记录后再结项。

### S04 双页面旧编辑拒绝并保留输入，跨文件共享刷新及独立布局通过

23:53 真实 IAB tab1 A / tab3 B 在同一主文件中打开共享草稿 `e67ZOZkjRoOkUjRAQKt0rw`。B 先输入描述“B页面旧版本输入必须保留”但不保存；A 随后保存“A页面已保存的新版本”成功；B 再保存返回“共享草稿已被其他编辑修改，请重新读取后合并；当前修改尚未保存。”正常 DOM 核对 textarea.value 仍为 B 原输入。证据：[旧编辑拒绝并保留 B 输入](assets/20261001-database-design/closeout-s04-r-stale-edit-preserved.jpg)。当时未刷新 tab3 或接受覆盖。S04 已完成，自动/H2 CAS 及此次页面证据各自保留。

A 切自动文件后，画布实时 header 显示 A 新描述，确认跨文件读取同一共享记录。`.metadata/closeout-shared-main-layout.json` 与自动文件快照拥有相同草稿 ID，主文件 S02 两分组仍同一节点；文件布局独立：

| 对象  | 主文件节点及位置                                      | TestDB2 自动文件位置 |
| ----- | ----------------------------------------------------- | -------------------- |
| S02_R | `45256775-2184-4015-81a1-8b1f1805ff67`，0,0，两组引用 | 300,0                |
| S04_R | `a2e99889-ad61-4319-99b1-36bad3e26e7f`，176,208       | 512,208              |
| S08_R | `9f5e9a28-f883-4c56-a19d-7d2d27361e02`，600,0         | 288,352              |

文件 raw JSON sources 为保存快照，不能将其旧描述当成实时共享读取失败；上述共享刷新依据实际 header 和详情读取。S07 多组/多文件唯一草稿身份、独立布局子项通过。

### S07 两库外加列分别选择反向工程通过，删列/缺表恢复进行中

两库 ADD 外加列后，先仅选择 S02 反向工程，成功 1，未选 S08 结果为“—”；再明确仅选 S08 反向工程成功，页面累计显示成功 2。证据：[单库选中反向工程及未选保护](assets/20261001-database-design/closeout-s07-r-one-db-selected.jpg)。第一次 pull 曾因另一页原同步请求未确认而失败 1；正常 retry 同步核对全 clean 后重试成功，失败保留，未绕过不确定请求保护。

停服释放原 H2 后，00:17:34 两表再回读 records0（`.metadata/closeout-0019-testdb-before-drop-count.log`、`closeout-0019-testdb2-before-drop-count.log`）。00:17:49 显式对 S02 DROP CLOSEOUT_EXTERNAL、对目标库 S08 DROP 空表，并离线回读确认（`.metadata/closeout-0018-testdb-drop-column.log`、`closeout-0018-testdb-after-drop.log`、`closeout-0018-testdb2-drop-table.log`、`closeout-0018-testdb2-after-drop.log`）。后端 PID12872 重启恢复待 ready，S07 缺表状态、业务配置保留、恢复发布与最终 Diff 收敛仍未完成；字段类型变化继续暂缓。

### 00:18–00:23 删列/缺表反向工程、重建和最终物理收敛通过

恢复服务后，先仅选择 S02 执行删列后的反向工程，成功1；未选 S08 保持物理缺失、结果“—”。随后明确选择 S08，反向工程成功并显示待重建。证据：[删列及未选缺表保护](assets/20261001-database-design/closeout-s07-r-drop-unselected-missing.jpg)、[选中缺表后待重建](assets/20261001-database-design/closeout-s07-r-missing-marked.jpg)。

仅选择 S08 恢复 CREATE，页面成功1、失败0、已完成并核对。原草稿 `JRDG1MSeQIm_MfnA0bmczQ` / 正式 `d_rA7quzlj8qK8wfbRZOgQ` 不变，库名/表名保持禁用；描述“迁库前字段与配置保留”、字段标签“迁库保留字段”和原 ORM 空值/F 配置保留。证据：[缺表恢复发布成功](assets/20261001-database-design/closeout-s07-r-rebuild-success.jpg)、[重建后身份及配置保留](assets/20261001-database-design/closeout-s07-r-restored-properties.jpg)。没有发布未选 S04，未主动刷新或关闭 B 标签。

再次停服释放原 H2 后，00:22:43–45 最终离线回读确认 S02/S08 各唯一共享草稿 S、原正式记录 S；各目标物理均仅 ID BIGINT 非空主键，源 TestDB 无 S08，历史 CLOSEOUT_UI 结构未变。`.metadata/closeout-0021-Platform-final.log`、`closeout-0021-TestDB-final.log`、`closeout-0021-TestDB2-final.log` 为有效最终结构证据；`.metadata/closeout-0023-platform-final-config.log` 和 `closeout-final-drafts.csv`（完整 JSON 含 orm 子对象）补齐字段标签及配置，`closeout-0023-TestDB-final-count.log` / `closeout-0023-TestDB2-final-count.log` 两表记录均0。一次只读 Java 调用因未 quote `-D` 参数报 class-not-found，校正引号后上述只读核对成功，期间没有误执行数据库修改；失败的 `0021-platform-final-config` 临时结果不作为有效配置证据。

全局 Diff 已实际运行完成，两目标 DOM class 均为 synced；顶部剩余2项范围待审计解释，不能宣称全局 Diff 为0。S04 N 为有意未发布对象。S07 组合和物理收敛已通过，最终页面正常刷新及全局余项范围仍在核对，暂不结项；字段类型变化组合继续暂缓。当前后端 PID18156 启动中，前端 PID12148 复用。

### 00:24 最终正常页面刷新、目标 Diff 与全局范围核对通过

后端 PID18156 于00:24:23.506 ready，前端 PID12148 复用。A 页面正常 reload 后 admin 登录态、设计3成员及主文件最终组正确；实跑 Diff 结束，两目标 DOM class 均为 synced，S04 为 draft_only。全局发布仅打开只读预览，未执行发布；S02/S08 均显示已发布且没有待发布变更。证据：[最终两目标已同步](assets/20261001-database-design/closeout-final-targets-synced.jpg)，截图前已清空选择。

切数据库范围确认全局顶部剩余2项为原 PARENT 未发布与本轮有意保留的 S04 未发布；历史 CLOSEOUT_UI 为仅物理项，未操作。证据：[全局余项范围](assets/20261001-database-design/closeout-final-summary-scope.jpg)。因此结论为**本轮目标两表差异0、已同步**，不宣称全局Diff为0。原23:53冲突拒绝后当时 DOM 输入保留证据有效；后续开发页自动 reload，最终不能把 B 现态当成原冲突输入仍在的证据，未主动刷新或关闭B。

S07 非类型组合已完成，S01–S09 本轮非类型收尾通过；S10 字段类型/identity 与外部改类型继续暂缓。旧REFRESH历史文件引用已正常UI保全、保存及刷新重开，不新增同名共享草稿，最终证据见末节。当前原 TestDB:S02 与 TestDB2:S08 物理表各记录0，后端18156/8080、前端12148/5173为此次服务快照，下次停止前仍须重新核对。

### 开发页自动刷新后的 B 标签现态边界

23:53 的旧编辑保存拒绝、当时 textarea.value 仍为 B 原输入及截图是 S04 的有效真实证据。后续复核 B 时恢复 modal 显示旧未确认请求，正常 retry 后同步计数归零；关闭 modal 后没有 textarea，点击 S04 抽屉出现后又消失，最终不能确认原冲突输入仍在。未主动 reload 或关闭B。

前端 `.metadata/closeout-2232-frontend.stdout.log` 记录00:31:37 ErCanvas HMR，以及00:36:35/45、00:38:35 修改 `src/locode/database-resources.test.ts` 触发的 Vite page reload。此为开发期自动刷新，不扩展产品修复，不将最终B现态或后续新输入冒充原冲突编辑版本。源码稳定后最终新留置输入已正常UI完成，详见末节，不能替代原23:53冲突版本。

### canonical-save 共享缓存不完整时保留文件成员：定向及页面保全通过

Shell `database-resources.ts` 的现代 docId 保存先走现有 serializeDesignDocument，再按 resource+规范 tableName 匹配 live sources；共享 cache 缺表时保留旧文件 source/extensions，删除不可达旧 docId filter。纯转换/helper不写共享cache或数据库，不把缺失草稿的文件来源变成实际管理资格，不新增兼容分支或表。

00:36:48 single/multi 新定向先红，实际丢失 missing-a（本轮工具记录，没有磁盘先红日志）。00:43:25 最终 `database-resources.test.ts` 筛选 5/5，通过2项新回归及3项相关既有回归，56项 skip，不是全61项通过；00:41:13 同5项运行重复不累计。Shell类型、相关2文件Prettier及diff检查 exit0。证据 `.metadata/closeout-canonical-members-targeted-final.log`、`closeout-canonical-members-typecheck-final.log`、`closeout-canonical-members-format-final.log`。这些定向分别记录，不追加为历史Shell host102或recovery51的总数。

节点顺序的自动覆盖限canonical builder保留收到的nodes顺序；现有多资源hydration按resources重新聚合，本次不宣称任意交错跨库节点在全refresh链路保序。实际恢复文件为TestDB2成员在前/TestDB成员在后，保存/刷新完整graph一致已有证据；成员身份及各自布局不受此边界影响。

`.metadata/closeout-auto-restored-reference.import.json` 通过生产 normalize 纯转换得到当前3成员+旧REFRESH（节点a43...、旧草稿lW0...、位置352,352），docId `bce02d894ab748debc7d08d705ae9061`，不含localRevision，为文件输入保全；未进行共享草稿或物理库操作。源码稳定后正常UI导入、保存及刷新复测已通过，实况见下段；自动与页面证据分别记录。

### 最终正常UI保全原REFRESH引用、保存、刷新及重开通过

00:43后源稳定，A正常reload登录成功，打开原TestDB2自动文档 `bce02d894ab748debc7d08d705ae9061`，正常UI导入上述文件成功。正常UI仅保存已有设计文件，不写共享草稿、不执行DDL；Save后Files显示自动文件与主文件均已同步到后台；再次正常reload及主文件→自动文件重开，4成员仍在。`.metadata/closeout-auto-reference-after-save.json` / `closeout-auto-reference-after-reload.json` 的docId、完整graph、4节点ID/各草稿ID/布局一致，当前3成员布局未变：

| 对象      | 自动文件节点                           | 草稿引用                      | 位置    |
| --------- | -------------------------------------- | ----------------------------- | ------- |
| S02_R     | `5d65c792-e267-443b-a7b9-0aa896c01cdc` | `2ny2drvWR9iWZVzyyW0Amw`      | 300,0   |
| S08_R     | `f7623872-d102-4623-9b29-77b8044d49ac` | `JRDG1MSeQIm_MfnA0bmczQ`      | 288,352 |
| S04_R     | `c9ab3642-13e6-4303-b7db-2eba266e8018` | `e67ZOZkjRoOkUjRAQKt0rw`      | 512,208 |
| 原REFRESH | `a43ed60b-a42a-454c-b880-70163dccaf85` | 历史 `lW0rogq4SG6tjhag2pRfzw` | 352,352 |

原REFRESH详情的最新真实Save/Publish仍disabled，帮助文本“当前表没有表结构草稿，请先同步到元数据或创建草稿表。”此为仅保全文件引用snapshot，未恢复缺失共享行、创建同名副本或授予管理资格。证据：[原文件4成员保全](assets/20261001-database-design/closeout-refresh-reference-restored.jpg)、[缺共享行仍禁止保存发布](assets/20261001-database-design/closeout-refresh-reference-disabled.jpg)。历史记录变化原因仍未证实，早先REFRESH失败与所有权限拒绝保留。

### 最终B新留置输入及交接状态

源码稳定后正常打开S04属性，读取服务端A新描述，重新键入同样文字“B页面旧版本输入必须保留”、未Save。最新DOM连续两次原值及[最终未保存输入](assets/20261001-database-design/closeout-b-final-unsaved-input.jpg)确认新留置缓冲，基线是A新版本；它不是原23:53旧冲突版本或新增一次冲突测试。原23:53拒绝与当时保留输入证据保持有效。A/B均markHandoff且未关闭。

本轮已授权页面收尾无待继续项。S01–S09非类型范围和canonical文件保全已完成；S10/外部改类型继续暂缓，F03/F04额外重复页面步骤明确未做，非H2实测及历史记录变化原因未证实的限制保留。末次HEAD仍d22828d0c9e4f8a1b2add7ed6a4d9a545a02e49c，index空，task-histories原SHA256不变；未拉取、暂存、提交或推送。监听8080/5173分别PID18156/12148，仅代表交接快照。

末次A展示主文件→最终验收组→发布摘要，仅查看完成；页面Diff扫描进度9/9、4/4完成，全局2项仍为原PARENT+S04，3行分别为S02已发布且无待变更、S08已发布且无待变更、S04未发布。已清空选择0，没有执行DDL，[最终两目标已同步](assets/20261001-database-design/closeout-final-targets-synced.jpg)使用此次最终截图。A停留此摘要，B新留置输入仍未Save，两标签markHandoff；页面扫描进度不计入自动测试总数。最终文档收束时间为2026-10-02 00:51 +08:00，按当前clock核对。

## 2026-10-02 08:20 新增孤立文件引用处理：真实验收完成

末次标签保留：tab1.markHandoff 成功；原 tab3.markHandoff 返回“不属于当前 browser session”，未读取其内容、未关闭，不能宣称本轮已 handoff B，也未恢复或重写 B 旧输入。新 tab4.markDeliverable 成功并保留最终 REFRESH 可编辑页面。

用户新增要求：旧 REFRESH 这类同资源/表名三层均缺的文件引用只读，提供移除当前文件引用及显式创建共享草稿；创建成功前不能修改结构/属性。用户决定本轮不继续追溯旧记录缺失原因，此前失败与未证实事实保留。已有 physical/meta-only 的导入/ensureDraft 流程不改，不扩展 non-T/view 创建或暂缓的字段类型/identity 专题。明确创建新 `F_TABLE_STRUCT` / N，发布才执行 SQL，不声称恢复旧 ID。

### 最小产品改动及必要自动回归

ER 的孤立详情只读贯穿字段网格、名称/属性及元数据配置入口，根回调同时拒绝孤立引用的修改；文件布局、分组及选择仍归文件职责。移除只更新当前文件节点及相连 edges，不调用共享草稿或数据库删除。创建成功前不替换原节点，成功后采用独立回读的新草稿 ID/指纹，保留 node ID、位置、分组、字段 raw 和四 ORM 配置。创建 pending 全画布 busy 防止切到另一节点重复创建。

host 在现有写 lease 内 fresh 读取同资源/表名三层，已有任一来源或读取失败均拒绝创建；活跃上下文已切换时不写入。新结果使用单表替换清理目标过期缓存，保护其他库同名表。API 仅可选透传 `deleteTagField`、`checkVersionField`、`fulltextSearch`、`writeOptLog` 到 `metadataJson.orm`，保留空字符串/F；普通新建不提供时请求体不新增 ORM。没有后端/F_META 改动或 DDL，不承诺跨客户端全局原子唯一。

| 必要定向                          | 最终结果                        | 范围及证据                                                                                                                                                               |
| --------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TableManager missing shared draft | 3/3，42 skip（总45）            | 原 ER 两文件6/6中的独立3项；`.metadata/closeout-orphan-er-targeted.log`，不与后续Canvas重复累计                                                                          |
| Canvas missing shared draft/busy  | 5/5，23 skip（总28）            | 08:14:47，包含只读/移除/失败保留/创建后配置布局、目标库physical保护与A/B pending防重复；`.metadata/closeout-orphan-canvas-busy-targeted-final.log`；替代此前3/4项运行    |
| Shell host/API创建链路            | 14/14，156 skip（总170），2文件 | 08:04:24，fresh三层拒绝、旧缓存替换/跨库同名保护、读取/切换失败、四ORM/raw及必要创建/独立回读/late-read回归；`.metadata/closeout-orphan-draft-create-targeted-final.log` |
| 类型/格式/差异                    | 通过，实际工具exit0             | `.metadata/closeout-orphan-busy-final-{er-typecheck,shell-typecheck,format,diffcheck}.log`；ER/Shell类型、相关9文件格式，diff仅LF/CRLF提示                               |

上述均为 `-t` 筛选，不是全包，也不追加历史 ER435/Shell102 或恢复51/core55。Shell 新回归07:52:27先红在工具记录；`.metadata/closeout-orphan-draft-create-extra-red.log` 保留08:01:16的3失败/167 skip及1 unhandled error（缺fresh读取使 pending 用例超时）。`.metadata/closeout-orphan-draft-create-targeted.log` 另有一次定向1失败/10通过的中间结果；最终14项绿无error。旧只读状态/失败日志不删除，自动结果不作为真实页面通过。

### 真实页面：只读、移除、显式创建及编辑保存

08:11–08:16 原 IAB tab1/tab3 的 `Emulation.setFocusEmulationEnabled` timeout 不是 `A saved user permission setting blocks this action`。按正常工具流程在同一 IAB 新 tab4 操作，未换浏览器或使用脚本/原始 CDP 绕过。REFRESH 创建前属性输入全部禁用，结构勾选/配置不可修改，两个入口可见，[只读及操作入口](assets/20261001-database-design/closeout-orphan-readonly-actions.jpg)。

正常点击“移除当前文件引用”、Save/reload 后 `.metadata/closeout-orphan-after-delete-reload.json` 仅原 S02/S04/S08 三成员，三个 ID/布局及原 docId 保持；REFRESH 不在文件中。再正常导入已有 `.metadata/closeout-auto-restored-reference.import.json` 并 Save，恢复同四成员，未借导入创建共享记录。随后显式“创建共享草稿”成功，属性描述改为“显式创建共享草稿后修改验证”保存成功，字段标签改为“创建后字段验证”保存成功；文件 Save/正常 reload 仍四成员。

`.metadata/closeout-orphan-created-after-reload.json` 确认原文档 `bce02d894ab748debc7d08d705ae9061`、完整 graph 与创建前布局一致；REFRESH 原 node `a43ed60b-a42a-454c-b880-70163dccaf85`、352,352、groups=[]、资源 TestDB:H2 保留。新服务器 draft ID 为 `eVjCo29BTY6uzwedmUqiZQ`，状态 N，指纹 `87dcdd2bcd1a492b3be8cdbd3127c6715d8c30620fc2878483771174c9f605e9`，sources 仅 draft。ID long 非空主键及 raw 完整，四 ORM 依次为空/空/F/F。旧 `lW0rogq4SG6tjhag2pRfzw` 未恢复；这是用户明确要求的新共享记录，非历史同名副本兼容处理。[创建后编辑及正常刷新](assets/20261001-database-design/closeout-orphan-created-editable-reload.jpg)。

### 原 H2 离线回读与服务恢复后的最终页面

核实后端身份并停止后，立即检查8080曾短暂仍占用并安全中断；重新确认无监听、三个原 mv.db 独占锁释放及 initialized 标记保留后，08:17:52开始原 H2 只读 Inspect，没有并行打开运行中的数据库或复制数据库验收。证据 `.metadata/closeout-orphan-offline-lock-verification.log`：

| 原库/对象          | 最终离线事实                                                 | 证据                                                     |
| ------------------ | ------------------------------------------------------------ | -------------------------------------------------------- |
| Platform / REFRESH | TestDB:H2唯一1条新 `eVjCo29BTY6uzwedmUqiZQ` / N；正式元数据0 | `.metadata/closeout-orphan-platform-final.log`，08:17:52 |
| TestDB / REFRESH   | 物理表、列、约束均0                                          | `.metadata/closeout-orphan-TestDB-final.log`，08:17:54   |
| TestDB2 / REFRESH  | 物理表、列、约束均0                                          | `.metadata/closeout-orphan-TestDB2-final.log`，08:17:55  |

原启动脚本正确启动 PID20416，`.metadata/closeout-orphan-backend-restart.log` 记录进程和原平台库；08:18:42.109 Started及8080监听确认。外层以未设置的 `$LASTEXITCODE` 判断纯PowerShell脚本曾误报失败，核对实际日志/进程即确认成功，没有第二次启动，不计作产品或服务启动失败。前端 PID12148/5173 复用；08:19–08:20 tab4 正常 reload 恢复管理员登录态及实际设计读取四成员，REFRESH属性可编辑、创建按钮0、已保存描述保留，截图已更新为此末次页面。

没有执行发布，REFRESH保持N，离线正式/物理0与页面一致。本轮新增范围完成；S10/外部改类型暂缓、F03/F04额外页面步骤未做、非H2实测边界仍保留，不宣称全局差异0。tab4 markDeliverable保留，原tab1/tab3未关闭或主动刷新，当前timeout/URL状态不能证明00:51 B新留置输入仍在；原23:53旧冲突拒绝及当时保留输入证据仍有效。最终HEAD `d22828d0c9e4f8a1b2add7ed6a4d9a545a02e49c`、index空、task-histories SHA256 `23E0A4F37EDDB822FE3CD1EC66FC1C123502253E82558F5DFC4B608B3B00042B` 再次核对不变，未拉取、暂存、提交或推送。

## 验收后的图片清理及本地提交授权

用户在验收完成后授权本地提交所有变更，暂不推送。前述 HEAD/index/未提交描述为08:20验收快照；本轮提交仍排除用户明确要求严格只读、不暂存的 `task-histories.md`。

全仓库检查 assets 中46张图片，42张仍有文档引用并保留；删除4张无引用的未跟踪补充截图：`closeout-s09-revision-ahead.jpg`、`closeout-s09-groups-before-save.jpg`、`closeout-s02-r-unsynced-publish-blocked.jpg`、`closeout-members-after-new-draft.jpg`。未删除报告引用的成功/失败截图，相关历史失败文字与日志继续保留。
