# P0 验收基线与开发交接

> 2026-09-17 整理。P0 已验收并以 `a1461666a` 合入 master。本文合并原 06～16 的有效事实；测试数字属于记录时的构建，不能视为后续修改或当前在线状态的重新验收。
>
> 历史基线说明（2026-09-21）：下文是 P0 当时的资源与行为快照。P1 动态迁移已完成，页面已按后续发布状态演进；旧固定工具集和“菜单＋待办限定全部页面候选”均不再是新开发规则。最新设计及状态见[总体设计](../../Description/application-business-assistant.md)和[执行计划](./execution-plan.md)，不要照本文重新配置权限或恢复旧工具集。

## 0. 新方案补充准备（2026-09-17）

P0 是为开发助手准备事实、资源、契约和验收条件，不要求提前交付 P1。原基线不变；本次重新核查现有系统，补充结论如下。

**源码交接更新**：提交时已同步 `origin/master` 的 `863d54a55`，其中 `5cabb3737` / `f11450c22` 已实现统一资源身份解析与运行入口适配，后续助手应复用。下述现场结果仍属于证据中的构建；本次同步未重新部署服务，不能把旧现场结果当作主线新构建的部署验收。

| 项目 | 当前事实与处理 |
| --- | --- |
| MCP 来源 | `ApiMetaController.listUserTools/getUserTool` 原本就是 opt agent 入口；直接复用现有列表/单 API 描述，按需演进契约 |
| 摘要契约缺口 | 当前 summary 没有 `_meta`，full 才有 optApiId、归属及 definitionDigest；P1 给摘要补轻量稳定标识，不解析工具名短后缀或描述文本代替 ID |
| 页面定义 | `/page/info/definition/{pageId}` 保持匿名读取，支持匿名业务。用户最终确认不增加登录、菜单或待办限制 |
| 助手候选 | 当前应用菜单授权＋本人活动待办＋实际发布定义。候选筛选不等于收紧公共页面接口 |
| 一次性页面 | `/page/onetime` 现有登录/creator 规则；匿名列表返回 HTTP 401，A/B 本人列表 code=0。本次只做 GET，无新增页面或 accept |
| 通用待办查询 | 接受 userCode 过滤，A 可指定 B 取得待办。保留现有后台设计；助手适配层从已验证会话绑定本人，不允许浏览器/模型选择其他身份，不将该接口原样开放为任意参数工具 |
| 权限变更边界 | 无 Java/前端产品代码差异；助手未修改角色。菜单绑定及授权由用户完成后只读复验。若助手实现与既有后台控制有必须修改的冲突，先提出具体影响，由用户修改 |
| API 只读复验 | 九接口目录 91/91；统计 76/76，通过。用户完成菜单配置后，资源检查增加 A/B 申请菜单断言，共 22 项通过，不等同于 P1 功能验收 |

证据集中在 [P0 补充准备复验](./acceptance/p0-readiness-2026-09-17.json)。本次没有调用模型、发布工件、生成一次性页或创建/审批业务单据。

### 导航样本的实际状态

- **业务助手 `mu4w7smip6i4mi`**：TestOnt01/Toftxj8v，A/B 菜单有入口，只有草稿，AgentBubble 仍引用 `opt-agent-p0-TestOnt01`。元数据 pageId 正确，pageDefinition 根 id 未保存，符合当前拆分序列化方式；未复现 `shell-page` 冲突，不据截图臆改。P1 属性迁移后再发布。
- **本人查询 `c5dc1dc94ea745eaa3cea0383e7184c0`**：已发布，A/B 已有菜单；可直接作为 P1 第一条正向导航样本。
- **申请 `fc040a37e8cb4aefb608d44444731470`**：已发布，路径为 `/出库申请/GF-05-06需求变更/出库申请录入（用途增量验收）`。用户已将 `mu22i38s` 改名“出库申请”并绑定此页；最新重新登录复验 A/B 均可见。变更前该模块名为“出入库管理”，绑定的 VFS ID `2fbe35c2b8eb531b8235951e1bc65b1a` 对应 remoteId `ontOilRequestPageV1`，该旧页面同样已有发布定义。此前按 VFS ID 直取为空不能证明资源不存在，P1 仍须正确解析两种 ID。
- **待办**：A 无活动任务，B 有两个流程 `de59e0c34e0e` v1 的 C 类交互任务，DTO `optApiId` 实际指页面 `ontOilRequestPageV1`，该页面已发布。导航必须匹配此绑定，不能替成 v2 审核页 `8828ec67f847`；v2 任务正例在相应验收时再准备，不改历史实例。
- **其他菜单**：`menu-inventory` 指向的 `8e48aed1cf5f53f56fb4b5` 尚未发布，应作为候选过滤反例。U/O 的试点菜单为空。

**准备结论**：用户配置后的菜单绑定及 A/B 可见性已复验，P0 补充准备完成，当前没有待用户处理的准备项。可进入 P1 动态目录、旧工具集迁移和导航开发；助手页发布、运行时 ID 映射和导航功能验收属于 P1，不能用本次资源核查替代。

### 本次环境问题及恢复

当前包 `locode-background-apis/target/locode-background-apis-1.0-SNAPSHOT.jar`，SHA-256 `6F209CD23B06FF9959A34E5032ED6C10DD1E43FDF5F7896BDB8F103AA9D26947`。启动宿主未继承用户级环境变量时，Java 默认落入 `C:\Users\codef\.locode`，统计返回 code=800、试点表不存在。原 `D:\projects\RunData\locodeHome` 数据库仍在。

本次向启动进程加载已设置的用户级 `LOCODE_APP_HOME`，使用同一 jar 与原参数重启，未传 home 参数、未复制或覆盖数据库；随后 91/91、76/76 复验通过。旧失败结果与恢复构建信息均保留在补充证据中。Node 未重启，未将此次结果冒充新的模型或 Node 全链路验收。

在尚未继承新环境变量的旧 PowerShell/IDE 终端中，启动前使用 `$env:LOCODE_APP_HOME = [Environment]::GetEnvironmentVariable('LOCODE_APP_HOME', 'User')`，再按默认方式启动。也可重开已刷新环境的终端；不要仅因注册表有值就推断现有父进程已继承。

## 1. 已完成与证据

| 验证范围 | 已记录结果 | 证据 |
| --- | --- | --- |
| 九接口权限目录 | 91/91 | [最终验收](./acceptance/p0-statistics-admission-2026-09-16.json) 的 finalCatalog |
| 三统计 API 真实角色、数据、参数与契约 | 76/76 | 同上 statistics |
| 编译后的 Node 发现/执行器与真实 Java | 22/22 | 同上 compiledRuntime |
| 8890 → Node → Java 身份/范围 | 26/26 | 同上 resident |
| Java 原有回归及统计流程图 | 48/48 | [统计发布验收](./acceptance/p0-statistics-2026-09-16.json) |
| Node Runtime 回归 / 类型检查 | 58/58 / 通过 | [常驻部署证据](./acceptance/p0-resident-2026-09-16.json) |
| 真实模型只读调用 | 一次消息流、8 项检查通过 | 同上；日期 2099-01-01 含至 2099-01-02 不含，查询实际返回 `[]`，临时会话已删 |

模型验收之后补过业务响应校验和超时，最终构建另做真实 Java 正反例与常驻检查，没有重复模型调用。证据保留两次构建差异。最终权限纠正前的失败也保留，未修改期望值掩盖失败。

已经具备：列表/详情一致鉴权、租户/应用绑定、发布/停用过滤、有界分页与真实错误；输入正文/对象/数组和输出契约；可信身份、会话归属、限额、活动互斥；明确 read effect；执行成功必须 HTTP 成功、数字 `code=0` 且存在 `data`。

`definitionDigest` 按规范化完整接口定义计算（对象键排序、数组顺序保留），不向模型暴露内部执行图，不含时间戳噪声；它不是授权证明，也不追踪子 API/数据库结构等传递变更。当前“读定义后再运行”仍有发布窗口，P1/P2 须补相应执行边界检查。

## 2. 试点资源

租户 `Toftxj8v`，应用 `TestOnt01`，模块 `Mq37gdbdS4-vEr7jxWFGBw`，目录 `/出库申请/GF-05-06需求变更`，数据源 `TestOnt01:H2`。凭据沿用[本体试点文档](../../../model-design/process/test-ontplogy-case.md)，本目录不复制令牌或密码。

| 用户 | 验收时权限 |
| --- | --- |
| UserA / `Urlk7ejo` / `Rt1nu6k7tu` | 保存、提交、本人查询、三个统计接口；无审批通过/驳回/审核详情权限 |
| UserB / `Uscubjwi` / `Rpw57xz326` | 用户明确授予全部九接口；仍受本人数据、活动待办及禁止自审守卫约束 |
| UserD / `Uuxbgvbt` | 应用管理/发布；不能代替业务角色正向验收 |
| UserU / `U5qoqkot`、UserO / `Uvybypyd` | 无权限/跨租户反例；UserO 租户为 `Txuy9xgj` |

UserA 曾在统计授权时额外获得审批权限，用户重新配置后九接口复验通过。后续依据用户的真实授权验证，不擅自更改角色。

| 资源 | ID / 用途 |
| --- | --- |
| 新业务助手入口 | `mu4w7smip6i4mi`，已核查归属/草稿/菜单；P1 属性迁移后发布，详情见 §0 |
| 申请页 | `fc040a37e8cb4aefb608d44444731470` |
| 本人查询页 | `c5dc1dc94ea745eaa3cea0383e7184c0` |
| 审核办理页 | `8828ec67f847`，必须解析当前本人活动待办参数 |
| 流程 | `de59e0c34e0e`，P0 核对发布 v2；不固定旧 nodeInstId |
| 业务表 | `p2_purpose_request` / `p2_purpose_line` |

| API | ID | 语义 |
| --- | --- | --- |
| 保存 | `56efbc810574` | write，创建不幂等 |
| 提交 | `f047ddfb0e9b` | write，状态守卫防重复，不是返回原回执的幂等 |
| 审批通过 / 驳回 | `ba1315d64e57` / `5fbf4f7d6c9d` | write，活动任务和流程守卫 |
| 本人查询 | `b1a109e628c7` | read，按本人，最多50条，无全量 total |
| 审核详情 | `77d4ab11d98e` | POST 但为 read，仅活动受派任务，最多200明细 |
| 我的申请单状态分布 | `fb9a0c137bda9408f5cc0a` | read，主表按状态计单，避免明细重复累计 |
| 我的每日申请量 | `a9079625d46f992f9cd2de` | read，按申请日期汇总明细数量，无数据日不补零 |
| 我的部门或产品申请量 | `6f039c5175c0f1682d54cb` | read，原始名称聚合，最多20组，有截断标记 |

统计固定本人范围；`fromDate` 含、`toDate` 不含，严格日期、1～366天、Asia/Shanghai；`reviewState=all/draft/pending/approved/rejected`，第三个 API 另选 department/product。申请量单位升，不等于实际出库或库存。SQL 绑定参数、10秒查询超时，当前仅验证 H2 方言。返回 rows、totalGroups、truncated、单位、指标、期间、范围与口径；totalGroups 不是单据总数。

完整资源与夹具：[资源清单](./p0-testont01-resources.json)、[六接口契约](./p0-pilot-contracts.json)、[统计定义](./p0-statistics-apis.json)、[交互 Schema](./p0-interaction-contract.schema.json)。资源清单是测试期望，不是运行时白名单。

## 3. 未交付能力与旧配置

- 现有业务助手仍使用 `opt-agent-p0-TestOnt01` 五项只读工具和 `appSetUp.optAgent` 固定 ID/摘要名单；[配置快照](./p0-assistant-config.json)只用于迁移对照，不作为新应用模板。
- Node 旧工具集文件为 `locode-www/vendor/claude-lib/apps/web-api/.agent-runtime/runtime-agent-state.json`。P1 移除业务链路依赖，不将文件迁到另一个目录充当新架构。
- 动态 API/页面目录、浏览器缓存和版本失效、页面导航/参数桥接尚待 P1；当前 Node 会话及锁仍为单实例内存，未实现持久恢复。
- P0 只定义导航/查询/结果 Schema（3合法、7非法样例），尚未完成 Surface 渲染、表单、图表、IM Agent/genPage 接线或受控 SQL。
- 保存可能产生重复新单据；本人前50条查询不是精确回执；任务消失不能证明审批通过或驳回。P2 必须补精确授权结果查询与幂等/查证，UNKNOWN 不重放，助手写入继续关闭。
- 已通过真实批准/驳回业务流程，不因文档整理、代码同步或 P1 开始再次创建申请。历史样本与执行记录在[契约验收](./acceptance/p0-contracts-2026-09-16.json)。
- 持久化框架默认跳过 null 字段；清空字段需显式指定列。非空但不完整 extProps 会整体替换原 JSON，保存前应构造完整预期对象，不能臆加“null 覆盖”修复。
- 一次常驻复验发生 Java 身份检查延迟超过 Node 5秒超时导致503，随后恢复；根因未确认，没有放宽鉴权或宣称压测通过。

## 4. 开发环境与恢复

Windows 用户级 `LOCODE_APP_HOME=D:\projects\RunData\locodeHome` 已设置，Java 通过 application.yaml 默认解析；不传 `--framework.app.home` 覆盖。旧 `target/ontology-runtime` 的77文件已复制并验哈希，原目录保留为迁移快照。[迁移证据](./acceptance/local-app-home-2026-09-16.json)。数据库现位于该 home 的 `dbs/h2/TestOnt01`；旧快照不含迁移后的业务更新，不能直接切回。

最后验收的 Java 包为 `locode-background-apis/target/locode-background-apis-p0-definition.jar`，8080；Node 为 web-api `dist/server.cjs`，3100，前端代理8890。构建摘要及日志记录见常驻证据。后续 master 同步不是部署，P1 启动前重新确认进程、构建和配置，不沿用历史 PID 判断服务。

紧急停用使用平台应用配置接口将 `optAgent.enabled=false`，保留 appSetUp 其他字段；已在途请求另行核对。回退前核对当前配置与备份，保留新业务数据；不能恢复旧授权缺陷的服务后仍启用助手。

## 5. 保留资产及使用方式

`acceptance/` 保留原始验证证据，`rollback/` 保留已发布契约和应用配置的迁移前备份；这些是后续回归、核对和恢复材料，不是运行目录。结构化资产暂不搬动，避免破坏 Java 测试与脚本的相对路径。

| 脚本 | 后续用途 |
| --- | --- |
| `p0-preflight.mjs` | 九接口真实角色目录回归；仓库根目录运行，无业务写入 |
| `p0-readiness-preflight.mjs` | 菜单、发布页、实际待办绑定、一次性页面登录规则及旧配置只读核查；不会将尚未配置的导航样本标为齐备 |
| `p0-statistics-preflight.mjs` | 统计数据、范围与 Schema 回归；根目录运行，无模型调用 |
| `p0-interaction-contract-check.mjs` | 交互契约合法/非法样例校验；根目录运行 |
| `p0-statistics-runtime-preflight.mjs`、`p0-runtime-scope-preflight.mjs`、`p0-readonly-result-preflight.mjs` | 旧 Runtime 行为对照；在 web-api 目录用 `node --import tsx` 执行，P1 需同步改为动态目录断言 |
| `p0-build-pilot-contracts.mjs`、`p0-build-statistics.mjs` | 测试夹具生成；会覆盖本地状态标注，只在更新相应定义时使用 |
| `p0-apply-pilot-contracts.mjs`、`p0-publish-statistics.mjs` | 正式试点工件发布/迁移工具；已经执行过，不能作为启动步骤重复发布 |
| `p0-pilot-business-acceptance.mjs` | 有真实业务写入；保留异常恢复/回归依据，不因同步代码自动重跑 |

旧 `p0-apply-app-policy`、`p0-pin-api-definitions`、`p0-enable-statistics`、`p0-resident-model-smoke` 脚本已随整理删除：它们用于建立固定名单/工具集或依赖过时的两工具假设，与新方向冲突。其证据和配置备份保留，源代码可从 Git 历史找回；新模型验收脚本在 P1 基于动态目录重建。

未来复验记录应注明源码/构建、部署、用户范围、模型调用、业务写入及恢复情况。P0 数字不自动继承为 P1 验收结论。
