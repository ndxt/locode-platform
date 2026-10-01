# 数据库表结构设计：新会话接续记录

交接日期：2026-10-01。用户因上下文频繁压缩结束当前会话，要求下一会话继续计划中的未完成工作。当前所有代理已停止修改；不应从头重构或把计划矩阵当作已通过证据。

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
