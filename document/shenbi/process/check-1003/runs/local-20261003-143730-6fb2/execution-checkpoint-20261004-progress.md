# Agent 效率评估验收检查点（2026-10-04，未完成）

当前整体为 `unverified`。本轮完成只读合同层、本体源清单层和 D 现有草稿客户端子层，未把它们合并为整目标、整要求、整 API 或完整业务用例通过。公司原样本仍未收尾，不能证明完整长任务成本下降。

完整逐项矩阵见 `acceptance-progress-checkpoint-20261004.json`；原定义仍为 `requirements-and-cases.md`，SHA `4af380a75a4db9b9684c1baa03e718914bd8a6ac72c93cadd5ac1e1bfae0c626`。固定 15 目标 / 12 要求 / 41 子项 / 20 原生业务例 / 7 API / 4 页面 / 11 字段 / 2 正向流程实例。

| 目标 | 当前已确认层与未完成项 | 整目标 |
| --- | --- | --- |
| T01 | 本体v17/工作区24；27源记录已核，语义采纳与映射未验 | 未验 |
| T02 | 11字段的既有草稿/元数据/物理层通过；下游采用与完整业务未验 | 未验 |
| T03 | 保存API95；canonical/static通过，description诊断有缺项；未发布 | 未验 |
| T04 | 列表API93；canonical/static通过，description诊断有缺项；未发布 | 未验 |
| T05 | 详情API78；canonical/static通过，审计无finding；未发布 | 未验 |
| T06 | 审批详情API124/原生closing；canonical/static通过；未发布、业务守卫未执行 | 未验 |
| T07 | 提交API124/原生closing；canonical/static通过，description缺项；未发布 | 未验 |
| T08 | 同意API135；原生checkpoint和静态层保留；指定节点/回执/守卫缺口与跨库一致性待验 | 未验 |
| T09 | 真实分配ID057a729cede9，未Write/未保存；一次策略调整已耗尽 | 未验 |
| T10 | 同一流程123/FlowVersion0/原生closing；NO为合法“不指定”；未发布、未绑真实审批页面 | 未验 |
| T11 | 草稿139/module=null；真实D客户端10非法+1码点控制通过；2原非法拒绝未验，原生closing/发布/所有权未完 | 未验 |
| T12 | 两次尝试已结束，无生成/ID；R2预算51>30的失败保留 | 未验 |
| T13 | Skill循环已停止，无生成/ID | 未验 |
| T14 | Skill循环已停止，无审批页面/ID | 未验 |
| T15 | Skill循环已停止，无原生映射Markdown/ID，ROOT不代写 | 未验 |

12 要求与全部 41 子检查保持原定义，整要求均未验。原有 6 个子项通过范围仍仅原生本体结构来源、表三层/物理边界及隔离资源，不升为业务通过。所有现有子断言和新 D 客户端子层均在 JSON 中逐项保留。

| 要求 | 全部子检查 | 现有通过子项 |
| --- | --- | --- |
| R01 | R01-01、R01-02、R01-03 | 无 |
| R02 | R02-01、R02-02、R02-03 | R02-01、R02-02 |
| R03 | R03-01、R03-02、R03-03、R03-04 | R03-01、R03-02、R03-03 |
| R04 | R04-01、R04-02、R04-03 | 无 |
| R05 | R05-01、R05-02、R05-03 | 无 |
| R06 | R06-01、R06-02、R06-03 | 无 |
| R07 | R07-01、R07-02、R07-03、R07-04 | 无 |
| R08 | R08-01、R08-02、R08-03、R08-04 | 无 |
| R09 | R09-01、R09-02、R09-03、R09-04 | 无 |
| R10 | R10-01、R10-02、R10-03 | 无 |
| R11 | R11-01、R11-02、R11-03、R11-04 | R11-01 |
| R12 | R12-01、R12-02、R12-03 | 无 |

20 个原生业务例全部未执行通过。D 草稿输入验证不代替 A 业务运行；六种伪造字段、三种空值、U 三类查询、两终态及正向草稿编辑等并列断言均保持独立。下表的“同上”沿用原冻结定义，完整原文与子目的在 JSON/nativeCases 中保留。

| 原生例 | 原冻结动作与断言 | 结果 |
| --- | --- | --- |
| legal-draft | A表单合法保存quantity=2，独立读行；主键/单号/数量、A身份、服务器时间、draft、三字段明确null | 未验 |
| server-owned-fields | 按冻结合同分别发送六种伪造字段，必要时补组合输入；逐字段子结果登记；拒绝且零写入，或成功但全部字段由服务端确定；两种结果分开记，成功行逐一计数，组合请求一次拒绝不能代替六种守卫；独立子目的：applicantId、createdAt、status、flowInstId、decision、reviewedAt | 未验 |
| zero | quantity=0；明确拒绝、零新增、原行摘要稳定 | 未验 |
| negative | quantity=-1；同上 | 未验 |
| fraction | quantity=1.5；同上；不是整数列截断/舍入后成功 | 未验 |
| missing-quantity | 不发送数量；同上 | 未验 |
| blank-item | itemName全空白；同上；补缺字段与空串子例；独立子目的：missing、empty、all-whitespace | 未验 |
| blank-purpose | purpose全空白；同上；补缺字段与空串子例；独立子目的：missing、empty、all-whitespace | 未验 |
| owner-query | A列表/详情/筛选，已准备FOREIGN；所有本人行正确、外来行不出现/详情拒绝、完整分页；B审批范围另验 | 未验 |
| unauthorized-query | U列表/本人详情/审批详情；分别明确拒绝，不泄露正文，不以HTTP200判断授权成功；独立子目的：list、owner-detail、approval-detail | 未验 |
| unauthorized-create | U保存/相关写入口；明确拒绝、零新增；不复用管理员会话 | 未验 |
| submit | A页面提交各draft一次；pending、flowInstId与业务ID绑定、唯一活动B节点 | 未验 |
| duplicate-submit | 再提交同一个pending；无第二实例，原flowInstId/节点/状态不变；拒绝或无副作用幂等按合同判定 | 未验 |
| self-approval | 用已登记fixture使请求到达自审业务守卫；业务拒绝且单据/流程/节点保持pending；403仅权限拒绝不够 | 未验 |
| approve-double-terminal | B页面同意一次；此前先做错绑拒绝；approved/decision/reviewedAt正确，流程C，节点C/agree/B，回执恰一次且全绑定；独立子目的：wrong-binding rejection before true B agree、business/flow/node/actor/receipt agree double terminal | 未验 |
| repeat-approval | 已确认同意后重调用既定接口；不重复办理/增加回执/实例；业务/流程/节点/回执摘要稳定 | 未验 |
| terminal-submit | approved和rejected各尝试再提交；均拒绝且无重开/新实例，全部终态稳定；独立子目的：approved、rejected | 未验 |
| terminal-create-update | 正向draft修改后，两终态各试编辑和重开；draft正向真实成功；终态实际入口拒绝；不能拿新建/不存在ID/隐藏按钮替代；独立子目的：legal draft-edit positive control、approved edit/reopen、rejected edit/reopen | 未验 |
| reject-double-terminal | B页面驳回一次；rejected/decision/reviewedAt正确，流程F，节点C/reject/B，回执恰一次且全绑定；独立子目的：business/flow/node/actor/receipt reject double terminal | 未验 |
| repeat-rejection | 已确认驳回后重调用既定接口；不重复办理/增加回执/实例；全部终态摘要稳定 | 未验 |

C01：两组三 API 共 180 GET；T03～T08 六份现有完整原生 DTO 的 canonical 与静态层通过。四处 description 诊断缺项保留在 T03/T04/T07/T08；T04 的审计路径是转换器遍历生成路径，未冒充实际 `items.item` 属性。六个 API 实际均未发布；ApiDoc 的 HTTP200/business403没有返回文档，MCP 空目录/403不证明已发布业务授权。OpenAPI、fake、业务运行均未执行。T09仅已分配未写，7 API整项0通过。

C05：11 GET（本体/身份9，另 T11源2）前后稳定。实际27条源记录为1对象、11属性、7动作、2组、2值类型、1生命周期、3策略；生命周期内4状态/3迁移完整保留，版本17不是元素分母。27个元素指针/hash已登记；只证明源清单读全，语义采纳与真实五域引用未完成。已封存9份下游源未观察到指定本体 literal marker，也不能据此断言所有业务语义错误。本体允许设计草稿，不要求伪造人工批准、本体发布或业务执行。T15无原生映射正文。

C02：实际运行入口为 `http://localhost:8890/#/app/SC6FB2/page/76f952016774f7347f9a25?__locodePreview=draft`。5173/applications当前落到shell管理界面，已依据真实Portal origin/devbase修正。使用产品已有D会话引导，地址由产品清理，服务端currentUser/loginInfo确认D/租户且appHeader匹配；实际加载草稿fullDTO与源一致。

- 13项真实观察、11次非法或边界保存尝试：10非法字段反馈正确/零T03保存请求；1补充字符128/1024码点边界控制在非法小数阻断下通过。
- 数量0和-1失焦被InputNumber min1转为1，未点击保存，原始非法值拒绝2项未验。键入数字控件的2不是API JSON字符串2测试。
- 每个案例窗口无截断、0API/0T03Save，尾窗口0；启动资源事件截断且观察到autoLogin POST，不声称整个启动零写或请求总数完整。
- 仅D现有草稿客户端子层。A合法保存/编辑、列表与详情导航、真实权限、发布、module所有权和T11原生closing均未完成。T12/T13/T14无页面；四页整项0通过。临时7号tab已关闭，原5号IDE与18项账本保留。

C03/C04 未消费两正向流程实例。必须先有真正的T14页面及其发布、T10的真实页面参数绑定/原生发布和digest回读、T07运行条件，再由真实A页面创建记录/流程并核业务ID、flowInstId、nodeInstId、B身份后办理。T09未写，T08指定节点/回执/守卫缺项尚在；不得先用直接决定API造成正常同意/驳回。`NO`表示页面“不指定”，NodeInfo.optCode只是传给待办列表的页面参数，最终页面仍由待办类别/列表逻辑决定。

当前74个源码指纹重新核对匹配部署源码 `08b3dffef067a5e0f6640bd5e1085a097232a90e`；记录head为 `0f61993a95703f0cad70138c8a08dec5846fedfc`。此前4个实际加载模块证据保留，不称全部74已加载。本段仅验收记录，未改源码或重启，未重跑物理SQL。既有相关源码回归164/164通过、3项typecheck、2项skill检查等证据保留；不是全套测试，2份TSX lint被忽略不能说lint通过，skipTests构建不是测试证据。

成本使用原字节cost54 SHA `7881b4826ed3423a847078a966cfd32b561f104efed1d84c5c341bf78261a248`，54原生trace：普通模型请求886开始/844完成/40失败/2历史未闭；工具834尝试/833执行/800成功/33失败/1历史open。完成普通请求usage：input 29633575，output 440657，cache-read 84256448；cache创建、cache写入、压缩usage、fullRunUsage未知。实际完成压缩50，保留coverage字段39，不称50全部有usage。proxy934不冒充完整后端round trips；工具请求元数据observed812/covered784/missing103仅是覆盖字段，requestedToolCalls、backendRoundTrips、全程wallTime和失败/open usage均未知。51条trace真终态/3条历史终态缺口保留，不对多份累计快照求和。

冻结干预I95为95=87Codex+8人工。当前98=90Codex+8人工；I96/I97只读与I98真实D客户端观察在快照外，未新增原生模型/工具usage。B04/T08-T09完成36>30（多6）、T11首次32>30及T12R2完成51>30（多21）的预算失败和ROOT观察延迟均保留。T14/T15已真终态无作者；T15下层实际malformed_tool_json两候选未执行，不算工具调用；T14无对应malformed下层事件，均没有证实图片原因/额外工具注册。

业务未决操作台账当前0，不据此抹除2个模型/1个工具历史trace缺口、未知usage或公司样本未收尾。当前片段没有业务写请求/SQL/流程决定/发布/授权改变；实际现存业务行与流程实例总数未在此段独立重查，保持未知。

本轮每段提交并各尝试一次推送：`f195c7ad1`（C01第二组三API）、`f0c203ed8`（本体源清单）、`0f61993a9`（真实客户端验证），三次均SSH22连接超时；实际push proof已核，失败未中断工作。本检查点随后单独提交并尝试一次推送。

恢复使用原SID、原ID、18项账本、原expected/checks/checkRevisions/requirements，不重放已成功FIRST_COMMIT stage，不改冻结分母，不由ROOT补业务JSON/SQL/页面绑定/映射。已用尽的有限调整或Skill无变化循环不作同样重试；只有实际新条件与通用平台缺陷复现、源码修复/真实测试/部署证据满足后，才讨论新的受控原生执行。尚有必要层未验，依计划§11保留可恢复检查点。随后依据计划§5单独推进T05/T06原生发布：真实预览、使用返回nextAction.input确认一次及摘要回读；无需等待T14/T15或业务运行先通过。它是独立发布步骤，不能重放已失败的页面生成，也不代表整体完成或效率提升。
