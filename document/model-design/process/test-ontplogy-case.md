# 本体层研发专用测试环境

## 2026-09-13 P2 启动增量（历史资源修复记录）

P1 开发及技术验收已完成，P2 已启动。经真实元数据核对和 UserD workspace 提交，恢复油料演示 ER 文档内两表、13 列和一条关系；`oilOutboundReview / TestOnt01_common` 校验现为 **0 error、18 warning**。模型仍是修订 4，未代签批准；下方 P1 的 16 条 error 为修复前历史结果。修复范围、文档 ID、验证和复验命令见 [P2 来源修复记录](../acceptance/ontology-p2-source-results.md)。此修复已经执行，不重复运行迁移或覆盖当前表设计。

## 2026-09-13 当前分支登录复验

P1 收尾复验：六账号登录、身份、租户及 workspace 权限预检通过；草稿校验接口正常返回，现有业务模型仍有 16 条来源绑定 error。此前 11:18 的校验请求超时为历史失败，本次来源查询单请求内复用后重试通过，但不宣称全部网络超时根因已排除。

本机已先安装 core，再重新打包并启动 `feature/ontology` 后台；后台 jar 内嵌 core 的 SHA256 与本地构建一致。六账号 UserD/A/B/U/M/O 分别通过 testLogin、currentUser、loginInfo、userPower，租户与本文约定一致。UserD 可读取 TestOnt01 workspace；A/B/U/M/O 均返回业务 code=403（HTTP 200），不能仅根据 HTTP 状态判断授权成功。

只读复验入口（仓库根目录）：`node document/model-design/scripts/ontology-file-http-preflight.mjs`。默认访问 `http://127.0.0.1:8080/apis`；可用 `ONTOLOGY_HTTP_BASE` 指定授权测试地址。账号从本文读取，token 只驻留内存，报告保存到 `locode-platform-core/target/ontology-file-http-preflight.json`。此脚本只读取模型并调用校验，不保存、批准或发布业务模型。

本次读取 `oilOutboundReview / TestOnt01_common` 草稿修订 4，得到 **16 条 error**，因此尚不具备设计评审通过条件；模型目录内创建、保存/重开及过期修订写入拒绝已验收；完整业务闭环与真实业务签认仍待 P2/P3。当前进度仍统一维护在开发计划第 4 节。

前端使用 `apps/locode-shell`，启动器参数为 `-localhost --host 0.0.0.0 --port 5173 --strictPort`，连接本机后台。当前仓库 `-local` 实际指向其他机器，不用于此次本机联调。页面地址 `http://localhost:5173/`；局域网访问使用本机实际 IP。后台 PID 和前端启动器 PID 分别写入 `locode-background-apis/target/ontology-runtime/backend.pid`、`frontend.pid`，不要复用历史 PID。

> **2026-09-13 承接说明**：当前范围以 [开发计划第4节](./ontology-development-plan.md#milestone-progress) 为准。下文 2026-09-11 的测试结果、PID、端口和 M3～M6 待办属于历史记录。本轮已重新部署 feature/ontology 后台和前端，8080/5173 保持运行；实际 PID 以 target 中 pid 文件和端口检查为准。旧模型批准已因迁移失效；复用脚本前核对当前模块/文档 ID、目录与 A/M 授权，固定通用模块为 `applicationId_common`，不得靠目录推导权限。现有账号资料和业务规则继续保留；独立运行时相关测试不纳入本期计划，既有 DDE/流程测试仍用于生成质量和业务验收。

> 更新：2026-09-11。继承[平台通用测试环境](../../platform/Description/测试环境信息.md)的数据库、Redis、登录接口及服务构建/启停方法。本文负责本体角色、租户应用、需求资料、专用测试命令及历史证据。
> 资源由用户提供；最新登录与角色实测见第 15 节。“已提供”与“已验证”分别记录，不代表业务闭环已验收。保留现有文件名 test-ontplogy-case.md，避免打断引用。


P1 可写验收入口（仓库根目录）：`node document/model-design/scripts/ontology-p1-file-acceptance.mjs`。使用本文 UserD/UserU，经 `testLogin` 登录；无目录时建立“P1 文件验收”目录，创建唯一临时 ontology 分组，通过 workspace 保存并重开，然后验证过期修订拒绝及无权写入拒绝。finally 回收临时模型，目录保留复用。报告写入 `locode-platform-core/target/ontology-p1-file-acceptance.json`，本次 `passed=true, cleanup=true`。失败时先检查清理结果及唯一 group，创建响应不确定时先核实，不能盲目重跑。此命令会写测试库，不批准业务模型，也不执行库存或审批业务。

组件及构建命令：在 `locode-www` 执行 `pnpm --filter @shenbi/editor-plugin-ontology test`、`pnpm --filter @shenbi/editor-plugin-ontology type-check`、`pnpm --filter @shenbi/editor-ui exec vitest run src/ui/JsonDocumentEditor.test.tsx src/hooks/useCanvasDocumentHistory.test.tsx`、`pnpm lint:plugin-context-boundaries` 和 `pnpm --filter @shenbi/locode-shell build`。后台新增定向测试为 `mvn -pl locode-platform-core -am test -Dtest=OntologySourceScopeTest -Dsurefire.failIfNoSpecifiedTests=false -DskipTests=false`，使用 Java 17。平台通用构建/启动步骤继续维护在平台测试环境文档，本文仅记录本体专用命令及资源。

技术验收明细与后续业务待办见 [P1 验收记录](../acceptance/ontology-p1-results.md)。浏览器已验证实际组件及宿主历史；真实登录整页的业务模型签认仍需来源修复后执行，不与 HTTP 文件验收混为一项。

## 1. 当前租户、应用和待补资源

| 用途 | topUnit | 应用名称 / applicationId | 状态 |
| --- | --- | --- | --- |
| 主测试 | Toftxj8v | 仓库管理系统 / TestOnt01 | 用户已提供，模块 ID 与授权待核对 |
| 同租户跨应用反例 | Toftxj8v | 考勤管理系统 / TestOnt02 | 用户已提供，访问隔离待验证 |
| 另一租户资源 | Txuy9xgj | P5r46zx8 | 用户已提供，仅作为跨租户访问反例；属于已有项目，不用于破坏性测试 |

待实际核对/创建：主测试 moduleId、无本体回归模块、角色 roleCode、实际 userCode、测试业务数据源注册 ID，以及本轮表/API/页面/流程/本体 ID 和版本。资源准备清单见[运行模板](../acceptance/run-manifest.template.json)。不要用应用 ID 代替模块 ID。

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

当前工作区 AuthController 已列出六个 User 账号，继续使用真实用户名和密码登录。完整构建、重启步骤及接口行为见[平台通用环境](../../platform/Description/测试环境信息.md)。文档整理时未启动新版服务；随后已使用现有运行服务完成六账号登录和角色范围检查，结果见第 15 节。该检查不证明运行服务已加载所有工作区修改。

逐个账号独立执行：

1. 向 `POST /sys/auth/testLogin` 发送 username/password/loginSource/topUnit；主租户使用 Toftxj8v，UserO 使用 Txuy9xgj。
2. 从响应建立独立会话，通过 currentUser 核对 userCode，再通过 loginInfo、userPower 核对租户、角色和应用范围。
3. 记录脱敏 userCode/roleCode/可见应用与状态；禁止在角色间共享 token。U 登录成功是认证成功，随后读取主应用应被拒绝。
4. 分别验证模型 discover、实例 read、preview/execute。DEV-07 未就绪前，不将接口缺失当成授权用例已通过。

准备状态：六账号 userCode、主应用现有模块和两个业务 roleCode 已核对（第 15 节）；实际受派关系、业务 API 权限及无本体回归模块仍待后续准备。联合用例保持 pending，角色准备仅作前置证据。

## 4. 需求资料与场景选择

用户提供的油料仓库管理需求：[oil-warehouse-mag.docx](../test-case-doc/oil-warehouse-mag.docx)。可采用更简单的仓库入库/出库申请审批场景。该文件是需求参考，不意味着全文已评审或全部范围纳入本轮。

当前[联合验收方案](./ontology-m1-m6-joint-acceptance.md)及[验收基线包](../acceptance/README.md)仍以“申请单＋明细”为最小语义结构；接下来可将其映射为仓库入/出库申请。若加入库存扣减、余额、单位换算或出入库方向等语义，先明确需求与预期，再更新 fixture/hash；不得将旧金额/流程用例通过当成库存业务已验收。

## 5. 本体离线基线与验收入口

### DEV-01 验收 fixture 离线校验

从仓库根目录执行，仅需 Node.js，不连接数据库或启动后台：

```powershell
node document/model-design/scripts/validate-ontology-acceptance-fixture.mjs
node --test document/model-design/scripts/validate-ontology-acceptance-fixture.test.mjs
```

第一条输出 fixtureSha256、两条旅程和统计金额校验结果，错误返回非零退出码；第二条包含正常及破坏性数据的 10 项回归。本轮全部通过，仅证明测试输入/预期一致。真实业务执行仍待开发和联合验收。数据与账号资源模板见[验收基线包](../acceptance/README.md)，真实用户名已由用户提供，userCode 和实际授权仍待登录核对，模板 userCode 暂保留 null。

联合验收的需求、主路径、分支、覆盖矩阵和退出标准见[本体层 M1～M6 联合验收方案](./ontology-m1-m6-joint-acceptance.md)。本文维护本体专用测试命令；服务启动方法统一引用平台通用环境，用例状态由验收记录维护。现有 HTTP/MCP 冒烟和隔离流程测试只作为联合验收前置证据，不等于双账号、独立业务表、生成工件和本体受控执行已全部验收。新增联合执行脚本将在开发就绪后补入，当前不提供尚未实现的命令。


## 6. 历史脚本与新环境的区别

- `Run-OntologyTests.ps1` 仍从平台通用环境读取数据库配置。`-LiveSources` 的部分测试针对历史试点，不能用它证明 TestOnt01 已完成验收。
- `ontology-http-mcp-smoke.mjs` 仍固定到历史租户 Txuy9xgj 和应用 P5r46zx8，并使用平台通用账号。它不是六账号或 TestOnt01 的新环境验证脚本。
- `ontology-isolated-approval.mjs` 使用平台通用账号及历史租户，写操作会创建/操作旧隔离场景；下面命令保留作历史复现说明，不用于自动部署新主应用。新场景准备应使用独立运行清单和状态文件。
- 本轮不改写上述脚本的作用域、账号或历史恢复文件，避免已有只读检查变成对新应用的写入。后续多账号联合入口需显式绑定账号与资源后再启用。
- 已提供 P5r46zx8 作为跨租户反例，不新增对该真实开发项目的写测试；失败注入和清理只对新运行登记的隔离资源执行。

以下专用命令均从仓库根目录运行；通用服务启动、停止和网络检查回到平台环境文档。历史结果保留原日期和原目标范围，不作为当前环境实时状态。

## 7. 本体 Java 自动化测试

仓库现在已有本体 JUnit 测试，早期“mvn test 无实际测试”的说明不再适用于本体模块。可复用入口是 [Run-OntologyTests.ps1](../scripts/Run-OntologyTests.ps1)，从平台通用测试环境文档读取数据库配置，运行结束恢复原环境变量，不输出密码。

```powershell
# 本地/H2：无须启动 Spring Boot；MySQL 与在线来源用例预期跳过
& ./document/model-design/scripts/Run-OntologyTests.ps1

# 完整本体测试：加入专用 MySQL test 库和开发库只读来源检查
& ./document/model-design/scripts/Run-OntologyTests.ps1 -MySql -LiveSources

# 快速检查来源工件与发布门禁（不是完整数据库闭环）
& ./document/model-design/scripts/Run-OntologyTests.ps1 -LiveSources `
    -Tests 'OntologyPilotSourceTest,OntologyCloseoutTest'
```

如果 Maven 不在 PATH，追加 `-Maven 'C:\develop\maven-3.9.8\bin\mvn.cmd'`。修改测试代码前需先完成 core 依赖安装；测试日志与报告见 `locode-platform-core/target/surefire-reports/`，检查 Tests run、Failures、Errors、Skipped。

`-MySql` 只接受名为 `test` 的专用库，测试创建随机 `ont_test_*` 表并在结束清理；不能替换为开发库。`-LiveSources` 只读开发库中的表/API/页面/流程元数据，不执行审批保存、发起或提交。业务试点自动化中的业务确认与权限主体是模拟值，不代表业务方确认。

## 8. 历史试点真实 HTTP / MCP 联调

可复用入口是 [ontology-http-mcp-smoke.mjs](../scripts/ontology-http-mcp-smoke.mjs)。历史脚本仍读取平台通用测试环境的通用账号，调用 `/sys/auth/testLogin`，会话 token 仅在内存中使用。默认目标是本机 `/apis`，试点应用 `P5r46zx8`、模块 `P5r46zx8_7jFPWQVQThagZUqYdhB9Sg`。

```powershell
# 只验证真实登录、匿名拒绝、草稿、组版本、诊断和现有发布快照
node document/model-design/scripts/ontology-http-mcp-smoke.mjs --http-only

# HTTP + MCP：需要先准备下述 workspace 依赖
node document/model-design/scripts/ontology-http-mcp-smoke.mjs
```

运行完整 MCP 前，在已安装 workspace 依赖的基础上构建本地依赖包：

```powershell
# 首次缺少 node_modules 时，在 locode-www 中按仓库既有 pnpm 安装流程准备依赖
node locode-www/node_modules/typescript/bin/tsc -p locode-www/packages/schema/tsconfig.json
if ($LASTEXITCODE -ne 0) { throw 'schema 构建失败' }
node locode-www/packages/locode-skills/scripts/prepare-package.mjs
if ($LASTEXITCODE -ne 0) { throw 'skills 包构建失败' }
node document/model-design/scripts/ontology-http-mcp-smoke.mjs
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
./document/model-design/scripts/Run-OntologyTests.ps1 -LiveSources `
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
./document/model-design/scripts/Run-OntologyTests.ps1 -Tests 'OntologyStage5IntegrationTest'
# 联网：自动从平台通用测试环境文档读取专用 test 库，同时执行三个 DDE demo 和 H2/MySQL 本体集成
./document/model-design/scripts/Run-OntologyTests.ps1 -Stage5
# 可用 -Maven 'C:\develop\maven-3.9.8\bin\mvn.cmd' 指定 Maven
```

`-Stage5` 临时设置并恢复 DDE/本体测试环境变量，限制目标为 MySQL `test` 库，设置连接/读取超时。DDE 使用 `biz_flow_info_test`、`biz_flow_task_test`、`biz_flow_opt_log_test` 固定表，禁止同名测试并发；日志测试初始化重置自增序列，避免上次连接中断后遗留表引起误报。本体测试使用随机 `ont_test_*` 前缀并在 finally 清理。网络失败时仍可能留下测试表，应先确认无其他测试占用后清理。

fixture 位于 `locode-platform-core/src/test/resources/ontology/stage5-integration-pilot.json`，保留 inferred 候选，并通过 SHA-256 校验引用的 DDL/模板；样例源文件变化须评审并更新映射和哈希。测试仅在隔离库中模拟评审，不代表真实业务批准或 Agent 写授权。DDE demo 模拟流程事件/查询，不等于真实审批引擎、页面、登录 HTTP/MCP 的端到端验收。结果详见 `document/model-design/m1-m2-stage5-validation-plan.md`。


阶段5最近复验：2026-09-11 06:28，执行上述 `-Stage5` 命令，10/10 通过（DDE 8 项，H2/MySQL 本体集成各 1 项），0 失败、错误、跳过；耗时 3 分 24 秒。运行日志：`locode-platform-core/target/ontology-stage5-network-retry.log`。本次包含真实 MySQL 读写及测试清理，但不包含真实登录 HTTP/MCP 和完整审批业务执行。


2026-09-11 过程记录：真实登录 HTTP/MCP 与业务闭环曾暂缓；网络恢复后已按隔离场景完成复验。最终状态见本文件后续“隔离申请审批真实 HTTP 复验”及本轮最终结果，剩余项目见研发计划 `ACC-ONTO-001～006`。


## 13. 历史隔离申请审批真实 HTTP 复验（2026-09-11）

用户已授权建立隔离测试场景。入口 `document/model-design/scripts/ontology-isolated-approval.mjs` 从平台通用测试环境文档读取通用测试登录信息，凭据只用于内存会话。独立应用 `ot4eab7f`，模块 `6VbL4PzFQLm6tgO-6wzQwA`，流程 `ontf4eab7f856179` v1，实例 `onti4eab7f856179`。不涉及商务厅或 Oracle。

```powershell
# 新场景按序运行；当前场景已完成，不再次 start 或重复提交
node document/model-design/scripts/ontology-isolated-approval.mjs provision
node document/model-design/scripts/ontology-isolated-approval.mjs publish
node document/model-design/scripts/ontology-isolated-approval.mjs start
node document/model-design/scripts/ontology-isolated-approval.mjs submit-request
node document/model-design/scripts/ontology-isolated-approval.mjs approve
# 可重复读回既有实例并断言结果
node document/model-design/scripts/ontology-isolated-approval.mjs verify
# 禁用测试流程，保留定义/实例/审批证据供复查
node document/model-design/scripts/ontology-isolated-approval.mjs disable
```

报告/恢复状态保存在 `locode-platform-core/target/ontology-isolated-approval.json`，不含 token/密码。实例 ID 在创建请求前保存；写超时后必须先 inspect 读回，不能删除状态文件后盲目重跑。本脚本仅服务本次隔离场景，不是通用流程部署工具；不将测试资产自动转为正式业务。

申请数据由流程变量 requestTitle/testRunId/requestStatus 承载，实例 flowOptId 关联测试申请标识；本次没有独立业务表或页面。使用同一真实测试账号分别处理申请与审批，关闭审批 dedup，以确保真实提交审批步骤。验收断言包括 instState=C、活动节点/待办=0、审批节点 tag=agree、requestStatus=approved、审批结果变量=agree 及流程日志可读。双账号职责分离、浏览器页面、外部业务表/API 联动仍需独立联合验收。


打包补充：仅更新 core 时，后台普通增量 package 可能复用旧 jar，导致 BOOT-INF/lib 仍是旧 core。必须传 `-Dmaven.jar.forceCreation=true`（或在保留日志/PID 后 clean package）；本次已核对后台 jar 中的 core 与 core/target 构建产物逐字节一致。测试报告不能仅依据 Maven BUILD SUCCESS 推断当前后台已加载最新依赖。


本轮最终结果（2026-09-11）：HTTP/MCP passed=true；隔离审批 passed=true，实例完成、待办/活动节点为 0、结果 agree、流程日志 3 条。流程已禁用，实例保留。修复流程日志查询的租户/模块参数混用，并显式返回最近 200 条；更大范围走系统日志分页接口。详细证据和剩余验收边界见 `document/model-design/m1-m2-stage5-validation-plan.md` 的最新复验结果。

M3 Meta/Schema/Context 复验：后台提供 `/app/ontology/meta/schema|object-types|actions|functions|policies` 和 `/app/ontology/context/scope/{applicationId}/{moduleId}`，MCP 提供 `ontology_schema` 与 `ontology_scope`。执行 `ontology-http-mcp-smoke.mjs` 会检查五个 HTTP Meta 接口、作用域发现、七个本体工具，以及 schema/scope/validate/summary 的真实调用；summary 必须与 scope 的本体 ID、版本和来源依赖 hash 一致。Preview URL 带 `moduleId` 时，浏览器 Agent 自动使用该模块范围。离线文件校验命令：

```powershell
node locode-www/skills/locode-ontology/scripts/validate-ontology-json.mjs `
  document/model-design/m0/approval-pilot.ontology.json `
  --schema locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json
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

## 15. 真实账号与角色准备结果（2026-09-11）

使用 codefan（userCode=Ulu2vldq）的主租户 tenantAdmin 权限，创建并分配两个仅属于 Toftxj8v / TestOnt01 的 S 类应用角色。未授予任何具体业务 API 权限，没有修改其他账号的已有权限。

| 登录名 | 实测 userCode | 主应用权限/本轮变更 |
| --- | --- | --- |
| UserD | Uuxbgvbt | 已有 TestOnt01 manager；另有 TestOnt02 developer，保留原配置，不以 D 验证跨应用拒绝 |
| UserA | Urlk7ejo | 新增“本体验收申请人” Rt1nu6k7tu，重新登录可见 TestOnt01 |
| UserB | Uscubjwi | 新增“本体验收审批人” Rpw57xz326，重新登录可见 TestOnt01 |
| UserU | U5qoqkot | 无主应用权限，保持不授权 |
| UserM | Ugo4divy | 当前无管理组角色和应用权限；仅是备用账号，不据名称认定管理员 |
| UserO | Uvybypyd | 可在 Txuy9xgj 建立登录会话，当前无应用权限；拒绝主应用访问，不代表已验证本租户应用正向访问 |

主应用已有模块：应用入口 qVf4fHTjSK-Y-rqzIcItBw、通用模块 ijMR5mihToOJWwyoEmzkPA，另外两个内部模块 TestOnt01_files/TestOnt01_flow 保留。当前选通用模块做只读 scope 探测，不写本体或业务数据。D/A/B 返回主应用 scope，U/M/O 拒绝（403），6/6 通过。它验证的是定义入口范围，不是对象实例读权限或业务执行权限。

可复用入口 [prepare-ontology-test-roles.mjs](../scripts/prepare-ontology-test-roles.mjs)：

```powershell
# 默认只读：分别登录六个账号、盘点角色、检查已有角色分配及 scope 访问
node document/model-design/scripts/prepare-ontology-test-roles.mjs
# 显式准备：仅补建两个指定角色并分配给 A/B；已有匹配项复用，不授予 API 权限
node document/model-design/scripts/prepare-ontology-test-roles.mjs --apply
```

脚本读取平台通用账号作为 codefan 管理会话，从本文六账号表读取专用登录凭据；凭据/token 仅在内存使用。角色冲突、scope 校验失败或网络错误停止并输出非零退出码；角色尚未创建时默认盘点可正常返回，但 passed=false，不视为环境已准备。超时写请求先重新盘点角色/分配，不盲目重试；脚本不删除/替换已有权限。

脱敏报告：`locode-platform-core/target/ontology-test-role-preparation.json`（最近一次执行覆盖此文件，需留证时先归档）。首次 --apply 创建并分配成功，随后默认模式重新登录验证通过且 operations=[]，未重复写入。

当前无须用户额外提供资料即可继续 DEV-02。后续再准备本体专用/无本体模块、实际业务工件和任务分配；若要启用 UserM 管理正例或 UserO 本租户应用访问正例，需明确它们的预期授权范围，不能自动授予租户管理员。

## 16. DEV-02 发布前技术检查（开发中，未部署）

新增 `POST /app/ontology/draft/publication-preview/{applicationId}/{moduleId}`，要求开发者/管理员权限。结果包含 kind=publication-precheck、status、contentHash（SHA-256）、draftRevisions、reviewer、diagnostics、requiresWarningConfirmation；warning 需确认时附 confirmationToken。返回 ready 仅表示当前技术检查无阻断，不修改草稿、不记录业务批准、不冻结远程实现。

实际 publish 仍重新合并、校验和检查漂移；确认 token 绑定用户、内容及分组修订，变更后不能复用。候选独立载体、语义确认依据及 staged/approved 持久状态尚未完成。该接口未注册为新 MCP 工具，也未重启部署到现有后台。

```powershell
mvn -pl locode-platform-core test '-DskipTests=false' '-Dtest=OntologyPublicationPreviewTest,OntologyCloseoutTest,OntologyContextServiceTest,OntologySecurityTest' -B
```

本轮 22 项通过（其中新增发布预检 4 项），无失败或跳过；覆盖 warning token 兼容、内容/用户/分组变化、inferred 阻断、无写入和访问控制等。不是 HTTP/浏览器新接口验收结果。

## 17. 生成价值切片与上下文更新（2026-09-11）

用户已确认油料场景首轮范围为出库申请单、明细、单据审核和查询，审批通过不扣库存，FIFO/二次校验/库存扣减后续实施。见[生成价值切片](./ontology-generation-first-slice.md)及[原文证据](../acceptance/oil-outbound-source.json)。现有金额 fixture 是独立技术回归，不作为油料数量对账。

full 上下文字段契约修复的后端回归：沿用第 16 节 Maven 命令，23 项通过。新增 required/title/derived/constraints 及可见对象引用的 valueTypes；omittedContractSections 表示仍需额外取得的生成契约。新代码未部署到当前服务，尚无四类生成工件/浏览器对照结果。

候选模型离线校验：

```powershell
node locode-www/skills/locode-ontology/scripts/validate-ontology-json.mjs document/model-design/acceptance/oil-outbound-candidate.ontology.json --schema locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json
```

本轮结构校验通过，候选仍为 inferred，未写库或发布。新增超长枚举预算用例后，上下文回归 9/9 通过；不等于新 HTTP 接口或真实生成收益验收。


## 出库生成切片：本轮更新（2026-09-11）

隔离业务约定见 [首个生成切片 §7](./ontology-generation-first-slice.md)。UserB 固定审核、禁止自审；数量 2 位小数、单位升；取货人与申请人分开。上述规则仅用于隔离验收。

在仓库根目录进入 MCP 包后执行：

```powershell
Set-Location locode-www/vendor/claude-lib/packages/locode-mcp
node --import tsx --test test/ontologyPageDraft.test.ts test/ontologyPageReconcile.test.ts test/ontologyTableDraft.test.ts test/ontologyNumericSchema.test.ts
node --import tsx test/generateOilReviewDrafts.ts
node --import tsx test/discoverOilResources.ts
```

第一条执行离线回归；第二条生成页面 JSON 及报告，不登录；第三条使用通用环境文档中的 codefan 真实登录，读取 TestOnt01 工件及表元数据，不读取业务行。需要已启动本地 8080 后台。

`node --import tsx test/prepareOilTableDrafts.ts` 生成本地数据设计计划；加 `--apply` 创建元数据设计草稿。本轮已执行，创建：

| 表 | tableId | 状态 |
| --- | --- | --- |
| ont_test_outbound_request | jtZcFDT1SZuZgXm5IBgb0Q | 物理隔离测试表已发布，元数据回读通过 |
| ont_test_outbound_line | 72JtPaD5Tj6aTTG7kKdTFw | 物理隔离测试表已发布，元数据回读通过 |

资源为实际绑定的 Pczof9e0:H2。脚本遇到同名表会停止，不覆盖既有设计；创建后不要盲目重跑 `--apply`。报告路径是仓库根目录下 `locode-platform-core/target/ontology-generation/oil-outbound/`，不含登录凭证。

当前 MCP 定向回归 31 项通过，后端 schema/context/security/publication/closeout 回归 26 项通过。仍需真实编辑器、DDE 保存/查询/审核、工作流与业务数据核对；本轮未把这些项目标记通过。新增 scale/unit 上下文尚未部署到运行中的后台。


已追加执行 `node --import tsx test/prepareOilTableDrafts.ts --publish`：仅接受已登记 tableId、匹配所有权标记、单条新建隔离表 SQL；创建草稿和发布分步执行，不允许组合参数。两张表均已发布，结果见 `table-publish-results.json`。日后应先用默认模式检查现状，不重复发布；脚本不做清理或删除。

`node --import tsx test/generateOilProcessDrafts.ts` 生成查询 DDE/审批流程骨架及 `process-draft-report.json`，只在本地输出，不登录、不保存后端流程、不执行查询。先运行 `generateOilReviewDrafts.ts` 创建输出目录。该骨架通过结构校验，仍缺查询权限/办理页/保存提交审核 API，自审拒绝等业务结果尚待实际验证。


## 出库保存链路：当前状态与重跑

本节覆盖此前“未授予 API/仅元数据草稿”的历史状态：两张隔离表已发布，requestLines 关联已登记（5656aMe_Qzu_PBIxOEXJcA）。ontOilSaveV1 已发布，申请人角色 Rt1nu6k7tu 具有该接口权限；审批人角色仍未授予保存权限。创建 DDE 草稿用 UserD（现有 manager），不是 codefan（本应用仅 projectMember）。脚本从本文的账号表读取密码，不在报告中保存密码或 token。

在前述 MCP 包目录执行：

```powershell
node --import tsx test/generateOilSaveDraft.ts
node --import tsx test/runOilSaveDraft.ts inspect
node --import tsx test/runOilSaveDraft.ts verify-applicant
node --import tsx test/runOilSaveDraft.ts denied
node --import tsx test/runOilSaveDraft.ts rollback
```

- generateOilSaveDraft：本地生成保存 DDE、静态校验及后台转换报告；不表示当前部署状态，也不自动改服务端。
- inspect / verify-applicant：核对当前隔离草稿，回读最近一次 UserA 成功调用的主从记录。
- denied：分别建立独立 UserB、UserU、匿名会话，验证未授权访问返回 403/401。
- rollback：以 UserA 调用正式保存 API，使用唯一 AI_TEST_ROLLBACK 标记和超长明细规格，触发存储错误；调用前后检查主从记录均为 0。该模式尝试写入隔离测试数据，不是只读；若失败，应按报告标记核查，脚本不擅自清理。
- applicant：以 UserA 正式保存一张 2.50 升的新申请；每次执行都会创建新样本，随后 verify-applicant 回读。valid 为 UserD 草稿调试样本，verify 回读该样本。
- provision 已执行，不重复创建；update 只更新带本轮标记的草稿；enable-applicant 已执行，会发布保存 API 并配置该接口的申请人角色权限，不作为日常回归命令。
- prepareOilTableDrafts 的 --relation 已执行，重复执行会拒绝同名/同父子关联；日常使用默认模式盘点即可。

保存算子测试使用 `locode-platform-core/src/test/resources/ontology/oil-outbound-save-backend.json`，由 oilSaveGeneration.test.ts 检查它与当前模型生成结果一致。后端定向测试可追加 `OilOutboundGeneratedOperatorsTest`；该测试执行真实 Check/Assignment/Map 算子，不是手写业务规则模拟器。

真实执行结果：UserD 调试保存与 UserA 正式保存均成功，分别回读主从各 1 行；超精度被 701 拒绝；UserB/UserU 为 403，匿名为 401；真实明细存储错误后主从均无残留。尚未执行固定 UserB 的审批闭环及页面交互，不得据此标记整体验收通过。底层数据库错误信息映射仍留待后续修复/验收。

最终定向回归：MCP 32/32、后端 30/30 通过；MCP TypeScript 检查通过。以上统计不包含尚未完成的固定 UserB 审批闭环与页面端到端验收。

### 提交审核投影回归（2026-09-11 续）

在 `locode-www/vendor/claude-lib/packages/locode-mcp` 运行：

```powershell
node --import tsx test/generateOilSubmitDraft.ts
node --import tsx --test test/oilSubmitGeneration.test.ts
```

在仓库根运行：

```powershell
mvn -pl locode-platform-core '-Dtest=OilOutboundSubmitProjectionTest' '-DskipTests=false' test -B
```

结果：Node 1/1、Java 4/4 通过。仅生成本地未发布草稿，不登录、不写业务库、不创建流程。Java 使用 `oil-outbound-submit-backend.json` 执行真实 DDE 表达式、参数解析与 Map 算子；Node 确保 fixture 与当前模型生成图一致。并发提交/跨资源一致性/审批回写/办理页仍未实现，报告 runnable=false。界面仍为 M0.1，不能用 Studio 当前展示判断生成和后端联调是否已经完成。

### 条件提交 SQL 回归（2026-09-11 续）

M3 模块发现分页定向回归：仓库根执行 `mvn -pl locode-platform-core '-Dtest=OntologyScopePageTest,OntologyContextServiceTest,OntologySecurityTest' '-DskipTests=false' test -B`；MCP 包执行 `node --import tsx --test test/ontology.test.ts test/runtimeTools.test.ts`。本轮均 17/17 通过。部署后 `/app/ontology/context/scope/{applicationId}/{moduleId}` 可传 offset/limit，按 hasMore/nextOffset 继续读取；默认50，上限200。此处是离线测试结果，不是新接口真实 HTTP 验收。

```powershell
mvn -pl locode-platform-core '-Dtest=OilOutboundSubmitProjectionTest,OilOutboundClaimIntegrationTest' '-DskipTests=false' test -B
```

本次 9/9 通过。新增测试使用 JVM 内随机命名 H2 数据库和平台真实 SQL 算子，验证独立连接并发、回滚重试、批次失败回滚及统一 `{affectedRows, sql, parameters}` 输出；不需要开发库账号、不修改已运行服务的 H2 数据。本节更新前一节“并发未实现”：条件更新草稿与单库并发已验证，真实 HTTP 并发及跨流程库恢复仍待完成。SQL 节点新版本尚未部署，禁止在旧服务直接发布依赖 affectedRows 的提交草稿。

## 设计评审与候选接口（原 2026-09-11 记录，P1 后收敛）

后端定向回归：

```powershell
mvn -pl locode-platform-core -DskipTests=false '-Dtest=OntologyDesignReviewTest,OntologyPublicationPreviewTest,OntologyCandidateManagerTest,OntologyCandidatePersistenceTest,OntologyDocumentWriteGuardTest,OntologySecurityTest' test -B
```

MCP 包目录 locode-www/vendor/claude-lib/packages/locode-mcp：

```powershell
node --import tsx --test test/ontology.test.ts test/ontologyTransitionDraft.test.ts
```

设计者先读 draft revisions，POST /app/ontology/draft/stage/{applicationId}/{moduleId} 传 expectedRevisions，再 POST 同路径 approve 传返回的 reviewId/contentHash 及 comment。GET 同路径 generation-context 仅返回仍有效的已评审设计。批准是设计评审，不修改 inferred，不等于业务签认或执行授权；测试必须使用隔离模型。

候选 GET/PUT /app/ontology/candidates/{applicationId}/{moduleId}/{candidateId}，PUT 传 baseVersion/category/content/evidence；POST 末尾 /decision 传 baseVersion/contentHash/decision/reason。独立 ontoCandidate 文档不参与 ontology 草稿合并，accepted 不自动导入。

独立动作预检 HTTP/MCP 入口及其专用测试已在 P1 后复审删除；不可继续调用旧 action_preview。模型定义与生成工件的检查使用现有设计校验、DDE/流程接口。

## 2026-09-11 TestOnt01 实际入库基线

用户已明确授权本文件列出的测试项目及开发库写入；后续开发和测试可直接创建、更新所需数据及工件。历史记录中的只读限制不再作为写入前置条件。

通过 UserD 真实登录 HTTP，已将 `acceptance/testont01-requirements.md` 写入 TestOnt01 应用级及通用模块的默认 requirement 文档。内容从原始 docx 提炼，包含原文来源、REQ-01～11、已确认的简化规则和后续范围，不是原文复制。

| 内容 | 平台标识 | 本轮状态 |
| --- | --- | --- |
| 应用需求 | 4fcd92f3a7c4d16327ffe480c0f02704 | 已保存，全文回读一致 |
| 模块需求 | c74f5d4735735ee97e309d2424eed141 | 已保存，全文回读一致 |
| 本体模型 | oilOutboundReview | 草稿 v2，关联需求文档及 SHA256 |
| 申请单页面 | ontOilRequestPageV1 | 草稿已保存，页面定义及数据结构回读一致 |
| 明细页面 | ontOilLinePageV1 | 草稿已保存，页面定义及数据结构回读一致 |
| 保存接口 | ontOilSaveV1 | 草稿已更新，执行定义回读一致；已有发布版本 |
| 提交接口 | ontOilSubmitV1 | 草稿已保存，执行定义回读一致 |
| 查询接口 | ontOilQueryV1 | 草稿已保存，执行定义回读一致 |
| 审核流程 | ontOilReviewV1 | 草稿已保存，流程定义回读一致 |

所属模块：`ijMR5mihToOJWwyoEmzkPA`。证据：`acceptance/testont01-project-sync-report.json`。
“草稿已保存”表示工件确实存在于平台数据库，不表示已发布、可完整执行或通过 M6 验收。审核办理页绑定、结果回写、查询数据范围及申请时间过滤、完整真实业务闭环仍需继续完成。现有首页展示不等于已打开上述草稿页面。

同步脚本位于 `locode-www/vendor/claude-lib/packages/locode-mcp/test/syncOntologyAcceptanceProject.ts`。在该 package 目录运行：

```powershell
node --import tsx test/syncOntologyAcceptanceProject.ts         # 只读检查现有草稿
node --import tsx test/syncOntologyAcceptanceProject.ts --apply # 写入需求、本体和已生成工件并回读
```

依赖已生成的 `locode-platform-core/target/ontology-generation/oil-outbound/` 工件及本地 8080 后台。脚本从本文读取测试账号，令牌只保存在内存；执行报告与覆盖前备份写入上述 target 目录。重复 apply 会更新相同标识并递增本体草稿版本，不新增重复工件；会覆盖这些验收工件的当前草稿，使用前应核对本地生成内容。后续 M6 使用该基线比较有无本体约束时的 Agent 生成结果、需求追踪和业务行为，不能以草稿数量代替验收结论。

## 候选清单接口（2026-09-11，代码待部署）

开发者 GET `/app/ontology/candidates/TestOnt01/ijMR5mihToOJWwyoEmzkPA?offset=0&limit=50`；MCP 工具 `mcp__locode_ontology__candidates`。返回 `candidates/total/offset/limit/returned/hasMore/nextOffset`；清单不携带候选正文和历史，不自动确认候选。授权检查在读取文档之前完成。分页不是快照，候选变化时重新发现并按单条当前 revision/hash 评审。

定向验证：`mvn -pl locode-platform-core test -DskipTests=false -Dtest=OntologyCandidateManagerTest,OntologyCandidatePersistenceTest,OntologyDocumentWriteGuardTest -B`，4/4；MCP package 下 `node --import tsx --test test/ontology.test.ts test/ontologyTransitionDraft.test.ts`，21/21。以上是本地自动化证据，新增接口尚未计入已运行后台的真实登录验证。

## 本体发布评审迁移（2026-09-11，部署后生效）

旧草稿直接 publish 将返回 `ONT-REV-702`。正确顺序为：

1. GET `/app/ontology/draft/revisions/{app}/{module}`。
2. POST `/app/ontology/draft/stage/{app}/{module}`，body `{ "expectedRevisions": 上一步结果 }`。
3. 核对该设计内容后，POST `/app/ontology/draft/approve/{app}/{module}`，body `{ "reviewId": stage返回值, "contentHash": stage返回值, "comment": "具体评审依据" }`。
4. 再进行 publication-preview 和 publish；warning 确认使用评审完成后的当前 token。

不要让旧测试脚本把自动 stage/approve 当作业务签认。技术集成 fixture 中的批准仅用于测试状态机；真实 TestOnt01 仍按已确认需求和生成内容逐项核对。修改根草稿或任一分组后需重新评审。已有发布版本不需要回填评审回执，历史读取不受影响。

## M4 状态转换生成工具（2026-09-11）

`mcp__locode_ontology__transition_draft` 输入：moduleId、lifecycleId、transitionId、binding（serviceId/tableId/tableName）、storedKeyExpression、可选 candidateIds（最多20个且不重复）。必须已有有效设计评审，所选候选须 accepted。结果只包含条件回写片段、评审依据与尚待补齐的执行约束，不会写数据库或发布工件。

定向运行：MCP package 下 `node --import tsx --test test/ontology.test.ts test/ontologyTransitionDraft.test.ts`。最新两组分别13及11项通过；覆盖模拟 HTTP 读上下文、变更拒绝和生成契约，不替代真实会话/业务执行。后端设计评审更新仍需部署后进行真实联合验证。

## 2026-09-11 新后台候选真实 HTTP 验证

core install、后台 forceCreation package 后重启，已核对嵌入 core SHA256 与本地构建一致。PID 仍以后台 target/ontology-runtime/backend.pid 为准，服务保持运行。

MCP package 目录运行 `node --import tsx test/runOntologyCandidateHttp.ts`：读取本文 UserD/UserA 账号，7项真实HTTP检查通过。测试写入 TestOnt01 通用模块候选 `technical-http-review-fixture`，最终标记 deferred，保留审计，不用于业务生成；重复运行按当前revision更新。报告：`acceptance/ontology-candidate-http.json`，运行输出在 core/target/ontology-candidate-http.json。不记录token，不自动评审或发布业务模型。该验证不代表真实MCP协议、Agent推理或业务闭环验收。

## 审批生成与双账号 HTTP 闭环（2026-09-11）

结果及证据统一见 `acceptance/oil-outbound-approval-results.md`。在 `locode-www/vendor/claude-lib/packages/locode-mcp` 目录运行：

```powershell
node --import tsx test/generateOilApprovalDrafts.ts
node --import tsx test/syncOntologyAcceptanceProject.ts --apply --approval-only
node --import tsx test/runOilApprovalHttp.ts provision
node --import tsx test/runOilApprovalHttp.ts verify
```

生成命令更新同意/驳回图及Java测试fixture；同步命令仅更新两个审批草稿，不覆盖需求和已存本体。provision 发布既有只读页面模板、更新/发布本轮流程及3个API，并授权测试角色；重复运行会产生新流程版本，不是只读检查。仅更新API时使用 `publish-apis`，避免重复发布流程。

verify 使用 UserA/UserB 执行新建单据、提交、同意/驳回、重复调用、申请人拒绝及错单据节点拒绝；codefan用于只读业务表回读。每次会新增有标记的测试记录，保留供复核。`inspect`只读上次verify的流程/节点；`recover`只针对上次verify最后一条已完成驳回节点尝试回写，不创建或重新提交审批。各次运行的带时间戳报告留在core/target/ontology-generation/oil-outbound/。

后端回归：`mvn -pl locode-platform-core test -DskipTests=false -Dtest=OilOutboundApprovalExecutionTest -B`（10/10）。前端协议/生成回归：`node --import tsx --test test/ontology.test.ts test/ontologyTransitionDraft.test.ts test/ontologyApprovalDraft.test.ts`（29/29）。本轮后端Java只增加测试，无需重启后台即可加载新发布的DDE/流程定义。页面仅为只读模型模板，正式M6交互方案仍待讨论。
## 申请人查询生成与真实 HTTP 验证（2026-09-11）

结果与边界见 [查询验证说明](../acceptance/oil-outbound-query-results.md)。MCP package目录执行 `node --import tsx test/runOilQueryHttp.ts --apply`，更新并发布TestOnt01既有 `ontOilQueryV1`、授权申请人测试角色，再执行UserA查询与UserB拒绝检查；不新建业务记录。去掉 `--apply` 只生成本地草稿。API参数 `fromDate/toDate` 为后台时区 `yyyy-MM-dd`，起日包含、止日不包含，仅返回有界第一页。

通用引擎回归：先在MCP package运行 `node --import tsx test/generateOntologyQueryFixture.ts`，再在根目录以JDK17运行 `mvn -pl locode-platform-core test -DskipTests=false -Dtest=OntologyQueryExecutionTest -B`（3/3）。Node查询测试 `node --import tsx --test test/ontologyQueryDraft.test.ts`（4/4）。测试不代表M5对象门面、完整翻页或M6交互验收。
## 2026-09-13 P2 追加测试资源

应用与模块继续使用 `TestOnt01 / TestOnt01_common`。已确认模型文档为 `41101b49a3774cfaf6ee57975b2d683c`（修订 5）；查询页面为文件目录 `/出库申请/我的出库申请.page.json`，页面 ID `2329a7bb931e`，依赖 `ontOilQueryV1`。生成及再生成的最后写入为 workspace 修订 18，属于草稿，不能直接视为已发布业务应用。

检查生成结果可使用本文的 UserD 登录和文件入口；多需求文档逆向预览使用有租户开发权限的 codefan：`POST /apis/app/ontology/reverse/preview/TestOnt01/TestOnt01_common?serviceId=Pczof9e0%3AH2`。该接口返回需求候选清单，正文按 docId 另行读取。账号密码和通用服务启动方法沿用原有章节，不在验收记录中复制。

本轮定向复验（MCP 包目录 `locode-www/vendor/claude-lib/packages/locode-mcp`）：

```powershell
node --import tsx --test test/ontologyWorkspace.test.ts test/artifactService.test.ts
node --import tsx --test test/ontologyPageDraft.test.ts test/ontologyPageReconcile.test.ts test/ontologyNumericSchema.test.ts test/ontologyTableDraft.test.ts
node node_modules/typescript/bin/tsc -p tsconfig.json
```

生成证据及尚未覆盖的范围见 [P2 Agent 生成记录](../acceptance/ontology-p2-agent-results.md)，阶段状态仍统一查看开发计划第 4 节。

本轮补充真实 UserD 浏览器验证：通过 `testLogin` 的会话进入已有 bootstrap 入口，模型逻辑图、API/流程编辑器及查询页画布可加载。普通页面画布内容位于 iframe，自动化应检查对应 frame，不能仅检查宿主正文。首次远端文件树加载较慢，可用文件工具栏“刷新”复核。

内嵌 Agent 另依赖 AI Web API（本地默认 3100），不是 8080 的 Java API 服务。2026-09-13 已按用户提供的参数配置 `locode-www/vendor/claude-lib/.env.local` 并启动服务，默认模型 `qwen3.6-plus`；直接健康检查、前端代理和最小上游模型调用均返回 200。环境文件已被 Git 忽略，密钥不写入文档。面板完整生成仍需单独验证。启动方法见通用测试环境的 AI Web API 章节。

### P2/P3：已确认的需求变更（2026-09-13）

GF-05/06 使用隔离验收副本新增“领用用途”：出库申请单的手填字符串属性，必填，缺失、空字符串和全空白均不得保存或提交。确认来源为用户在本会话的明确答复；不是从油料原文推断出的新规则。其他出库与审批约定全部保持。

验证顺序：保存需求变更记录 → 维护模型及来源并完成该修订评审 → 现有神笔智能体读取模型/需求 → 更新表结构、保存 API 与录入页 → 验证单据审核流程无需改变并保留现有身份和人工修改 → 真实运行。保留变更前后模型与工件差异，不能只在提示词中增加用途而跳过模型信息传递。

必要断言：用途为空/全空白时页面零写请求、直接调用保存 API 也拒绝且无部分主从表写入；合法用途持久化并能读回；原有数量两位小数、单位升、明细至少一条、UserB审核、禁止自审及审核不扣库存均不变。Max/Mini、无模型单独生成与局部修改的兼容性仍单独记录。

### GF-05/06 隔离资源（2026-09-14）

08:23补记：审批页与流程版本2已发布，真实页面通过/驳回闭环均已验收；以下资源段中的早期“办理UI另验”进展详见[本次运行验证](../acceptance/ontology-p3-runtime-results.md#0823-实际页面业务闭环)。

用途变更使用模块 `Mq37gdbdS4-vEr7jxWFGBw`，目录 `/出库申请/GF-05-06需求变更`（节点 `2c1c610319c64a588e76cd54ad4d911a`）。模型 `a3db79f0f83b4ae99163cb354d858302` 的当前已批准修订为3；评审 `1269af66-fbc2-4c5e-8c84-ddae02ace28e`，内容哈希 `de1447851846aa0cf516d2ec5a912dff83ec80692c4c8ff3ee98dd096eb3228f`。每次继续生成仍须重新读取当前评审，不能仅信任本文记录。

基线需求副本 `d6967bb322804e0191a229a4d29c2c25`、用途变更需求副本 `031ed6f822a94a4b95bd7bf8edb9e1a4` 与各自原件正文一致，模型来源在本模块内重新绑定。新增业务信息仅为 `outboundRequest.purpose` 及其用户确认溯源；原动作仍允许暂不绑定实现。该设计批准不代表生成或业务验收已完成。

真实生成使用 codefan 的 Web 测试会话、ShenBi Mini、kimi/k3；优先在已绑定测试资源中新建独立的用途验收表和保存接口，保留原工件供对照。实际生成ID及验证结果持续记录在 [P2 Agent 生成记录](../acceptance/ontology-p2-agent-results.md)，勿将建议名称当成已存在资源。

已由真实Agent生成并发布的用途表（2026-09-14）：资源 `TestOnt01:H2`，主表 `p2_purpose_request` / `_B7-adZPSvm9Nx5CBgx0Zw`，明细 `p2_purpose_line` / `yOVQt4cRSQuvM3beooBGqQ`；元数据关系 `p2_request_lines` / `_moPhBT2Swm-N6xNDEd2Kg`。物理/元数据/草稿三层已回读一致。宿主数据库写工具的fileId是隐藏上下文 `__db_resource__TestOnt01_H2__context`，不能用资源ID代替；该缓存不进入项目文件树或远程同步。表层不能代替非空白、数量正数及审批权限的API/页面验证。

用途保存API `56efbc810574`，已验收草稿正文修订54、所属上述隔离模块，已于2026-09-14发布以衔接页面测试；codefan访问published入口的非空白规则预检通过。POST输入collector/department/purpose/lines，明细输入productName/specification/quantity；申请人、状态、单位由服务端确定，返回requestId/requestNo，级联输出p2_request_lines。真实主从保存及六种非法输入已通过，完整审批与各业务角色的运行权限另验。

用途增量录入页 `fc040a37e8cb4aefb608d44444731470`，路径 `/出库申请/GF-05-06需求变更/出库申请录入（用途增量验收）.page.json`，2026-09-14已提交修订59。由Max专用页面Agent在真实基线副本上局部修改；保持原有节点/布局/增删保值，仅增加用途及新保存API契约。真实渲染→平台执行器→已发布API→数据库回读已通过，测试记录 `c587f548e11548899af6c02d30e8c2ee` 保留1主表3明细。旧候选 `3cf50e9ebc43` 未通过增量保留检查，仅作失败对照，不作为最终验收页。完整审批与运行角色权限仍另验。

用途审批四工件已于2026-09-14提交修订60并发布：提交`f047ddfb0e9b`（POST requestId）、通过`ba1315d64e57`、驳回`5fbf4f7d6c9d`（后二者POST objectKey/nodeInstId），流程`de59e0c34e0e`版本1。保存/提交授权申请人角色，办理授权审批人角色；角色权限写入需`powerType: "A"`。不重复发布流程，不重跑旧场景provision来配置这些新ID。

仓库根目录运行 `node document/model-design/scripts/ontology-purpose-approval-acceptance.mjs`：验证已发布工件的真实申请、通过/驳回、重复办理和角色拒绝，已通过。脚本不会创建/发布工件或变更权限；每轮产生并保留两条业务申请及其流程，失败时也保留逐步记录，不自动重放。最新报告为`locode-platform-core/target/ontology-purpose-approval-latest.json`，另按启动时间保留历史报告。它只验证接口/流程运行，不能代替用途办理页面、自审分支、回滚或有/无模型比较。

复验命令（仓库根目录，Node；后端按通用环境启动）：

```powershell
node document/model-design/scripts/ontology-purpose-save-acceptance.mjs
```

脚本从本文读取codefan测试登录信息，默认访问localhost:8080/apis，可用ONTOLOGY_HTTP_BASE覆盖；不会输出凭据。核对应用与模块后执行六个非法请求及一个合法请求，每次成功运行会保留1主表+2明细测试数据，不自动清理。以后台本地时区运行以核对申请时间；测试期间避免其他任务同时向这两张表写入。详细结果写入 `locode-platform-core/target/ontology-purpose-save-acceptance.json`。仅验证草稿业务规则与持久化，不算已发布API授权及流程回滚通过。

回滚专项复验：`node document/model-design/scripts/ontology-purpose-rollback-acceptance.mjs`。仅执行未发布的测试API `60a4b0599c6342388055b6888923fde3`，它保留真实主从保存节点，并在保存后返回固定错误。2026-09-14修订67显式设置rollbackOnError后，真实行数7/10前后不变，已通过。初次未配置策略导致写入保留的失败报告仍保存；不要发布该探针或将它接入业务页面。报告在core target的ontology-purpose-rollback-latest.json及时间戳文件中。此项不证明跨资源原子性。

用途查询API `b1a109e628c7`（GET fromDate/toDate，起日含、止日不含，yyyy-MM-dd），已发布并授予申请人角色。查询页 `c5dc1dc94ea745eaa3cea0383e7184c0` 在 `/出库申请/GF-05-06需求变更/我的出库申请（用途增量验收）.page.json`，最终修订69。2026-09-14 UserA真实页面录入、按日期查询、确认提交、自动刷新到待审核均通过；通过/驳回单据不显示提交按钮。验收单 `5ecdbaa7bf68435c988e88fdab6f1b36` 保留为待审核，后续办理UI可沿用。当前用途流程的旧只读办理模板尚未替换，不能将本条扩大为完整办理UI已验收。

自审业务守卫专项：`node document/model-design/scripts/ontology-purpose-self-review-acceptance.mjs`。已真实验证通过/驳回均拒绝自审（701而非角色403），单据和任务未变。脚本创建专用待审核单据，管理员只临时变更该单据的申请人以隔离业务分支，finally 恢复并核对；不改角色、定义或发布状态。每轮保留新增待办及时间戳报告。报告 `locode-platform-core/target/ontology-purpose-self-review-latest.json` 必须同时检查 passed 和 ownerRestored；失败后先核对恢复记录再重跑。

P3审批详情只读验收（2026-09-14恢复网络后7项通过）：`node document/model-design/scripts/ontology-purpose-review-detail-acceptance.mjs`。目标API为`77d4ab11d98e`，本轮已完成生成、独立检查、发布和审批人授权；真实结果见[运行验证](../acceptance/ontology-p3-runtime-results.md)。后续重跑须先确认API发布状态和角色权限。读取上述自审专项成功且已恢复的最新待审核记录，检查UserB详情与明细、申请人/无权限用户拒绝、异单据任务拒绝、缺任务拒绝及伪造身份无效，调用前后核对单据/流程节点不变。不创建或修改业务数据，不发布或改权限。输出`ontology-purpose-review-detail-latest.json`及时间戳报告；若原待办已结束，应重新准备隔离fixture后执行。

### 真实页面闭环复测（2026-09-14 08:23）

集中验收入口：[交付复核](../acceptance/ontology-delivery-review.md)。真实UserB访问门户首页显示“应用未配置入口页面”；下述直接页面路径可用，不代表待办列表入口已配置。该缺口、200条明细及终态详情边界单独跟踪。

审批页`8828ec67f847`及流程`de59e0c34e0e`版本2已发布，替换旧只读办理模板的绑定。以下通过、驳回路径均已实测成功，覆盖用途增量；详细证据见[运行验证](../acceptance/ontology-p3-runtime-results.md)。

1. 按本文testLogin方式分别登录UserA和UserB，使用独立浏览器上下文，避免混用身份。在运行中的应用门户`http://localhost:8890/`操作，远程访问用该服务的主机地址。
2. UserA打开`/#/app/TestOnt01/page/fc040a37e8cb4aefb608d44444731470?unit=Toftxj8v`；填写取货人、唯一的`AI_TEST`领用用途、部门，新增明细，手填产品/规格及1.25升，点击保存。记录保存响应requestId，勿因等待超时重复保存。
3. 打开`/#/app/TestOnt01/page/c5dc1dc94ea745eaa3cea0383e7184c0?unit=Toftxj8v`，起日取申请当天，止日取次日，点击查询；找到对应用途，点击提交审核后，在确认弹窗点击提交。记录flowInstId，确认新实例使用版本2。
4. 读取该实例真实活动review任务。使用平台任务页面映射传入objectKey=requestId、nodeInstId及标准流程上下文，UserB打开`/#/app/TestOnt01/page/8828ec67f847`的相应任务链接；切勿复用另一单据的nodeInstId。本轮通过平台`extractNodePageBinding/buildTaskContextQuery`构造实际入口，门户待办列表点击导航仍需另验。
5. 核对用途、明细、数量/单位；打开通过或驳回确认框，确认前无办理请求，确认后相应API恰好一次。结果提示与详情状态一致，按钮关闭。UserA再次查询，应显示相应终态且没有提交按钮；通过仅表示审核通过，不扣库存。
6. 用另一笔新申请验证相反分支。管理员独立回读业务和流程：通过为approved/C，驳回为rejected/F，办理节点均C且办理人为UserB。不要将已结束任务重新用于pending详情测试；历史详情与超过200条明细尚未验收。

服务启动方式继续使用[平台通用测试环境](../../platform/Description/测试环境信息.md)。本节只维护本体用例入口和断言，不复制服务密钥或通用配置。
