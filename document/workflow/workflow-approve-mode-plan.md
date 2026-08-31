# 工作流引擎审批场景易用性专项方案

> 编写：2026-08-21；结构重构与设计定稿：2026-08-26（经两轮设计评审修订，评审结论已融入正文）；
> 2026-08-27 增 §3.4 配置前后对比与 §6.1 分批代码修改清单（文件均已核实，供前期评判与后期验证）；
> 同日评审定稿 §5.7 四个决策点（拒绝策略宏必填/不做 approveFlow/催办业务可配限次/审批变量按 token 分支隔离）；
> 同日补 §4.3 出口选择机制（双出口=transCondition 条件选线零特判）与"不需要 E 汇聚"的机制说明、§4.5 配置入口三层关系；
> 同日增 §4.4a 自由审批链（加签，第 5 模式 F，共享逐层重开内核）、决策点 5、A6 批次（locode-flow skill 同步收尾）；
> 同日经网络调研（钉钉/飞书等平台审批能力全景）与组件现状核实（taskManager 已有 moveTask 批量迁移、
> flowStatus 已有生命周期状态机）增决策点 6 场景取舍、§5.8 场景全景与本方案边界、§4.3 前置规则"同人自动沿用"（A2-7）；
> 同日补 §4.4a 前加签（flowDispatch `addPreNode`，已有）与 F 后加签的对比标注、A6-6 组件能力完整性对账
>（locode-api gateway-workflow 8 组件契约 × 后端 optType 全集，用户要求）。
>
> **实施记录（2026-08-27 定稿后执行，A1-A6 六批次全部落地）**：
> 提交号依次 `90f842830`(A1) / `063e8db03`(A2) / `993e03072`(A3) / `9976e45ea`(A4-1) /
> `8786c8e92`(A5) / `61548183e`(A6)。催办（A5）与系统超时预警统一 W 概念、同通道落
> `FLOW_WARNING` 表（催办记录 sendUsers 为被催人、warningType="W"）。
>
> **白盒审查（2026-08-28）**：§6.1 的 20 项全部落地；2 处**等价偏差**（A2-5 toPrev 复用
> `resetFlowToThisNode` 而非计划所写 rollBackNode，语义等价实现更简；A2-6 审批摘要落点
> 只在 `FlowRuntimeQueryServiceImpl.assembleNodeList` 一处，计划所列 RuntimeQuery 接口层
> 无需另改）；边界守住（transferTask/withdrawFlow 零命中审批逻辑）；测试全绿
>（core 750 / 集成 22 / schema 3417 / workflow 插件 79）。
>
> **审查修复（2026-08-28，随白盒审查问题清单落地）**：
> - **M1** 并行多组收敛时裸名 `_approveResult`/`_approveOpinions` 在共享组令牌层互相
>   覆盖——**新口径：裸名一律不落库**（只保留 innerVariable 即时求值 + 全局层
>   `_approveResult_<nodeCode>` 按节点命名副本），跨环节消费一律 nodeCode 形式；
> - **M2** 同人自动沿用只认同意类历史（`ApproveSupport.isAgreeTag`）——曾 reject 者再到达
>   后续审批节点须正常提交真实意见，防"曾经否决"被静默翻转为同意；
> - **M3** `FlowEventInfo` 主键补 `@ValueGenerator(UUID22)`（存量为 NULL 主键 insert 必炸，
>   M 型自动节点与 flowScript event 函数两条真实路径受影响）；
> - **M4/M6/H1/L3** 前端：切模式自动联动 G 节点增删（同一次 persistDocument 原子）、
>   validate-flow-json.mjs 十进制口径 + 单出线放行/多出线每条须条件 + S/O/W 须 G 包裹
>   L/F 禁包裹、approve.urge 面板编辑不再丢失；
> - **M5** 条件选线抽公共内核 `createTransFormula`/`findElseTransition`（D/H 分支与审批
>   出口共用，审批出口线补齐 L/P/C/F/N 人员扩展函数上下文）；
> - 低危项 L2/L4-L12：催办 SQL 下推与日限次 i18n、`FlowWarning.of` 静态工厂收敛三处调用、
>   公式前缀常量归接口、`calcFormulaApprover` 删未用参数、串行 PENDING 复用求值上下文、
>   reopen 实例 ID 统一 22 位、审批摘要与 `_approvals` 的聚合口径 javadoc 澄清、
>   nextApprover 宽松语义 javadoc 对齐；后端 W 参数校验改 try-catch 十进制解析
>   （`0x10` 类十六进制先过检后炸的口径分叉，与前端 mjs/面板统一）。
>
> **复审反省整改（2026-08-31，四项）**：增强批二次反省（过分设计/最佳实践对齐）后修复——
> - `_approveOpinions` 死变量（M1 后钩子内注册无消费方）→ 删裸名注册，意见列表落
>   `_approveOpinions_<nodeCode>` 全局副本（兑现 §4.3a 文书生成场景）；
> - E-4 改名漂移防护：出线条件引用 `_approveResult_<X>` 与当前 nodeCode 不一致即报错
>   （插件诊断 + 保存阻断 + skill 校验脚本三处同规则，报错附建议修复文本）——
>   不采用"改名联动改写"，因为 nodeCode 是跨文档 API 面且线条件所有权归用户；
> - A5-1 结果通知不再落 FlowWarning（预警表语义是时限预警，结果通知非预警且无消费方；
>   审计归业务操作流水表；催办 W 落表保留——dailyLimit 配额依赖）；
> - 阶段5 flows/ 补审批提交示例 submit-approve-demo.json（submitFlow 带
>   approvalResult/approvalOpinion/nextApprover，OPT_TYPE/OPT_RESULT_TAG 按审批宏语义）。
> 测试：意见副本落库断言、改名漂移正反例（插件 + mjs）、通知不落表断言——
> core 74 / 集成 32 / 插件 97 全绿。
>
> **复审增强批（2026-08-29，E-1~E-6 全部落地）**：典型场景复审（结论：方案无需重构，
> 体验层补齐）后的增强清单，逐项实现——
> - **E-1** 审批人存在性校验：F 加签人/L 列表人员/首审人的 userCode 在用户库不存在
>   即拒提交（669），防链重开到幽灵用户永久卡死；
> - **E-2** 被收敛人"无需审批"旁路通知：noticeType=R 的环节提前收敛时，待办被取消的
>   审批人收到通知（待办不再无声消失），不落 FlowWarning（非预警）；
> - **E-3** ~~待办/已办列表透出审批信息~~ **已按阶段5 最佳实践回退**（2026-08-29 评审
>   结论）：审批进度/结果的正确载体是业务侧统一待办表（biz_flow_task.OPT_PARAMS 存
>   viewFlow 出参 approveSummary，P3 同步链落地）与操作流水表——引擎 UserTask DTO 是
>   引擎原始视图不是产品待办界面，且待办行暴露他人投票计数会从众干扰当前审批人
>   独立判断。引擎侧进度消费通道保持 A2-6 viewFlow nodeList approveSummary 不变；
> - **E-4** 出口线条件统一 nodeCode 口径：结论变量钩子内同步注册
>   `_approveResult_<nodeCode>` innerVariable（持久化副本走构造期缓存不可见），
>   宏落点自动分配唯一 nodeCode、通过线预填 nodeCode 形式——出口线与下游同一写法，
>   消除裸名复制到下游静默失效的用错点（裸名兼容保留）；
> - **E-5** 办理页模板加"审批记录"只读区块（state + onMount 拉取 + Table 渲染
>   审批人/结果/意见/时间，意见互见），F 加签人字段升级为 UserPicker 选人组件；
> - **E-6** L 逐层面板人员来源双形态（变量/表达式 vs 指定有序人员标签编辑，
>   后端 resolveUserList 补字面列表兜底——变量名笔误由 E-1 存在性校验拦截）。
> 新增测试：E-1 幽灵加签人拒绝、E-2 被收敛通知、E-3 待办/已办投影增强、E-4 nodeCode
> 条件出口、E-5 模板区块、E-6 字面列表推进/宏 nodeCode 分配——core 单测与集成
> 33/33、workflow 插件 94/94 全绿；skill 示例改 nodeCode 口径并过校验脚本。
>
> **交叉检查整改（2026-08-28，R1-R8 全部落地）**：独立交叉检查（报告
> `workflow-approve-mode-crosscheck-report.md`）发现的 10 项缺陷全部修复——
> - **R1** F/B 关闭态实例不再计入 pending（另计 canceledCount）——减签/回退后
>   S/O/W 不再卡死（原与 §5.7-6"减签零改动兼容"承诺矛盾）；
> - **R2** L/F 链位置按 epoch（prevNodeInstId 世代）推进、重开令牌取组内最大轮次+1
>   ——回退重到后不再跳层直接通过；
> - **R3** 并发提交语义定稿"先到先得"（§4.3b）：流程行锁 + 组状态当前读刷新 +
>   兄弟条件关闭——并发同意/拒绝不再互相覆盖已落库审批；
> - **R4** 同人沿用已审集合限定审批节点（非审批节点自由 tag 不污染）+ `approve.dedup`
>   开关（E1）；**R5** 审批节点交互式提交必须携带结果枚举（`approve.allowBlankSubmit`
>   逃生）+ `approve.opinionRequired` 拒绝必填意见（E2）+ §4.3b 补 expireOpt 交互（E3）；
> - **R6** skill 文档 M1 口径补改 + §3.4 删"2/3"残留 + 发布校验审批节点 nodeCode 必填（E5）；
> - **R7** validate-flow-json.mjs 支持单文件入参；**R8** 办理页模板补 F 模式
>   "同意并转审"按钮（选人 → agree+nextApprover）。
> 新增测试：并发（两线程同组一同一拒）、减签收敛、回退重跑全链、提交约束（667/668）、
> 布尔键往返、F 模板——core 73 / 集成 29 / workflow 插件 89 全绿。
>
> 对应 `workflow-engine-overview.md` §5.4 复评第 2 项——审批场景易用性（会签/或签/票决靠
> 组合模拟，政企审批主场景体验差，产品价值最大项）。
>
> 路线 A：通用引擎上叠审批模式（不建第二套引擎）。**全部零 DDL**。~已完成~（见上实施记录）。

---

## 1. 目标

增强工作流引擎审批场景的易用性，具体四点：

1. **配置易用**：普通开发者在编辑器上**一个动作**配出会签/或签/票决/逐层/自由链（加签）审批环节；
2. **语义完整**：审批结果与意见**结构化**（谁/何时/同意或拒绝/意见），可查询、可统计、可展示；
3. **主动收敛**：一票否决/一票通过时**立即收敛**（其余待办自动取消），不是被动等全部提交或超时；
4. **不破坏通用性**：审批模式是通用机制之上的语义封装与易用层，非审批引擎分支；非审批节点
   行为逐字节不变。

## 2. 典型场景

### 场景 A：多人会签（含一票否决/一票通过主动收敛）

> 政企审批最常见形态。以"3 个部门主管会签、任一人拒绝即否决"为例，期望行为：

| 子场景 | 期望行为 |
| --- | --- |
| 全签（会签 S） | 3 人全部同意 → 环节通过，走通过出口 |
| 一票否决 | 第 2 人拒绝 → **立即**：第 3 人待办自动取消（不是等他提交或超时），环节否决，按拒绝策略走向 |
| 一票通过（或签 O） | 任一人同意 → 环节立即通过，其余待办自动取消 |
| 票决（W） | 同意人数达到 N（或比率）→ 通过；剩余人数即使全部同意也不可能达标 → 立即否决 |
| 结果消费 | 通过/否决的**结论**与每个人的**意见**可被下游路由条件、DDE 编排、办理页读取展示 |

### 场景 B：逐层审批

> 有序人员列表逐个审批（如 科员 → 科长 → 处长），任一人拒绝即结束。期望行为：

| 步骤 | 期望行为 |
| --- | --- |
| 到达环节 | 取列表第 1 人为办理人（其余人此时无待办） |
| 某人同意且还有人 | 环节**重开给下一人**（新待办），前面各轮意见保留可查 |
| 某人拒绝 | 环节否决（后续人员不再审批），按拒绝策略走向 |
| 末人同意 | 环节通过，结论与全轮次意见供下游消费 |

### 场景 C：自由审批链（加签）

> A 审完自行决定是否还需要下一人 B 审（加签），B 同样可选加签 C……最后一人不再加签则
> 环节通过；任一人拒绝则整链否决。链长**不可预知**，由审批过程动态生长。期望行为：

| 步骤 | 期望行为 |
| --- | --- |
| 到达环节 | 取 `approve.param` 指定的首审人为办理人 |
| 某人同意且选择转审 | 环节**重开给被加签人**（新待办），前面各轮意见保留可查 |
| 某人同意且不再加签 | 环节通过，结论与全链意见供下游消费 |
| 某人拒绝 | 整链否决，按拒绝策略走向 |

三个场景共享同一套数据契约（结果枚举、意见、结论变量）与出口策略，只是**展开方式**不同
（并行多实例 vs 顺序重开——L 预定列表 / F 审批人逐人指定，§4.4/4.4a）。

## 3. 现状调研与结论

### 3.1 现有编排方式（两个场景现在怎么搭）

**场景 A（3 人会签、一票否决）的完整搭建步骤**：

| 步骤 | 配置 | 痛点 |
| --- | --- | --- |
| 1 | 准备审批人：模块变量 / 运行时 createFlow 传 `nodeOptUsers` / 机构或权限表达式 | 无"发起人选人"通道；多实例 V 型（按变量）前端可配后端抛错 |
| 2 | G 实例路由节点（multiInstType=U）展开 3 份、每份锁 1 人 | 需理解多实例路由概念 |
| 3 | C 业务节点 ×3（每实例一份），出口**只允许一条流转线** | "同意走 A 线拒绝走 B 线"不可做（多出口抛 `note_trans_conflict`），必须垫 D 分支路由 |
| 4 | 提交时把"同意/意见"放 nodeOptTag/nodeOptDesc（自约定字符串）或 variables | 无枚举校验；意见分散在 runToken 变量，无聚合查询 |
| 5 | E 汇聚节点（convergeType=A 等 3 人全提交） | **判定只数完成不看结果**——一票否决无法表达，只能后接 D 路由查变量或脚本 `closeAllOtherNodes`（关闭后状态 F 与同意完成 C 不可区分） |
| 6 | 驳回另配管理员调度入口 | rollBackNode 仅回上一节点且是调度语义，非办理人"驳回"按钮 |

**场景 B（逐层）**：靠 分支（循环）+ 自动运行节点（脚本设置下一个办理人）模拟——脚本维护
轮次状态、手动换人，配置与维护成本高，且同样缺少结构化结果与结论。

**场景 C（自由链）**：现状**配不出**——链长不可预知，逐层式的预定列表与脚本循环都无法
表达"下一人由当前审批人决定"；只能审批人线下沟通后由发起人重建流程，或走管理员调度
强制改派，无审计痕迹。

### 3.2 主要问题（按性质分类）

**① 业务语义缺失**（核心）：
- 无审批结果枚举：nodeOptTag/nodeOptDesc 是自由字符串，无 agree/reject 字典与校验；
  SubmitOptOptions / submitFlow DDE 组件均无审批参数位；
- 汇聚判定只数"完成"不看结果——R/L/V 全是"完成数规则"而非"同意数规则"，票决（按同意票数）
  无法表达；一票否决后兄弟待办以 NODE_STATE_FORCE 关闭，与正常同意完成不可区分；
- 无"审批组"聚合概念：结果分散在各实例，无"本环节已同意 x/应审 y"的进度视图；
  逐层模式无轮次一等表达。

**② 业务变量与流程变量的交互断裂**：
- 审批结论（通过/否决）无法作为流程变量供下游流转条件、DDE 编排、页面消费——现在的"结论"
  是各实例自约定的 tag 字符串或 runToken 级变量，逐层/会签各实例分散存储，下游表达式无法
  直接引用"本环节的最终结果"；
- 意见同理：无聚合变量，文书生成/结果通知类 DDE 拿不到结构化意见列表。

**③ 配置易用性问题**：
- 6 类节点手工组合（G+C+E+D 路由或脚本）才能表达一个审批语义，前端零审批预设；
- C 节点单出口限制逼出"垫 D 路由"模式；审批人选人通道弱（无发起人自选）；
- 无审批语义的提交动作封装（approve/reject 双按钮）、无结果通知与催办。

**④ 查询展示问题**：
- 已办列表不含 nodeOptTag/nodeOptDesc（"我同意过什么"查不出）；无按环节聚合的意见视图。

### 3.3 可复用的地基（8 项，均已验证）

| # | 机制 | 对审批模式的价值 |
| --- | --- | --- |
| 1 | 多实例展开内核（`expandMultiInstanceRouter` U 型：按人展开+每实例锁人+`cu_` 变量） | 并行审批的人数展开直接复用 |
| 2 | 兄弟收敛骨架（`closeNodeInstanceInside` + `findAllActiveSubNodeInstByToken`） | 通过关其余/否决关全部的收敛动作 |
| 3 | NODE_OPT_TAG/DESC 贯穿链（REST body→SubmitOptOptions→NodeInstance→viewFlowNodes/QUERY_NODE_INSTANCE 投影→过滤条件） | 结果与意见承载位，语义化零新字段 |
| 4 | 人员解析体系（lockOptUser/nodeOptUsers/权限表达式/办件角色 + L/P/C/F 内置变量） | 审批人来源多层解析 |
| 5 | 提交链路（递归内核、并发防护、correlationId 贯穿、操作日志——可靠性专项成果） | approve/reject 封装只需入口层映射 |
| 6 | 调度与超时底座（flowDispatch + expireOpt 五种超时动作） | 驳回/拒绝策略/超时配套的封装素材；**expireOpt 是"节点声明式规则"的引擎既有先例** |
| 7 | 办理页脚手架（FlowPageBindingField 生成的"审批意见+同意/不同意"表单与提交动作链） | 前端双按钮模板的最短路径起点 |
| 8 | NotificationCenter 通道（noticeType/noticeUserExp/noticeMessage） | 结果通知/催办复用同一通道扩时机 |

### 3.4 配置前后对比（实施完成后审批业务的配置便捷性）

> 同一场景："3 个部门主管会签、任一人拒绝即否决"。左列是现在的完整搭建动作（§3.1），
> 右列是实施后的配置动作（§4.5 宏）。

| # | 现在（手工组合） | 实施后（审批环节宏） |
| --- | --- | --- |
| 1 | 搭 G 实例路由节点，multiInstType=U 按 3 人展开（需理解多实例路由与 token） | 拖入"审批环节"宏，属性面板选**审批人**（人员选择器/表达式/发起人自选） |
| 2 | 搭 C 业务节点（每实例一份），出口只允许连一条流转线 | 面板选**审批方式**：会签 / 或签 / 票决（填整数票数 2 或 0-1 比率 0.67）/ 逐层（填人员列表变量名） |
| 3 | "同意走 A 线拒绝走 B 线"抛 `note_trans_conflict`，必须垫 D 分支路由节点查变量分流 | 面板选**拒绝策略**：终审结束 / 驳回发起人 / 驳回上一环节 / 走否决出口线——宏自动生成**通过/否决两条出口线**，"垫 D 路由"模式消失 |
| 4 | 搭 E 汇聚节点（convergeType=A 等全提交）——判定只数完成不看结果 | （无此步）汇聚节点不生成，收敛判定在 C 节点声明式规则（§4.3） |
| 5 | 提交时自己约定 nodeOptTag 写"同意"/"不同意"自由字符串、意见放哪自定（无校验，各业务一套约定互不互通） | 办理页自动是**同意/拒绝双按钮 + 意见框**模板（§4.5），提交带 `approvalResult=agree/reject`（枚举校验）+ `approvalOpinion` |
| 6 | 一票否决**配不出来**：汇聚只数完成不看结果，第 3 人照样看到并办理待办；只能再接 D 路由查变量或写脚本 `closeAllOtherNodes`（关闭态 F 与同意完成不可区分） | （无此步）第 2 人提交 reject 瞬间引擎自动取消第 3 人待办（置 F 且无 tag，与同意完成天然可区分）——任何模式内置主动收敛 |
| 7 | 驳回另配管理员调度入口（rollBackNode 是调度语义，非办理人按钮） | 拒绝策略下拉即得，办理人拒绝按钮直接触发 |
| 8 | 下游拿结论：各自从多实例分散的 tag 字符串/runToken 变量自行拼装 | 流转条件直接写 `_approveResult == 'agree'`；DDE/页面读 `_approvals`（x/y 进度）与 `_approveOpinions`（意见列表） |
| 9 | 已办列表查不出"我同意过什么/我的意见"（投影无这两个字段） | 已办投影含结果与意见（§4.6） |

**逐层审批**：现在 = 分支（循环）+ 自动运行节点**写脚本**维护轮次状态、手动换人；
实施后 = 面板选"逐层" + 填人员列表变量名，节点顺序重开/意见保留全部引擎内置（§4.4）。

**量化对比**：

| 维度 | 现在 | 实施后 |
| --- | --- | --- |
| 节点数/连线 | 5~6 节点手工搭+连线（逐层还要写脚本） | 1 个宏（一张属性面板） |
| 需理解的引擎概念 | 多实例路由/汇聚类型/分支垫路/token/脚本 | 0 个——面板全是业务词 |
| 结果与意见的约定 | 每业务自定字符串协议，互不互通 | 标准枚举+结构化内置变量，查询/统计/通知/文书直接可用 |
| 一票否决主动收敛 | 结构性做不到 | S/O/W 全模式内置 |
| 驳回 | 管理员调度入口 | 拒绝策略下拉 |

> 设计目标一句话：把审批环节从"引擎机制组合题"（懂多实例/汇聚/垫路/脚本才能拼出语义）
> 变成"业务语义填空题"（填审批人/审批方式/拒绝策略三个业务选项）。易用层（宏）解决
> "配得快"，判定层（approve 声明式规则）解决"配得对"（一票否决这类现在配不出来的语义），
> 数据层（agree/reject 枚举 + 内置变量）解决"配完后结果可用"。

## 4. 总体设计

### 4.1 设计总纲

> **零 DDL 三层封装**：审批结果承载在 NODE_OPT_TAG（枚举约定）；审批配置承载在 C 节点
> optParam 的 PageBinding JSON 内 `approve` 键（表单增强已把 C 节点 optParam 结构化，
> `PageBindingSupport` 解析/校验/透传基建现成）；判定与收敛发生在**审批节点提交后**的
> 声明式规则（与 `expireOpt` 超时规则同构），**汇聚节点内核零改动**（保持纯流程语义：
> 条数/比例）。宏出口直接是通过/否决两条流转线，不再生成汇聚节点。

```
编辑器宏（易用层）          审批环节 = G+C（并行）或 C（逐层）+ 通过/否决双出口线
      │ 生成
      ▼
C 节点声明式规则（判定层）  optParam.approve {mode, param, reject} + 提交后收敛钩子
      │ 读写
      ▼
结果语义（数据层）          NODE_OPT_TAG=agree/reject + NODE_OPT_DESC=意见
      │ 暴露
      ▼
内置审批变量               _approvals（实时结果集）/ _approveResult（结论）/ _approveOpinions
```

### 4.2 第一层：审批结果语义（数据契约）

**结果枚举**（写入 NODE_OPT_TAG，提交入口校验）：

| 值 | 含义 | 说明 |
| --- | --- | --- |
| `agree` | 同意 | 正常完成（nodeState=C + tag=agree） |
| `agree2` | 有条件同意 | 可选扩展（驳回修改后复审类场景） |
| `reject` | 拒绝 | 触发否决收敛（见 4.3） |
| （空/其他） | 非审批提交 | 普通业务节点不受影响——语义读取只发生在审批节点收敛判定（4.3）与审批查询（4.6） |

- **意见**：NODE_OPT_DESC 承载意见文本（复用贯穿链，零新字段）。
- **便捷参数**：`SubmitOptOptions` / submitFlow DDE 组件加 `approvalResult`（agree/reject）与
  `approvalOpinion`（文本）——入口映射为 `nodeOptTag / nodeOptDesc`（submitOpt 入口做，
  Inside 链路无感知）；非法值校验拒绝。
- **非侵入原则**：非审批场景的 nodeOptTag 自由用法完全不变。

### 4.3 第二层：审批节点声明式收敛规则（判定与主动收敛）

**配置承载（零 DDL）**：C 节点 optParam 的 PageBinding JSON 扩展 `approve` 键：

```json
{
  "viewPageId": "...", "mode": "form", "params": [...],
  "approve": {
    "mode": "S",       // S 会签 / O 或签 / W 票决 / L 逐层 / F 自由链（加签，见 4.4a）
    "param": "2",       // W 票决参数（整数或 0-1 比率）；L 逐层人员列表变量名；F 首审人（人/表达式）
    "reject": "end"     // 拒绝策略 end/toStart/toPrev/route（见 4.5）
  }
}
```

`PageBindingSupport` 扩展解析 `approve` 键为类型化规则对象，发布校验同步检查枚举合法性；
无该键 = 非审批节点，行为完全不变。

**收敛规则**：

| approve.mode | 模式 | 规则（审批节点每次提交后判定） |
| --- | --- | --- |
| `S` 会签 | 全部同意才过 | 本组全部实例已提交且无 reject → 通过；任一 reject → **立即否决** |
| `O` 或签 | 任一同意即过 | agree ≥ 1 → 通过（其余待办收敛）；全部已提交且 agree = 0 → 否决 |
| `W` 票决 | 同意数达标即过 | agree ≥ approve.param → 通过；剩余未提交 + 已同意 < 参数 → 否决（不可能达标） |
| `L` 逐层 | 有序逐人审批 | 当前人 agree 且还有下一人 → 节点重开给下一人（4.4）；reject → 否决；末人 agree → 通过 |
| `F` 自由链 | 审批人自行决定链是否延长（加签，4.4a） | 当前人 agree 且提交带 `nextApprover` → 节点重开给该人；agree 且未带 → 通过（链终止）；reject → 否决 |

**前置规则：同人自动沿用（审批人去重，缺省生效零配置）**——五种模式共用的判定前置检查
（决策点 6，A2-7）：审批节点判定/办理前，查本流程**已审集合**（全轮次已提交 tag），当前
办理人已审过 → **自动置 agree**（desc="自动通过(去重)"，沿用其首次实际结果，不产生新意见
记录；首次若是 reject，流程早已否决走不到后续环节，无冲突）；办理人 == 流程发起人 → 同样
自动 agree（自己发起自己批无意义）。选**运行时判定**而非展开时静态过滤，因为 L/F 动态链
的后续人员运行时才确定（含"F 加签了一个已审过的人"的防呆），且保留"谁在何时已审"审计痕迹
（钉钉"自动去重"/飞书"重复节点自动同意"的同款语义，轻流"保留第一次实际审批结果"模式）。

**收敛执行点**：`submitOptInside` 完成节点后、流转前：

1. **聚合本组结果**：按 flowInstId + nodeId 查同组实例的 tag（同一定义展开的多份实例天然
   同 nodeId，无需新组表）；
2. 判定上表规则；
3. **通过**：关闭本组其余活动实例（复用兄弟收敛骨架；未审被收敛 = 置 F 且自身无 tag，与
   同意完成天然可区分）→ 写结论变量（4.3a）→ 流向**通过出口线**；
4. **否决**：关闭其余 → 写结论变量 → 按拒绝策略流转（4.5）；
5. **未定**（如会签已 1/3 同意）：本实例正常完成，**不触发流转**——组未收敛时出口由组收敛
   一次性决定（这是与普通多实例每份独立走汇聚的唯一行为差异，也是"主动收敛"的核心）。

**出口选择机制（双出口的实现，零字面量特判）**：通过/否决两条出口线就是**带条件的普通
流转线**——条件挂在 `FlowTransition.transCondition`（既有通用字段），宏自动填
`_approveResult == 'agree'`（通过线）与 `else`（否决线）。钩子组收敛后做一次流转时走
**与 D 分支节点同款的条件选线**（复用 `selectTransitions` 的 VariableFormula 逐线求值
机制）；C 节点带 `approve` 规则时出口选择从"单线直取"（`selectOptNodeTransition` 多线
抛 `note_trans_conflict` 的现状）切到条件选线——**引擎里没有"通过/否决"字面量特判**，
选线由线上条件数据决定，高级用户可自行改写出口条件（如 `_approvals.rejectCount > 1`）。
非审批 C 节点仍走原单线函数（红线不破）。

**为什么不需要 E 汇聚节点**：现状多实例每份 C 实例**独立提交、独立流转**，N 份产生 N 条
流出，需 E 收口成 1 条。审批钩子把"N 份独立流转"抑制成"组收敛后 1 次流转"——只有 1 条
流出，E 的多入度收口职责没有对象，宏不画它。引擎**没有**"审批不许配 E"的代码：高级用户
硬接 E 也正常工作（只收到 1 条入线，按 1 条到齐即放行），不冲突、不需特判。

### 4.3a 内置审批变量（结果集与结论的一等暴露，**按 token 分支隔离**）

| 变量 | 时机 | 内容 | 消费方 |
| --- | --- | --- | --- |
| `_approvals` | 审批组存在期间实时 | `[{userCode, result, opinion, time}]` + 聚合字段 `agreeCount / rejectCount / pendingCount / total` | 流转条件表达式、DDE 组件、办理页进度展示（x/y） |
| `_approveResult` | 组收敛时写入**本组 token 层** | `agree` / `reject` | 下游路由条件（`_approveResult == 'agree'`）、DDE 回调、通知模板 |
| `_approveOpinions` | 组收敛时写入**本组 token 层** | 意见列表 `[{userCode, opinion, result}]` | 页面展示、文书生成 DDE |
| `_approveResult_<nodeCode>` | 同上，另落全局层副本 | 同 `_approveResult` | **跨分支消费**：并行多审批分支汇合后的共同下游，显式按环节节点代码取结果 |

**token 隔离（多并行审批分支不串扰）**：引擎变量机制天然支持——`FlowVariable` 表有
`Run_Token` 列，查找按"当前节点实例 runToken 的前缀最长匹配"（`FlowVariableTranslate.
findFlowVariable`：分支变量对子孙可见、对兄弟分支不可见）；写入用已有 API
`FlowVariableServiceImpl.saveFlowNodeVariable(nodeInstId, ...)`（写节点所在 token 层）。
因此：`_approvals` 求值时按当前上下文 token 过滤同组实例（同 token + 同 nodeId 聚合）；
`_approveResult`/`_approveOpinions` 收敛时写本组 token 层——分支 A 的结果分支 B 看不到，
同一流程多个并行审批组（不同审批项）互不冲突。汇合后的共同下游（其 token 是两分支的
共同祖先，前缀匹配不到分支层）用 `_approveResult_<nodeCode>` 显式形式（全局层、按节点
命名，并行同名互踩天然避免）。

实现：挂入 `FlowVariableTranslate` 内置变量机制（与 flowUser/flowUnit 同款注册位）；
`_approvals` 按需查询聚合（仅审批节点判定与表达式求值时访问，无缓存穿透风险）。

**这一层直接解决 §3.2-②**（业务变量与流程变量交互断裂）：审批结论与意见从"分散的自约定
字符串"升级为一等流程变量，业务侧（路由/DDE/页面）用变量消费，不需要理解引擎内部。

### 4.3b 并发提交语义与超时交互（交叉检查补节，2026-08-28 定稿）

**并发提交语义：先到先得（first-converge-wins）**。同组两人同时提交（一同一拒）时，
以最先满足收敛条件的**已落库**结果为准；后到者获锁后以最新状态重判。实现机制：

1. 审批节点提交进入收敛判定前，先取**流程行排他锁**（`SELECT ... FOR UPDATE`）——
   同流程审批提交串行排队（仅审批节点加锁，普通节点不加锁）；
2. 获锁后以 FOR UPDATE 当前读**刷新本组实例状态**再判定——杜绝按请求进入时的
   内存快照收敛；
3. 兄弟收敛用**条件关闭**（仅活跃态才置 F）——已落库的审批结果不覆盖、不回滚；
4. 后到者若待办已被先到者收敛关闭，获锁后按最新状态校验直接报节点状态错误。

口径说明：S 模式下"先到先得"与"拒绝优先"天然同结果（只要 reject 已落库，S 规则
必然判否决）；O/W 模式 reject 本就不否决组（任一同意即过/票数达标即过），不存在
两口径分歧。"拒绝优先"若要严格成立需推迟收敛或回滚已流转下游，代价远超收益，
不采纳（交叉检查 E4 决策）。

**expireOpt 与审批节点的交互**：审批节点的交互式提交必须携带审批结果枚举
（R5，缺省 `allowBlankSubmit=false`）——超时动作 **C（强制提交）在审批节点上会
因无结论被入口校验拒绝**，节点按超时失败处理挂起（异常可见，非静默错判）。因此
**审批节点不要配 expireOpt=C**；超时兜底请用 N（通知/预警）、E（终止流程）或
A（调 API 编排自定义动作，如超时转交流程管理组件）。确需放行的自定义场景配
`approve.allowBlankSubmit=true`（此时空白提交在 S 判定里不阻塞通过、在 W 判定里
等效弃权——配置者自担语义）。

### 4.4 逐层审批（approve.mode=L）

与并行模式的差异：不需要 G 多实例展开——同一节点实例**顺序重开**，每轮一个办理人：

1. **人员列表来源**（三选一）：`approve.param` 指向流程变量名（值为有序数组，如 createFlow
   传 `["u1","u2","u3"]`）/ 提交参数 `nodeOptUsers` / 人员解析表达式（按稳定序）。
2. **首轮**：流转到达时取列表第 1 人，`lockOptUser` 锁定为办理人（机制已有）。
3. **同意且还有人**：节点实例重开——复用 rollBackNode 的"复制旧实例属性 + 新建 NORMAL 实例"
   模式（同一节点定义、token 递增区分轮次，`cu_<nodeCode>` 变量记轮次人员），锁定下一人。
4. **拒绝**：否决，按拒绝策略。
5. **末人同意**：通过，写结论变量，走向出口。
6. 每轮的 tag/desc 留在该轮实例上，`_approvals` 实时聚合全轮次。

### 4.4a 自由审批链（approve.mode=F，加签）

**场景**：A 审完自行决定是否还需要下一人 B 审，B 同样可选加签 C……直到最后一人不再加签，
环节通过。链长**不可预知**，由审批过程动态生长（工作流领域的"后加签/转审"）。

**与 L 逐层的关系——同一内核的第 5 模式，不是第二套机制**：L 与 F 共享 §4.4 的全部串行
内核（顺序重开：复制旧实例+新建 NORMAL 实例、token 递增记轮次、意见留各轮实例、
`_approvals` 聚合全轮次、reject 整组否决）。**唯一差异是"下一审批人"的解析来源**：

| | L 逐层 | F 自由链 |
| --- | --- | --- |
| 下一人来源 | `approve.param` 预定列表的下一项（系统按序推进） | 本次提交参数 `nextApprover`（当前审批人指定） |
| 链长 | 发起时已知 | 审批过程动态生长，不可预知 |
| 终止条件 | 预定列表耗尽 | 提交时**不带** `nextApprover`（审批人自决"不再加签"） |
| 首人 | 列表第 1 项 | `approve.param`（人/表达式/发起人自选，链头仍需配置） |

实现上 `FlowApproveServiceImpl` 的 L/F 走**同一串行分支**，只换"下一人解析函数"
（L 取预定列表下一项；F 取提交参数）——新增模式枚举一行 + 一个解析函数，零新机制。

**提交流转语义**：

1. 审批人提交 `approvalResult=agree` + `nextApprover=u2` → 本轮完成，节点**重开给 u2**
   （同 L 第 3 步重开模式）；`nextApprover` 与 `reject` 同时出现时忽略（拒绝即整组否决，
   无处可加签）；
2. `approvalResult=agree` 且不带 `nextApprover` → 链终止，收敛通过，写结论变量走向出口；
3. `approvalResult=reject` → 整链否决，按拒绝策略。

**防呆与边界**：

- **互斥**：F 是串行链，与 S/O/W 的并行多实例收敛语义互斥——宏上 F 同 L 生成单 C 节点，
  不生成 G；
- **链长上限**：每环都需人主动提交，业务上自止（无人会无限加签）；可选 `approve.
  maxChainLength` 配置防护（缺省不限，风格同决策点 3 催办），超限提交报错——防误操作
  循环加签（A→B→A→B…）；
- **同人去重**：加签了一个已审过的人（含循环加签回到自己）→ 前置规则自动沿用
  （§4.3 同人自动沿用），该轮自动 agree 链继续，不重复审；
- 全链意见/进度照常可见：每轮实例带 tag/desc，`_approvals` 聚合全链轮次，办理页进度
  展示 x/y 同理。

**与已有 `addPreNode`（前加签）的区别——两者互补共存，不是重复**：flowDispatch 组件已有
`addPreNode` 操作（`FlowNodeDispatchService.createPrepNodeInst`：在当前节点前插入一个前置
节点实例并指定办理人），这是**前加签**——与 F 的**后加签**语义方向相反：

| | `addPreNode` 前加签（**已有**） | F 自由链后加签（**本方案新增**） |
| --- | --- | --- |
| 时机 | 当前人**未审之前**插人 | 当前人**同意之后**加人 |
| 当前人状态 | **原地等待**，前置节点完成后回来自审 | 本轮已完成（意见已留），链交给被加签人 |
| 业务语义 | "这事我批之前，需要某人先看一下"（预审/把关前置） | "我批完了，但还需要某人再确认"（追加把关） |
| 引擎形态 | 插入前置 NodeInstance，当前实例挂起等待 | 当前实例完成，节点顺序重开给被加签人 |
| 承载 | flowDispatch 组件运行时操作（编排授权可调，任意节点可用） | 审批判定规则 F 模式（办理人提交参数 `nextApprover` 驱动） |

即业界"加签"的两形态（飞书前加签/后加签）平台将同时具备：前加签走已有组件，后加签由
F 模式补齐；宏/办理页交互上两者可同屏（"转某人预审"=addPreNode 编排、"同意并转审"=
F 提交参数）。

**与 L 的组合（可选扩展 `appendable: true`）**：逐层审批中允许某层审批人**临时插签**——
L 模式 approve 键加可选 `appendable`，开了之后 L 判定分支先看提交参数 `nextApprover`：
非空则插层重开给该人（**不推进预定列表指针**），被加签人 agree 后回到预定列表当前进度。
复用同一套重开代码，政企常见"这层领导加签主管部门"场景即此。一期可不做，随 A3-4 顺带
（增量小）；是否纳入见决策点 5。

### 4.5 第三层：审批节点宏与策略（易用层）

**配置入口（三层关系，先说清"在哪配"）**：引擎**不新增节点类型**（仍 7 种 A/C/D/R/E/F/S）——
审批规则是**交互操作（C 节点）的属性**（optParam 的 `approve` 键）。编辑器工具箱新增
"审批环节"**宏**条目（对配置者像一个节点，保存时展开为真实节点组合：并行 G+C / 逐层单 C
+ 双出口线）；已有普通 C 节点也可事后在面板上直接配 approve（ApproveRuleField，与页面绑定
同居 optParam）——三条路等价：拖宏（一站式）、手搭 C 再配 approve、展开宏微调底层节点。

**编辑器"审批环节"宏**（workflow 插件）：
- 并行模式（S/O/W）生成 **G(多实例U) + C(带 approve)** 两节点组合；逐层模式（L）与
  自由链（F）生成 **单个 C 节点**。宏出口直接是**通过/否决两条流转线**（不生成汇聚节点）；
- 宏属性面板只暴露业务语义：审批人（人员选择器/表达式/发起人自选）、审批方式
  （会签/或签/票决+参数/逐层/自由链+首审人）、拒绝策略、页面绑定（复用表单增强 Phase 1/2 的 PageBinding）；
  高级折叠区可展开调整底层节点（不隐藏通用能力）；
- C 节点配置面板：提交动作预设"同意/拒绝"双按钮动作链模板（复用办理页脚手架表单雏形，
  result→approvalResult 映射补齐）；F 自由链节点额外预设"**同意并转审**"第三按钮
  （弹选人控件 → approvalResult=agree + nextApprover，§4.4a）。

**拒绝策略**（存 `approve.reject`）：

| 策略 | 行为 |
| --- | --- |
| `end`（默认） | 否决后流程直接置 F 终止（复用 expireEndFlow 路径） |
| `toStart` | 驳回到发起人：重置到首节点（复用 resetFlowToThisNode 语义封装为提交人可用动作） |
| `toPrev` | 驳回到上一审批环节（复用 rollBackNode 语义） |
| `route` | 走宏的否决出口线（通过线/否决线分流，解除"垫 D 路由"模式；复杂走向仍可自行接分支路由用 `_approveResult` 表达式） |

**审批人指定增强**：
- 并行模式人员展开复用 G 多实例 U 型（机构/权限表达式/nodeOptUsers）；逐层模式见 4.4；
  自由链（F）首审人同款人员选择（param），后续链由审批人加签自决（§4.4a）；
- 多实例 V 型（按变量给人列表）**补齐执行语义**（当前前端可配后端抛错）——逐层的变量列表
  机制顺带覆盖 V 型场景；
- 人员选择公式函数：`initiator.deptManager`（发起人部门主管）、`preApprover.leader` 类公式，
  在 FlowAssigneeResolver 表达式层扩展。

### 4.6 查询与展示

- **已办投影补字段**：userCompleteTask SQL 与 UserTask DTO 补 NODE_OPT_TAG/NODE_OPT_DESC
  （"我同意过什么/我的审批意见"可查）；
- **审批进度**：按 flowInstId+nodeCode 聚合 tag 计数（已同意 x/应审 y/未审 z）——viewFlow
  nodeList 出参补审批汇总（查询时聚合，无 DDL）；
- **意见列表**：viewFlowNodes 已输出 tag/desc/last_updator，前端按 tag 枚举渲染"同意/拒绝"
  徽标（配人员姓名字典 join，现有机制）。

### 4.7 通知与催办

- **发送时机扩展**：sendNodeArriveNotice 的 noticeType 加 `R`（结果通知——环节通过/否决时
  通知发起人与已审批人，复用 NotificationCenter 通道与模板字段）；
- **催办**：`POST /flow/manager/node/{nodeInstId}/urge`（或 taskManager 组件 optType）——对
  指定待办发 NotificationCenter 提醒（催办人与时间记操作日志）；频次由前端控制。

## 5. 关键决策点（已定，含论证）

### 5.1 判定放审批节点声明式规则，不进汇聚节点（核心架构决策）

**推演**（为什么纯"条数汇聚 + 外置判定"不够）：或签的收敛是"任一**同意**"，不是"任一
**提交**"——第 1 人拒绝后组仍未定（还有人可能同意），纯条数汇聚（1 条即就绪）会错误放行
到外置判定，而判定发现 agree=0 却"不能终结也不能回等"（汇聚已流转）。一票否决同理：第 2 人
拒绝时应立即收敛关闭第 3 人待办，若等条数汇聚（全提交）第 3 人仍会看到并办理待办。
**提前收敛的触发本身依赖结果**，所以触发必须在引擎流转层——问题只是放哪个节点。

**为什么放审批节点而非汇聚节点**：
- 汇聚的职责边界是"多入度到齐判定"，服务并行分支/多实例等一切汇流场景——给它加结果语义
  会让所有非审批汇聚的使用者承担理解成本，且判定参数与汇聚参数纠缠难配置；
- 审批节点（C + approve 规则）是业务声明的自然归属——"这个环节是会签、票决多少、拒绝怎么
  办"本来就是审批环节的属性（如同超时是它的属性 expireOpt）；**引擎按节点声明执行规则是
  既有模式**（超时五种动作），审批收敛规则是同一模式的新场景，不是架构分叉；
- 引擎复杂度增量为**一个提交后钩子**（聚合 tag → 判定 → 收敛/流转/重开），汇聚内核与普通
  节点路径零改动——复杂度封装在声明式规则边界内，不扩散。

**分工线**："引擎管触发、业务管走向"——声明式规则只封装最常见的收敛触发；复杂判定照旧外置
（宏的否决出口线或下游分支路由用 `_approveResult`/`_approvals` 表达式做任意自定义）。

### 5.2 审批配置用 optParam JSON 而不是加列

- C 节点 optParam 已是结构化 PageBinding JSON（表单增强成果），`PageBindingSupport` 解析/
  校验/透传基建现成——`approve` 键扩展边际成本接近零，加列则要动 DDL/PO/发布链；
- 概念统一：PageBinding 事实上是"C 节点的扩展配置 JSON"（页面绑定 + 审批规则），业务语义
  集中一处比散落多列好维护；
- 演进：varchar(2000) 容量充裕，规则复杂化（条件规则、多级参数）JSON 天然可扩展；
- D 节点 optParam 多用途（脚本/API 参数）按节点类型区分是既有现状，不受影响。

### 5.3 审批结果用 NODE_OPT_TAG 承载而不是加列

- tag/desc 已贯穿提交入口→DTO→PO→两处查询投影→过滤条件，加列则全链路要改；
- 非审批节点 tag 继续自由使用，语义读取只在审批收敛判定与审批查询——按上下文区分语义，
  零侵入；
- 若未来需要强约束（DB 枚举/索引统计），再升级专列（届时数据已在 tag 中可迁移）。

### 5.4 宏生成 G+C 组合（并行模式）而非单节点自展开

- 引擎节点职责不变：展开职责在 G 路由（多实例机制不动），收敛职责在 C 的声明式规则；
- 组合显式可见可调（高级用户可展开宏微调）；逐层模式（L）天然无需展开，单 C 节点成立，
  宏按模式生成最简结构。

### 5.5 与历史设想（ApproveFlowEngine）的关系

历史设想的"有序阶段+条件跳过+独立任务状态机"是另一套引擎（路线 B，已明确不采纳）；本方案
复用其业务规则资产（passRule、逐层顺序、拒绝策略、指派公式、意见结构）但落在通用引擎机制上
（背景文档 §6.2 定位不变：互不兼容的设想仅作参考素材）。逐层审批（4.4）即其"有序阶段"
思想的通用引擎化表达。

### 5.6 兼容性红线

- **汇聚节点（convergeType 及 resolveCollectReady）完全不动**；
- 非审批节点的 nodeOptTag 自由用法、多实例 U/D 型展开、flowDispatch 调度语义均不动；
- approve 键不存在的 C 节点行为与现状逐字节一致。

### 5.7 决策点（2026-08-27 评审已定 1-4；5 同日确认；6 同日调研取舍后定）

1. **拒绝策略默认值**：`approve.reject` 本就是节点配置项（四选一）；宏面板**必填强制显式
   选择**，引擎层非宏手写未填时缺省 `end`（最安全兜底）。
2. **approveFlow 独立组件**：**不做**（submitFlow + approvalResult 参数能力已完整；
   薄壳为纯语义糖，二期编排可读性有实际诉求再补，不影响本期契约）。
3. **催办频次**：**缺省不限次 + 业务可选配置**——审批节点 `approve` 键加可选
   `urge: {dailyLimit: N}`（JSON 键零 DDL），配了后端按日限次拒绝超限，未配由前端冷却
   控制；A5-2 端点实现。
4. **审批变量可见范围**：**按 token 分支隔离**（见 §4.3a）——`_approvals` 求值按当前
   上下文 token 过滤同组；`_approveResult`/`_approveOpinions` 写本组 token 层
   （`saveFlowNodeVariable` 已有 API），兄弟分支不可见；跨分支/汇合后用
   `_approveResult_<nodeCode>` 显式形式（全局层、按节点命名防并行互踩）。
5. **自由审批链（加签）的形态**（2026-08-27 提出，用户同日确认"这个新的场景就是加签"）：
   - **定为第 5 模式 `mode: "F"`**，与 L 逐层共享顺序重开内核（§4.4a）——是新模式
     （判定表新行、宏面板新枚举项）而非新机制（不加第二套重开实现）；与 L 的差异仅
     "下一人来源 = 提交参数 `nextApprover`"；
   - **`appendable`（逐层中临时插签组合）**：一期**不做**，列为可选扩展（复用同一重开
     代码、增量小，有真实业务诉求随 A3-4 顺带）；
   - **链长上限 `maxChainLength`**：缺省不限（风格同决策点 3），配置防护防误操作循环加签。
6. **场景全景取舍**（2026-08-27 网络调研 + 用户设计评审，详见 §5.8）：
   - **转办/转交**：归**流程管理**，taskManager 组件加 `transferTask` optType（底座
     `moveTask` 批量迁移已在，补"单任务 + 办理人自助 + 审计"），**不入本方案**；
   - **发起人撤回**：归**流程管理**，flowStatus 组件加 `withdrawFlow` optType（生命周期
     状态机已在；**必须联动关闭活动 NodeInstance/UserTask，仅改流程属性会悬挂待办**；
     一期取"终止重发"模式），**不入本方案**；
   - **审批人去重/同人自动通过**：**入本方案**——判定前置规则"同人自动沿用首次结果"
     （§4.3，A2-7），缺省生效零配置；
   - **减签**：**不做独立功能**——F 逐步加签一次一人无减签刚需（用户结论：加错由被加签人
     转办/拒绝兜底）；会签/逐层移除未处理待办 = flowStatus `updateNodeState` 关单条，
     引擎收敛判定按 tag 聚合天然兼容（被关闭实例置 F 无 tag 不参与判定，O 或签提前收敛
     的兄弟实例即同形态），零改动。

### 5.8 场景全景与本方案边界（2026-08-27 调研取舍）

对照钉钉/飞书等平台的标准审批能力与平台代码现状核实，全景与归属如下：

| 业界场景 | 平台现状（已核实） | 归属/结论 |
| --- | --- | --- |
| 会签/或签/票决 | 组合模拟（§3.1） | **本方案** S/O/W（A2/A3） |
| 逐层审批 | 分支+脚本模拟（§3.1） | **本方案** L（A3-4） |
| 加签（后加签链） | 无，配不出（§2 场景 C） | **本方案** F（A3-4，决策点 5） |
| 审批人去重/同人自动通过 | 无 | **本方案** §4.3 前置规则"同人自动沿用"（A2-7） |
| 加签（前/并）、减签 | **前加签已有**——flowDispatch `addPreNode`（插前置节点+原地等待，§4.4a 对比表）；并加签无 | 前加签**零新做**（已有组件，补 skill 完整性对账见 A6-6）；**减签不做**：逐步加签一次一人无减签刚需；多人加签=会签/逐层，其移除待办=`updateNodeState` 关单条（引擎判定天然兼容）；并加签待真实业务诉求（决策点 5 appendable 同款处理） |
| **超时自动通过/拒绝/转交** | **已有**——`expireOpt` 五动作 N 通知/O 不处理/X 挂起/E 终止流程/**C 强制完成**/A 调 API（`NodeInfo.java:229`）；超时自动转交=A+DDE 可组合 | 无需新做 |
| **委托/代理** | **已有**——`RoleRelegate`（grantor/grantee/时间窗/roleType/roleCode/应用范围），`FlowAssigneeResolverImpl` 指派解析时生效 | 无需新做；缺的是主动转办（下行） |
| **转办/转交** | **缺口**：`TaskManagerOperation` 已有 `moveTask`（fromUserCode/toUserCode+范围过滤）但是**管理员批量迁移**（离职交接），无"办理人自助单任务转办" | **流程管理组件增强**：taskManager 加 `transferTask` optType（单任务+办理人自助+desc 审计+重发通知），底座复用 moveTask，~0.5 人日，**不入本方案**（转办是通用流程操作，非审批节点专属） |
| **发起人撤回** | **缺口**：FlowStatusOperation 有 stop/suspend/activate/delete+updateNodeState（生命周期状态机在），但无撤回操作；FlowInstance 仅 N/C/F/P 四态无撤回态 | **流程管理组件增强**：flowStatus 加 `withdrawFlow` optType，**不入本方案**。两个实现要点（现状核实发现的坑）：①**不能只改流程属性**——必须联动关闭全部活动 NodeInstance/UserTask，否则"流程已撤回但待办悬挂"；②一期取**终止重发**模式（撤回=置 F 终态+原单据回草稿重新 createFlow），零新状态；"回到撤回时节点"回滚模式涉表单数据版本，二期再看。~1 人日 |
| 升级审批（escalation）/超时自动转交 | 部分（expireOpt A 调 API 可组合） | 不内置 |
| 审批人撤回已同意 | 无 | 不做：低频且回滚已流转下游语义复杂 |

**边界结论**：本方案只做**审批判定语义**（五模式 + 去重 + 结果变量 + 宏）；转办/撤回属
**流程管理组件层**（taskManager/flowStatus），与审批方案解耦、可并行实施、另立任务清单——
避免方案范围膨胀。

## 6. 实施计划

| 批次 | 内容 | DDL | 工作量 | 依赖 |
| --- | --- | --- | --- | --- |
| **A1 结果语义与提交入口** | SubmitOptOptions/submitFlow 加 approvalResult/approvalOpinion 参数位与校验映射；已办投影补 tag/desc；viewFlowNodes 审批徽标数据就绪 | 零 | ~1.5 人日 | 无（可先行） |
| **A2 审批节点声明式收敛** | PageBindingSupport 扩展 approve 键解析/校验；提交后收敛钩子（组聚合/判定 S/O/W/关闭兄弟/结论变量）；内置审批变量；同人自动沿用前置规则（§5.8 去重）；拒绝策略 end/toPrev | 零 | ~3.5 人日 | A1 |
| **A3 审批节点宏与逐层** | 编辑器"审批环节"宏（并行 G+C / 逐层·自由链单 C + 通过/否决双出口）；拒绝策略 route/toStart；串行型 L 逐层与 F 自由链（节点重开，下一人=approve.param 列表 / nextApprover 提交参数，§4.4/4.4a）；多实例 V 型执行语义补齐；人员公式函数 | 零 | ~3.5 人日 | A2 |
| **A4 审批动作语义化** | toStart（提交人可用驳回）封装；可选 approveFlow 薄壳组件（approve/reject/return 三动作，内部映射 submitOpt+策略） | 零 | ~1.5 人日 | A2/A3 |
| **A5 通知与催办** | noticeType=R 结果通知；urge 端点/组件动作 | 零 | ~1.5 人日 | A2 |
| **A6 locode-flow skill 同步（收尾）** | AI agent 配置知识同步：`locode-www/skills/locode-flow/` 的 references（approval-flow-patterns 等）、schema/校验规则/示例按 A1-A5 交付的新配置面（approve 键、五模式、宏展开产物、提交参数、内置变量）全量更新；A6-6 组件能力完整性对账（locode-api gateway-workflow 8 组件契约 × 后端 optType 全集，含已有 addPreNode/moveTask） | 零 | ~1.5 人日 | A3-A5 |

**执行序：A1 → A2 → A3 → A4/A5 → A6**（A1/A2 是语义核心，A3 是易用性主体，A4/A5 可并行，
A6 收尾对账）；每批独立提交、独立可回滚；全部零 DDL。

**skill 同步约定（A6 的实施方式）**：配置面变更批次（A3 宏面板、A5 前端）交付时**同批更新**
对应 reference（写完即改，不留到收尾欠账）；A6 做全量对账与校验脚本/示例更新——保证
AI agent（locode-flow skill 使用方）与人工配置者看到同一套配置契约，不出现"引擎已支持、
skill 还在教旧写法"的知识漂移。

### 6.1 分批代码修改清单（文件 · 目的 · 验证点）

> 路径前缀：`locode-platform-core/src/main/java/net/locode/platform/`（后端）、
> `locode-www/packages/`（前端）。"复用不改"= 只调用不动实现；所有新增行为都由
> `approve` 键的存在性触发，无该键时逐字节走原路径（§5.6 红线）。

#### A1 结果语义与提交入口

| # | 文件 / 位置 | 修改 | 目的 | 验证点 |
| --- | --- | --- | --- | --- |
| A1-1 | `workflow/dto/SubmitOptOptions.java` | 加 `approvalResult` / `approvalOpinion` / `nextApprover` 字段与 builder 方法 | 便捷参数位：入口写语义名，内部映射到既有 `nodeOptTag`(:35)/`nodeOptDesc`(:38)，零新链路；nextApprover 供 F 自由链加签（§4.4a，非 F 节点忽略） | 提交链单测：approvalResult=agree → NodeInstance.nodeOptTag=agree |
| A1-2 | `workflow/service/impl/FlowExecutionServiceImpl.java` 提交入口（`submitOpt` 组装 SubmitOptOptions 处） | approvalResult 非空时校验 ∈ {agree, agree2, reject}，非法值拒绝；合法值映射 nodeOptTag/nodeOptDesc | 枚举校验收口在入口一处（Inside 链路无感知）；保证 tag 字典可信，收敛判定/查询才敢按 tag 聚合 | 提交 approvalResult=xxx → 报参数错；=reject → tag=reject |
| A1-3 | `dde/engine/bizopt/workflow/SubmitFlowOperation.java:116-121` | callParams 加 `approvalResult`/`approvalOpinion`/`nextApprover` 参数位，透传进 SubmitOptOptions | DDE 编排（页面提交链）同享语义参数，不必直接拼 nodeOptTag | 编排测试：submitFlow 带 approvalResult 落到实例 tag |
| A1-4 | `workflow/dao/UserTaskListDao.java` `userCompleteTaskBaseSqlPart1/2`(:61-69) + 已办 DTO | SQL 投影补 `n.NODE_OPT_TAG/NODE_OPT_DESC`，DTO 补两字段 | "我同意过什么/我的意见"可查（§4.6） | 已办查询返回含 tag/desc |
| A1-5 | 前端 `schema/contracts/gateway/nodes/submit-flow.ts` + `fixtures/nodeCallParams/`（三源同步） | 契约加 approvalResult（枚举）/approvalOpinion（文本） | 前端配置面板出参数项；契约-后端-fixture 三源一致 | 契约测试（frontend 53 基准）全绿 |

#### A2 审批节点声明式收敛（语义核心）

| # | 文件 / 位置 | 修改 | 目的 | 验证点 |
| --- | --- | --- | --- | --- |
| A2-1 | `workflow/service/utils/PageBindingSupport.java` | 解析 `approve` 键为类型化规则对象（mode/param/reject），非法枚举报发布错误 | 配置承载零 DDL（§5.2）；发布期拦截坏配置，不留运行时炸弹 | PageBindingSupport 单测：合法/非法 approve 键 |
| A2-2 | **新建** `workflow/service/FlowApproveService.java` + `impl/FlowApproveServiceImpl.java` | 收敛判定与执行：按 flowInstId+nodeId 聚合同组 tag → 判定 S/O/W 规则（§4.3 表）→ 通过/否决/未定三分 | 判定逻辑独立成服务（可单测矩阵），不塞进执行主链 | 单测：收敛判定矩阵（S×中间同意/一票否决、O×首人拒未定、W×整数/比率/不可能达标、未定不流转） |
| A2-3 | `workflow/service/impl/FlowExecutionServiceImpl.java` `submitOptInside`(:288) 完成节点后、流转前 | 挂钩子：节点带 approve 规则时调 FlowApproveService；未定 → 本实例正常完成但**不触发流转**（组收敛一次性决定出口）；通过/否决 → 关闭兄弟（复用 `FlowExecutionService.closeNodeInstanceInside`:46 + `FlowInstance.findAllActiveSubNodeInstByToken`:449，**复用不改**）→ 写结论变量 → 出口走**条件选线**（复用 `FlowRoutingServiceImpl.selectTransitions`:95 的 VariableFormula 逐线求值 transCondition，通过线=`_approveResult=='agree'`/否决线=`else`，**零字面量特判**）→ 按策略流转/重开 | 唯一的引擎行为改动点：一个提交后钩子（§5.1）；组未收敛不流转是"主动收敛"核心；双出口=线上条件数据驱动（§4.3 出口选择机制） | H2 集成：3 人会签第 2 人 reject → 第 3 人待办立即消失（F 且无 tag）；1/3 同意 → 组未收敛无流转；组收敛后走命中条件的出口线；改写否决线条件为自定义表达式生效 |
| A2-4 | `workflow/service/utils/FlowVariableTranslate.java`（flowUser/flowUnit 同款注册位 :250-302）+ `FlowVariableServiceImpl.saveFlowNodeVariable`（**复用已有 API**） | 注册内置变量 `_approvals`（求值时按当前上下文 token 过滤同组）/`_approveResult`/`_approveOpinions`（收敛时写**本组 token 层**）+ 全局层 `_approveResult_<nodeCode>` 副本 | 结果一等化为流程变量且**按 token 分支隔离**（§4.3a/§5.7-4）——多并行审批组互不串扰 | 表达式测试：`_approveResult == 'agree'` 路由分流正确；`_approvals.agreeCount` 求值；**并行双审批组（A/B）各自 `_approvals` 只见本组**；汇合后 `_approveResult_<nodeCode>` 取到指定环节结果 |
| A2-5 | 拒绝策略 `end`/`toPrev`（A2 内先行） | end → 复用 expireEndFlow 路径置 F；toPrev → 复用 `FlowNodeDispatchServiceImpl.rollBackNode`:114 语义（**封装不改**） | 最常用两策略可用；route/toStart 留 A3/A4 | 集成：reject+end → 实例 F；reject+toPrev → 回上一环节 |
| A2-6 | `dde/engine/bizopt/workflow/ViewFlowOperation.java` + `FlowRuntimeQueryServiceImpl` nodeList 出参 | 节点记录补审批汇总（同组 agree x / total y / pending z，查询时聚合） | 审批进度展示与 DDE 消费（§4.6），无 DDL | viewFlow(nodeList) 出参含 approveSummary |
| A2-7 | `FlowApproveServiceImpl`（A2-2 服务内，判定前置检查） | **同人自动沿用**：判定/办理前查本流程已审集合（全轮次已提交 tag），当前办理人已审过 → 自动置 agree + desc="自动通过(去重)"（沿用首次结果，不产生新意见）；办理人==发起人 → 同样自动 agree（§4.3 前置规则，决策点 6） | 审批人去重缺省生效零配置（多层级/串行链同人重复、发起人自审高频）；运行时判定覆盖 L/F 动态链后续人员（含 F 加签已审人的防呆）并保留审计痕迹 | 单测：同人二次到达自动 agree 且 desc 标注；发起人=办理人自动过；首次 reject 后流程否决不受影响；`_approvals` 不新增重复条目 |

#### A3 审批环节宏与逐层（易用性主体，前端为主）

| # | 文件 / 位置 | 修改 | 目的 | 验证点 |
| --- | --- | --- | --- | --- |
| A3-1 | 前端 `editor-plugins/workflow/src/palette.ts` + 新建宏组件（approve-macro 面板） | "审批环节"宏：面板暴露审批人/审批方式（S/O/W+参数/L+列表变量/F+首审人）/拒绝策略/页面绑定；S/O/W 生成 G(U)+C(approve) 组合，L/F 生成单 C；出口生成通过/否决两条线并**自动填 transCondition**（`_approveResult == 'agree'` / `else`，见 §4.3 出口选择机制）；不生成 E 汇聚节点；高级折叠可展开底层节点 | §3.4 对比的"一张属性面板"——配置便捷性的交付物；线条件可读可改（不隐藏通用能力） | 插件测试：宏生成节点/边 JSON 快照（含双线条件）；面板双向绑定 |
| A3-2 | 前端 `editor-plugins/workflow/src/components/FlowPageBindingField.tsx`（或其旁新建 ApproveRuleField） | approve 键结构化编辑（模式枚举/票决参数/逐层变量名/自由链首审人/拒绝策略），与 viewPageId/params 同居 optParam JSON | 配置可视化与合法性约束（下拉代替手写 JSON）；序列化走既有 `flow-backend-format.ts` wrap/unwrap | 序列化往返测试：面板值 ↔ optParam JSON |
| A3-3 | `workflow/service/impl/FlowExecutionServiceImpl.java` `expandMultiInstanceRouter`(:663) | 补 V 型（按变量给人列表）执行语义（当前前端可配后端抛错）；L 型人员列表解析同机制 | 多实例能力补洞（§4.5）；逐层与并行共用人员列表通道 | 单测：V 型变量列表展开 N 实例 |
| A3-4 | `FlowApproveServiceImpl`（A2-2 服务内扩展 L/F 串行分支） | 串行重开内核（复用 `resetFlowToThisNode`:427 "复制旧实例+新建 NORMAL 实例"模式，token 递增记轮次，`cu_<nodeCode>` 记轮次人员；意见留各轮实例，`_approvals` 聚合全轮次）+ 下一人解析函数按模式取：L=approve.param 列表下一项（§4.4），F=提交参数 nextApprover（§4.4a，agree 带参重开/不带参收敛通过）；`maxChainLength` 可选防护 | 逐层与加签审批免脚本（§4.4/4.4a）——两模式共享同一内核，零第二套实现 | 集成：L 3 人两同一拒 → 前两轮意见保留、第 3 人无新待办；L 全员通过 → 通过出口；F A 同意+加签 B → B 出新待办；F B 同意不加签 → 通过出口；F 带 maxChainLength 超限报错 |
| A3-5 | `workflow/service/FlowAssigneeResolver.java` | 人员公式函数：`initiator.deptManager`、`preApprover.leader` 类表达式 | 审批人来源常用公式开箱即用（§4.5） | 表达式单测 + mock 组织结构解析 |
| A3-6 | 拒绝策略 `route`（否决出口线）/`toStart` | route → 流向宏否决线（出口分流在 A2-3 钩子已留位）；toStart → 见 A4-1 | 解除"垫 D 路由"；政企常见驳发起人 | 集成：reject+route → 否决线；reject+toStart → 回发起人 |

#### A4 审批动作语义化

| # | 文件 / 位置 | 修改 | 目的 | 验证点 |
| --- | --- | --- | --- | --- |
| A4-1 | `FlowNodeDispatchServiceImpl`（`resetFlowToThisNode`:427 语义封装）+ 提交入口 | toStart 封装为**提交人可用**动作（非管理员调度）：提交人点"驳回到发起人"重置到首节点 | 驳回从调度语义变办理语义（§4.5 策略表） | 权限测试：办理人可调、普通旁观者不可 |
| A4-2 | 可选：`dde/engine/bizopt/workflow/` 新建 `ApproveFlowOperation` 薄壳 | approve/reject/return 三动作内部映射 submitOpt+策略（决策点 2 若采纳） | 编排侧语义化入口（不采纳则跳过，submitFlow 参数已够） | 三源契约同步 + 组件测试 |

#### A5 通知与催办

| # | 文件 / 位置 | 修改 | 目的 | 验证点 |
| --- | --- | --- | --- | --- |
| A5-1 | `FlowExecutionServiceImpl.sendNodeArriveNotice`(:1026) 或收敛钩子处 | noticeType 加 `R`：环节通过/否决时通知发起人与已审批人（复用 NotificationCenter 通道与模板字段） | 结果闭环通知（§4.7） | 集成：收敛后 NotificationCenter 收到 R 通知 |
| A5-2 | `workflow/controller/FlowManagerController` + 对应 service（或 `TaskManagerOperation` 加 optType） | `POST /flow/manager/node/{nodeInstId}/urge` 催办端点：对指定待办发 NotificationCenter 提醒，记操作日志；频次=审批节点 `approve.urge.dailyLimit` 可选配置（配了按日限次拒绝超限，未配不限、前端冷却控制，§5.7-3） | 催办能力（§4.7） | 端点测试 + 前端调用接入；配 dailyLimit=2 时第 3 次催办当日被拒 |

#### A6 locode-flow skill 同步（AI agent 配置知识收尾）

> 落点：`locode-www/skills/locode-flow/`（AI agent 用工作流配置技能包）。实施方式见 §6
> skill 同步约定——配置面批次交付时同批更新对应 reference，本批做全量对账。

| # | 文件 / 位置 | 修改 | 目的 | 验证点 |
| --- | --- | --- | --- | --- |
| A6-1 | `skills/locode-flow/references/approval-flow-patterns.md` | 增补审批模式全量：approve 键（mode S/O/W/L/F + param/reject/urge/maxChainLength）、五模式判定语义、同人自动沿用缺省语义（§4.3 前置规则）、提交参数 approvalResult/approvalOpinion/nextApprover、内置变量 `_approvals`/`_approveResult(_<nodeCode>)`/`_approveOpinions`、宏展开产物与手搭等价组合（G+C/单 C+双 transCondition 线） | AI agent 生成审批流时用新契约，不再只会旧式"简单一跳 C 节点"写法（现状该文档只覆盖旧模式） | 人工评审：新配置面全覆盖、与 §4/§5 术语一致 |
| A6-2 | `skills/locode-flow/references/flow-document-schema.md` + `references/workflow-nodes/base.md` | C 节点 optParam 补 `approve` 键结构（JSON Schema 片段/字段表）；流转线补 transCondition 双出口写法 | schema 层 AI 可校验自查 | 用 skill 的 validate 流程跑一个审批流 demo 通过 |
| A6-3 | `skills/locode-flow/references/checklist.md` + `references/validation-rules.md` + `scripts/validate-flow-json.mjs` | 校验规则补：approve.mode 枚举合法性、F/L 节点出口双线条件、S/O/W 需 G 包裹等结构性检查 | 生成期拦截坏配置（与后端发布校验同规则） | 脚本对正反例 JSON 判定正确 |
| A6-4 | `skills/locode-flow/references/examples/approval-flow.flow.json` | 示例更新为带 approve 的现代形态（会签+逐层+自由链至少各一环） | AI 模仿学习的样板与 §3.4 目标形态一致 | 示例过 validate-flow-json.mjs |
| A6-5 | `skills/locode-flow/SKILL.md` | 指引补一句：审批环节配置优先读 approval-flow-patterns（approve 键优先于旧式手搭） | 把 AI 引到新配置路径，旧写法仅作对照保留 | — |
| A6-6 | `locode-www/skills/locode-api/references/nodes/gateway-workflow/*.md`（8 组件契约文档）+ 后端 `dde/engine/bizopt/workflow/*Operation.java` | **组件能力完整性对账**：逐组件核对后端 optType 全集（各 Operation 的 case 分支：taskManager=moveTask+委派 8 操作、flowDispatch=rollback/reclaim/reset/addPreNode、flowStatus=stop/suspend/activate/delete+suspendNode/activateNode/updateNodeState、submitFlow/viewFlow/createFlow/flowRuntime/flowScript 等）与 skill 契约文档的差异，补缺失能力描述与参数表（已知风险：文档存在≠optType 写全，如 addPreNode/moveTask 有载而未对账过全集） | AI agent 编排 DDE 流程操作时能力视图完整（漏写=AI 不知道引擎已支持，如 addPreNode 前加签）；用户 2026-08-27 要求 | 产出对账表（组件 × optType × skill 覆盖）无缺漏；缺失项补齐后文档与代码 case 分支一一对应 |

**前端契约同步总则**（改后端接口须同步前端）：凡后端新增参数/出参（A1-3/A1-5/A2-6/A3-1/A3-2/A5-2），
`schema/contracts`（nodes/*.ts + fixtures）与插件面板同批改，不留两源不一致。

**skill 同步总则**（新增配置面须同步 AI 技能包）：凡产生新配置面（节点/宏/属性键/提交参数/
内置变量）的批次（A3/A5），交付时同批更新 A6-1/A6-2 对应 reference；A6 收尾全量对账——
防止"引擎已支持、skill 还在教旧写法"的知识漂移（§6 skill 同步约定）。**存量能力同样对账**
（A6-6）：DDE workflow 组件的 optType 全集与 locode-api 契约文档逐一核对补全——漏写即
"引擎已支持、AI 不知道"（如 addPreNode 前加签）。

## 7. 测试计划

| 层次 | 重点用例 |
| --- | --- |
| 单元 | 收敛判定矩阵（S×中间同意/一票否决、O×首人拒未定/首人同即过、W×整数/比率/不可能达标、L×中间同意重开/拒绝/末人通过、F×agree+nextApprover 重开/agree 无参终止/reject 整链否决/maxChainLength 超限）；同人自动沿用（同人二次到达自动 agree/发起人=办理人/首次 reject 已否决不冲突/`_approvals` 无重复条目）；`_approvals` 聚合正确性（含 L/F 全轮次）；approvalResult 枚举校验；未定时不流转 |
| 集成（H2） | 3 人会签全过 / 第 2 人 reject 立即否决（第 3 人待办消失）/ 或签第 1 人拒第 2 人过 / 票决 2/3 / 逐层 3 人两同一拒 / 逐层全员通过 / 自由链 A 加签 B、B 不再加签 → 通过（两轮意见都在 `_approvals`）/ 自由链 A 加签 B、B reject → 整链否决 / 拒绝策略四策 / 结论变量下游路由 / 已办查询含结果 |
| 编辑器 | 审批宏生成组合正确性（并行两节点+双出口 / 逐层·自由链单节点）；属性面板双向绑定；办理页双按钮模板；F 节点办理页"同意并转审"第三按钮（选人 → nextApprover） |
| 契约 | submitFlow（及可选 approveFlow）参数 approvalResult/approvalOpinion/nextApprover 三处契约源同步；locode-flow skill 文档与引擎行为一致（A6 对账） |
