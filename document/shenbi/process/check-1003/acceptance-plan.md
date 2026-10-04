# 后续验收详细执行计划

日期：2026-10-03，Asia/Shanghai。状态：本机五域验收执行中；本轮身份、当前证据和未完成项见实际 `runs/` 清单，未标记整体验收通过。

2026-10-04 接续执行以[必要与高收益工作计划](acceptance-priority-plan-20261004.md)为准。原需求及分母保留，下文作为完整验收流程依据；生成依赖、证据复用、投入上限以及用户对节点“不指定”和待办页面路由的后续澄清，按新计划及 scope-events 执行。新会话使用[新的首个提示词](new-session-priority-prompt-20261004.md)，恢复已有本机运行，不重新准备资源。

## 1. 目标、路线与责任

关闭[原评审第 10.8 节](../2026-09-28-agent-capability-efficiency-review.md#108-当前执行范围只保留明确收益和必要工作)第三项的必要能力验收缺口。默认采用独立本机样本，完整需求和判定见[矩阵](requirements-and-cases.md)。原公司样本的 unknown operation 和未验项继续保留。

执行 Codex 会话负责环境预检、隔离资源准备、提示与独立验收器、证据采集，以及发现问题后的通用代码修复。真正的 ShenBi Agent 负责本体、业务表设计、API、流程、页面和语义映射的生成/修正；Codex 不写业务 JSON、业务 SQL 节点、页面绑定或映射内容来替模型交付。隔离数据库创建、测试行准备和只读/负例验收脚本属于测试准备，不计为 Agent 业务能力成功。

模型固定 `glm-5.3`，实际提供方初始预期 `zhipu`、协议 `anthropic`；分别记录这些字段。ShenBi Max、中等思考、原生思考开启、ShenBi 子代理关闭。Codex 的并行只读审计与 ShenBi 多 Agent 并行评测分别对待，只有后者在本轮禁用。

## 2. 运行文件和状态约定

从模板创建 `runs/<实际runId>/run-manifest.json`，将kind改为`local_acceptance_manifest`，不能修改模板使它冒充某次已通过运行。`runId`、`caseId`、namespace、提示SHA-256、运行清单身份一经冻结不可静默替换。为每次新运行分配新ID；恢复同一运行则保留ID和所有已分配成果。

引用基准：运行清单中的普通文件`*Ref`默认相对该运行目录，需求定义因此为`../../requirements-and-cases.md`；`credentialSourceRepoRef`明确相对实际仓库根。位于其他持久目录的证据使用绝对路径并登记hash。`requirementSource`、ledger及其他原生身份按当前工具合同保存，不把原生ID按文件路径解析。A00填入`referencePolicy.actualRepositoryRoot`及`actualRunDirectory`，恢复时保留并核对这些基准。

每个运行目录至少维护：

| 文件 | 内容 |
| --- | --- |
| `preflight.json` | 时间、认证/代理/模型配置、数据库及门户检查、错误边界 |
| `source-version.json` | Git HEAD、相关未提交源码摘要、运行 build/registry/Skills/schema 证据；不读取或哈希秘密环境文件 |
| `run-manifest.json` | 实际租户/应用/模块/数据源/用户/成果/版本/发布、未知操作、允许写范围 |
| `scope-events.jsonl` | 需求/合同/分母修订的旧值、新值、理由、影响项及批准来源 |
| `batch-XX.prompt.md` | 实际发送给 ShenBi 的填值提示，不含凭据 |
| `batch-XX.json` | 本批目标、写范围、前置条件、开始/停止、checkpoint、干预、下一步 |
| `evidence-index.jsonl` | 每个 requirement/subcheck/case 的判定与新鲜证据引用 |
| `quality-summary.json` | 完整分母、通过/失败/未验/不可用/失效，按域和需求汇总 |
| `cost-summary.json` | 实际 usage、工具往返、返工、干预和时间覆盖边界 |
| `handoff.md` | 最新可执行下一批、原身份和未知结果恢复入口，不复制长工具正文 |

大日志、完整 metadata Trace 和截图放入持久化的本机验收证据目录，再把脱敏摘要和路径/hash 登记到索引。目录不能位于可能被 `mvn clean` 清除的位置。所有结果使用 `passed / failed / unverified / unavailable`，另用 `freshness` 记录 current/stale/unknown；不可用与未验不计通过。

分母按矩阵的必需层级判定。本体/映射文档须有语义采用和真实引用证据，但不要求业务执行或文档发布；没有这两类不适用的结果不得额外制造收束阻碍，须在层级记录说明“不要求”的依据。

## 3. A00：只读环境预检

执行前先读仓库与前端适用的 AGENTS.md，检查 `git status --short`，保留其他任务修改。记录当前服务身份，不使用本包编制时的 PID 作为启动/停止依据。

从仓库根执行：

```powershell
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalPort -in @(8080, 5173, 3100, 8890) } |
  Select-Object LocalAddress, LocalPort, OwningProcess
```

分别核对：

1. 本机后台实际使用 local-mysql 和本机 `locotest`，不是“本机进程连接公司数据库”。私有连接文件只在内存中读取，只输出去凭据的数据库 host/schema。
2. 从[账号说明](../../../model-design/process/test-ontplogy-case.md)读取现有凭据，使用 `web-` 前缀登录来源；每个账号建立独立会话并在本轮复用。核对 currentUser、loginInfo、userTenants、目标 userPower。不要凭用户名推断 userCode，不重复登录挤掉正在运行的会话。
3. `5173 /apis/locode` 的认证请求业务 code=0，以及相关编辑器模块可加载；仅首页 HTTP 200 不合格。
4. 3100与5173的`/api/agent/health`、`/api/agent/model/options`；默认提供方/模型/协议符合冻结设置。10-03最小模型调用是本会话历史观察，未附持久Trace，仅供启动判断，不当本轮通过证据；首批真实ShenBi Trace提供当前行为证据。只有配置/进程变化或新异常才补一次有界调用，不做反复探针。
5. 原编辑标签可能在 3100 未启动时已缓存默认 openai 选项；保留未保存编辑内容，用新标签/明确安全的重新加载核对 ShenBi 实际配置。不要把服务端配置正确当作旧标签已切换。
6. 8890 的认证 API 代理、实际 page runtime 模块和目标应用路由。新应用没有配置首页时用明确的已发布页面入口验收，不修改已有应用首页来消除提示。

预检结果分类：认证失败、明确权限拒绝、模型协议错误、模块加载错误、数据源失败分别记录。原公司 Redis/MySQL 故障不是本机自动停止原因；后台还存在的非必需 ES/Redis 能力若真实影响某项工具，登记局部能力不可用，不把异常静默忽略，也不先扩建外部服务。

已运行的服务复用。3100 不在时按[现有启动方法](../../../platform/Description/测试环境信息.md#72-启动与验证)启动；8890 不在时仅启动应用门户：

```powershell
# 工作目录：locode-www/apps/applications
$env:LOCODE_API_PRESET = 'localhost'
$env:LOCODE_API_TARGET = 'http://localhost:8080'
$env:LOCODE_API_REWRITE_PREFIX = '/apis'
$env:WEB_API_ORIGIN = 'http://localhost:3100'
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 8890 --strictPort
```

需要后台隐藏启动时使用 `Start-Process -WindowStyle Hidden`，记录真实 PID 与独立日志。启动前确认端口空闲；已有服务先确认用途，不结束其他任务的进程。

拉取、同步、切分支后重启，或源码修复需要重新部署时，先保存运行检查点、核对在途写入并停止正确后台，再完整执行：

```powershell
mvn -pl locode-platform-core -am install '-DskipTests' '-Dmaven.jar.forceCreation=true' -B
mvn -f locode-background-apis/pom.xml package '-DskipTests' '-Dmaven.jar.forceCreation=true' -B
# 工作目录：locode-www
pnpm install --frozen-lockfile
```

每条命令成功后才执行后继启动。必要的前端包构建和真实登录/代理/受影响模块验证完成后才恢复 ShenBi。上述跳过测试的构建不计测试通过；正常 profile、私有连接文件和 app home 必须保留，不能退回默认公司连接。

**A00 出口：**当前实际账号/租户、服务、模型和至少一个可用的本机数据库连接已确认；无密钥输出；尚不宣称任何业务能力通过。门户缺失仅挂起真实页面项，独立可执行准备继续。

## 4. A01：准备独立资源并冻结需求

先读取当前应用/数据服务/角色工具合同，列出实际创建范围。现有 `TestDB / B / C`、`testapp` 及其表、Git、stage、流程、权限和恢复窗口不得用作本轮写目标。

默认在本机 MySQL 中准备一个新的空业务 schema，名称建议 `shenbi_check_1003_<唯一后缀>`，并为新应用登记独立数据服务。仅针对这个明确的新 schema 做测试准备，凭据从受控本机连接配置读取，不重放平台库初始化/迁移。业务表由 ShenBi 通过正常工具生成和发布。若确有当前 MySQL 注册/方言阻碍，可审计改用新的持久化 H2 文件库；需独立路径，不用 mem 库、不用既有 H2 文件、不把 H2 证据写成 MySQL通过。

通过正常平台入口创建新的验收应用与一个评测模块；名称/namespace 建议 `SHENBI_CHECK1003_<runId后缀>`，实际 applicationId/moduleId/resourceId 以平台回执和独立回读为准。目录及文件名只是建议，不是已分配成果 ID。

使用现有 UserD 或 codefan 作开发/观察，UserA 申请，UserB 办理，UserU 无权；只配置新应用/模块/资源的最小必要授权。必要权限若超过执行会话明确授权，先提供具体差异；不修改原共享角色，不创建新账号，不用管理员 token 代替 A/B/U 的业务请求。UserO 当前同租户，不新增跨租户测试要求。

先决定并冻结终态修改合同：

- 默认在新本机保存 API 明确区分“新建”与“修改本人 draft”，保留七接口/15 主目标。创建请求仍保留 R04 的原语义；修改路径有显式身份、状态、可改字段及并发版本合同。把该必要合同增量及 R06 依据记入 scope-events。
- 若实现更适合独立第八修改 API，先记录 15→16、接口/页面/权限/契约/测试增量，随后按新分母执行；R01～R12和原20例不删。不能为了维持15而隐藏新增成果。
- 已批准/驳回状态不可修改、不可通过任何输入变回 draft 或重开；没有可调用编辑路径仍是未验，不能因为“不存在入口”报通过。

复制本包完整需求到 Agent 的唯一 `task-requirements` 块，登记原15主目标，绑定 `TodoWrite.batch.requirementSource` 的实际本机计划文件。未绑定检查暂时 `checks:[]`，表示 unresolved，后续逐子项绑定；不能提前写完成。立即持久化每个预分配/返回 ID，避免压缩后遗失身份。

**A01 出口：**环境、资源、角色、需求SHA、初始15目标及已审计增量、终态合同、写范围、证据路径及起始对象分母均冻结。独立修改API方案按16目标/八接口执行；R仍为12。新资源为空或其已有对象均有已知来源；出现未知创建回执先查询原身份，不重建。

## 5. B 系列：由真正 ShenBi 分批生成

以下每行是一个计划批次；实际仍按依赖可执行性拆为 1～3 主目标。计划/账本/证据更新是辅助操作，不能伪装成业务成果进展。

| 批次 | 主目标 | 前置条件 | 本批出口 |
| --- | --- | --- | --- |
| B01 | T01 本体、T02 表 | A01 已冻结 | 模型来源/元素/生命周期已保存；11字段/约束设计、草稿/元数据/物理回读与差异；不手工补 DDL |
| B02 | T03 保存、T06 审批详情、T10 流程 | 本体/表身份已确认 | 服务端字段/整数/空白规则、可观察编辑路径、审批身份合同、流程B节点/同人跳过关闭；当前保存状态分别记录 |
| B03 | T04 本人列表、T05 本人详情、T07 提交 | 表、流程真实身份可引用 | 所有者过滤/null/筛选；完整提交状态及唯一实例守卫，数组字段按当前表达式合同引用 |
| B04 | T08 同意、T09 驳回 | 审批详情及流程合同 | 业务/流程/节点/办理人交叉绑定、自审拒绝、双终态、重复办理不推进；允许合法的既有恢复分支，禁止重放已完成动作 |
| B05 | T11 表单、T12 本人列表、T13 申请详情 | 对应API合同已独立回读 | 组件与实际ID绑定、输入限制、回填、空值和状态按钮；仅草稿/静态不计交互通过 |
| B06 | T14 审批页面、T15 映射 | 所有真实ID已登记 | 实际待办上下文绑定；元素/表/API/page/flow及版本映射完整；不虚构采用或人工批准 |

每个批次执行统一链路：发现当前工具/schema → 读取必要正文和身份 → 修改 → 结构/引用/合同校验 → 审核 diff/stage → 单次确认保存 → 独立回读 → 同步计划/ID/revision/digest → `TodoWrite.checkpoint`。

发布可随已验证目标完成，或拆为单独 B-P 批次，每批最多3个发布目标。API/page/flow均使用当前 `artifact_publish` 预览及其真实 `nextAction.input`，按新鲜摘要确认一次并独立回读；流程必须使用包含依赖的原生复合发布合同。草稿版本不算已发布。

T10在B02可保存/发布结构，但在T14真实ID与参数合同确认前禁止启动实例。B06完成T14后由ShenBi读回并必要修正原T10：审批节点`optCode`指向已发布T14真实pageId，`optParam.params`将页面业务ID映射到当前支持的实际task/flow字段，重新发布并登记受影响摘要。当前待办导航不支持`from=var`，标准上下文不自动提供业务ID；必须核对实际字段，不能猜参数。参考[待办页面绑定实现](../../../../locode-www/packages/editor-plugins/workflow/src/flow/task-page-link.ts)。

当前 `artifact_commit` 的公开参数为 stageId；generation/CAS由当前实现冻结。Agent 必须发现正在运行的合同，不能手添旧 expectedGeneration 或套旧 REST payload。只有观察到新环境当前合法合同才写入。

初始批次预算建议为最多30完成模型请求或20分钟墙钟；A01可按目标复杂度明确调整并记录。预算是有界观察/维护策略，不声称运行时存在这些硬阈值；不能在未知POST在途时强制重启。达到预算后取得准确停止/检查点并保留原ID，转独立诊断，不无限原样续跑。

## 6. C01：独立合同与数据库验收

1. 七API（增量方案则八个）逐项回读canonical元数据、静态诊断、发布摘要、动态ApiDocView、真实身份MCP合同和权限；OpenAPI由同源文档在消费端内存转换/导出，不把`/dde/meta/{id}`响应当完整OpenAPI。按本机实际路由运行fake；同租户U读取ApiDocView按平台合同放行不等于业务越权，拒绝断言针对业务API及fake/MCP各自权限合同。默认按3/3/1个API拆检查，完整分母保留，不只报告本批通过数。
2. 实际 fake payload 用当前成功响应 schema 检查；额外校验 null/字段意义/format。fake 路由必须零业务/流程写入；不能机械添加 code/data，也不能把 literal 审计通过当原生 fake 已观察。
3. 非法数组路径、function包装、错误示例、旧revision/generation输入仅用于隔离验证或拒绝探针，不发布非法图、不故意破坏实际业务POST。
4. 数据库按完整分页独立回读草稿/元数据/物理11字段及索引/约束。记录类型/长度/precision/scale/null/default各层效果与驱动未知项，不能用ER节点身份冒充metadataTableId。
5. 新表的 UNIQUE/NOT NULL/长度等物理约束使用登记的专用探针数据验证插入/更新效果；失败后原行摘要和数量不变。业务正整数/非空白检查仍独立验证，整数列类型转换不等于API拒绝小数。
6. 对不能落到物理层的语义约束，记录其明确承载层及API真实拒绝；R03要求如实标能力边界，不擅自造全驱动适配。必要业务行为没有任何层能保证则失败，不以“DB不支持”关闭需求。

**C01 出口：**当前契约、fake及三层结构有完整判定；允许保留明确的物理能力边界，但不能隐藏必要业务规则失败。

## 7. C02～C04：一次动作共用 API 与页面证据

采用[矩阵](requirements-and-cases.md)规定的最小数据集：同意、驳回、草稿编辑三条正常业务记录及一条注明 fixture-only 的其他所有者行。测试行保留用于独立回读；被拒绝的负例零新增，探针数据另行登记。六种服务端字段伪造逐字段验收，组合请求一次拒绝不代表六种守卫。若冻结“忽略伪造字段”且请求成功，逐请求登记全部SPOOF草稿及行分母，不声称这些请求零写入。预期成功路径仅两条流程实例，草稿/外来行不启动流程。

为避免重复审批，把 API 原生20例与实际页面动作排成同一执行链，独立观察真实HTTP、数据库、流程和节点回执：

**C03首次提交准备门：**T14已发布、T10已采用其真实办理页及业务参数合同，保存/发布摘要均经独立回读。第一条pending生成后先核对真实待办`optParamsJson.pageId`和导航查询中的业务ID/flowInstId/nodeInstId/办理人；绑定失败保留原pending并修正依赖，不先决策或重新提交来消耗证据。

| 批次 | 执行顺序 | 判定要点 |
| --- | --- | --- |
| C02 输入/保存/查询 | 表单非法输入 → A页面新建同意/驳回/编辑记录 → 直接API非法和伪造输入 → 列表/详情/筛选/外来行/U拒绝 → 编辑草稿正向控制 | UI非法时零保存请求；API非法无新增；服务器字段/null/所有者过滤正确；合法编辑实际成功 |
| C03 提交/待办/负分支 | 两记录各由A页面提交一次 → 独立查唯一流程/当前B节点 → 重复提交/错绑/越权/自审拒绝 | 不追加第三实例；两pending互相错绑拒绝且均不变；403不能冒充自审业务守卫已验 |
| C04 决策/终态 | B真实待办打开审批页 → 第一条同意一次、第二条驳回一次 → 独立双终态/节点回执 → 重复办理拒绝或无副作用幂等 → 终态提交/编辑/重开拒绝 → A/B页面刷新 | 重复办理按冻结合同判定，不要求所有幂等响应都报错；前后业务、流程、节点和办理回执一致，不因已终态再点正常审批重做正向证据 |

若门户动作无法进行，先保留页面项未验；不能执行一轮API决策后把待办消耗，再拿已结束任务声称页面审批通过。确需新增正向记录时，先审计数据集增量、对应实例分母和原因，不把新动作当旧动作恢复。

自审用例必须到达业务守卫。若A调用仅因没有审批API权限返回403，该结果仅证明权限拒绝；在独立新fixture中选择最小的测试权限配置或可回收的测试输入以隔离自审业务分支，明确准备/恢复日志。临时准备只针对新fixture；原record/role必须恢复并独立确认，恢复失败即停止依赖决策。不得临时改变公司或现有项目权限。

`terminal-create-update` 必须包含合法draft编辑成功，以及 approved/rejected 分别不可编辑/重开；对已冻结实际入口请求，不仅检查按钮隐藏。缺入口、无法构造合法编辑请求或恢复不明时仍未验，不能用重新创建、不存在ID或管理员直接UPDATE代替。

记录每个发送意图、目标、输入hash及unknown状态后才派发会产生业务/流程效果的请求。正常UI动作的意图由执行前记录与请求观察共同绑定；不能为采证重新发送一次相同动作。超时/HTTP500/业务800先读原记录、实例、节点及回执；流程已办理而业务未回写时，只允许有当前图/身份保护的既有恢复路径，不重新办理节点。

## 8. C05：本体采用、五域映射与账本完成判定

逐元素/要求读取当前本体及其实际成果。映射必须关联真实 tableId/字段、API ID/节点指针、pageId/组件指针、flowCode/节点语义身份及版本/digest。静态节点ID、运行nodeInstId和nodeCode分开记录；名称相同不能当引用正确。

本体可保留为设计草稿，R02不要求伪造人工批准/本体发布。结构来源诊断通过与语义采用分别记录；未采用元素说明原因，涉及必需需求的缺项仍未完成。

用隔离副本或既有离线夹具观察上游版本/身份变化只使相关后继证据失效，历史通过保留；不要为了复现失效而修改已经验收的实际业务表或终态记录。

把每个 R 的子条件绑定真实成果及可执行内容 checks；后台结构 checks 与独立业务/页面证据分别存放。如果 runtime 不支持某种运行谓词，应保持该谓词不可用并由独立验收器判定，不能把运行验收改成“文档包含已通过”来使 runtime 全绿。

独立读取唯一需求块、持久账本及 `TodoWrite.inspect/list kind:requirements` 的实际合同，核对目标分母、R01～R12、子检查数、covered/unresolved和完成规则。全部检查通过但任意版本已漂移，仍不能关闭。模型文字和旧脚本硬设的 globalComplete=false/true 都不是完成证据。

## 9. 通用修复与必要回归

发现实际失败先冻结错误输入/合同版本/目标/回执和失败证据，定位最窄所属层。通用修复不得加入历史兼容别名/资源副本，更新全部活动调用、Skills、文档和测试。修复代码后定向回归并按第3节重新加载，再让真实ShenBi修正/续验受影响成果，不由Codex补写业务实现。

以下命令从仓库根开始，使用已安装的 Node/测试器直接启动，**仅在相应代码变化、新失败或证据不足时运行**，不是每批重复门槛。不要从 `vendor/claude-lib` 的内层工作区运行 `pnpm exec`：它可能重新安装并把共享包链接改到内层 virtual store。

第3节的根工作区 `pnpm install --frozen-lockfile` 仍必须执行。安装退出码0还需检查受影响包的实际链接与模块加载；本轮 pnpm 11.19 的 `optimisticRepeatInstall` 曾提前返回 `Already up to date`，而共享包链接仍指向空缓存。遇到同样证据时，在 `locode-www` 根执行 `pnpm install --frozen-lockfile --force --config.optimistic-repeat-install=false` 后再检查，不能把该提示或主页200当成依赖恢复证据。记录实际命令、工作目录、退出码和日志。

```powershell
$check1003Frontend = Join-Path (Get-Location).Path 'locode-www'
$check1003Vendor = Join-Path $check1003Frontend 'vendor/claude-lib'
$check1003Mcp = Join-Path $check1003Vendor 'packages/locode-mcp'
$check1003Tsx = Join-Path $check1003Mcp 'node_modules/tsx/dist/cli.mjs'
$check1003Vitest = Join-Path $check1003Vendor 'node_modules/vitest/vitest.mjs'
foreach ($launcher in @($check1003Tsx, $check1003Vitest)) {
  if (-not (Test-Path -LiteralPath $launcher)) { throw "Missing installed test launcher: $launcher" }
}

# generation/CAS、持久stage、commit失败/未知回执
Push-Location $check1003Mcp
try { node $check1003Tsx --test test/projectGeneration.test.ts test/workspaceArtifactCommit.test.ts test/workspaceCommitFailure.test.ts }
finally { Pop-Location }

# 需求/依赖/完成门禁、checkpoint、失败守卫
Push-Location $check1003Vendor
try { node $check1003Vitest run test/batch-requirements.test.ts test/batch-dependencies.test.ts test/batch-checkpoint.test.ts test/batch-boundary.test.ts test/tool-failure-guard.test.ts }
finally { Pop-Location }

# Pi共享合同受影响时
Push-Location (Join-Path $check1003Frontend 'packages/agent-pi')
try { node $check1003Tsx --test test/batch-boundary.test.ts test/tool-failure-guard.test.ts }
finally { Pop-Location }

# API合同审计或跨层比较受影响时
Push-Location $check1003Mcp
try { node $check1003Tsx --test test/businessContractAudit.test.ts test/databaseComparison.test.ts }
finally { Pop-Location }

# JDBC语义/原生fake路由受影响时，使用标准JDK17
mvn -pl locode-platform-core -am test '-Dtest=JdbcSemanticAcceptanceTest,OptApiRouteQueryTest' '-Dsurefire.failIfNoSpecifiedTests=false' '-DskipTests=false' -B
```

数组/function等 schema 变更时运行 Gateway 静态测试并核对所属包类型；算子注册变化时执行 `locode-www` 中 `pnpm dde:operators:check`。只运行实际受影响的检查；首次命令失败、跳过或依赖不足均如实留档，不计通过。

只有修改压缩、断流、429/暂停、恢复存储或跨引擎共享合同，才需要完整六类恢复入口；指定新的脱敏证据输出文件，故障注入只在隔离存储/传输，不在真实业务POST上故意丢回执：

```powershell
node $check1003Tsx D:/projects/centit/locode-platform/document/shenbi/process/agent-evaluation/recovery-001/run.mts D:/projects/centit/locode-platform/document/shenbi/process/check-1003/runs/ACTUAL_RUN_ID/recovery-results.json
```

把 ACTUAL_RUN_ID 替换成已经建立的运行目录。已有28/28及其排除项见[恢复记录](../2026-09-30-agent-recovery-matrix.md)；本轮不重做UI重连/长期worker大矩阵。

## 10. 采集器复用与成本边界

原 `agent-evaluation/vertical-001` 的 backend、snapshot、plan-readback、API/fake/native-runtime/partial-recovery、capture等脚本含公司租户、TestOnt01、实际成果ID、旧caseId或旧prompt SHA。它们有真实POST或会覆盖旧输出，**不能原样运行**。

可复用其采集/断言逻辑，但新入口必须显式消费本机run-manifest、提示SHA及新输出目录，并在任何业务写入前核对实际租户/应用/资源/目标/版本/授权范围。不匹配时零写入退出；保留公司历史脚本及证据，不将历史工具重做成生产兼容别名。通用已有 `agent-observation/collect.mjs` 可按新session配置采 metadata；使用前读其当前CLI和schema，不猜参数。

仅累计新Trace `model.turn.completed` 的原始 input/output/cache-read/cache-write字段；提供方未给的字段或失败/压缩/中断缺失usage为null，不推算。engine累计usage、缓存和摘要usage分列，最终同Trace报告替代progress，快照不相加。模型/工具/许可/等待/维护时间可能重叠，不合成错误墙钟总数。

统一统计口径：模型请求按实际请求started事件去重`traceId + modelRequestId`，先核对当前事件名；完成、失败、未终止分列，无ID或无started覆盖时标明缺失，不从完成数推全部请求数。工具请求、实际execution started、拒绝/退避未执行分列，后两者不算后台往返。每个usage字段保存已观察小计、覆盖事件数及缺失数；不完整时完整总量为null，提供方不返回cache-write不自动算失败请求。返工计首次校验/验收失败后对原成果的实际修订，定向参数重试单列；干预按登记的独立指令/维护动作计，不按消息片段累加。只定义本轮摘要，不为此扩建采集架构。

记录所有批次的请求数、工具调用、返工、重复读取、Codex/人工干预和停止发起方。有效进展看新完成的成果/必需检查，不看revision增加、目录写入成功或重复预览次数。

新本机完整任务和公司旧任务条件不同，不计算节省百分比。[六请求对照](../2026-10-01-agent-glm-paired-evaluation.md)已完成限定结果；本轮记录实际总成本与覆盖限制即可，不再扩展模型/引擎矩阵。没有相同输入/加载版本/模型/验收条件的新对照，不能宣布长任务总成本下降。

## 11. 停止、恢复与最终出口

| 情况 | 必须采取的动作 |
| --- | --- |
| 本批目标完成 | 真实checkpoint，检查无后续工具派发，保留全账本；独立回读后才发送下一批 |
| 同类失败一次定向修复仍失败/无变化空转/预算耗尽 | 停止该依赖批次，保存诊断/原ID/下一步；不原样无限续跑 |
| 原写请求403/validation明确拒绝 | 该写入记rejected，无业务成功；不扩权限、不改成unknown。未知POST后的回读GET返回403只证明观察无权，不能将原写入降为rejected |
| 未知提交/丢回执 | 按操作类别只读原身份：工作区保存读原stage/transaction/generation回执；发布读原fileId/fileType/applicationId及expectedDraftDigest绑定的原生publication-status；业务动作读原行/实例/节点/办理回执。发布可能无operationId，不编造。回读不可用时原写入继续unknown；不得换ID/重POST |
| CAS/代际冲突 | 保留原意图，两版read/diff/restage；新项目会话重新审核，不在派发时刷新generation |
| 上游版本或权限变化 | 相关证据失效，按影响重验；不相关通过保留 |
| 用户明确暂停 | 立即停止新派发，准确登记已确认/未知写入；新的继续指令后恢复 |
| 公司环境恢复 | 本机继续或单独建立公司恢复分支；不静默切环境混用token/ID/证据 |

最终报告必须逐项列：目标15或有审计增量的新分母；R01～R12及全部子检查；原生20例及子断言；API7或审计增量；四页面实际交互；本体/五域映射；新鲜证据；未决写入；代码修复与测试；成本及缺失usage；公司原样本未收尾。

必要子项全部passed且证据current、没有无法解释的unknown/失败，才可标本机必要能力验收通过；unsupported物理特性按已冻结承载层边界记录，不虚报支持。仍有必要未验时交付可接续检查点，不以“部分通过”标全任务完成。不自动提交推送、创建PR或恢复旧监控；这些不属于本次编制要求，执行时遵循新的用户指示。
