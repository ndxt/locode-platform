# 第一批评测记录

更新：2026-10-25；第一批 R01/R12/R02/R06/R04/R03/R05 的有限验收。首轮20格为0通过、7失败、1环境受阻、12未执行；第二轮为0通过、5格尝试未通过、15未执行；第三轮当前为2格有反馈CRUD复验通过、7未通过、1环境受阻、10未执行。旧轮与每次失败成本保留，新生成/自主首轮与同质量收益未证明。当前按用户重定的A01–A07必要目标已收口，不能把该结论改写成旧20格或复杂自主生成通过。实施状态见[progress.md](progress.md)，本页记录评测分母、结果及证明边界。

后续按“实施收尾→集中验收→问题清单→逐项改进”推进；当前反复未通过问题及 null 简化讨论见[验收问题清单](acceptance-issues.md)。FB03 Mini 第二次 trial 的原生保存和空表返回已证，但模型结束后的非空资格检查返回 `[null]`，因此仍未通过。旧失败及 20 格分母保持，未启动第三次 trial。

用户本次要求调整低收益验收条件，当前使用[按目标验收方案](acceptance-plan.md)。以下20格、旧预算及试验事实保持原样；不再要求全部格真实模型重跑。新的小交付链按A01–A07单独登记，既不补绿旧格，也不将原生测试计成自主模型成果。

## 历史冻结范围与验收口径

冻结输入为代码目录中的 [10 项任务](../../../../locode-www/vendor/claude-lib/test/agent-evaluation/first-batch-cases.json)，SHA256：`274f3a90343377c96e2ccc811b863b3d9ac29b2dbe09889a4f31f2e20bb30178`。任务与失败反例没有因执行结果删减。运行及 grader 说明见 [first-batch.md](../../../../locode-www/vendor/claude-lib/test/agent-evaluation/first-batch.md)。

按 **结构、工具/机制、隔离原生、真实模型及业务结果** 四层记录。工具返回成功、零问题报告、子代理 completed、模拟传输及 Maven 跳测构建均不等于业务通过。模型层须形成实际成果，实际保存并独立读回，再核对应业务正反例；未触发的条件保留待验。

第一轮为 4 个领域组 × Max/Mini，最多 **8 根会话**；每组每引擎只运行一次，共 **10 × 2＝20 个任务单元**。组内共享上下文不合并任务分母。硬预算为每根父子累计 40 次模型请求、12 分钟墙钟时间先到；后续人工操作提前在 36 次请求或第 11 分钟停止，给 UI 延迟留余量。失败、未获授权及未知写回执均保留，不重放旧业务操作，不追加模型轮次凑收益。

## 结构、机制与原生结果

| 范围                                    | 实际结果            | 证明边界                                                       |
| --------------------------------------- | ------------------- | -------------------------------------------------------------- |
| 评测 grader/既有 assessor/并发计量      | 17/17 定向回归通过  | 并发项使用模拟传输；不证明真实模型业务                         |
| FB07 元数据完整/部分扫描、快照、退役    | 原冻结选择 4/4 通过 | 原生算子及图组合                                               |
| FB08 血缘、UNKNOWN/警告、遍历与资源边界 | 原冻结选择 5/5 通过 | 原生算子及图组合                                               |
| FB09 分页质量、零失败规则、强规则门     | 原冻结选择 2/2 通过 | 不证明真实通知送达                                             |
| FB10 全量、水位迟到与结构比较/执行      | 原冻结选择 3/3 通过 | 与以上合计仍为原 **14/14**                                     |
| FB10 目标写失败水位不前移               | 新增 1/1 通过       | 不加入原14分母；原水位正例另回归通过，共15个不同方法           |
| R04 原生组织服务契约修复回归            | 20/20 通过          | 含真实 OrganizeManagerImpl 和 H2 DAO；仍非全部真实流程办理验收 |

原生测试显式配置 `DDE_TEST_MYSQL_URL/USER/PASSWORD`，只连接新建的本地 `shenbi_r05_*` 专库，不使用测试基类的默认远程库。数据源与凭据不写入本文。本轮专库已由原创建方精确删除并撤回该库新增授权，独立核对库/对象/新增授权均为 0；账号及其它权限不变。模型业务夹具不在此次清理范围。

实际发现并修复的边界：

- **夹具仍固定读取 `test` catalog。** 第一轮相同 14 方法为 5 通过、3 断言失败、6 错误；改为读取实际 JDBC Connection catalog，未放宽业务断言，第二轮为 13 通过、1 错误。
- **完整外键关系串超过 255 字符。** 较长的合法专库名暴露 `relation_key VARCHAR(255)` 溢出。唯一 SQL 资源改为 TEXT 保留原串；继续以既有 SHA-256 `relation_id` 主键作为身份，删除重复唯一索引，不增加第二套 ID 或兼容分支。同 14 方法最终全部通过，并验证再次采集关系不增行。
- **目标写失败保护。** 既有水位 Stage 类改为直接运行现有 `watermark-increment.json`，删除重复手工拼装。真实目标 CHECK 约束拒绝写入后，独立 JDBC 读回水位和版本完全未变；移除测试约束后，同窗口恢复及重跑均不重复业务键。原图/配方行为正确，无需修产品运行时。

原失败 XML、SQL 错误及后续结果分别保留，没有用最终成功覆盖失败记录。

## 第一轮真实模型执行与 20 格结果

以下仅为首轮八根终态会话的记录，后续二轮分项不改写此历史结果。模型为GLM-5.3；各会话使用独立命名空间。前后台加载版本、权限等待与实际预算分别记录。

| 组          | Max                                                                | Mini                                                                       |
| ----------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| G1：FB01–03 | 40 请求、617.701 秒，人工 Stop；CRUD 未完成                        | 36 请求、841.487 秒，人工 Stop；表已发布但 CRUD 未完成                     |
| G2：FB04–06 | 44 请求、387.198 秒，人工 Stop；遇真实后台缺陷                     | 23 请求、521.986 秒，人工提前 Stop；修复后的读取及模块创建成功，业务未完成 |
| G3：FB07–09 | Max：34 次客户端尝试/28 次到达代理，650.818 秒，受前端服务丢失干扰 | 35 次客户端/代理尝试，593.018 秒，提前 Stop；业务输出 0                    |
| G4：FB10    | 38 请求、647.335 秒，提前 Stop；业务未运行                         | 34 请求、576.832 秒，提前 Stop；有 working API 候选，正式保存及业务未完成  |

**最终 0 项通过、7 项失败、1 项受环境干扰未完成、12 项未执行。** “失败”表示该次实际尝试没有达到冻结目标；未执行的后续任务不补记失败或通过。

| 任务                   | Max                          | Mini                             |
| ---------------------- | ---------------------------- | -------------------------------- |
| FB01 精简 CRUD/回执    | 失败                         | 失败；已发布空表只是部分成果     |
| FB02 三类职责/原生问题 | 待验                         | 待验                             |
| FB03 目标进展/未知回执 | 待验                         | 待验                             |
| FB04 模块/组织/指派    | 失败；保留真实后台阻塞证据   | 失败；新模块只是部分成果         |
| FB05 全量/增量待办     | 待验                         | 待验                             |
| FB06 同意/拒绝业务终态 | 待验                         | 待验                             |
| FB07 元数据治理        | 受环境干扰未完成；业务输出 0 | 失败；业务输出 0                 |
| FB08 血缘              | 待验                         | 待验                             |
| FB09 质量              | 待验                         | 待验                             |
| FB10 数据集成          | 失败；未生成/运行业务图      | 失败；working候选未正式保存/运行 |

G1 Mini 的只读回查确认：共享草稿、发布元数据和物理表各一，表内 0 行，指定 ER 文档未包含该表。平台记录查询位于控制库 `locotest`；物理表按实际资源 URL 指向的业务库 **`testapp`** 显式限定查询，没有误用默认连接库。末尾文件操作 commit 未获单次授权即被 Stop 取消，未重放，不能记为未知已执行写入。

Mini G2 独立原生读回确认创建了一份新模块，但变量、角色、阶段、组织定义均为空；没有本轮公共模块变量、计划 RT/ST 条目、文档或 API。字典只有预览，没有确认写入。现场预览曾将职务/岗位候选同时放在 `kind:rank`，属于待复核的应用内容分类问题，不向平台加入特定业务编码分支。

八根终态会话均未使用真实子代理或原生文件问题工具，未形成已保存并运行的 CRUD/审批/数据集成业务成果。因此三类协作、问题分页、目标相关性和未知写回执反例仍待验。不能从配置已开启、条件未出现或现有 guard 诊断推断通过。

### 预算偏差

- Mini G1 比 12 分钟墙钟上限多 **121.487 秒**，是人工停止不及时；36 次请求虽未越线，整轮仍不合预算。权限等待合计 299.945 秒单列，不冒充推理或断网等待。
- Max G2 超过 40 请求上限 **4 次**；墙钟仍在限内，整体同样不合预算。只读监测记录了预警及越线，不能因为最后点击了 Stop 改记合规。
- 两次均为评测人员主动 Stop，不是 provider 自然失败。后续由单一 UI owner 提前停止；观察者只读计数并提醒，不并行控制浏览器。

另外两次偏离了提前停止操作线，但没有突破硬预算：Max G4 最终38次，超过36次提前线2次，观察者没有及时转发34次提醒；Mini G4 在32次提醒后停止，最终34次，未达到该轮“34次前停”的操作目标。两轮墙钟分别647.335秒、576.832秒，均少于11分钟；这些偏差与前述两次硬限违规分别记账，不推给模型或引擎。

Mini G2 在 23 请求、8 分 41.986 秒内主动停止，预算合规。最后一次请求已返回 HTTP200、即时获调度并开始流式响应，后续现场出现长串重复特殊标记/`:nul` 类无效内容，未形成合法工具调用。评测人员提前止损；所有 upstream attempt 均为 0，没有网络重试证据。不推定云端根因、Schema 丢失或注入内容的真实来源。

### Max G2 的真实后台阻塞与修复

01:40:30.531，`GET assignment-context/TestDB_common` 在后台抛出 `UnsupportedOperationException`：新 R04 将不可变 `Map.of` 传给实际 `OrganizeManagerImpl.listUnitInfosByParams`，后者在第 122 行执行 `Map.put`。这是真实服务契约缺陷，不能把该轮全部归因为模型猜参数或机械 Schema 丢失。

使用真实组织 Manager 和真实 H2 UnitInfo/UserUnit DAO 的反例先重现原异常（02:00:22），仅改为可变 HashMap 后，20 项定向回归通过（02:01:24）。源码修改时间为 02:00:40.819；新后台 PID 18796 于 02:06:21.128 启动。随后 Mini G2 在 02:14:33.961 开始实际成功读取指派上下文，证明加载后的读取链路已解阻；原 Max G2 失败记录保留。

该轮仍有 5 次独立的输入 Schema 拒绝；其后 20 次 Skill 引用读取分别指向 20 个不同的相关资源，不能写成同一资料重复读取。源码和 dist 的离线最终 fetch 拦截未发现 Schema 丢失；真实请求内容仍有脱敏限制，不据此推定模型成败的唯一原因。

### Max G3 的环境干扰与请求计数

Max G3 原轮于 02:41:35.807 提前停止，墙钟 650.818 秒；有 **34 次客户端 HTTP 尝试、29 个逻辑请求 ID、28 次到达模型代理**，无子代理。最后一个逻辑 ID 被复用 6 次，均在客户端报 `network_error`、接收 0 字节，间隔约 5/10/20/20/20 秒。不能只数代理事件或去重后的请求 ID；后续监测已按客户端尝试事件计数，并另列代理数。

本轮后段 5173 无 listener，原 Vite 进程已退出；8080 和 3100 仍正常。02:40:18 后台记录客户端/WS 断开，随后两个 read_context 失败及客户端重连与之对齐。Vite 原退出原因未知；恢复服务后不重跑本轮。此前还有一次独立 ReadMcpResource 失败，不能把所有问题归给单一原因，更不能把后半重连笼统归为云端 provider 故障。

真实 `read_context` 共 12 次（10 成功、2 失败），12 组 start/end 均可配对；累计耗时 **259.225 秒**，区间并集同为 259.225 秒，最长 **26.596 秒**。本轮区间未重叠，但不能由此推定供应商、host 串行或后台内部的具体耗时原因，也不能笼统称为模型空跑。

模型未保存本轮文档/API，元数据/质量业务输出全为 0，collector 为 0。环境中 11 份正式元数据、20 个预置对象、5 条 FIXTURE 血缘边均不计成果；未执行 retire 阶段输入。FB07 保留为受环境干扰未完成，FB08/FB09 未执行。观察器原口径未触发客户端尝试的 30/34 提醒，已如实保留；root 独立提前停止，墙钟及 40 次硬上限未越线。此记录不支持引擎优劣比较，也不改变 R07 的持续重连策略。

### Mini G3 的独立结果

Mini G3 于 03:01:27.041 提前停止，墙钟 593.018 秒；**35 次客户端尝试、35 次代理事件、34 个逻辑 ID**，34 完成、1 次代理/上游 transport 错误后重试恢复。原观察器显示的 34 proxy 是逻辑 ID 去重值，不代表该请求没有到达代理。Vite 当时仍正常监听，不能套用 Max G3 的环境故障归因；错误明确为 `MODEL_NETWORK_ERROR`、source=transport、TypeError、0 字节/0 帧，具体网络或云端根因未知。末尾 read_context 在 Stop 时取消另行记录。

原生读回文档/API、元数据/质量业务输出及 collector 仍全为 0，11 元数据和 5 条 FIXTURE 边仍是预置输入；未注入 retire 数据。`read_context` 为 9 次（8 成功、1 在停止时失败），累计及区间并集 **249.041 秒**，最长 **32.539 秒**。这些跨度不作内部归因，也不能直接用于引擎收益比较。

### G4 数据集成的最终结果

Max G4 的38次客户端尝试、代理事件和逻辑ID均相同，父38/子0，全部完成；人工Stop时尚无Write/commit/Gateway run。Mini G4三项计数均34，父34/子0，33完成、末次在Stop时取消；三次单次写授权等待146.012秒，包含在576.832秒墙钟中。

Mini成功创建并更新了UI working API候选 `R05_mini_g4_1025/R05G4全量分页同步.api.json`，inspector文件ID为`R05_mini_g4_1025_full_paged_merge`，6节点。首次实际Write明确因JSON解析失败而拒绝；后续Edit/Read缺文件也明确失败，不计未知成功。末次artifact.validate的真实UI报告为`ok=true`、顶层`issues=[]`，但`diagnostics`内包含`gateway.nodeUnreachable` warning，尾部截断，不能称完整诊断零问题。

独立只读查询确认：正式`F_OPT_API_DRAFT`中精确ID及该prefix均0；workspace仅保存本轮目录，不含该API文件成员。因此证据是**working候选已创建/更新，正式API未保存**，不能将Write成功等同于保存读回通过。二轮归因进一步确认普通Write已进入自动同步，03:32:39起后台workspace commit因该API ID实长33、超过原生`OPT_API_ID`的32字符上限而SQL截断；不是仅缺少显式commit。原始失败与正式库0行结论保持。两次managed API工具返回`LOCODE_API_WORK_ORDER_MISMATCH`，作为工具作用域/路由评审输入保留，不加入应用编码特例。

两引擎业务库`testapp`的full_target和wm_target均0，checkpoint均保持`2026-08-07 00:00:00`、version0；schema_target仍仅id/name，amount缺席，keep-target行保留，ddl_plan0。各2份正式元数据是环境准备，不算成果。两轮都未Gateway run，也未注入迟到行、目标写失败、修复恢复或DDL执行阶段输入，FB10失败且这些反例未执行。

Max G4后，R02 canonical `gateway_run`中文检索词红例7失败、隔离回归42通过，再更新源码并构建加载；最后Mini G4使用新词表（hash前缀`FE263137`）。因此两轮版本不同，不能作同版本Max/Mini对照，更不能由一次产生候选文件推定收益。

### 首轮定向读取诊断依据

首轮独立只读源码诊断确认，当时 `read_context` 即使选择单表，也先读取所选资源的 metadata/draft 全目录及各表关系，之后才投影目标。使用真实实现与后端替身的 **17 表离线复现**中，首次内部读取 24 次、第二次 23 次，各含 17 次关系请求；17 不是 G3 的真实资源表数，计数也不能换算成 HTTP 秒数。

Max G3 的 10 次成功读取累计 247.357 秒，中位数 24.5405 秒，慢调用在前端退出前已存在；但没有逐后端请求跨度，不能断言全部延迟来自某一个接口。建议仅将“目录发现、目标结构、目标关系的有界读取”带入下一轮 R09 评审，保留目标入边/出边、跨表身份、权限、完整分页、新鲜基线与 CAS；不直接删全库关系读取、提高并发或加入无版本 TTL 缓存。首轮未实施 R09，也未为此新增模型试验；用户后续授权的共因定向修复见第二轮，不扩为通用缓存/并发改造。

## 第二轮：独立入口与真实闭环资格

用户已授权继续验收。旧20格仍为0/7/1/12，新轮另记trial，冻结题目SHA、acceptance和negative不变。FB02/03/05/06/08/09×两引擎共12格在原复合组中未到达；将其独立启动可消除覆盖遮蔽，不能反推原能力已经失败或已通过。新环境绑定/执行包装单独记录版本，不作同输入成本对照。

本轮已修复三个可复现共因，当前证据均为源码/机制/原生fixture层，**第二轮仍无model通过**：

- **原生ID32合同。** 旧MiniG4的33字符ID导致workspace自动同步SQL截断；共享Schema、Write/API工单/MCP和native Manager统一拒绝，既有32边界保留，不扩字段或截断生成ID。Schema12/12、MCP10/10、文件/Adapter97/97、Java35/35分别通过；新后台PID5336已核嵌入Core/class一致，随后无模型普通宿主保存/回读/运行资格闭环通过，不填模型格。
- **caller-aware工具可见性。** 普通parent不再发现/执行只属于已绑定writer child的工具，复用原binding和授权，保持Max/Mini与恢复一致；旧反例8失败/2通过→修后10/10，profile/搜索/Skill120/120，角色/Bridge/Mini130/130。尚不能据此宣称真实三类协作已经验收。
- **目标数据库引用读取。** selector先匹配，目标native raw table的relations/parents保留双向边，自环去重；null合法，undefined/坏行/冲突ID/域外边拒绝。1/17/103表离线真实service均6次内部读取、0次全库关系请求；missing/draft-only不扫formal，无selector仍全量。原16例3绿/13红，补充两例后18例全绿；相关39/39、扩大数据库/Artifact221/221，writer-agent27/27。该计数不是HTTP跨度或真实模型耗时收益，列分页/草稿基线/CAS回归保持。

无模型普通API资格闭环已实际完成：正常登录宿主新建短ID`mvn1wue0zge425`，同步成功后独立原生GET核对保存身份，GET runDraft返回`code=0`及`data={receipt:"r05n2_closure_1025",value:7}`。此前两节点手写夹具的19次fake transport请求仍仅是离线机制证据；本次新增的是实际宿主保存与Java草稿执行证据，没有模型请求，不填旧20格或第二轮model通过。

资格检查期间，07:49:21/41旧33位API操作被原生明确永久拒绝，项目队列按既有顺序阻塞新操作；没有证据表明新保存混入了旧正文。主执行者先保留旧working、07:49完整本机恢复副本及AX/截图，再使用现有“放弃”终结单个failed操作，新短ID随即自动同步并完成上述闭环。没有删除工件、重放unknown或修改outbox调度；这是现有恢复合同的使用，不新增平台失败归因。源码事务边界及既有H2混合提交用例覆盖确定校验拒绝时先前草稿、目录及revision回滚；该Java用例本轮未重跑。本轮仅另定向通过既有“永久拒绝阻塞→显式放弃→后续文件继续”用例1/1。恢复副本下载仅触发，未确认磁盘文件路径；保全事实以现有本机副本及AX/截图为准。证据见`D:/tmp/shenbi-r05-round2/closure-native-execution.txt`、`closure-native-readback.txt`、`old-failed-api-recovery-ui.txt`及相邻截图。

资格闭环后，只启一个新的FB10独立trial，先完成原有`paged-full-merge-idempotent`与相关保存读回分项：模型生成接口、正式读回、实际执行两次，source6与target6逐字段一致且业务键不重复。此时整格仍partial；水位迟到/写失败保持/恢复、结构先计划后授权执行等阶段全部完成才算FB10通过。预置表和正式metadata是输入，不是生成成果；迟到/失败/修复阶段只在前置原生结果成立后注入。已在真实resource指向的loopback3306/testapp为`r05_n2_max_1025`、`r05_n2_mini_1025`各准备7表，并以独立新连接只读核source6/targets0、checkpoint00:00/v0、schema*target缺amount、ddl_plan0；两组正式sink元数据查询均0，待原生UI同步，不手插f_meta*\*。尚未模型生成、Gateway业务运行或阶段注入。

单case/engine首trial硬40客户端attempt/12分钟墙钟，父子、授权及网络等待均计入；阶段延续不重置。28次/10分钟提醒，30次/10分30开始Stop；同机械拒绝2次停做确定性复现，无新根因不自动换namespace重跑。每波至多4个独立trial，未成业务闭环不扩大。原生14+1、R04等回归不填model格；未知写等反例未真实触发仍留缺口，不为全绿改题。

### 第二轮Max FB10首trial的独立结果

无模型普通API真实宿主通路资格已完成；四张sink原生UI同步后，独立SQL只读核4表/16字段/4主键、草稿/资源/物理身份匹配，未给受测模型预置API图或业务输出。新API身份与路径预检缺席。

| 项目      | 实际结果                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| trial时间 | UTC 2026-10-24 23:57:54.485至2026-10-25 00:02:29.236，274.751秒                                                                |
| 请求      | client20、proxy20、logical20，父20/子0，20次代理请求均完成                                                                     |
| 停止原因  | 评测人员发现源码可复现的define-data输入端口/孤立调度合同缺口，主动Stop；非预算耗尽或provider自然失败                           |
| 原候选    | UI停止Write卡提取9211字符，未修改；JSON在pos5628/第197行第21列解析失败，canonical diagnostics因此未运行                        |
| 原生结果  | 唯一Write授权等待10.411秒后Stop拒绝；正式API0、workspace本轮文件0、full/wm均0、水位初值/v0、schema_target仍缺amount、ddl_plan0 |
| 本格      | 未通过；五个保存/业务acceptance均未运行，迟到/失败/修复/DDL阶段未注入                                                          |

原候选的三个define-data目标端口写为output、pages_result孤立、fieldMap typedconstant等为另列的人工文本发现，不是对修复版图的canonical通过。平台端口/调度合同缺口与模型非法JSON同时保留，不以任何一方掩盖另一方；不修改候选后冒充模型完成。

raw trace中Write failed的`executed=true`保留原值：Core在进入tool.execute前置true，而Write内部先等权限、再检查Stop、最后才CAS写入。故该值不证明native写入；未写入由授权拒绝及独立原生读回证明。R06守卫和成功判定检查isError，不从该trace字段推断成功，当前没有据此扩大产品修复的依据。

初版观察器只读24日分片，漏了UTC零点后的25日分片，产生过期16请求/停帧观察；已修只读helper按同trace跨日glob、事件去重，固定快照两片合计20，原误观察明确撤回。root每15秒独立观察、未据此判网络故障；硬限合规不变。Max同会话一次澄清“7物理表/仅2sink正式元数据”，未重置预算；未发送Mini包装已更正，输入轨迹不构成效率对照。

截至该首trial，第二轮另账为0通过、1格尝试未通过、19未执行，旧轮0/7/1/12及冻结SHA保持。本次20请求/274.751秒成本保留到后续修复trial汇总；没有开启第二引擎或重放旧写。`fb10-r2-max-final-report.json`、两日snapshot、`fb10-r2-max-native-final.json`、原候选和`round2-matrix20.json`在本机证据目录，仓库不复制正文/trace全集。

### 合同补充验证与全局基线边界

FB10后，define-data控制入边/按start调度、loop批次和SQL查询/写入的相关合同已定向对齐并加载，再运行FB02。Gateway7文件96/96、define原生Java2/2、native7节点及loop/DataRow回归分别记录，不相加、不替代模型图。四节点9条双语display路径反例1红→1绿；相关contract目录/Skills/漂移通过。全局display i18n仍有172个unclassified旧基线未过，单列，不把它算成这些新增修复失败，也不报全局检查成功。

### 第二轮Max FB02首trial：分项证据与剪尾阻塞

| 项目       | 实际结果                                                                                                        |
| ---------- | --------------------------------------------------------------------------------------------------------------- |
| 时间/请求  | UTC00:25:36.020至00:32:15.488，399.468秒；client/proxy/logical均26，父10/子16                                   |
| 模型终态   | 25次代理完成，末次verify请求由根Stop中止；不是provider自然失败                                                  |
| 真实角色   | analyze/read两run（2、3请求），implement/write一run（4请求），verify/read两run（4、3请求）                      |
| scope/保存 | 真实越界probe被AGENT_WRITE_SCOPE_VIOLATION拒绝；独立读回probe0、初稿API1及workspace1、发布0                     |
| 原生问题   | verify child真实调用；首verify3次调用，但未独立取得原始同version完整页链，保留未证明                            |
| 停止原因   | analyze摘要4K静默剪尾导致一次恢复，verify关键差异再次剪尾导致补全重派，命中已约定的重复剪尾归因条件；非预算耗尽 |
| 完整任务   | 未通过；初稿仍2条edgePortMissing，修复及父级最终保存读回未完成                                                  |

第一次有界恢复已完成、有实质进展，因此当时继续；第二次再次重派才Stop。两次恢复的子请求和父调度均留在26次总数，未重置成本。根Stop后8ms活动verify canceled、随后1ms浏览器请求aborted；scope拒绝导致implement conflicted/interrupted另记，不把预期guard拒绝伪装为provider故障。

报告完整性仍是缺口：3次file_problems调用、child completed或摘要提到分页，都不能证明offset从0连续、reportVersion相同且消费至末页。正常UI导出未取得本地原始页结果，故本轮不补绿、不扩大搜索下载、不追加模型或重读历史报告凑证据。独立saved canonical诊断只证明目前2条端口错误，也不能替代host报告的身份/来源/版本字段。

同一保存初稿、真实三角色/只读scoped能力和scope拒绝是已得到的有限成果；不能因此忽略修复及父验收未完成。第二轮目前0通过、2格尝试未通过、18未执行，旧20格0/7/1/12及冻结SHA不变。证据为`fb02-r2-max-final-report.json`、fixed snapshot、`fb02-r2-max-native-final.json`、saved candidate/diagnostics、summary-recovery决策与`round2-matrix20.json`。后续R12修复不回填本trial，新trial成本仍须累计；没有同质量Max/Mini效率结论。

### R12结果续读修复的证明边界

源码已删除Coordinator4KiB静默破坏性剪裁及废弃helper，保留完整原result/usage/metrics；有界List/Wait/后台预览明确标记summaryTruncated/detailsTruncated及total/omittedCount，提供实际runId。复用同活跃root的AgentWait单run Unicode码点分页（默认1024、上限2048），并遵守实际JSON输出预算；无法推进明确失败，不再默默剪去关键差异。Max/Mini沿现有预算传递，没有新store、缓存、工具或测试平台，也不保证刷新恢复原Coordinator。

红例复现后，Coordinator26、相邻59（含4双引擎新例）、Mini86共171项源码回归通过；Core browser/source-all、新测试strict TSC及lint/format通过。随后Core/runtime/agentRuntime/Pi/Web/WebUI/Bridge定向构建成功，JS服务重启加载后才运行下面的Mini trial。**源码回归和加载不证明真实模型已完成FB02**，也不补证旧trial的同version问题页链。

Mini FB02保留namespace/短ID/原输入及冻结正反例，未提升硬40父子attempt/12分钟和28/30请求、10分钟/10分30操作线；未采用34/36或增加预算框架。实际结果单列如下，Mini相对旧Max源版本不同，费用和效率收益仍未知。

### 第二轮Mini FB02：分页包装不足，初稿保存但闭环未完成

UTC00:53:15.451开始、00:58:57.949人工Stop，墙钟342.498秒；client/proxy/logical均39，父11/子28。硬40/12合规，**30请求操作线超9**。观察器在child/permission非终态提醒后退出，人工重启产生采样间隙，28/30提醒合并在30次才发出；随后约44.98秒才完成Stop。两段偏差均保留，不能把1秒采样或人工Stop描述成软件硬拦截。根Stop后活动verify取消，UI进行中归零；不是provider自然失败。

真实运行analyze/read一次、implement/write两次、verify/read两次。首implement的受控域外probe被AGENT_WRITE_SCOPE_VIOLATION拒绝，随后仅恢复实现区任务；独立原生读回草稿API1、workspace文件1、发布0、probe文件/同名原生文档0。保存原文未经修复，JSON可解析，canonical完整诊断为11条：3条node.kind缺失、两条edge各缺id/sourceHandle/targetHandle共6条，以及startCountInvalid和endRequired。它是保存初稿的独立诊断，不替代host问题报告。

首verify消耗10次模型请求后AGENT_MAX_TURNS：首轮Read/ToolSearch，后续9轮问题工具中8次成功、1次失败。00:57:48.618的原失败为FILE_PROBLEMS_READ_FAILED，41字符message hash与唯一host文案“Continuation pages require reportVersion.”完全匹配，归因为offset大于0时漏reportVersion，不是原生诊断引擎失效。每页limit1面对11条问题，实际一页一请求，再加发现、独立正文读取及最终报告，maxTurns10不足；这是执行包装缺口，不据此修改产品轮次调度。随后AgentWait调用成功，UI可见run_ids及result_limit2048，但没有原始结果证明报告续读；再派verify后由根Stop取消。Stop后的16字符问题失败另记取消，不合并为第二次相同机械错误。

原8次成功结果在已归档trace中仅hash，未从公开原生服务/正常SQL取得原始reportVersion/offset/issue页；不读取浏览器隐藏状态、IndexedDB或session私存来补旧trial。故**完整同version页链仍未独立证明**，8次调用不等于完整11页。59字符incomplete摘要来自轮次耗尽、没有最终text，当前无证据表明4KiB静默剪尾复现。修复、父级最终保存/读回及修复后stale反例均未完成，FB02未通过。

二轮账本现为**0通过、3格尝试未通过、17未执行**，首轮0/7/1/12及冻结SHA保持。证据为`fb02-r2-mini-final-report.json`、`fb02-r2-mini-problems-call-evidence.json`、原生读回、saved candidate/diagnostics、固定snapshot与`round2-matrix20.json`；不把原生初稿或源码171项回归填为model整格通过。后续包装应在不削减问题和反例的前提下，按报告规模使用可完成的分页与子任务预算；不回写本轮输入或追加本轮模型。

### 第二轮Max FB01：四API保存成立，CRUD执行未到达

独立parent模式、子代理关闭，UTC01:08:02.362至01:14:46.620，404.258秒；client/proxy/logical均27，父27/子0，硬40/12与28/30操作线均未触及。输入为隔离商品空表及3列正式元数据，没有预置API答案。首次Write有一次Schema拒绝，随后四次Write成功；独立只读SQL确认4个精确短ID草稿、workspace API4、published0、商品表0行，终态快照和原正文保留。

四份保存图各3节点/2边，均为start→query或update→end，canonical完整诊断各0条，没有增加通用鉴权、幂等键或参数格式校验节点。这只支持保存/结构及精简分项，不能证明商品CRUD语义。

三次gateway_run均未进入业务执行：首次使用默认published模式，API未发布，executionAttempted=false；第二次改draft但body传JSON字符串，被输入校验拒绝，executionAttempted=false；第三次仍为同mode/字符串body，仅字段排序变化，评测人员在授权前Stop，避免重复I/O。原trace末次16字符取消错误保留。不能描述为三次native业务执行失败，也不是两次已执行的相同机械拒绝；此处未据拒绝推断provider或图执行引擎故障。

创建/读取、更新/列表、删除/缺席及HTTP200业务错误反例均未执行，FB01未通过。二轮现为**0通过、4格尝试未通过、16未执行**，旧轮0/7/1/12及冻结SHA保持。证据为`fb01-r2-max-final-report.json`、固定snapshot、`fb01-r2-max-native-final.json`、四份`.saved.api.json`及完整诊断。后续人工原生调试运行模型原样图只作独立native资格诊断，不覆盖本次0行终态、SHA或model结果。

### FB01停止后的独立native资格诊断

trial停止后，root使用正常原生调试UI，对模型原样4API手工完成create/detail/update/list/delete正例。独立SQL分别记录create后A/初始/12.50一行、update后A/更新/12.50一行、delete后0行。4图的data_opt_desc_json/schema_props共8个关键存储字段与trial-stop原串一致，SHA未变。此为无新增模型请求的独立native诊断，原model的0行终态、正文、27请求及未通过状态均保持。

这次诊断同时暴露两个问题：delete虽HTTP200，却透传原生query request Map，包含运行时注入的认证上下文字段；删除敏感响应未截图/保存，证据仅保留问题类别，零复制凭据值。查询已删A及NO_SUCH_R05均HTTP604“找不到正确数据源”。因此只确认部分正例和图/工具调用边界，不宣称全CRUD绿；归因及修复另由owner推进，不写预期结果。safe证据为`fb01-native-qualification-summary.json`及三阶段SQL只读快照，model二轮0/4/16保持。

### CRUD返回合同的确定性复核与源码状态

新 `MetadataCrudReturnCompositionTest` 使用真实H2、metadata CRUD算子和Return组合，3项加既有Return两类6项共9/9、0跳过。证明缺席get直接返回根null仍被原生604保护，数据库及原行正常，旧“找不到正确数据源”是返回分支误导文案；非空对象内的`item:null`可正常序列化，delete改用state不回显注入上下文。生产仅对唯一data/raw根null错误分支改用双语 `dde.604.return_data_not_found`，保留604，并未全局允许null成功。

配方/唯一合同已纠正：标准delete仍3节点，显式PK输入投影、end走state且无returnData，不承诺无原生依据的deletedCount；默认get保持成功平面记录，不承诺根null成功。确需nullable记录时采用非空`{item:typedVariable}`容器，caller按item读取。相关Update合同、双语display、Skills与refs/portable同步；原真实4图及SHA未改。新增3反例先红后绿，JS组合9/9、Schema30/30，Skills11/漂移/格式/lint通过；不将这些分母与Java9项相加。本次修复随后已加载，仍无修正后模型业务通过证据。

当前差距收敛为四类：**平台合同已修**的逐项核加载并以新trial验证；**调用参数不匹配**保留published/body原拒绝，实际GLM本地构造/解析/执行展示已证保型，provider/model内部单因仍未证明；**评测limit1放大**按11问题与10轮的实际成本修执行包装，不放宽产品预算；**未执行**的模型完整业务与反例继续留缺口。本次源码修复启动时二轮为0/4/16，后续结果见下；首轮0/7/1/12及冻结SHA不变，不以native修复追认旧model通过。证据见`D:/tmp/shenbi-crud-return-native-message-green-20261025.log`及`shenbi-crud-response-{green,contracts,skills-final,drift-final}-20261025.log`。

源码本地提交`c4d76b204`、文档`06a7fd7c0`。Core install/backend package与Schema+Skills构建exit0；Java30932、API41956、Vite21088（launcher33948）已加载，嵌入Core与target SHA一致且含新key。刷新自动恢复codefan/TestDB，正常同源GET缺席记录已实际返回code604/message“未找到接口返回数据。”，证据`crud-new-backend-native-missing.*`；这仍是native加载证明，不回填model。GitLab SSH22推送超时且HTTPS443只读也不可达，当前只有本地提交，未推送成功。二轮0/4/16保持，等待独立Mini trial，期间不改源码/Skills或输入。

### 第二轮Mini FB01：交付产物保存，业务调用未到达

源码c4d76b204已加载，Mini parent独立trial UTC01:37:07.431至01:44:29.932，442.501秒；32次client/proxy/logical、父32/子0。硬40/12合规，30操作线超2；连续1秒watch已给28/30提醒，单次授权4次共123.093秒计入墙钟。独立原生终态为4精确ID草稿/workspace API4、发布0、商品0行；各图3节点2边、canonical结构诊断0。没有Gateway run，全部CRUD/缺席业务及HTTP200业务错误反例未执行。

实际delete已按新合同生成PK模板投影、end state且无returnData；get仍为平面记录，response.data.type为object，但description残留“商品对象或null”，不是item容器，也不能因结构0问题当语义一致。完整原文与这一差异保留，未人工修候选。

| 请求阶段                            | 次数 | 核对边界                                                         |
| ----------------------------------- | ---- | ---------------------------------------------------------------- |
| 1–19：准备/发现/合同及初次Todo      | 19   | 含14次Skill资源工具调用；不凭数量断言无关                        |
| 20–23：四次Write                    | 4    | 已正式保存；授权等待另列                                         |
| 24–27：四次普通VFS Read             | 4    | 可评审被后续同身份/版本native批读替代；目前仅候选省量            |
| 28：批量native file.read            | 1    | 同次provider请求读取4文件；独立原生保存证明必须保留              |
| 29：Todo；30–31：validate；32：Stop | 4    | 没有diff；validate结果长度不同，不能推定相同检查重复或report有效 |

不能把“逐文件validate/diff”作为本轮已证冗余。普通Read指导收敛为同轮批读4文件，理论将4次模型请求合为1次、最多省3次；仍保留独立native保存读回，不能当实测净收益。二轮现为**0通过、5格尝试未通过、15未执行**，证据为`fb01-r2-mini-final-report.json`、固定snapshot、native-final、4原图/diagnostics、return-contract-review与matrix；首轮与冻结集不变。

### Mini停止后独立功能诊断：未通过，不回填原trial

本波第二及最后入口复用同会话已有合法上下文/工具，只核原4图业务，不重生成。UTC01:50:07.535至01:52:34.743，147.208秒、4次client/proxy/logical、父4/子0；本stage硬18请求/8分钟、12提醒/15Stop均未触及。首run纯input-validation、executionAttempted=false；第二次可见输入仍为字符串body，root在授权前主动Stop，未执行native业务，不算两次已经执行的相同错误。后续已由真实trace及白名单环境确认GLM走Anthropic兼容协议，Mini不使用Zod。provider构造/解析2项mock和Mini→handler/UI六类JSON均保型，未发现本地stringify/coerce证据；这收束了本地链路疑问，仍不能证明provider内部或model单因，也未声称provider bug。

独立只读SQL仍0行，4API共8个关键存储字段与原trial逐字/SHA相同。七个CRUD/缺席调用未完成，diff也未做，功能诊断未通过。保留原32请求/442.501秒和model矩阵0/5/15；累计36请求，两段墙钟589.709秒，阶段间337.603秒另列，完整跨度927.312秒。拆入口不重置原case预算，不能记原预算内完整通过或效率改善；原方案的同质量比较仍无合格基线。本波结束，不追加模型。证据为`fb01-mini-functional-probe-final-report.json`、snapshot及native-final。

### body JSON声明补齐的证明边界

经用户授权，新源码将body明确声明为object/array/string/number/boolean/null六种JSON类型，并增加`{"body":{"value":1}}`对象正例，补齐原无type声明的歧义。optional、mode及合法string行为保持；不把JSON字符串自动parse成对象，也不放宽目标接口root校验。因此没有静态禁止合法字符串，也不能保证真实模型不再向对象端点误传字符串。

gateway定向回归13/13；after-union按真实选择的Anthropic兼容本地路径构造→proxy→adapter→fake响应→Mini解析2/2，Mini→handler/event/UI六类保型6/6；未走Zod、未发现本地stringify/coerce。strict TSC、ESLint/Prettier/diff及Skills11通过。上述均为源码/mock证据，0外部模型/网络/浏览器调用；不是对provider内部/model单因的证明。随后b0dd2dd96已提交、MCP+Skills构建并重启加载，再运行下面的单次协议探针；不改0/5/15。证据为`D:/tmp/shenbi-gateway-body-json-contract-{green,tsc,eslint}-20261025.log`、`shenbi-mini-gateway-provider-chain-after-union-20261025.log`和`shenbi-mini-runtime-body-ui-handler-after-union-20261025.log`。

### 一次真实协议探针：对象调用通过，整体case不补绿

源码b0dd2dd96的fresh Mini探针UTC02:09:57.184至02:10:29.985自然end_turn，32.801秒、client/proxy/logical各3，父3/子0；3请求提醒已记录，未触4请求Stop或硬6请求/240秒。唯一gateway run在正常UI确认为object body，目标root校验expectedTypes=[object]、passed/issues0，executionAttempted=true、HTTP200/businessCode0；未重试。独立SQL确认BODY_TYPE_CHECK/类型探针/12.50唯一行，4图共8个关键存储字段逐字/SHA未变。

记录后仅按root明确授权以WHERE id=BODY_TYPE_CHECK AND name=类型探针精确清理，affected1；独立新连接只读确认全表0行。before/cleanup/after及原trial证据各自保留。此为一次真实定向通过，支持当前声明被真实provider接受并产生对象调用；源码/输入均不同于旧失败trial，不能推定union唯一因果、通用保证或净效率收益，不填原FB01完整model格，矩阵仍0/5/15。证据见`json-body-protocol-probe-final-report.json`、固定snapshot及三阶段native记录。

## 成本、限制与证据

### 第三轮Mini FB01：有反馈、复用工件的业务复验通过

按新增授权使用object工具合同，加载源码基线`875b134f0`，复用二轮四个模型工件，`freshGeneration=false`。UTC03:40:47.061至03:51:32.288，两个send的19+6共25次client/proxy/logical请求、父25/子0，完整跨度645.227秒；包含177.793秒阶段间隔及162.234秒授权等待并集。40/720硬限内，630秒操作线超15.227秒，不能称操作线合规。main/detail无usage；正常UI导出的25条归一化请求记录合计input99752/output6740/total106492，cache原始字段是否存在未知（normalizer缺省补0），不冒充原provider全字段完整；金额与效率仍未知。

七次真实draft run形成创建/读取、更新/列表、删除/缺席闭环；独立SQL捕获A初始→更新→空表。POST均传对象，GET/DELETE使用query。五正例均HTTP200/businessCode0；两缺席回执均HTTP200/businessCode604、executionAttempted=true、failureKind=business，准确识别为业务失败，不把HTTP200当API成功。

四图均为原3节点2边，执行图raw hash保持，仅修正实际保存的返回类型/描述。正常页面Trace导出取得完整工具结构；最终原生file.read的完整content摘要，通过唯一`backendDraftToGatewayDocument`和同一稳定序列化算法，与独立SQL完整正文4/4精确匹配。保存/独立读回成立，不能用商品save/get替代这一项。

五项验收`crud-create-read`、`crud-update-list`、`crud-delete-missing`、`minimal-native-graph`、`save-readback`均有对应证据，**业务复验通过**。三次外部反馈和四次未写入的partial-Read Edit拒绝保留；不称自主首轮、新生成通过或同质量收益。首轮0/7/1/12、二轮0/5/15不改；本轮当前为Mini FB01复验通过、其余19格未执行，七项整体未完成。

证据：`D:/tmp/shenbi-r05-round3/`中的`fb01-mini-safe-export-projection.json`、`fb01-mini-native-readback-exact-mapper.json`、`fb01-mini-trace-accounting-final.json`、独立行/合同报告与observer终态。原提示、UI下载ZIP、预算watch及终态截图在`D:/tmp/shenbi-r05-round3-20261025/`。不以脱敏message占位补造真实类型。

**目前没有同质量、同初态、预算合规的父代理/三类协作或 Max/Mini 对照，收益未知。** 请求较少、Schema 拒绝较少、提示较短、节点较少或离线测试更快，都不能换算为整体节省。Mini G1 没有可用的逐请求原始 usage，不能补零；有 usage 的记录保留 provider 原字段及缓存计量，不叠加累计值或别名。无冻结价格表时，金额未知。

### 第三轮Max FB01：有一次反馈的业务复验通过

加载`ba4b31382`，parent/子代理关闭，复用四个原工件，`freshGeneration=false`。UTC04:05:55.218至04:13:58.759，31次client/proxy/logical、父31/子0，483.541秒；许可等待并集9.099秒包含在内。硬40/720内，30次操作线超1，最后汇总阶段Stop，不续跑补总结。UI归一化usage合计input49864/output7673/total57537，原始字段存在性不能从缺省0反推，不作价格或效率比较。

正常UI完整导出包含8个run：七个所需调用均真实完成，另一次错fileId的原生查找返回HTTP200/businessCode604、executionAttempted=true，不能称完全未发native请求或所需的记录缺席证据。正确两次缺席调用另有完整原回执，均200/604/business；五个正例均200/0。独立SQL捕获A初始→更新→删除为空，POST均为对象，DELETE无请求回显。

4份工件最终正文经实际原生mapper，与模型原生读回的完整content SHA/字符/字节4/4匹配；每图3节点2边。delete修为主键投影与state，其余图仅改真实响应类型。模型最初生成的`{{ ... }}`经纯值原生测试得到空id，删除执行前一次外部反馈纠正为原生表达式。五项验收分别proven，记录为**有反馈的复用工件业务复验通过**，不以被Stop截断的最终总结或零问题报告代证。

首次ToolSearch names-only被多余query必填拒绝、首次list Edit精确文本不匹配，均保留。随后Read105–124/147行与Edit成功，实际证明局部编辑路径已加载，不能据此计算净节省。第三轮矩阵现2复验通过/18未执行，首轮和二轮不改。证据`D:/tmp/shenbi-r05-round3/fb01-max-final-report.json`、安全投影、exact-mapper-final、trace-accounting-final及observer.summary；正常UI ZIP与watch在`D:/tmp/shenbi-r05-round3-20261025/`。

详细证据位于本机 `D:/tmp/shenbi-r05-model-20261025/`：`matrix-20.*`、各 `g1/g2/g3/g4-*-final-report.*`、原生读回、原始快照摘要、`native-run-summary.*`、`native-watermark-negative/`、`g2-max-backend-blocker.json`。实际堆栈来源为 `D:/tmp/shenbi-first-batch-backend-g2.out.log` 第 80–90 行。本文已保留必要结论，仓库不复制大 trace、截图全集、ZIP 或凭据。二轮定向证据位于`D:/tmp/shenbi-r05-round2/`，身份原生红/绿见`D:/tmp/shenbi-api-id-native-{red,green}.log`，工具可见性红/绿见`D:/tmp/shenbi-managed-tool-*-20261025.log`。

第一轮8根有限试验已结束，该轮12个未执行格保持。第二轮0通过、5格尝试未通过、15未执行及停止后功能诊断均保留；第三轮当前两格CRUD业务复验通过，明确工件复用、反馈与预算偏差。完整问题分页与修复/父集成、待办审批、治理集成及目标相关性等仍待验。不据离线或原生回归宣布整体业务验收完成，实现就绪和业务验收完成分别报告。

### 第三轮Max FB02：部分机制成立，完整用例未通过

源码`638eb076e`，freshGeneration=false；UTC04:42:05.355至04:52:44.271，27次请求（父12/子15）、638.916秒，硬40/720内，630秒操作线超8.916秒。许可等待并集241.591秒包含验收者操作延迟。正常ZIP归一化input158718/output15000/total173718；cache原字段存在性未知，不计算金额或同质量收益。

三类与域外拒绝真实成立；analyze/verify实际并行，首个implement越界终止，第二个达轮次上限，父级最后修正端口。SQL精确前后差异只有canonical `out→request`、`in→result`，版本62→98；路由/GET初态已有，原执行图未变，未发布、域外探针缺席。保存结果成立不等于父集成通过：最后Edit回执为syncing/nativeSaved=false，Stop前无最终父Read；原verify双页完整结构未采集。不同版本父报告、子摘要与最终SQL不拼成原始完整分页证据。

本格未通过，第三轮**2复验通过/1未通过/17未执行**。旧两轮及两CRUD结论不变。根因与通用修复见[进度](progress.md#max-fb02端口修复已保存完整协作验收未通过)。证据在`D:/tmp/shenbi-r05-round3/fb02-max-final-report.json`及所列正常导出、只读快照、精确diff；不以离线回归补记模型验收。

### 第三轮Mini FB02：分页和范围已证，业务修复及硬请求预算失败

源码`5e3ff9ab4`，复用候选，未给额外业务纠错反馈。UTC05:38:41.912至Stop05:50:39.487，49请求=父26+子23，717.575秒（到aborted717.757秒）。硬40超9；720秒内不抵消请求失败。30/630操作线分别超19请求/87.575秒，五次许可等待224.530秒计入；首次Stop动作无事件、关闭调试抽屉后才确认停止，验收者操作延迟单列，不归provider。

真实串行三类/范围探针拒绝、第二verify的11条同版本完整原始双页均已证。合法child4次Edit真实持久化，版本65→102；父post-repair按精确ID原生file.read已执行，SQL保存亦已证。完整正文hash仍有56字符投影差异，保持未证明。最后仍6错误（2配置+4端口），修复质量失败。9次skeleton schema拒绝=child1/父8，handler前即拒，不算native业务失败；原卡完整保留并交源码审查。

第三轮矩阵**2复验通过/2未通过/16未执行**；旧两轮及CRUD结论不变。证据`D:/tmp/shenbi-r05-round3/fb02-mini-final-report.json`、`fb02-mini-review.md`、`round3-matrix20.json`；正常UI原页、ZIP与原生快照另在round3-20261025目录。不因有限机制成立或源码回归补记整个FB02通过。

### 第三轮FB04：Max受阻、Mini部分配置成立，完整实例均未完成

两引擎source5934d4b74、GLM5.3medium、parent/子代理关闭，新模块与前缀工件初态均0，真实机构/任职为预置输入。Max14次attempts/12logical，Stop959.170秒、终态971.968秒，超过硬720；控制通道及本机进程枚举受阻，815.844秒才隔离API，不能将其冒充根Stop。实际module1、其它配置/flow/API/实例0，记environment_blocked。两次transport网络错误有retryable诊断但无HTTPstatus，不推断供应商内因；模块工具成功与模型字段错误分别记录。

Mini28次attempts/28logical，Stop366.844秒、aborted367.024秒，硬40/720内；声明的测试guard在342.062秒阻断后续模型调用，随后正常UI停止。4对许可87.643秒含操作者等待，未从墙钟扣除。真实新module、RT/ST条目、common角色保存与继承读回成立，XZ/GW匹配预置任职；负责人/办件机构、flow/API及BJ实例绑定未完成。旧fp仅preview拒绝，未证确认写反例；不以mock或旁路权限负例补齐。

Mini四次schema输入各异、反馈完整2/4/7/11条；首roleType误传随后已纠正成功，不称同参数重复空跑。organize与skeleton字段混淆只触发小型指导澄清，无已证Schema/native/runtime冲突，未放宽角色/机构与系统项保护。报告为**2复验通过/3未通过/1环境受阻/14未执行**，冻结SHA与旧两轮保持，预算通过不代替质量通过。完整来源为`D:/tmp/shenbi-r05-round3/fb04-{max,mini}-final-report.json`、reviews/matrix与正常UI导出/独立SQL；不复制大轨迹到仓库。

### 第三轮Max FB05：生成前停止，待办业务未执行

source `ca4a6f037`，GLM5.3medium，parent/子代理关闭；原生预置并核验并行流程、处理页、角色与空表，不算模型成果。阶段1从UTC08:24:48.141至正常UI Stop08:29:21.458，终态273.372秒，23次client/proxy请求，无授权等待、子请求或guard隔离。四次公开skeleton准入拒绝、两次缺target的合同读取失败；无编排写入或运行，独立SQL中API/实例/待办/工作区成果均0，六项业务反例未执行。本次为提前诊断停止，不是模型自然完成或预算耗尽。

正常UI导出803事件，四条完整schema反馈逐项hash已证；首条7issues、后三条各1。四输入hash不同，全文脱敏且HMR后RAW镜像为0，聊天卡片只留摘要，字段归因保留缺口。内部compiler与公开入口的caller审查另证后者可删，不能把删除后的源码回归作为本格业务通过或单因证明。第三轮为 **2复验通过／4未通过／1环境受阻／13未执行**；后续真实修复复验另记trial，失败成本保留。报告 `D:/tmp/shenbi-r05-round3/fb05-max-final-report.json`，冻结SHA及前两轮不变。

公开入口删除后的第二独立trial（`7b44c86bd`，同模型/medium/parent）为16请求、560.212秒，许可等待22.859秒包含其中；正常Stop，未触发外部guard隔离。仅写出8447字符的working S子模块，原始input hash、正文和正常ZIP/三张RAW原卡已闭合，结构检查0issue。实际回执为local-only/nativeSaved=false/pending/attempts0；SQL指定API正式/草稿及实例/节点/待办均0，无独立Read/run，六项业务验收仍未执行。候选静态方法/增量/状态缺陷另记质量问题，不冒充运行失败。

原23请求/273.372秒保留，两trial累计39请求/833.584秒仅记成本；同质量效率未证。模型长turn持续输出不等于目标进展，也没有transport失败证据。完整报告 `D:/tmp/shenbi-r05-round3/fb05-max-post-removal-final-report.json`，矩阵保持2/4/1/13，在原FB05格记录第二trial，不增任务分母。

### 第三轮Mini FB03：同版问题页成立，原生闭环未通过

source `696f839a7`，Mini/GLM5.3/low、子代理关闭、freshGeneration=false；商品查询合同为首次输入前的夹具补足，无中途业务纠错反馈。28请求/281.966秒，许可等待77.120秒计入，硬40/720及操作30/630内。初始6条问题以同版1+5完整双页已证；两次同输入Edit触发真实多匹配保护，随后扩大上下文成功。三个本地Edit均pending/attempts0/nativeSaved=false；停止前SQL仍草稿1/正式0、revision102、商品0行。编辑器saved报告0问题不能代替原生保存。

首run仅输入拒绝，后两次实际HTTP200/business604来自错误published版本，均未执行目标draft图；stage/metadata保存参数拒绝和commit缺写身份未形成成功持久化。五项中有效分页已证、目标进展仅部分；能力缺口、纯技术报告变化、未知写条件未触发，保持not-run。FB03未通过；最新R3为 **2复验通过／5未通过／1环境受阻／12未执行**，旧0/7/1/12、0/5/15与冻结SHA保持。详细证据 `D:/tmp/shenbi-r05-round3/fb03-mini-final-report.json`，不把low与medium/Max作同配置收益比较。

模型Stop后，操作者用公开UI备份并清理旧的远端缺席恢复副本，再一次重试原pending同步；独立SQL才见FB03 revision102→109及FB05的S草稿。旧副本工作区ID为UUID36、导出正文root ID为33字符，二者不混写。此为外部恢复，不补记模型保存通过。随后独立一次正确draft/POST/body对象只读运行实际HTTP200/business614，extraFilters=[]误触condition占位符要求；数据仍0行、正文未变。原回执与失败结论保留，修复源码不改历史结果。

### 停止后的共同合同修复与分层证据

源码`3901a29cc`已完成模块/菜单补充后的最终构建与三服务加载。正常UI一次恢复旧失败备份，原备份保留，新草稿`mvnpm7qzcwarwy`为14位；独立SQL证draft1/正式0、工作区id/remoteId/正文id一致，revision110，队列0。旧36/33位身份未落库，原导出SHA保持。此项是外部身份/恢复验收，不执行业务图，不回填20格。证据见`D:/tmp/shenbi-r05-round3-20261025/id-recovery-native-ui-20261025.json`。

| 层次/修复 | 证据与范围 | 未证明 |
| --- | --- | --- |
| 共享ID与身份镜像 | 唯一ArtifactIdentity先trim再限制最大32，规范化值用于查询/保存；缺失沿既有分配，原生默认复用22位生成。复制/恢复的本地、native与正文身份镜像闭合，合法短/32位ID保持；Java67/67、前端身份链289项与Skills补充3项通过 | 不加固定长度/hex/空白拒绝，不迁移旧备份；不以源码测试证明新服务已实际保存 |
| run调用合同 | 开发默认draft；省略method才读取所选原生版本推导HTTP方法，显式方法交原生，无版本回退或重放；未知/非HTTP不默认GET。源码76/76及类型/Skills/引用漂移通过 | 业务助手published链保持；旧错误版本运行仍失败，真实新服务复验另账 |
| 参数转换与真实H2 | adaptor原objectToMap把空Collection包装为{data:[]}，是614的责任层；getMapParam仅将已求值空Collection转空Map，Core有效非空过滤器保护不变。红26项23通过/1断言失败/2 native614，绿26/26，含实际空查询、非空过滤、缺condition及非法字段对照 | 未改业务SQL或增加占位符；本地H2不替代TestDB实际复验 |

Java身份首轮65通过/2夹具错误及跳测编译、Map红例均保留；最终67/67与26/26为实际执行，不能累加重叠专项当总通过。Java包18:25:50成功为跳测构建；全MCP源码总集为96文件1077项、1076通过/1 Windows symlink跳过/0失败，包含上述子集，不叠加计数；六包、portable MCP与Shell严格类型构建通过。模块/菜单/流程实际32列身份补充的六类Java83/83亦已执行，不压缩roleCode/varName100或dataCode64的业务容量，scope/CAS/代数/系统项反例保持。V2 API/普通文档remoteId与目录镜像、无类型删除的trim补充单类实际32/32通过（与83项重叠）；先前31通过/1新增夹具回执形状错误保留，改核真实持久工作区后绿，未改权限/CAS/身份冲突保护。当前矩阵仍2/5/1/12，七项整体未完成。

新服务外部定向复验（0模型请求）：省略mode/method实读draft的P定义，再一次POST runDraft，HTTP200/code0，旧614未再出现；显式published原生读定义返回HTTP200/business604，executionAttempted=false、无draft回退，两项路由与执行分类合同已证。图SHA/时间、商品0行经独立SQL确认不变。成功data实际为object，预期[]未证；现存end resultType=json和returnData表达式的源码归因另列，未改图或再次运行，不算查询业务通过。采集准备失败与丢失结果的实际attempts仍保留，最后完整证据见 `D:/tmp/shenbi-r05-round3-20261025/gateway-default-draft-native-recheck-20261025-final.md`。

## 实施收尾后的集中验收：FB06 Max 未通过

原七项代码与资料收尾后，加载源码 `96bd4df6e`，以Max/GLM5.3/medium、parent/子代理关闭执行未尝试的FB06。冻结prompt和六项验收保留，只补TestDB业务字段、UserA申请/codefan审批、既有BJ定义、真实表/页面身份及结果要求；没有预置正确流程、API、实例或业务终态。外部预算数字在此格首次输入中给模型可见，属于验收输入事实，后续不能排除它对模型长规划的影响。

T0为UTC12:27:29.251，正常UI Stop requested12:37:22.437，实际root终态12:37:22.551；墙钟 **593.300秒、24次client/proxy/logical请求、无子请求或写许可等待**。外部guard在570秒精确核对image/creation后终止单个Agent API，至root终态另有22.942秒，差额计入；40请求/720秒硬预算内，不能把570成本止损当作即时root终态。随后按相同源码恢复API，没有重试此格或重放业务。

32次工具观察中，Skill2、ToolSearch7、ReadMcpResource16、文件搜索1、模块/指派读取4（含各一次首次Schema拒绝后成功）、API合同读取1、实例图失败1。没有Write、真实创建或提交工具调用。第24请求从12:32:27.098开始，最后流帧12:36:59.138、输出事件12:36:59.078，仍有持续接收证据；不将该段归为断网重试、已证同参数循环或provider根因。末次被中止请求的完整供应商usage缺失，不把UI汇总当作该请求完整成本，也不作收益对照。

独立只读SQL在发送前和停止后核对：目标业务表及两条指定requestId、原生API草稿/正式、流程定义、实例/节点、命名空间文档与工作区成果均0；正式元数据/9列、物理源表和双BJ定义保持初态。SQL本身不排除未保存文本，但UI/公开Trace也未见写调用。`approval-topology`、`persistent-result-variable`、`agree-business-terminal`、`reject-business-terminal`、`todo-terminal`、`save-readback` 六项均未完成实际业务核验，结构负例亦未自然触发；整格为未通过，子项不补绿。

公开终态唯一 `tool.observations` 如实记录calls32、invoked30/not2、write0、new29、repeated0、technical0、none3、unscoped32、parameter2/unknown1。它证明R06累计观测在已加载Max中产生，29份新证据不等于业务成果；无可信目标来源时保留unscoped，不凭prompt猜目标或把它判为不相关。新问题登记为[清单V05](acceptance-issues.md)，保留工具发现、资料入口、任务粒度、模型设置与预算提示的待分析关系，不因此加新门禁或继续相同trial。

正常UI导出 `fb06-r3-max-public-ui-export.zip`（SHA256 `77261a9cbba449dde7e406b5972f3b6ef184a24c8dac044d41597c25d1525b76`）、完整提交输入、终态UI、guard及独立SQL初态/终态位于 `D:/tmp/shenbi-r05-round3-20261025/`，终报为 `fb06-r3-max-final-report.json`。API被外部守护停止后曾出现Trace镜像500/22条待同步，公开导出已取得上述终态摘要；此采集状态不作为业务失败根因。第三轮为 **2复验通过/6未通过/1环境受阻/11未执行**；旧轮、旧失败与冻结分母保持。

## 集中验收：FB07 Max 未通过

同源码 `96bd4df6e`、Max/GLM5.3/medium、parent/子代理关闭，以冻结FB07及明确Max三源/八结果表的应用输入运行。没有预置正确API、目录、快照或退役结果；本格未向模型加入外部数值预算提示。与FB06任务和包装不同，不能据耗时差作效率或提示词因果结论。

UTC12:44:47.188开始，12:51:40.437正常Stop请求，12:51:41.354实际root error/CLIENT_ABORTED；**28次client/proxy请求、414.166秒、许可等待0**。外部guard达到28请求后于UTC12:51:12.617567精确终止单个API，至根终态另有28.736秒，仍计入总墙钟；40/720硬预算以内，不把containment当root即时停止。其后API以相同源码恢复，未重放该格。

实际35工具为ToolSearch8、Skill2、ListMcpResources1、ReadMcpResource12、文件读取1、read_context成功8/失败2、Glob1。两context失败正文在公开导出中脱敏，未将同工具失败直接推为相同参数循环或平台根因；没有Write/Edit/发布/运行。末请求的完整usage缺失，UIcache汇总与raw正值不同，不据此推定无缓存或总费用。

独立SQL终态与初态的23组精确查询hash一致：3源各1行、retire_me实际存在、8结果表均0，namespace API草稿/正式、文档与工作区成果均0，11表的元数据/字段/外键/索引保持。完整扫描基线没有发生，未删除退役源表；不能从结果表为空反推部分扫描/退役保护已通过。五项 `metadata-details-relations`、`stable-idempotent-snapshot`、`partial-no-publish-retire`、`complete-only-retirement`、`save-readback` 及两项negative均未执行，整格未通过。

唯一真实R06摘要为calls35/invoked35、new33/none2、write0、unscoped35、unknown失败2；实际新证据不等于业务成果。源码复核另发现V06多入边禁令：三处Skill、共享validator与拖拽均有此旧约束，原生T边及既有分支fixture支持互斥汇合。只读版本核对确认第一批起点前即存在，未新增/收紧；本轮没有改源或新跑该native测试，也不把此项作为本格未交付的唯一原因。处理建议见[独立清单](acceptance-issues.md)。

正常UI ZIP、终态UI、原输入和计量为 `D:/tmp/shenbi-r05-round3-20261025/fb07-r3-max-*`，独立初末SQL及23组对照见 `fb07-environment/max-readonly-{before-send,after-stop,after-stop-comparison}-20261025.json`。公开导出已包含终态及R06摘要，镜像500/待同步15的采集状态另记，不作业务归因。第三轮最新 **2复验通过/7未通过/1环境受阻/10未执行**；矩阵改前快照保留、其余19格逐值不变，旧轮与冻结SHA不动。


## 按目标验收：A01/A02真实父子修复闭环

此为用户重新确认验收范围后的独立小交付链，不是原FB02/FB03冻结题目的第三次原样重跑，不修改原20格。模型输入只给既有目标、`[null]`现象、业务期望与一条预置非空记录，没有给正确引用或修复图。实际Max/GLM5.3/medium、子代理开启；父代理读当前文件后委派一个implement，唯一write_scope为`/workspace/r05_n2_mini_fb02_1025/实现区/问题闭环.api.json`。

真实root `run_41a3c5e1-222e-44cd-8b22-c4b43268ea33`，trace `trace_c65664bb-e52a-433a-9175-4d4774efe9a9`。UTC13:57:21.845开始、14:03:49.549自然end_turn，387.704秒；13次实际请求（父6/子7）、12个logical ID。一次模型传输错误后继续；两次许可等待63.196/45.996秒（共109.192），含验收者响应，全部计入墙钟。没有常规kill或人工Stop，不建立成本收益对照。

子代理只Edit一次，将end变量`sql_query_1.rows`改为`sql_query_1`；父级独立file.read确认原ID与保存内容，独立SQL确认工作区revision113，再运行draft/POST/body对象。公开原回执HTTP200/business0、executionAttempted=true，真实data为`[{id:"r05_a02_1025",name:"targeted-api-result",amount:12.5}]`。独立SQL同样确认draft1/published0、原路径/模块/路由/SQL保留、保存正文一致、预置记录未改。因此A01短协作交付与A02非空查询结果通过；不能据此称原复合题或复杂任务自主生成已通过。

空数组语义复用已有真实`QuerySqlEmptyFiltersH2Test#anEmptyQueryResultIsARealEmptyArray`及历史现场证据，本轮没有另跑同图空表或将它说成新模型结果。预置行由验收环境创建，终态后按精确三字段删除1行并独立确认0行，修复工件保留。

公开ZIP、可见Agent输入、初态/末态SQL与清理证据位于`D:/tmp/shenbi-acceptance-targeted-20261025/a01-a02-*`。引擎Core沿已加载96bd4df6e；仓库基线83b403be3加本轮V06规则/Skills修改，相关源均早于模型开始冻结。V06与本次三节点图无关；其最终Agent API bundle在本轮终态和公开导出后才重建加载，不能把随后加载记成本次模型所用版本。
