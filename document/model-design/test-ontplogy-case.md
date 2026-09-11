# 本体层研发专用测试环境

> 更新：2026-09-11。继承[平台通用测试环境](../platform/测试环境信息.md)的数据库、Redis、登录接口及服务构建/启停方法。本文负责本体角色、租户应用、需求资料、专用测试命令及历史证据。
> 资源由用户提供；“已提供”不表示本轮已登录、检查权限或完成验收。保留现有文件名 test-ontplogy-case.md，避免打断引用。

## 1. 当前租户、应用和待补资源

| 用途 | topUnit | 应用名称 / applicationId | 状态 |
| --- | --- | --- | --- |
| 主测试 | Toftxj8v | 仓库管理系统 / TestOnt01 | 用户已提供，模块 ID 与授权待核对 |
| 同租户跨应用反例 | Toftxj8v | 考勤管理系统 / TestOnt02 | 用户已提供，访问隔离待验证 |
| 另一租户资源 | Txuy9xgj | P5r46zx8 | 用户已提供，仅作为跨租户访问反例；属于已有项目，不用于破坏性测试 |

待实际核对/创建：主测试 moduleId、无本体回归模块、角色 roleCode、实际 userCode、测试业务数据源注册 ID，以及本轮表/API/页面/流程/本体 ID 和版本。资源准备清单见[运行模板](./acceptance/run-manifest.template.json)。不要用应用 ID 代替模块 ID。

`Txuy9xgj / P5r46zx8` 也是历史审批试点所在范围，旧来源模块为 `P5r46zx8_7jFPWQVQThagZUqYdhB9Sg`；其存在不代表已获确认的业务设计，也不代表新主场景应继续使用它。

## 2. 本体专用真实账号

以下登录名和初始测试凭据由用户提供，按原值保留。密码只用于测试登录，不复制到验收报告或运行清单。

| 别名 | username | 测试密码 | 预期用途/权限 |
| --- | --- | --- | --- |
| D | UserD | abc@Loco1 | 开发者：主应用模型/工件管理，不自动具有办理权 |
| A | UserA | abc@Loco1 | 申请人：本人草稿、提交和查询 |
| B | UserB | abc@Loco1 | 审批人：受派任务及其办理数据 |
| U | UserU | abc@Loco1 | 无权用户：可登录，无主测试应用访问权 |
| M | UserM | abc@Loco1 | 管理人员：备用管理场景，不代替 A/B |
| O | UserO | abc@Loco1 | 另一租户人员：跨租户隔离场景 |

主租户另有管理员备用登录：username：codefan password：abc@Loco1。这是用户提供的主租户管理入口，不能据此假定其对另一租户也具有管理权。

D/A/B/U/M 按主租户 Toftxj8v 准备，O 按另一租户 Txuy9xgj 准备；实际成员关系、角色和权限仍须从会话验证，不能凭账号命名认定。UserM/UserO 为原四角色之外的补充账号，不替代职责分离用例。

## 3. testLogin 与就绪核对

当前工作区 AuthController 已列出六个 User 账号，继续使用真实用户名和密码登录。完整构建、重启步骤及接口行为见[平台通用环境](../platform/测试环境信息.md)。本轮只整理文档，未启动新版服务，也未对上述账号做登录验证。

逐个账号独立执行：

1. 向 `POST /sys/auth/testLogin` 发送 username/password/loginSource/topUnit；主租户使用 Toftxj8v，UserO 使用 Txuy9xgj。
2. 从响应建立独立会话，通过 currentUser 核对 userCode，再通过 loginInfo、userPower 核对租户、角色和应用范围。
3. 记录脱敏 userCode/roleCode/可见应用与状态；禁止在角色间共享 token。U 登录成功是认证成功，随后读取主应用应被拒绝。
4. 分别验证模型 discover、实例 read、preview/execute。DEV-07 未就绪前，不将接口缺失当成授权用例已通过。

准备状态：六个真实用户名和两个租户/三个应用已提供；userCode、moduleId、roleCode、受派关系和在线连通性待验证。此状态不修改联合用例的 pending 状态。

## 4. 需求资料与场景选择

用户提供的油料仓库管理需求：[oil-warehouse-mag.docx](./test-case-doc/oil-warehouse-mag.docx)。可采用更简单的仓库入库/出库申请审批场景。该文件是需求参考，不意味着全文已评审或全部范围纳入本轮。

当前[联合验收方案](./ontology-m1-m6-joint-acceptance.md)及[验收基线包](./acceptance/README.md)仍以“申请单＋明细”为最小语义结构；接下来可将其映射为仓库入/出库申请。若加入库存扣减、余额、单位换算或出入库方向等语义，先明确需求与预期，再更新 fixture/hash；不得将旧金额/流程用例通过当成库存业务已验收。

## 5. 本体离线基线与验收入口

### DEV-01 验收 fixture 离线校验

从仓库根目录执行，仅需 Node.js，不连接数据库或启动后台：

```powershell
node document/platform/scripts/validate-ontology-acceptance-fixture.mjs
node --test document/platform/scripts/validate-ontology-acceptance-fixture.test.mjs
```

第一条输出 fixtureSha256、两条旅程和统计金额校验结果，错误返回非零退出码；第二条包含正常及破坏性数据的 10 项回归。本轮全部通过，仅证明测试输入/预期一致。真实业务执行仍待开发和联合验收。数据与账号资源模板见[验收基线包](./acceptance/README.md)，真实用户名已由用户提供，userCode 和实际授权仍待登录核对，模板 userCode 暂保留 null。

联合验收的需求、主路径、分支、覆盖矩阵和退出标准见[本体层 M1～M6 联合验收方案](./ontology-m1-m6-joint-acceptance.md)。本文维护本体专用测试命令；服务启动方法统一引用平台通用环境，用例状态由验收记录维护。现有 HTTP/MCP 冒烟和隔离流程测试只作为联合验收前置证据，不等于双账号、独立业务表、生成工件和本体受控执行已全部验收。新增联合执行脚本将在开发就绪后补入，当前不提供尚未实现的命令。


## 6. 历史脚本与新环境的区别

- `Run-OntologyTests.ps1` 仍从平台通用环境读取数据库配置。`-LiveSources` 的部分测试针对历史试点，不能用它证明 TestOnt01 已完成验收。
- `ontology-http-mcp-smoke.mjs` 仍固定到历史租户 Txuy9xgj 和应用 P5r46zx8，并使用平台通用账号。它不是六账号或 TestOnt01 的新环境验证脚本。
- `ontology-isolated-approval.mjs` 使用平台通用账号及历史租户，写操作会创建/操作旧隔离场景；下面命令保留作历史复现说明，不用于自动部署新主应用。新场景准备应使用独立运行清单和状态文件。
- 本轮不改写上述脚本的作用域、账号或历史恢复文件，避免已有只读检查变成对新应用的写入。后续多账号联合入口需显式绑定账号与资源后再启用。
- 已提供 P5r46zx8 作为跨租户反例，不新增对该真实开发项目的写测试；失败注入和清理只对新运行登记的隔离资源执行。

以下专用命令均从仓库根目录运行；通用服务启动、停止和网络检查回到平台环境文档。历史结果保留原日期和原目标范围，不作为当前环境实时状态。

## 7. 本体 Java 自动化测试

仓库现在已有本体 JUnit 测试，早期“mvn test 无实际测试”的说明不再适用于本体模块。可复用入口是 [Run-OntologyTests.ps1](../platform/scripts/Run-OntologyTests.ps1)，从平台通用测试环境文档读取数据库配置，运行结束恢复原环境变量，不输出密码。

```powershell
# 本地/H2：无须启动 Spring Boot；MySQL 与在线来源用例预期跳过
& ./document/platform/scripts/Run-OntologyTests.ps1

# 完整本体测试：加入专用 MySQL test 库和开发库只读来源检查
& ./document/platform/scripts/Run-OntologyTests.ps1 -MySql -LiveSources

# 快速检查来源工件与发布门禁（不是完整数据库闭环）
& ./document/platform/scripts/Run-OntologyTests.ps1 -LiveSources `
    -Tests 'OntologyPilotSourceTest,OntologyCloseoutTest'
```

如果 Maven 不在 PATH，追加 `-Maven 'C:\develop\maven-3.9.8\bin\mvn.cmd'`。修改测试代码前需先完成 core 依赖安装；测试日志与报告见 `locode-platform-core/target/surefire-reports/`，检查 Tests run、Failures、Errors、Skipped。

`-MySql` 只接受名为 `test` 的专用库，测试创建随机 `ont_test_*` 表并在结束清理；不能替换为开发库。`-LiveSources` 只读开发库中的表/API/页面/流程元数据，不执行审批保存、发起或提交。业务试点自动化中的业务确认与权限主体是模拟值，不代表业务方确认。

## 8. 历史试点真实 HTTP / MCP 联调

可复用入口是 [ontology-http-mcp-smoke.mjs](../platform/scripts/ontology-http-mcp-smoke.mjs)。历史脚本仍读取平台通用测试环境的通用账号，调用 `/sys/auth/testLogin`，会话 token 仅在内存中使用。默认目标是本机 `/apis`，试点应用 `P5r46zx8`、模块 `P5r46zx8_7jFPWQVQThagZUqYdhB9Sg`。

```powershell
# 只验证真实登录、匿名拒绝、草稿、组版本、诊断和现有发布快照
node document/platform/scripts/ontology-http-mcp-smoke.mjs --http-only

# HTTP + MCP：需要先准备下述 workspace 依赖
node document/platform/scripts/ontology-http-mcp-smoke.mjs
```

运行完整 MCP 前，在已安装 workspace 依赖的基础上构建本地依赖包：

```powershell
# 首次缺少 node_modules 时，在 locode-www 中按仓库既有 pnpm 安装流程准备依赖
node locode-www/node_modules/typescript/bin/tsc -p locode-www/packages/schema/tsconfig.json
if ($LASTEXITCODE -ne 0) { throw 'schema 构建失败' }
node locode-www/packages/locode-skills/scripts/prepare-package.mjs
if ($LASTEXITCODE -ne 0) { throw 'skills 包构建失败' }
node document/platform/scripts/ontology-http-mcp-smoke.mjs
```

脚本通过 stdio 启动 MCP，检查工具列表并实际调用 `ontology_validate`、`ontology_summary`，完成后关闭 MCP 子进程。脚本输出 HTTP 路径/状态/耗时和 MCP 阶段提示，单次 HTTP 请求及 MCP 工具调用最长等待 300 秒；VPN/开发库较慢时整个流程可能需要数分钟。结果保存为 `locode-platform-core/target/ontology-http-mcp-smoke.json`；`passed=true` 且进程退出码 0 表示该冒烟流程成功，**不表示语义诊断已清零**。这些检查不发布本体、不执行业务写入，登录本身会产生正常会话和审计记录。可用 `ONTOLOGY_HTTP_BASE` 覆盖本机 API 根地址，但应只指向已授权测试环境。

## 9. 本体常见问题与验收边界

- 登录超时：先检查 VPN 与 Redis 31729；2026-09-10 曾因 VPN 断开导致会话保存停在 Lettuce `hMSet`。恢复网络后重新登录，不复用失败响应中的会话。如果 Redis 恢复但 Hikari/MySQL 旧连接仍阻塞，可在确认在途写请求结果后重启本次测试后端；保存请求超时必须先读回版本和内容，不能盲目重复提交。端口通只证明 TCP 可达，最终以登录及受保护接口通过为准。
- 8080 已有监听：核对 PID 和启动 jar，复用现有服务或按平台通用环境的步骤停止；不要直接杀全部 java 进程。
- 后台行为还是旧代码：先 `mvn install` 安装 core，再重新打包/启动后台；单独启动后台不会自动更新仓库外模块依赖。
- MCP 报 workspace 包缺失：检查 `@shenbi/schema`、`@locode2/skills` 构建产物；不要把工具加载成功当成实际工具调用成功。
- 诊断 `ONT-SEM-102` 表示没有动作/投影引用，`ONT-SEM-103` 表示 inferred 尚未确认。不能批量改为 verified 来通过发布门禁；逐对象处理见 [454条诊断审阅清单](./m0/ontology-diagnostic-review.md)。
- HTTP/MCP 通过证明真实登录、定义读取和工具链可用；完整审批业务执行、角色授权口径、实体边界与关系基数仍需各自验收。最新实测结论见 [M1/M2 收尾结果](./m1-m2-closeout-results.md)。

## 10. 历史实测基线（原试点）

2026-09-10：草稿从 revision 2 保存到 revision 3，HTTP 复验诊断由 454 降至 451（`ONT-SEM-102`=224、`ONT-SEM-103`=227，0 error），未发布。新增脚本入口实跑 8 个来源/发布门禁用例全部通过。剩余诊断及业务确认不因技术测试通过而自动关闭。

最终复用脚本完整实跑通过：真实登录 HTTP 200/code=0、匿名访问 HTTP 401、草稿 revision=3、校验 451 条；MCP 初始化及工具列表成功，ontology_validate / ontology_summary 均 isError=false，脚本 passed=true、退出码 0。现有已发布版本仍为 2。

## 11. 历史业务确认：只读汇总核查（2026-09-10）

平台开发库与审批业务库是不同资源。业务表 OPT_BASE_INFO / OPT_APPLY_INFO 位于平台登记的 Oracle 资源中，不应在平台 MySQL 查不到表时判断它们不存在。

```powershell
$env:JAVA_HOME='C:\develop\java\jdk17'
./document/platform/scripts/Run-OntologyTests.ps1 -LiveSources `
  -Maven C:\develop\maven-3.9.8\bin\mvn.cmd `
  -JdbcDriverJar D:/appdata/maven3/repo/com/oracle/ojdbc6/11.2.0.4/ojdbc6-11.2.0.4.jar `
  -Tests 'OntologyPilotBusinessEvidenceTest'
```

驱动路径按本机 Maven 仓库调整，复用后台已有驱动，不改应用依赖。测试从平台通用测试环境文档读取平台库连接，再在内存中读取已登记业务资源连接信息；只执行元数据和汇总 SELECT，设置只读及查询超时，不输出凭据或申请人明细。多测试类参数必须用引号包住逗号列表。

报告在 `locode-platform-core/target/ontology-business-review-evidence.json`。必须检查 `cardinalityEvidence`：只有 `aggregate-observed-not-business-confirmed` 表示拿到汇总，仍不代表业务确认；`unknown-*` 表示未完成。采集器退出成功仅表示产出了报告。2026-09-10 最后一次业务资源连接结果为 SQLState 08006 / Oracle 17002，尚未取得基数/状态分布；不要据此确认一对一。来源工件复核可独立运行 `OntologyPilotSourceTest`。

M3 离线工具链回归：在 `locode-www/vendor/claude-lib/packages/locode-mcp` 运行 `node --import tsx --test test/ontology.test.ts test/runtimeTools.test.ts test/outputSanitizer.test.ts`。类型检查若缺 runtime/browser 声明，先在 locode-www 用本地 tsc 构建 `vendor/claude-lib/packages/core/tsconfig.json` 与 `vendor/claude-lib/packages/node/tsconfig.json`，再检查 MCP 包；无需为此更改业务源码。

补充（2026-09-10 用户确认）：上述 Oracle 当前不可连接，商务厅现有工作流设计也尚未确认，项目仍在开发中。本轮停止重试；只读汇总命令留作环境恢复后的参考，不作为当前 M3 开发前置步骤。来源工件测试成功不代表业务流程验收。


## 12. 阶段5本体映射与 DDE 集成回归

本组使用 `document/BestPractice/阶段5-流程业务集成` 的三表和 DDE 模板；不依赖商务厅 Oracle。先在仓库根目录配置 Java 17，再执行：

```powershell
$env:JAVA_HOME = 'C:\develop\java\jdk17'
# 离线：本体映射、草稿发布、来源漂移和上下文权限；MySQL 分支跳过
./document/platform/scripts/Run-OntologyTests.ps1 -Tests 'OntologyStage5IntegrationTest'
# 联网：自动从平台通用测试环境文档读取专用 test 库，同时执行三个 DDE demo 和 H2/MySQL 本体集成
./document/platform/scripts/Run-OntologyTests.ps1 -Stage5
# 可用 -Maven 'C:\develop\maven-3.9.8\bin\mvn.cmd' 指定 Maven
```

`-Stage5` 临时设置并恢复 DDE/本体测试环境变量，限制目标为 MySQL `test` 库，设置连接/读取超时。DDE 使用 `biz_flow_info_test`、`biz_flow_task_test`、`biz_flow_opt_log_test` 固定表，禁止同名测试并发；日志测试初始化重置自增序列，避免上次连接中断后遗留表引起误报。本体测试使用随机 `ont_test_*` 前缀并在 finally 清理。网络失败时仍可能留下测试表，应先确认无其他测试占用后清理。

fixture 位于 `locode-platform-core/src/test/resources/ontology/stage5-integration-pilot.json`，保留 inferred 候选，并通过 SHA-256 校验引用的 DDL/模板；样例源文件变化须评审并更新映射和哈希。测试仅在隔离库中模拟评审，不代表真实业务批准或 Agent 写授权。DDE demo 模拟流程事件/查询，不等于真实审批引擎、页面、登录 HTTP/MCP 的端到端验收。结果详见 `document/model-design/m1-m2-stage5-validation-plan.md`。


阶段5最近复验：2026-09-11 06:28，执行上述 `-Stage5` 命令，10/10 通过（DDE 8 项，H2/MySQL 本体集成各 1 项），0 失败、错误、跳过；耗时 3 分 24 秒。运行日志：`locode-platform-core/target/ontology-stage5-network-retry.log`。本次包含真实 MySQL 读写及测试清理，但不包含真实登录 HTTP/MCP 和完整审批业务执行。


2026-09-11 过程记录：真实登录 HTTP/MCP 与业务闭环曾暂缓；网络恢复后已按隔离场景完成复验。最终状态见本文件后续“隔离申请审批真实 HTTP 复验”及本轮最终结果，剩余项目见研发计划 `ACC-ONTO-001～006`。


## 13. 历史隔离申请审批真实 HTTP 复验（2026-09-11）

用户已授权建立隔离测试场景。入口 `document/platform/scripts/ontology-isolated-approval.mjs` 从平台通用测试环境文档读取通用测试登录信息，凭据只用于内存会话。独立应用 `ot4eab7f`，模块 `6VbL4PzFQLm6tgO-6wzQwA`，流程 `ontf4eab7f856179` v1，实例 `onti4eab7f856179`。不涉及商务厅或 Oracle。

```powershell
# 新场景按序运行；当前场景已完成，不再次 start 或重复提交
node document/platform/scripts/ontology-isolated-approval.mjs provision
node document/platform/scripts/ontology-isolated-approval.mjs publish
node document/platform/scripts/ontology-isolated-approval.mjs start
node document/platform/scripts/ontology-isolated-approval.mjs submit-request
node document/platform/scripts/ontology-isolated-approval.mjs approve
# 可重复读回既有实例并断言结果
node document/platform/scripts/ontology-isolated-approval.mjs verify
# 禁用测试流程，保留定义/实例/审批证据供复查
node document/platform/scripts/ontology-isolated-approval.mjs disable
```

报告/恢复状态保存在 `locode-platform-core/target/ontology-isolated-approval.json`，不含 token/密码。实例 ID 在创建请求前保存；写超时后必须先 inspect 读回，不能删除状态文件后盲目重跑。本脚本仅服务本次隔离场景，不是通用流程部署工具；不将测试资产自动转为正式业务。

申请数据由流程变量 requestTitle/testRunId/requestStatus 承载，实例 flowOptId 关联测试申请标识；本次没有独立业务表或页面。使用同一真实测试账号分别处理申请与审批，关闭审批 dedup，以确保真实提交审批步骤。验收断言包括 instState=C、活动节点/待办=0、审批节点 tag=agree、requestStatus=approved、审批结果变量=agree 及流程日志可读。双账号职责分离、浏览器页面、外部业务表/API 联动仍需独立联合验收。


打包补充：仅更新 core 时，后台普通增量 package 可能复用旧 jar，导致 BOOT-INF/lib 仍是旧 core。必须传 `-Dmaven.jar.forceCreation=true`（或在保留日志/PID 后 clean package）；本次已核对后台 jar 中的 core 与 core/target 构建产物逐字节一致。测试报告不能仅依据 Maven BUILD SUCCESS 推断当前后台已加载最新依赖。


本轮最终结果（2026-09-11）：HTTP/MCP passed=true；隔离审批 passed=true，实例完成、待办/活动节点为 0、结果 agree、流程日志 3 条。流程已禁用，实例保留。修复流程日志查询的租户/模块参数混用，并显式返回最近 200 条；更大范围走系统日志分页接口。详细证据和剩余验收边界见 `document/model-design/m1-m2-stage5-validation-plan.md` 的最新复验结果。

M3 Meta/Schema/Context 复验：后台提供 `/app/ontology/meta/schema|object-types|actions|functions|policies` 和 `/app/ontology/context/scope/{applicationId}/{moduleId}`，MCP 提供 `ontology_schema` 与 `ontology_scope`。执行 `ontology-http-mcp-smoke.mjs` 会检查五个 HTTP Meta 接口、作用域发现、七个本体工具，以及 schema/scope/validate/summary 的真实调用；summary 必须与 scope 的本体 ID、版本和来源依赖 hash 一致。Preview URL 带 `moduleId` 时，浏览器 Agent 自动使用该模块范围。离线文件校验命令：

```powershell
node locode-www/skills/locode-ontology/scripts/validate-ontology-json.mjs `
  document/model-design/m0/approval-pilot.ontology.json `
  --schema document/model-design/ontology-schema-v1.json
```

离线脚本只验证 JSON Schema；完整语义和来源校验仍运行后端 `ontology_validate`。官方 skill quick_validate 需要本机 Python 安装 PyYAML；缺少该依赖时使用 locode-skills 的打包、资源读取与行为测试，不要把 quick_validate 的环境失败误记为技能内容失败。

2026-09-11 M3 上下文复验：强制重打包并重启后台后，真实登录 HTTP/MCP 冒烟 `passed=true`。模块 scope 发现 1 个发布本体，存储 ID 为 `p5r46zx87jfpwqvqthagzuqydhb9sg`、版本 2；summary 返回相同 ID、版本和来源依赖 hash。当前后台 PID 由 `locode-background-apis/target/ontology-runtime/backend.pid` 记录，测试时不要依赖文档中的固定 PID。

## 14. M3 设计模式与本体工具离线回归（2026-09-11）

提交范围说明：本次先提交验收文档与 fixture 校验脚本；以下设计模式新增测试及 M3 分页实现仍是工作区变更，需取得后续对应代码提交后，才能在独立检出中完整复现此节结果。

从仓库根目录执行，要求已有工作区依赖安装完成：

```powershell
Push-Location locode-www/vendor/claude-lib/packages/locode-mcp
node --import tsx --test test/ontology.test.ts test/runtimeTools.test.ts
node --import tsx --test --test-name-pattern="all application-scoped MCP tools expose applicationId" test/artifactService.test.ts
node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit
Pop-Location
Push-Location locode-www/vendor/claude-lib/packages/locode-bridge
node --import tsx --test test/ontologyDesignMode.test.ts
node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit
Pop-Location
```

本轮分别通过 16、1、1 项测试及两个包的类型检查。用例验证设计模式可发现七个只读本体工具，以及非法显式 moduleId 在联网前被拒绝；无需启动后端或连接数据库。类型检查复用当前安装的依赖与构建产物，不替代全工作区构建。真实浏览器 Agent 调用仍在最终集中验收中执行。
