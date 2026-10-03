# 本机 Agent 效率验收接续点

运行 local-20261003-143730-6fb2；caseId LOCAL-CHECK1003-6fb2；环境 local-mysql-check1003-6fb2。所有 HTTP 访问使用 localhost。

A00/A01 已通过，源码修复已受控重建并复核，需求和写范围已冻结。真实 ShenBi B01 已运行并正常停止；源计划/账本门尚未完成，所有业务成果仍未验。

- 租户 Tydmpovh；应用 SC6FB2；namespace SHENBI_CHECK1003_6FB2；数据前缀 AI_TEST_6FB2。
- 评测模块 TUU-VzJYL-_uUWQzXXau7A；数据服务 KIjh8CsqOwq93LPR6eux4w；空业务 schema shenbi_check_1003_6fb2。
- 既有通用模块 SC6FB2_common 保留真实身份，不重命名。项目 identity gEUWEgMQQgKh1QPeD3Cp8w，generation 0；工作区 revision 1。独立快照仅一项准备阶段数据服务 tableDesign 文件，无计划或本体。
- developer codefan/Up2s66wx；A UserA/Ustk8tk9；B UserB/Uh9je2vz；U UserU/Uywb2kgc。各自独立私有会话复用，不打印令牌，不额外登录。
- 新角色 developer Re37909ddb、applicant Re58681d0f、approver Rb35dc2c04；A/B 已获评测模块 M 权限。业务 API 权限待真实 ID 回读后仅向新角色配置；U 无新授权。

本机 locotest 的 f_module_info.APPLICATION_ID 已从 8 无损扩为 32；MODULE_ID 仍 32。26 行、全部 ID、索引与其他原生列属性保留。证据 module-application-capacity-migration-v2.json；首次执行器 SQL 提取收到明确 1064 后，原身份只读确认零变化，保留 module-application-capacity-migration.json，不重放未知 DDL。

源码修复已完成：新通用模块固定32字符ID，活动调用读取实际唯一C模块；手动应用/模块输入<=16，租户当前自动生成且只读。后端定向76项测试通过；前端/MCP具体范围见 source-repair-tests.json。core/reactor install、独立backend package、pnpm frozen install全部成功后，已按正常 local-mysql profile 重启。重启时后端实际PID19164，恢复时重新核对；认证、代理、受影响模块及实际构建来源见 redeployment-readback.json。跳过测试的包构建不计测试通过。5173/3100/8890复用。

draft-edit-contract.md 已冻结（T03新建/本人draft编辑、expectedDraft三旧值原子条件、六服务端字段出现即拒绝、重复动作明确拒绝），仍为15主目标、12 R、41子检查、20原生例、7 API、4页面、11字段。原冻结提示 batch-01.prompt.md SHA256=0a331f5f33afb7162aa778b6181a7e60824cab690c0afbd18952accafb5fd56e，不能替换。

真实原SID=session_807780bc-3751-4960-8a42-c8124ebbd9c6；Trace=trace_f7cbf2dd-dfb7-403c-8305-a2fcb2fcf900；run=run_d37f6070-cd95-4a01-b137-4624f3afe7c2。07:18:08.341Z开始，07:26:08.042Z原生aborted；Codex正常Stop，未重启/重POST。止因是ToolSearch输入格式失败在定向恢复后反复出现，且接近冻结的30完成请求观察预算；实际31started、29completed、2failed，其中1malformed、1Codex中止。没有耗尽30completed硬限，平台也没有此硬限。35工具attempt全部terminal，34成功、1只读失败，无在途工具。运行存储checkpoint最后07:26:08.287Z已persisted，但不是TodoWrite批次checkpoint，没有batch ledger。

独立GET见 batch-01-independent-readback.json：计划0、本体0、tableDesign1为准备阶段基线；revision1/generation0不变。三个ToolSearch输入错误的下一turn恢复成功，后来仍再次出现相同schemaIssues hash；metadata无原字段，不猜错值。当前ToolSearch要求query:string，names可选string[]，禁止count等额外字段。没有通用后台合同坏了的证据。

下一步独立诊断后进行有界定向源计划恢复，沿用原SID及冻结身份，仅要求ShenBi生成/保存唯一plan、原生回读、TodoWrite绑定并checkpoint。先核对当前原生工具链，不原样重发长提示；未通过源计划门不生成T01/T02。恢复提示/预算/实际Trace另登记，不改原冻结提示SHA，Codex不代写计划或业务。

更新：B01-R1已停止。07:31:34.136Z实际开始，07:38:52.765Z原生aborted，最后存储checkpoint07:38:52.811Z；Codex按7分钟墙钟观察预算正常Stop，观察/停止延迟18.629秒，不声称平台硬限。新Trace trace_8c44067b-3cf9-4031-b3e9-c86b97452a1b，新run run_3dee3e81-86ae-4a9b-b710-c622c877343a；仍为原SID。8started/7completed/1Codex中止失败，无模型或工具在途、无待授权。恢复提示 batch-01-recovery.prompt.md SHA256=106e5705e5e1a8e4612472be3ba981842e9b3dac59ba0d289abf991672a86726；UI输入独立hash相同。S03已澄清辅助计划为应用级普通文档、moduleId为空，不影响15业务目标/分母。

真实保存身份必须用 fcdaf1fbf5e247d683711fe3d4630467：路径 /workspace/SHENBI_CHECK1003_6FB2_REQUIREMENTS.md，docType=requirement，moduleId=null，contentRevision4，workspace revision4/projectRevision10/generation0。Write1和Edit2经逐次审阅允许后已自动同步到后台；不能称“零工作区变更”或“源完全不存在”。先前只查plan类型的空列表证据保留，并由新grader纠正结论。预分配27e3316551b4427e128135d517b2fc34未成为此路径真实保存ID，保留历史但不当恢复目标、不另建同名文档。

最新独立证据 batch-01-recovery-plan-source-readback-1791013378412-a7116c6d.json（SHA683de19da278502b752dadfe45fc5b683968bcc310c7d7abeec76852db1a2469）和其中sourceRef完整保存原正文；正文SHAbe47a30a9104e7596d48ffbd7a61ccff85c132f3802bb39883dfef9bcf8e4040。机器task-requirements块为0，12机器行缺失，41子项未完整保存，未绑定账本。R11-01源完整性/绑定谓词failed/current，R11由此failed；其他40子检查、11 R和15业务目标未验。正文条款文字匹配不计业务通过。

第三次Edit于07:38:30.513Z明确失败：String to replace not found in file。原toolUseId call_ef6f2a41d8484120809327da，modelRequestId model_92632408-8b46-4465-b45f-75cf0594a644。已从原UI工具卡回读，原生metadata无errorCode；不要伪造错误码、不要原样重放猜测old_string。恢复时先原生file_read准确正文/实际ID，再让ShenBi补完整41条语义和唯一12行机器块、修正文内旧预分配ID描述。保留原文档docType=requirement；paths使用真实fileId并省略docType，显式plan会被DOCUMENT_TYPE_IMMUTABLE拒绝。此冲突为源码诊断，未实际派发拒绝探针。runtime host会覆盖paths.fileId为真实同路径remoteId，不能通过新ID绕过。

不得再原样续跑恢复提示。下一段需要单独登记有界预算和实际提示。嵌入式Markdown的最短链为：读回→精确修改→等待自动同步→原身份完整后端回读与workspace正文比较→真实TodoWrite源verify/inspect/checkpoint；已匹配的Markdown不需要再次stage/commit。只有源门通过后才恢复T01/T02。Codex没有代写计划或业务实现；原机器块仍待ShenBi完成。

两Trace合计39started/36completed/3failed；42工具attempt，40成功/2失败，全部闭合。第二最终metadata SHA4d98e77e2f5d08b3b7a16d0159c4d157918e4e432b4be5ac07f63da903cd1f44。completed usage input366756/output30991/cache_read686400，36/36；cache_creation、失败usage、fullRunUsage和后台往返未知。源计划保存/文字匹配/自动同步不计15主成果进展，也未证明长任务总成本下降。

最终metadata路径 C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2/metadata/2026-10-03/trace_f7cbf2dd-dfb7-403c-8305-a2fcb2fcf900.jsonl；SHA256 b7adc263149cb33b204d0ae36df153ac304eb99c1c6a9489ebb2a10ebc69e23d。completed usage input280919/output14384/cache_read473152，覆盖29/29；失败usage/cache_creation/fullRunUsage/backend往返未知，不推算完整成本或节省比例。

所有业务项目前仍 unverified。无未决 unknown：原长应用 ID 创建失败与空 scope 的 M 权限拒绝均已原身份回读，保留首次失败；资源身份已审计 S01，未重 POST 原失败应用。首次提交前必须 T14 已发布且 T10 已绑定其真实待办页面与支持的业务参数；不先用 API 消耗两条待办。

证据根 C:/Users/codef/.locode/agent-acceptance/local-20261003-143730-6fb2。公司原 stage locode-stage-muo8lcfr-6be95b3e5e3ff 仍 unknown，不重放、不混入本轮通过。原用户两份 task-histories dirty 保留；2026-10-03用户明确授权先提交推送相关变更，再继续验收。Codex 只作准备、提示、验证和通用源码修复，业务 JSON/SQL/page/mapping 由真正 ShenBi 生成。

最新接续审计：runtime Markdown verifier直接比较workspace全文和后端source，无需重复commit。活动工具提示及Skills已修正；源代码提交8f70db89e。先推送本次源码和既有验收材料，再按新B01-R2提示由真正ShenBi补完整12机器行/41子项并绑定账本。7分钟恢复预算未能容纳完整源，下一段按原计划上限采用最多20完成请求或20分钟观察，并单独记录；不改变完整需求或业务分母。
