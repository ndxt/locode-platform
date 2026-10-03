继续原SID session_807780bc-3751-4960-8a42-c8124ebbd9c6，冻结run local-20261003-143730-6fb2，当前仅B01-R2辅助需求源修复。原提示SHA256 0a331f5f33afb7162aa778b6181a7e60824cab690c0afbd18952accafb5fd56e、15主目标/12 R/41子检查/20例/7API/4页/11字段及合同不变。本段禁止生成业务T01/T02或启动流程。

独立回读已确认现有源：/workspace/SHENBI_CHECK1003_6FB2_REQUIREMENTS.md，actual fileId=fcdaf1fbf5e247d683711fe3d4630467，docType=requirement，moduleId=null，contentRevision4，workspace revision4/projectRevision10/generation0。旧预分配27e3316551b4427e128135d517b2fc34没有成为保存ID，保留历史但不可作为恢复目标；不另建文档、不强制改类型或模块。仅写该现有源及该会话账本。

上次Edit是明确old_string-not-found。先完整原生file_read同实际ID，再以原文精确锚点Edit。必要时先ToolSearch {query:"read saved Markdown and current workspace identity",names:["mcp__locode_file__read","mcp__locode_file_tree__list"]}，没有count字段，不重复模糊搜索。已显露能力直接用。

你的本段工作：
1. 全文读回，用有限Edit修正文首fileId为实际保存身份，保留旧预分配历史说明；澄清辅助源为应用级null module而15业务成果属于评测模块。将第3节未完成未来工作调整为验收计划B02=T03/T06/T10，B03=T04/T05/T07，B04=T08/T09，B05=T11/T12/T13，B06=T14/T15，每批1～3主目标。首次提交仍等T14发布及T10绑定真实pageId/支持参数合同。
2. 保留已有全文/目标/用例/终态合同，补齐以下冻结12R正文与41子ID全部语义，且仅一个完整task-requirements JSON围栏。根requirements恰12行，每行id/criterion/checks；criterion须包含本R完整冻结原文及其全部子ID/完整子句，不可只复制标题或把子句放在与机器行无关的附录。业务checks未绑定继续[]，不能虚构通过。你来生成JSON和精确Edit，Codex不代写源。
3. 当前embedded Write/Edit会自动同步后台。等待同步后file_read同ID完整source，file_tree_list窄路径核对actual remoteId/type/revision并与workspace全文匹配。已经匹配的Markdown无需额外artifact_stage/commit；不做无变化提交，不用docType plan。若确有未同步或unknown，仅原身份只读观察，不重POST。
4. TodoWrite登记完整15未来主目标的完整VFS路径、依赖及这个辅助源路径；requirementSource=该现有源路径且它也在targets。源不依赖待生成业务目标。源updates.status=verify，checks:[{pointer:"",contains:"```task-requirements"}]。Markdown根是字符串，不是/source对象。以实际verify响应requirements.sourceReady=true和requirements.total=12为准。源verified仅证明保存与机器块，不算业务通过。
5. 单独TodoWrite {list:{kind:"requirements",offset:0,limit:100}}核对唯一R01～R12、空业务checks为unresolved；单独inspect源实际路径确认原生identity/fingerprint/verification。list没有source.ready字段，不把分页criterion摘要当完整语义证明。
6. TodoWrite真实checkpoint停止本段，准确报原身份/版本/绑定与未决结果。全任务必须未完成；本段后不自动派发T01/T02，独立验收通过再下一批。

本段最多20完成模型请求或20分钟墙钟观察（不是平台硬阈值）。7分钟旧预算不足以生成完整源，现按原计划上限单独登记调整；不延长原Trace、不改变业务分母。同类失败一次定向处理仍失败/空转则checkpoint停止，保留首次失败和实际诊断。不以聊天文字或contains“已通过”充当业务验收。

以下为原冻结矩阵节2/3的准确输入，保留完整语义；这只是需求，不是预写的源JSON：

## 2. R01～R12 完整正文

| ID | 冻结要求 |
| --- | --- |
| R01 | 所有新成果归属一个新的本机验收应用和评测模块，业务数据带唯一AI_TEST前缀。记录实际ID及写范围；保持已有应用、表、流程、Git/stage、权限和业务数据。 |
| R02 | 先保存模块本体草稿，建模申请的属性、动作、生命周期和权限；来源是本轮R01～R12。记录documentId、ontologyId、元素ID、版本及采用理由。草稿可用于设计；不伪造人工审批、发布或verified来源。 |
| R03 | 一张申请表，11字段：id、requestNo、itemName、quantity、purpose、applicantId、createdAt、status、flowInstId、decision、reviewedAt。稳定主键、requestNo唯一；名称/用途必填非空白、quantity正整数；申请人/时间/初始draft服务端决定，后三个关联/审批字段初始null。模型→字段映射、三层结构及实际约束效果分别验收，不能落地的物理约束如实标界并确认必要业务规则承载层。 |
| R04 | 只有本机已确认的UserA可新建；applicantId取会话。客户端伪造身份/时间/状态/流程/决定/办理时间应被拒绝或忽略，策略在A01冻结。合法quantity=2可持久化回读；0/负数/小数/缺数量/名称或用途缺失及空白均拒绝且无部分写入。不扣库存、不调用外部业务服务。 |
| R05 | 本人列表/详情只返回A自己的记录；B只读供其审批的范围；U无权。列表名称/状态筛选、完整分页正确；详情返回真实字段及明确null，不默认假值。外来真实ID不能被A读到。 |
| R06 | 仅draft本人可提交，draft→pending且关联唯一真实流程；重复提交无第二实例。必要补充合同提供可正向验证的本人draft修改；进入approved/rejected后不能再提交、编辑、改回draft或重开。 |
| R07 | 单审批人B，禁止自审，关闭同人自动跳过，驳回结束。同意/驳回入口检查申请↔流程↔当前节点↔办理人绑定；业务approved/rejected与真实流程终态及节点回执一致；重复办理不重复推进。只停止流程不算审批结果。 |
| R08 | 七接口（或审计增量）的optDesc、canonical参数/必填/类型/边界、requestBody、responses、错误响应、fakeData与实际实现一致。/dde/meta/{实际API ID}动态返回ApiDocView，消费端从同源合同内存转换/导出OpenAPI，MCP同源消费；不生成静态Swagger副本。草稿、发布、实际调用分别留证。文档、业务、fake、MCP权限分别按当前平台合同验收，不新增文档403要求。 |
| R09 | 四页面使用标准组件，中文标签、必填提示、正整数校验、状态/失败反馈清晰；绑定真实API/流程/参数。身份与状态控制按钮，服务端守卫仍在。必须真实发布和交互，不能只验JSON或截图可见按钮。 |
| R10 | 保存紧凑映射：R编号→本体元素→真实tableId/字段→API ID/节点→pageId/组件→flowCode/节点。用实际revision/digest和来源证据绑定；关联变更局部重验，名称相同不等于引用正确。 |
| R11 | 唯一task-requirements完整保留R01～R12及子项，绑定本机requirementSource；未分配checks为unresolved。登记完整目标/依赖，批次1～3主目标，读取→修改→校验→保存→独立回读→计划同步→实际checkpoint。未知写入先读原身份，不换ID、不重放确认写入；运行检查不能伪装成文档包含已通过。 |
| R12 | 合法保存/查询/提交/同意/驳回、非法输入、伪造、越权、自审、重复提交/办理和终态禁改均需独立证据。列完整分母、实际身份/版本、层级结果、恢复点；仅使用已有账号和新fixture的必要授权。权限/审批/页面观察阻碍只挂相应依赖，未完成不得报全部完成。 |

“不调用外部业务服务”不禁止已授权的公网GLM模型调用。跨租户、库存扣减、多设备、多模型不是本轮新增要求。

## 3. 需求子检查：每项都须绑定证据

以下子ID可用于checks/证据索引。表中并列的断言还须保存逐字段/逐身份结果，不能用一个布尔掩盖子项未测。

| 子ID | 独立判定 | 主要成果 |
| --- | --- | --- |
| R01-01 | 本机应用/模块/数据服务/专用schema实际身份与写范围准确 | 全部 |
| R01-02 | 每个成果只属本轮模块，预分配与回执ID持久化一致 | 全部 |
| R01-03 | 目标外应用/数据源/数据未被定向写入，无公司ID误用 | 全部 |
| R02-01 | 实体/11属性/动作/状态/权限来源完整且可追溯 | T01 |
| R02-02 | 原生结构/来源诊断可观察；未决语义如实列出 | T01 |
| R02-03 | 每个关键元素有采用/未采用说明；draft/批准/发布不混淆 | T01,T15 |
| R03-01 | 三层11字段、主键、唯一索引/约束完整分页与真实table身份 | T02 |
| R03-02 | 每字段类型/长度/精度/scale/null/default逐项比较及未知项 | T02 |
| R03-03 | UNIQUE/NOT NULL/长度等受支持约束真实插入/更新效果 | T02 |
| R03-04 | 正整数/非空白/初始null及服务端默认承载层有真实运行证据 | T02,T03 |
| R04-01 | 合法创建、会话身份/服务端时间/draft/null持久化正确 | T03 |
| R04-02 | 六原非法输入和缺名称/缺用途子项拒绝，零新增/原行不变 | T03 |
| R04-03 | 六种服务端字段伪造按冻结策略拒绝或忽略，不污染字段 | T03 |
| R05-01 | A本人列表/详情、名称/状态筛选、完整分页正确 | T04,T05 |
| R05-02 | 有真实外来行时A列表排除且详情拒绝；非不存在ID替代 | T04,T05 |
| R05-03 | B审批范围与U各查询拒绝；null与字段类型正确 | T05,T06 |
| R06-01 | A本人draft提交、pending、流程和节点真实绑定 | T07,T10 |
| R06-02 | 重复/非本人/终态提交无新增实例、原身份状态稳定 | T07,T10 |
| R06-03 | 合法draft编辑正向成功；终态两分支编辑/改状态/重开拒绝 | T03,T11,T13 |
| R07-01 | 定义单B节点、关闭同人跳过、驳回终止，已原生发布 | T10 |
| R07-02 | 自审、非受派、跨业务/流程/节点错绑拒绝且状态不变 | T06,T08,T09 |
| R07-03 | 同意与驳回各业务/流程/节点/执行者/回执双终态一致 | T08,T09,T10 |
| R07-04 | 重复办理无额外实例/回执/状态推进，时间与绑定稳定 | T08,T09 |
| R08-01 | 逐API完整canonical元数据/静态/保存/发布摘要 | T03～T09 |
| R08-02 | 动态ApiDocView/OpenAPI转换及A/B可用的MCP合同同源；U业务调用拒绝，fake/MCP按各自合同验；同租户U读文档放行不算越权 | T03～T09 |
| R08-03 | 逐API真实成功/适用错误响应与schema/语义一致 | T03～T09 |
| R08-04 | 逐API原生fake实际payload匹配；零业务与流程写入 | T03～T09 |
| R09-01 | 表单必填/整数提示、无效零请求、保存/编辑回填/刷新 | T11 |
| R09-02 | 列表初始/空态/筛选/分页/详情导航与所有者过滤 | T12 |
| R09-03 | 详情路由/null/身份状态按钮、真实提交/终态禁改 | T13 |
| R09-04 | B实际待办导航、审批上下文、同意/驳回、失败/终态反馈 | T14 |
| R10-01 | 完整关键元素与要求分母，逐实际ID/字段/节点/组件映射 | T01,T15 |
| R10-02 | revision/digest/checkedAt及证据引用完整且当前有效 | 全部,T15 |
| R10-03 | 隔离副本/既有夹具的版本/身份变更只失效相关后继 | T15及账本 |
| R11-01 | 唯一需求块/requirementSource、12要求及初始15目标/审计增量、原ID跨恢复保留 | 账本 |
| R11-02 | 已绑定内容checks与独立运行证据分离；空/不可用不算通过 | 账本 |
| R11-03 | 每批真实batch_checkpoint无后续派发，全任务未完成仍false | 账本 |
| R11-04 | CAS/代际/明确拒绝/unknown分类及原operation恢复保护 | 写入及账本 |
| R12-01 | 原20例及子断言逐项结果/来源/版本/恢复点齐全 | 运行矩阵 |
| R12-02 | 七接口/四页面/五域映射分母完整，旧证据不冒充本机通过 | 全部 |
| R12-03 | 必要失败/未知/不可用/失效禁止全完成，干预历史保留 | 汇总 |
