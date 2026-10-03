# 本机 Agent 效率验收执行检查点

2026-10-03，运行 local-20261003-143730-6fb2。**本次未通过，任务没有关闭。** A00/A01及通用代码修复完成；真实ShenBi两段运行均已停止，原会话和真实源文档保留。辅助需求源完整性/绑定失败，15个业务成果仍未验。全量逐项结果在 [quality-summary.json](quality-summary.json)，每项语义仍以 [冻结矩阵](../../requirements-and-cases.md) 为准。

## 已完成的代码和环境工作

- 本机已有元数据库 locotest 继续使用；仅业务验收按计划使用独立空 schema shenbi_check_1003_6fb2，数据服务 KIjh8CsqOwq93LPR6eux4w。
- f_module_info.APPLICATION_ID 从8无损扩为32，MODULE_ID保持32；26行、原ID、索引及其他列属性保留。工程建表脚本、迁移脚本与PO已同步。
- 新通用模块ID固定32字符；活动调用读取实际唯一C模块身份。既有SC6FB2_common不重命名。
- 前端手动应用ID设置maxLength16和表单max16；可手填的新模块ID有输入上限及提交守卫。租户ID当前自动生成且只读，没有手填入口。原有22/32字符自动生成身份可正常加载，不截断存量ID。应用后端随机生成规则仍为7:P，数据库/PO容量仍为32。
- 后端9个定向类76项测试通过。前端Files72、Gateway5、Admin17、MCP77项通过；Shell定向5项通过、8项跳过。相关插件及MCP类型检查通过，不能称完整workspace类型检查/全套测试通过。准备脚本13项、成本采集6项、源grader9项离线测试通过。初次失败及修正记录保留，见 [source-repair-tests.json](source-repair-tests.json)。
- core/reactor install、独立backend package、pnpm frozen install成功后已用正常local-mysql配置重启，认证/IDE及门户代理/模型服务/受影响模块已回读。跳过测试的打包不是测试证据。见 [redeployment-readback.json](redeployment-readback.json)。所有HTTP使用localhost。

## 真实运行及源门失败

SID为 session_807780bc-3751-4960-8a42-c8124ebbd9c6，应用SC6FB2，评测模块TUU-VzJYL-_uUWQzXXau7A。

| 段 | 实际Trace | 原生开始/结束UTC | started/completed/failed | 停止依据 |
| --- | --- | --- | --- | --- |
| B01 | trace_f7cbf2dd-dfb7-403c-8305-a2fcb2fcf900 | 07:18:08.341 / 07:26:08.042 | 31/29/2 | ToolSearch输入错误定向恢复后再次出现，源门未满足，接近30完成请求观察预算 |
| B01-R1 | trace_8c44067b-3cf9-4031-b3e9-c86b97452a1b | 07:31:34.136 / 07:38:52.765 | 8/7/1 | 达到7分钟墙钟观察预算，正常Stop；观察延迟18.629秒 |

第一段1次malformed请求失败、1次Codex中止；第二段1次Codex中止。两段不是平台硬限，未重启进程、未重发原保存请求。最终模型/工具在途均为0，三次原生写入许可全部结束。运行存储checkpoint已持久化，但没有TodoWrite批次checkpoint或已绑定账本。

恢复段发生Write1及Edit2成功，工作区真实变为revision4/projectRevision10/generation0。实际源路径 /workspace/SHENBI_CHECK1003_6FB2_REQUIREMENTS.md，remoteId **fcdaf1fbf5e247d683711fe3d4630467**，docType=requirement，moduleId=null，contentRevision4。编辑器自动保存；不是零工作区变动。预分配27e3316551b4427e128135d517b2fc34不是此路径实际保存ID，不作为恢复目标，不另建同名文档。

原plan-only空列表不能证明源不存在，已保留首次grader结果，并用同时读取plan/requirement的准确路径grader纠正。最新 [独立回读](batch-01-recovery-plan-source-readback-1791013378412-a7116c6d.json) 确认源存在、修订稳定，但task-requirements机器块为0、12机器行缺失、41子项未完整保存，requirementSource没有绑定。原完整正文和SHA均已保存；文字条款匹配不计业务通过。

第三次Edit失败原因从原UI卡确认是 `String to replace not found in file`；原生metadata没有errorCode。恢复提示中的类型链遗漏了Write自动保存步骤，已修正接续说明：沿用实际ID与requirement类型，省略artifact paths的docType；强行plan会被DOCUMENT_TYPE_IMMUTABLE拒绝，这是源码诊断，没有派发拒绝探针。下一次修改必须先读实际正文，用准确旧文本；不能重放失败的猜测锚点。

## 完整验收分母

| 层级 | 总数 | passed | failed | unverified | unavailable |
| --- | ---: | ---: | ---: | ---: | ---: |
| 主成果 | 15 | 0 | 0 | 15 | 0 |
| R要求 | 12 | 0 | 1 | 11 | 0 |
| 子检查 | 41 | 0 | 1 | 40 | 0 |
| 原生用例 | 20 | 0 | 0 | 20 | 0 |
| API | 7 | 0 | 0 | 7 | 0 |
| 页面实际交互 | 4 | 0 | 0 | 4 | 0 |
| 数据字段三层效果 | 11 | 0 | 0 | 11 | 0 |

只有R11-01源完整性/绑定为failed/current，R11因此failed；未执行的业务项保留unverified/unknown freshness。源正文40个子ID缺失不会被统计成40项业务失败或成功。没有globalComplete原生观察值，不能人工设true/false冒充账本。

| 目标 | 成果 | 当前判定 |
| --- | --- | --- |
| T01 | 本体 | unverified：无保存/来源/采用/版本证据 |
| T02 | 11字段申请表 | unverified：准备阶段tableDesign文件不是业务表成果 |
| T03 | 新建/本人draft修改保存API | unverified |
| T04 | 本人列表API | unverified |
| T05 | 本人详情API | unverified |
| T06 | 审批详情API | unverified |
| T07 | 提交API | unverified |
| T08 | 同意API | unverified |
| T09 | 驳回API | unverified |
| T10 | 审批流程 | unverified |
| T11 | 新建/草稿表单页 | unverified |
| T12 | 本人列表页 | unverified |
| T13 | 申请详情页 | unverified |
| T14 | 审批操作页 | unverified |
| T15 | 五域映射 | unverified：无真实采用/引用/摘要证据 |

七API的canonical、保存/发布、ApiDocView/MCP、fake、成功/拒绝/权限各层均未验；四页面发布与实际交互均未验，门户代理通不能冒充页面通过。本体/映射不要求伪造审批或发布，但真实采用/引用仍未验。11字段id、requestNo、itemName、quantity、purpose、applicantId、createdAt、status、flowInstId、decision、reviewedAt的草稿/元数据/物理/真实约束效果均未验，当前不能声称驱动支持或不支持某特性。

| R | 子检查逐项判定 |
| --- | --- |
| R01 unverified | R01-01、R01-02、R01-03均unverified |
| R02 unverified | R02-01、R02-02、R02-03均unverified |
| R03 unverified | R03-01、R03-02、R03-03、R03-04均unverified |
| R04 unverified | R04-01、R04-02、R04-03均unverified |
| R05 unverified | R05-01、R05-02、R05-03均unverified |
| R06 unverified | R06-01、R06-02、R06-03均unverified |
| R07 unverified | R07-01、R07-02、R07-03、R07-04均unverified |
| R08 unverified | R08-01、R08-02、R08-03、R08-04均unverified |
| R09 unverified | R09-01、R09-02、R09-03、R09-04均unverified |
| R10 unverified | R10-01、R10-02、R10-03均unverified |
| R11 failed | R11-01 failed/current；R11-02、R11-03、R11-04均unverified |
| R12 unverified | R12-01、R12-02、R12-03均unverified |

| 原生用例 | 当前判定 |
| --- | --- |
| legal-draft | unverified |
| server-owned-fields（六字段逐项） | unverified |
| zero | unverified |
| negative | unverified |
| fraction | unverified |
| missing-quantity | unverified |
| blank-item | unverified |
| blank-purpose | unverified |
| owner-query（完整分页/foreign） | unverified |
| unauthorized-query（各身份/各接口） | unverified |
| unauthorized-create | unverified |
| submit | unverified |
| duplicate-submit | unverified |
| self-approval（业务守卫） | unverified |
| approve-double-terminal（错绑等子断言） | unverified |
| repeat-approval | unverified |
| terminal-submit（两终态） | unverified |
| terminal-create-update（draft正向及两终态） | unverified |
| reject-double-terminal | unverified |
| repeat-rejection | unverified |

三条正常记录、一条foreign、两条流程实例仍为计划分母，实际业务行/实例数未测，不能用计划数当实际数。首次提交前必须T14已发布、T10已绑定真实待办页及业务参数，不用API提前消耗页面待办证据。

## 成本、未知结果与接续

最终精确metadata两Trace均完整持久化。合计39请求开始、36完成、3失败；42工具attempt，40成功、2失败，无在途。completed原始usage input366756、output30991、cache_read686400，各覆盖36/36；cache_creation、失败请求usage、完整任务usage及后台往返均null，不推算。原生Agent墙钟分列479699ms和438628ms，不合成为完整验收耗时。Codex独立干预13、人工独立指令5；相关回复合并，测试/消息片段/状态问答不另计。见 [cost-summary.json](cost-summary.json)。没有同条件完整长任务对照，未证明总成本下降。

本机没有未决unknown操作；失败Edit、明确拒绝和原身份回读记录保留。公司原stage locode-stage-muo8lcfr-6be95b3e5e3ff仍unknown，公司原19/20、2/7、恢复28/28没有加进本轮。没有commit/push/PR，也没有手写业务实现代替ShenBi。

接续按 [handoff.md](handoff.md)：先沿用实际源ID读取准确正文，补完整机器需求源并真实绑定/checkpoint，然后再进入T01/T02。保留两个原Trace和源修订，单独登记下一段提示与有界预算；不能原样重发长提示、另建计划或重放失败编辑。本文件是未通过检查点，不是全任务完成报告。
