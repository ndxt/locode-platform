# ShenBi 验证与范围

所属领域：shenbi。状态：当前验证方法及截至2026-10-14的历史验收结论。代码核验：2026-10-14；基线 `b9177d40d`。本轮文档清理只做隔离测试/路径与字节核对，不启动模型或现场业务。

## 测试分层

| 层 | 入口/判定 | 不能替代 |
| --- | --- | --- |
| 结构与合同 | Skills validators、Gateway/Page/Flow/ER静态validator、tool input、identity/CAS | 实际权限、完整API、业务结果 |
| Runtime机制 | [vendor/test](../../../locode-www/vendor/claude-lib/test)、[Mini tests](../../../locode-www/packages/agent-pi)的scripted adapters与持久恢复 | 真实模型生成或自然中断归因 |
| Node/公开分发 | shared MCP/Bridge tests、公开包test、built stdio与PDF附件单例 | npm已发布或全现场覆盖 |
| 原生隔离 | core现有JUnit/H2/Mock；FrozenQuote默认5机制例 | Java全图/业务/HTTP与生产host权限 |
| 真实只读核验 | 冻结范围、实际身份与完整前后保护；读取摘要/正文分别标记 | SAVE/SUBMIT、审批、发布或计划ledger验收 |
| 真实用户/业务 | 当前正式页/接口、普通身份、原生终态及业务反例 | 其它应用、租户、全历史、生产容量 |

默认不启用 `locode.quoteObservation` 或 `locode.quoteNumericObservation`。带这些属性的两个用例追加新的受限原生脚本观察，历史gold/静态失败/缺席不重评分；输出归core/target，不写document或测试输入。完整运行的前提另需当前授权。

## 第一轮：范围分别保留

- **公司 VERTICAL-001**：TestOnt01/Toftxj8v，原15目标、12要求、20原生例、7API、4页面、11字段、2流程。历史19/20保持，最新fake仅2/7；原unknown stage、四页面交互及本体/五域采用未全部完成。
- **本机 LOCAL-CHECK-1003**：run `local-20261003-143730-6fb2`，独立应用/模块/库；原15目标、12要求、41子项、20原生、7API、4页。2026-10-10复核8/41、legal-draft1/20、父项0；33子项及19原生未完成。11字段只代表存储层。
- 2026-10-09复核23动作：动作/证据层完成11、复用6、受阻5、条件未触发1；遍历完成不等于五域业务验收通过。公司、本机和后续B15不互填ID或通过数。
- Max/Mini恢复隔离矩阵各14例，共28/28；覆盖压缩、残缺工具流零执行、429/Retry-After、丢回执三结果、停止及版本/身份局部失效。usage=null，不证明真实模型恢复收益或长期worker。

原始出处为基线 `document/shenbi/process/agent-evaluation/vertical-001/`、`check-1003/`、`2026-10-09-verify/17-current-unfinished-report-20261010.md`。必要恢复身份和禁止重放规则已收编到[唯一遗留](../backlog.md)。

## 第二轮：唯一当期收口

状态来源仅原 `agent-improve/progress.md`，不采用较早 capability-matrix 的“B15进行中”覆盖后来的收口。B01–B15在调整后当期必要范围完成；原strict全场景与失败标记保持。

| 批次 | 实际代表性范围 | 限制 |
| --- | --- | --- |
| B01/B02/B06 | 需求Skills/按需路由/可选本体/模块前置；共享registry、Schema/effects和精确Long往返 | 格式/身份成功不证明全部需求语义 |
| B03 | 真实共享草稿96/96、两列候选87/87、选定f068保存96/96；原stage仅一次commit，仍unpublished | 19份可读正文含所选、18未选保护；新f068没有独立Browser正文回读；零DDL/DML/sync |
| B04 | 管理往返、两真实应用隔离、普通UserB知识页首轮6/6与刷新续轮5/5 | 缺真实跨租户/历史未归属现场样本、SSE完整轨迹；不证明此次新同步 |
| B05 | 菜单/角色完整快照往返、fingerprint/CAS/重放/保护；UserD允许、普通UserB LIST/CREATE业务403 | 外部UserB PAT、权限专属网络unknown未现场验 |
| B07 | Browser官方fetch/hash正例、stdio Word1/1、PDF26/26全文/hash、独立Search接线与安全负例 | 公司同URL配对339/340、整体false；DNS198.18.0.47被拒绝，不绕过 |
| B08 | 5目标/16要求计划Browser保存identity1146，fresh built stdio恢复16/16 | 12未分配；两API runtime stale，其余unverified，全部publication unverified |
| B09 | F06 v4原生双终态1175/1175与已声明范围保护 | 无登记acceptancePlan，官方acceptance unverified、fullF06Acceptance=false |
| B10/B15 | Browser/stdio开发合同与代表性现场对齐，材料、DB/页面/API、权限、知识、审批分别举证 | Bubble仅应用内；F08未全覆盖，不关闭第一轮strict样例 |
| B11 | typed API工单、fresh原生依赖、CAS、父代理接线、extProps.params统一、描述符验证与生成映射；专项通过 | 修复后的同条件收益尚无新实测，保持显式pilot |
| B12–B14 | typed API父代理压缩/重建与版本门禁22/22；专用代理与并发决定 | 固定夹具非全部业务；profile仍显式pilot，默认并发3，无收益证明 |

F06原首次SUBMIT业务800和v2/v3只读失败保持；v4成功不改旧失败。F08日志页仅4个span→Typography.Text改动，普通UserB仅当前一行展示通过；没有新业务写入，不能当全部历史行或F08全场景。待办GET成功不等于导航卡片/本人任务可办理。

## 六项增量与本地部署

I01模板边界、I02API写前校验、I03诊断、I04中文检索、I05模块搜索、I06已审API骨架均完成并部署。I01–I05155项中154通过/1既有Windows权限跳过；最终共享MCP1052通过/1跳过、Bridge47/47、Java27/27、builtstdio/PDF3/3和四服务9/9。重复专项已包含在全套，不相加。

真实UserD I06只读核验通过，12工具调用、10直接原生GET（内部请求未额外instrument）；保存、发布、业务和模型均零。骨架结构成功不计业务。原失败日志通过Git保留，当前core/backend跳测打包不算测试证据。本轮没有重新发布npm，也没有同输入真实模型收益对照。

## 已知前端基线

2026-10-13 workspace host76/76及editor-ui类型通过；同阶段editor-ui全包755/782、27既有失败，Shell148跨包类型诊断、AppShell17失败。定向修复零新增失败，不把全包说成全部通过。原六个ignored日志逐字节包含在基线tracked ZIP，I04三个ignored日志同样有tracked ZIP；Git来源及SHA可复核，不需常驻日志全集。

## 本轮文档清理的定向验证

2026-10-14，JDK17完成生产/测试编译，FrozenQuoteNativeObservationTest默认5项通过，两个显式观察例未设属性按计划跳过；未启现场观察或模型/业务。16个JSON（14冻结输入/旧观察、2业务助手夹具）迁移逐字节SHA一致，缺席concurrency-2-labor保持，新增资源.gitattributes保留原字节checkout。

Node评测/观察器安全/只读collector及配置拒绝测试30/30通过，ontology受影响静态生成13/13通过（另一次19项含6个重复评测，不加总）；评测10源/测试入口严格类型检查与配置2源类型检查通过。初次迁移评测18/20，两个失败定位到旧相对fixture路径，更新单一新资源路径后完整30/30。旧api-paired测试工具严格类型检查另检出MJS声明绑定/回调类型，已按当前同源declaration及async合同修复，最终零类型错误；没有运行真实模型paired。原生运行时场景/历史业务分母不由这些路径测试升级。

## 2026-10-20 选定优化验证

完成用户选择的1–6和8，7及9–12暂缓。本轮未调用真实模型、写业务数据、执行DDL/同步/发布或重新发布npm，不计算整轮效率收益或关闭旧业务样例。

| 范围 | 实际结果 |
| --- | --- |
| 共享MCP全套（含取消、目录环、错误分类、静态复用、跨scope版本/缓存） | 1102通过、0失败、1跳过，总1103 |
| 循环保护、既有工具退避、账本与用户队列 | Core93/93，Pi23/23 |
| 文件写取消、文件工具/持久化、typed Page/API | 131/131；与其它组重叠，不相加 |
| Panel预发送Stop、迟到读取、零DB预扫描及lifecycle | 13/13，9/9 |
| DB候选、目标、Skill门禁及许可准备 | 16/16，28/28，5/5，10/10 |
| 研究/网页与宿主适配 | 原定向43/43，新增实际fetch取消2/2，研究代理5/5 |
| Bridge包、公开MCP包 | 21/21，14/14 |
| Skills | 资源7/7，catalog11个通过，本机doctor11/11 |

全套入口：在 `vendor/claude-lib/packages/locode-mcp` 运行 `node --import tsx --test --test-concurrency=4 test/*.test.ts`。Core/Pi的continuous-tool-loop、tool-failure-guard、batch-progress、user-input-queue用各自runner；UI/文件/研究回归在 `vendor/claude-lib/test`。测试资源留在代码目录；最终与初次失败日志在本机TEMP的 `shenbi-*-20261020.log`。包级结果包含专项，不重复加总。

组合回归补齐旧测试替身的signal/作用域合同，保留业务断言；发现并修复真实DB reviewed-generation跨scope丢失及旧SDK缓存失效缺口。跨scope原版本、共享poison、旧pending失效、独立取消均有行为反例；超大Retry-After原样返回，全局断线策略未改。

Core/browser、MCP、Bridge、Pi类型检查及web-api/公开CLI构建通过。同步后JDK17 core强制install、backend强制package、frontend frozen install成功；Java包装跳过测试，不作Java测试证据。四服务8080/5173/3100/8890已重启；5173/8890代理本机8080，3100加载11个当前Skills。`application.yaml`整文件SHA256保持 `8EBE567169DE2BC589F782466DDA5D5874DD710F48798875AE70A942FE0553BD`。

5173刷新后自动恢复当前保存账号、TestOnt01文件正文及助手Max/Mini/模型菜单；当前账号显示租户管理员，不将只读smoke冒充UserD/UserB业务验收，未发模型消息。取消边界见[合同](contracts.md)：已派发写保留真实回执/ownership，自定义不响应取消的VFS Promise不竞速丢弃；本平台原生HTTP默认120秒，未知写仅核原operation。

8890当前保存账号与菜单加载正常；原UserB专属申请页按当前账号返回无权限，未调整权限或将该拒绝当页面验收成功。未进行新业务办理。

## 计划模式退出收尾（2026-10-20）

TestOnt03原轮次的真实轨迹显示：ExitPlanMode工具执行成功后，Panel提前退出消费循环，运行被记为interrupted，最后保存的消息仍缺工具结果。此次删除提前退出；Max/Mini仅依据本次输入已有的chatMode=design，在成功批准结果及消息保存后以end_turn结束。拒绝批准继续规划，主动Stop保持真实中断，普通助手轮批准后仍可继续开发；同回复中尚未派发的后续工具有未执行结果，不产生写入。历史异常记录原样保留。

隔离源码验证：Core计划/提示/运行生命周期40/40，Pi运行及终态轨迹75/75，Panel会话所有者UI3/3。UI新增反例在测试管线恢复旧break后准确失败，最终实现通过；覆盖保存中、已保存未结束、已返回结果但流未排空时禁止切换，排空后允许切换。没有增加状态、恢复流程或业务验收代码。

Core、Node、i18n、agent-runtime、agent-pi五包当前源码构建及Core/Node浏览器类型检查通过，产物仅写隔离工作区；没有安装或改写共享依赖。构建与测试日志保留在本机TEMP的plan-mode-finalize-20261020目录。

中文“设计”及英文“Design”仅在既有国际化键composer.mode.design上更名为“计划 / Plan”，内部design及历史配置不变；61组中英文资源校验通过。修复与验证不调用真实模型或业务API，不重放原ExitPlanMode，不刷新、续跑或停止用户当前测试。合并状态见本页末尾；合并源码不代表服务已重启加载。

## Edit正文未变时的版本变化（2026-10-21）

用户确认试点只有Agent操作；原错误不据此归因于人工编辑。旧实现按版本或时间判断陈旧，已用临时文件独立复现正文相同、仅版本或时间推进的误拒绝。先加反例运行旧代码，file-tools共40项中33通过、7项按预期失败；其中四项覆盖完整Read后与授权等待期间仅元信息变化，两项覆盖正文变化但元信息相同，一项覆盖授权期间文件删除。最终落盘竞争的反例和原32项通过。

修复只将Edit的两处前置条件改为已有完整正文严格比较，并删除两个单次调用的旧helper。文件删除和真实正文变化仍拒绝；部分读取限制、精确替换、权限与取消保持。原子writeTextAtomic参数块逐字核对不变，仍取最后读回的版本、内容指纹、时间及存在性；最后快照至落盘之间的竞争仍可被CAS拒绝，不自动重试。

最终file-tools、文件变更取消及workspace三文件60/60通过；Core及浏览器类型检查通过。独立审查通过，无新状态、缓存字段或恢复流程；没有修改业务文件、调用模型/业务API或影响当前测试。红绿、类型检查和CAS核对证据在本机TEMP的plan-mode-finalize-20261020目录，文件名前缀edit-content-identity及edit-core。与计划模式修复一同交付，合并状态见本页末尾。

## 暂存与未知提交提示（2026-10-21）

普通Agent文件写入先保存本地并入现有outbox，返回时未必已获远端确认。artifact.stage会检查目标及父目录的既有同步状态和远端身份/版本；它不会等待、flush或提交无关草稿。此次只补充现有状态及缺失身份/版本的布尔诊断，不输出原lastError正文，不改变拒绝条件。Shell暂存和workspace adapter两文件41/41通过，保留零flush/零pull及本地正文保护，覆盖错误内容不外泄。

resolve_uncertain仍只接受单个未发布新API或已有计划更新，已有API更新即使默认只读也在原回执GET前拒绝。本次仅澄清错误和工具说明：先核同一原stage/operation；确认已派发且workspaceCommitPending=true时，同一原stage的artifact_commit才只读原回执，未派发stage调用commit仍是写入。未知记录不清除、不换stage重放；没有扩大封闭器。既有范围/原回执/证明/租约回归62/62通过，已有API更新默认及确认调用均零GET/POST、记录不变。详细日志为stage-diagnostic-tests.log及uncertain-guidance-targeted.log。

## 本轮合并状态（2026-10-21）

本地10:01原run_e4045713以end_turn正常结束，02:01:14.984Z的最终checkpoint与IndexedDB独立读回均确认274条会话消息已保存，界面无运行中控件。随后将上述计划模式、Edit、暂存提示修复合并并推送master，代码提交为b0b4e8a66；本段仅记录交付事实。用户YAML和两个未跟踪文件原字节保留。未重跑业务、手动刷新、重启服务或安装用户Skills；32K本地配置仍不能视为已经由运行中的代理服务加载。

## Gateway 返回数据模板（2026-10-21）

补齐 End 用法中的整数据集返回与自定义对象返回，纠正通用表达式说明中“End 只用 variable”的过度限制。自定义对象使用结构化 `template.value`，字段内的 `=expr` 递归求值；不能将 JavaScript 对象字面量写成整段 `={...}` 字符串。现有节点合同已指向这份用法，不新增入口或验证流程。

使用与当前后台包一致的依赖在内存核验：整段对象表达式得到 `null`，结构化模板得到包含预期字段的对象，未调用业务接口。仓库现有 Skills 检查通过（11 个技能），独立审查确认引用可达、说明与实际求值一致。两处 Skill 修复随 DDE 算子注册修复从隔离区交付；用户在新轮次运行期间明确要求立即合并推送 master，因此只交付源码，保留当前测试工作区、服务及安装中的 Skills，不刷新或加载。源码推送不替代真实页面和保存结果验收。

## 通用工具参数错误与 ER 目标复用（2026-10-22）

TestOnt03 原轨迹的创建 ER 调用只传 `expectedNoDesignDocuments:false`，缺少 name/moduleId 且违反 const true；一次定向纠正未返回工具调用，整轮以 `TOOL_INPUT_RECOVERY_EXHAUSTED` 结束。该创建工具零执行，先前已有 30 条工具完成记录；不能把本次参数错误归因于数据库连接，也不能重放此前操作。此处处理试点发现的通用 Agent 能力，不新增 SOP 验收任务。

隔离反例先复现旧实现失败：完成一次保存后，普通参数错误把下一轮锁在错误工具，无法改选已有目标。Max/Mini 改用现有工具错误通道，权限/写锁/实际执行前仍校验，下一轮正常选工具；已完成操作不重放。协议纠正后拿到可信 JSON 但参数仍错也覆盖。保留 `_raw`、协议/身份和工具可用性边界；连续无进展仍用原 LoopGuard，未添加状态、后台队列或恢复流程。子代理两次拒绝仍计为两次、12 项实际问题，展示最多 4 项且不泄露参数正文。

ER 候选的零/一/多规则没有改动。创建工具删去过宽搜索词，更新已有 ER 的搜索进入现有 artifact 工具；工具说明及 DB Skill 明确唯一复用、多个询问、零个创建。新增 4 条真实工具目录排名反例在旧实现为 3 失败/1 通过，修后通过；不新增每轮候选扫描、hydration 或创建接口。

隔离源码验证：Max 参数/连续工作/浏览器生命周期/工具发现 83/83，Mini 运行/诊断计数/恢复矩阵/连续工作/退避/终态 104/104，MCP 文档创建与发现 20/20，既有 DB 自动选择与目标测试 44/44；专项是这些文件内的子集，不重复累计。两引擎均补同一回复内有效写入、错误调用、有效读取的逐项结果与零重放反例。Max Core 与 Mini 源码类型检查、Skills 检查（11 个技能）通过，类型产物仅输出 TEMP。测试使用模拟模型、内存宿主及临时文件，未调用真实模型、业务写入或 DDL；不能据此量化真实整轮耗时/token 收益。日志保留在本机 TEMP 的 `locode-tool-input-fix-20261022` 与 `locode-er-routing-20261022`。

修复提交 `334e5b849` 已从隔离工作区合并至本地 master 并推送 origin/master。原轮次处于错误终态、199 条压缩后消息已持久保存且无活动子代理，Trace 导出完成后才停止旧服务。规定的 core install、后台 package、pnpm 11.9.0 frozen install 及相关 43 个包构建均成功；Java 包装跳过测试，不作为 Java 测试证据。后台包内 core 的 SHA256 与本次 target 一致。

8080/3100/5173/8890 已重新启动，12 项登录配置、代理、Agent 健康与模型配置检查通过；5173 实际返回的 Max/Mini/ER 工具模块包含本次修改，3100 的 Skills 来源为当前仓库 `locode-www/skills`。原 TestOnt03 页面刷新后恢复原账号、文件列表和同一会话的 199 条消息，原失败历史保留，输入框为空且无活动子代理。未发送继续、重跑新增申请、审批、DDL 或提交未知操作；用户配置和两个未跟踪文件 SHA256 未变。未替换个人安装的 Skills。加载证据位于本机 TEMP 的 `locode-er-input-load-20261022-010233`；本段文档状态更新不触发再次重建。

## 工件重复提交的进展判断（2026-10-22）

TestOnt03 的原运行 `run_d79553c4-1751-4e49-a280-51c584fc08b8` 在最后一次正文编辑后长期重复 diff/stage/commit；09:29 起的授权卡片对应真实多次调用，并非同一消息重复展示。原 trace 于 UTC02:26:17.862 记录错误终态，下一检查点于 UTC02:26:18.060 保存 810 条消息；Codex 未代为停止、继续或重放提交。模型关于正文 digest 不变的叙述不是独立原生证据。

源码及真实工具输出形状证明共享 ToolLoopGuard 将新保存回执的 revision/expiresAt，以及 diff 中后台基线元数据漂移误算为实质进展。旧实现先在实际形状的提交、差异和 Max/Mini 三工具循环反例中失败。最小修复仅在进展观察中投影这两个精确工具的结果：保留目标、拟提交正文、差异/读回状态、非空分页和发布结果；不以技术保存版本、过期时间、重复原生回执或空页翻页续延运行。未修改原始结果、工具参数、失败指纹、写后读回、CAS 或未知提交处理，不增加状态或恢复流程。

最终 Max 四文件 93/93、Mini 三文件 87/87 回归通过，Core 类型检查及相关 Core/Node Runtime/Agent Runtime/Mini/Web API 五包构建通过。连续15项和退避19项是 Max 四文件内子集，不重复累计。模拟模型的三工具循环在原12次无进展时诊断、再12次时 task_stalled；诊断后真正改变拟提交内容可继续至42轮正常结束。补齐非空分页、空页变 offset、业务同名版本、新目标/发布证据、历史成果和未知回执保全反例，未运行真实模型或新增申请。

按用户本次要求直接修改主目录并加载；停止相关服务前已核原轮终态及持久记录。只重启3100 Agent服务与5173编辑器，8080后台和8890应用服务保留；本次没有Git同步或Java修改。五包最终构建成功后启动，12项健康/登录配置/代理检查通过，实际返回模块及构建产物均含本次空页与提交投影修复。浏览器一次正常刷新调用超时，随后只读复核确认已恢复原账号、文件列表和原会话终态，未再次刷新或发送重试。用户配置与两个未跟踪文件SHA256不变，业务场景由用户继续验收；源码、测试、加载摘要及截图证据在本机TEMP的 `locode-progress-fix-20261022-023946`。本段文档更新不触发再次加载。

## 通用失败比较（2026-10-22）

原 TestOnt03 新运行 `run_38e4436e-1cff-4cca-90c1-ddfe92557c6f` 的九次审批 POST 工具回执均为 `executionAttempted:false / input-validation`，明确要求 body 对象却收到 JSON 字符串；授权和工具函数派发不代表后台审批执行。原回执仅根 duration 不同，JSON文本与结构化data又同时进入失败指纹，导致同错无法累计。纯内存复现九个原耗时值均未退避，固定耗时第三次即命中；新增单测及 Max/Mini 派发反例先在旧实现失败，未重跑真实审批。

最小修复只调整失败比较副本：在既有大小预算内解析JSON错误文本，content和data两路都保留；仅识别已有运行失败信封后浅层排除根duration，其余已有技术字段沿原规范化处理。真实错误正文、外层错误码、HTTP/业务码、阶段、目标路径和业务duration差异继续区别。原始回执、成功比较、输入身份、readEpoch、未知写入后读回、前述commit/diff修复及参数校验保持。不可识别数据沿既有保守边界返回原结果；未增加状态、公共字段、恢复流程或请求自动转换。

最终Max四文件108/108、Mini三文件88/88、既有Gateway请求校验与响应语义20/20通过。失败退避34项、连续循环15项是Max子集，不重复累计。共享派发反例证明三处退避在权限请求前不执行，参数和真实错误变化可继续，原始耗时/错误及未知回执保留，新用户轮次复用既有重置。Core/Node Runtime/Agent Runtime/Mini/Web API五包最终构建及现有Skills内容检查通过，均使用模拟模型和内存/临时宿主，未执行真实审批、申请或清理。

用户在原界面结束本轮后，UTC03:20:42.005记录interrupted，UTC03:20:42.248持久316条消息；现场UI空闲后只读备份原316条消息和TestOnt03的155条stage，再精确停止3100/5173更新，8080/8890保持。恢复后12项健康/登录/代理检查通过，实际服务模块含新失败比较及上轮修复。旧标签处于停服期间的断连错误页，在同一浏览器新标签恢复原账号、应用及原会话，未发送继续或运行用例。前后316条消息全等、155条stage全等，用户YAML与两个未跟踪文件SHA256不变。证据在本机TEMP的 `locode-failure-compare-20261022-031633`；上述加载时源码尚未提交，后续源码同步见下文，不把加载等同推送。

## 源码同步交付（2026-10-22）

按用户要求提交并同步 master：`a5ef70913` 收录既有进展判断及通用失败比较；`c5b45a6cd` 收录 SQL/End 生成说明和模板对象/数组编辑修复。隔离区合并远端 `444630c28` 及其既有提交，仅一期计划追加文字发生冲突，保留双方记录。合并后 Max 108 项、Mini 88 项、Setter 161 项及 Setter 源码类型检查、11 个 Skills 内容检查、4 类生成引用对齐检查通过；详细日志位于本机 TEMP 的 `locode-sql-return-template-20261022`，不与前述同分母复跑累计。

本次同步只交付源码，不打包或重启服务，不刷新浏览器、修改业务草稿或重跑申请/审批。保留用户 YAML 及两个未跟踪文件的原字节；新模板编辑功能的服务加载和实际业务验证分别处理。
