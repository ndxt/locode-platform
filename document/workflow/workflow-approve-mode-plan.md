# 工作流引擎审批场景易用性专项方案（审批模式封装）

> 编写日期：2026-08-21。针对 `workflow-engine-overview.md` §5.4 复评第 2 项——审批场景
> 易用性（会签/或签/票决靠组合模拟，政企审批主场景体验差，产品价值最大项）。
> 路线 A：通用引擎上叠审批模式（不建第二套引擎）。基于全量代码调研（关键结论附证据），
> **待确认后分阶段实施**。

---

## 1. 背景与目标

**问题**：引擎定位通用流，审批原语（会签/或签/票决/驳回/催办）无内建支持。当前"3 人会签、
一票否决"需要 **6 类节点手工组合**（G 实例路由 + C 业务节点 + E 汇聚 + D 分支路由或脚本）、
审批结果靠自由字符串约定、驳回只有管理员调度语义——政企审批主场景配置复杂、语义缺失、查询不出。

**目标**：
1. 普通开发者（甚至业务人员）在编辑器上**一个动作**配出会签/或签/票决审批环节；
2. 审批结果与意见**结构化**（谁/何时/同意或拒绝/意见），可查询、可统计、可展示；
3. 一票否决/一票通过**主动收敛**（其余待办自动取消，不是被动等超时）；
4. 驳回与拒绝有**策略语义**（驳回到发起人/上一环节，拒绝默认终止或走拒绝线）；
5. **不破坏通用性**——审批模式是通用机制（多实例+汇聚）之上的语义封装与易用层，非审批引擎分支。

---

## 2. 现状调研结论

### 2.1 现有编排方式（"3 人会签、一票否决"的搭建步骤）

| 步骤 | 配置 | 痛点 |
| --- | --- | --- |
| 1 | 准备审批人：模块变量 / 运行时 createFlow 传 `nodeOptUsers` / 机构或权限表达式 | 无"发起人选人"通道；多实例 V 型（按变量）前端可配后端抛错（`multi_inst_not_support`） |
| 2 | G 实例路由节点（multiInstType=U）展开 3 份、每份锁 1 人 | 需理解多实例路由概念 |
| 3 | C 业务节点 ×3（每实例一份），出口**只允许一条流转线** | "同意走 A 线拒绝走 B 线"不可做（`selectOptNodeTransition` 多出口抛 `note_trans_conflict`），必须垫 D 分支路由 |
| 4 | 提交时把"同意/意见"放 nodeOptTag/nodeOptDesc（自约定字符串）或 variables | 无枚举校验；意见分散在 runToken 变量，无聚合查询 |
| 5 | E 汇聚节点（convergeType=A 等 3 人全提交） | **判定只数完成不看结果**——一票否决无法表达，只能靠后接 D 路由查变量或脚本 `closeAllOtherNodes`（关闭后状态 F 与同意完成 C 不可区分） |
| 6 | 驳回另配管理员调度入口 | rollBackNode 仅回上一节点且是调度语义，非办理人"驳回"按钮 |

### 2.2 关键缺口（四类）

| 类别 | 缺口 |
| --- | --- |
| 配置易用性 | 无审批节点快捷配置（前端零预设）；C 节点单出口限制逼出"垫 D 路由"模式；审批人选人通道弱 |
| 语义完整性 | 无审批结果枚举（tag 是自由字符串）；汇聚 R/L/V 全是"完成数规则"非"同意数规则"；E 型 convergeType 是死配置；一票否决后兄弟节点以 F 关闭与同意不可区分；无意见一等概念；无后置加签 |
| 运行时行为 | rollBackNode 仅回上一节点（管理员调度）；拒绝即终止需手工搭；通知仅"节点到达"一种时机；催办完全缺失（只有系统超时预警） |
| 查询展示 | 已办列表不含 nodeOptTag/nodeOptDesc（"我同意过什么"查不出）；无按节点聚合的意见视图；无审批进度（已审 2/3） |

### 2.3 可复用地基（8 项，均已验证）

1. **多实例展开内核**：`expandMultiInstanceRouter` U 型已实现按人展开+每实例锁人+`cu_` 变量（FlowExecutionServiceImpl.java:663-745）
2. **汇聚主动收敛骨架**：`expandCollectRouter` 的"就绪判定 + findAllActiveSubNodeInstByToken + 强制关闭兄弟"（:583-616）——一票否决收敛只需把 `resolveCollectReady`（:623-656）的计数维度从完成数扩为结果计数，**改动集中在一个方法**
3. **结果承载位已贯穿**：NODE_OPT_TAG/NODE_OPT_DESC 贯穿 REST body→SubmitOptOptions→NodeInstance→viewFlowNodes/QUERY_NODE_INSTANCE 投影，且 nodeOptTag 已可作查询过滤——**语义化可零 DDL 起步**
4. **人员解析体系**：lockOptUser/nodeOptUsers/权限表达式/办件角色多层解析 + L/P/C/F 内置变量（FlowAssigneeResolverImpl.java:92-184）
5. **提交链路完备**：递归内核、并发防护（updateNodeInstWithStateCheck）、correlationId 贯穿、操作日志均已闭环（可靠性专项成果）——approve/reject 封装只需入口层参数映射
6. **调度与超时底座**：flowDispatch（rollback/reset/addPreNode）+ 超时五种动作，可作驳回/超时配套封装素材
7. **前端办理页脚手架已含审批表单雏形**：FlowPageBindingField 生成的"审批意见 + 同意/不同意"表单与提交动作链（FlowPageBindingField.tsx:400-478）——缺的只是 result→submitFlow 参数的映射
8. **NotificationCenter 通道**：noticeType/noticeUserExp/noticeMessage 三字段已接节点到达通知——结果通知/催办复用同一通道扩时机

---

## 3. 总体设计：零 DDL 的三层封装

> **关键洞察**：`convergeType` 是 varchar(1)（现有 A/R/L/V/E，O/W 空闲）、审批结果可承载在
> NODE_OPT_TAG（枚举约定）——**整个专项可以零 DDL 完成**。审批模式 = 通用机制之上的
> 「语义层（结果与判定）+ 易用层（编辑器宏与组件）」，引擎模型（节点/流转/令牌）不变。

### 3.1 第一层：审批结果语义（数据契约）

**结果枚举**（写入 NODE_OPT_TAG，提交入口校验）：

| 值 | 含义 | 说明 |
| --- | --- | --- |
| `agree` | 同意 | 正常完成（nodeState=C + tag=agree） |
| `agree2` | 有条件同意 | 可选扩展（驳回修改后复审类场景） |
| `reject` | 拒绝 | 触发否决收敛（见 3.2） |
| （空/其他） | 非审批提交 | 普通业务节点不受影响——**只有审批模式汇聚节点读取 tag 语义** |

- **意见**：NODE_OPT_DESC 承载意见文本（复用现有贯穿链，零新字段）。
- **便捷参数**：`SubmitOptOptions` / submitFlow DDE 组件加 `approvalResult`（agree/reject）与
  `approvalOpinion`（文本）两个参数位——入口映射为 `nodeOptTag=approvalResult、nodeOptDesc=
  approvalOpinion`（在 submitOpt 入口做，Inside 链路无感知）；`approvalResult` 非法值校验拒绝。
- **非侵入原则**：非审批场景的 nodeOptTag 用法完全不受影响（自由标签继续可用）；语义读取只发生在
  审批模式汇聚判定（3.2）与审批查询（3.4）。

### 3.2 第二层：汇聚结果感知（判定与主动收敛）

**convergeType 新增两值**（varchar(1) 零 DDL）：

| 值 | 模式 | 就绪判定（resolveCollectReady 扩展） | 未就绪时的否决判定 |
| --- | --- | --- | --- |
| `O`（或签） | 任一同意即过 | 同意数 ≥ 1 | 全部实例都已提交且同意数 = 0 → 否决 |
| `W`（票决） | 同意数达标即过 | 同意数 ≥ convergeParam（整数）或比率（0-1 小数，同 V 型参数风格） | 剩余未提交数 + 已同意数 < 参数 → 否决（数学上不可能达标） |

**现有值的增强**（结果感知，向后兼容）：
- `A`（会签/全签）：全提交且**无 reject** 才通过；**任一 reject → 立即否决收敛**（一票否决）。
- `R`/`L`/`V`：保持"完成数"语义不变（非审批场景兼容）；审批场景用 W 替代。
- `E`（死配置）：标记废弃（前端下拉移除），或保留给外部判断扩展。

**否决收敛动作**（复用 expandCollectRouter 骨架）：
1. 关闭同父令牌全部未提交实例（`closeNodeInstanceInside`，置 F——在 §3.4 查询层用 tag 区分
   "未审被收敛"与"同意"，nodeState=F + 自身无 tag = 被收敛）；
2. 按审批节点的**拒绝策略**流转（§3.3）。

**判定时机**：现有触发式（每次分支提交到汇聚即判定）不变，零新增调度。

### 3.3 第三层：审批节点宏与策略（易用层）

**编辑器"审批环节"宏**（workflow 插件）：
- 画布新增"审批"节点类型（前端展示为一组）：一键生成 **G(多实例U) + C(业务节点) + E(汇聚O/W/A)**
  三节点组合，宏属性面板只暴露业务语义字段——审批人（人员选择器/表达式/发起人自选）、审批方式
  （会签/或签/票决+参数）、拒绝策略、页面绑定（复用 Phase 1/2 的 PageBinding）；高级折叠区仍可
  展开调整底层三节点（不隐藏通用能力）。
- C 节点配置面板：提交动作预设"同意/拒绝"双按钮动作链模板（复用办理页脚手架的表单雏形，
  result→approvalResult 映射补齐）。

**拒绝策略**（rejectPolicy，审批宏属性，存 E 节点 optParam 的 PageBinding 同款 JSON 或
汇聚节点复用 convergeParam 邻位字段——实施时定，倾向 E 节点 optParam JSON 中加 `reject` 键）：

| 策略 | 行为 |
| --- | --- |
| `end`（默认） | 否决后流程直接置 F 终止（复用 expireEndFlow 路径） |
| `toStart` | 驳回到发起人：重置到首节点（复用 resetFlowToThisNode 语义封装为提交人可用动作） |
| `toPrev` | 驳回到上一审批环节（复用 rollBackNode 语义） |
| `route` | 走自定义拒绝流转线（编辑器上审批组可画第二条出口线，汇聚否决时走该线——解除"垫 D 路由"模式） |

**审批人指定增强**：
- 多实例 V 型（按变量给人列表）**补齐执行语义**（当前前端可配后端抛错）：展开时从流程变量/参数
  读人员数组——"发起人自选审批人"（createFlow variables 带 approverList）零新通道即可用；
- 人员选择公式函数：人员解析器加 `initiator.deptManager`（发起人部门主管）、`preApprover.leader`
  类公式（历史设想 ApproveFlowEngine 的 6 种指派规则中最常用的两种），在
  FlowAssigneeResolver 的表达式层扩展。

### 3.4 查询与展示

- **已办投影补字段**：userCompleteTask SQL 与 UserTask DTO 补 NODE_OPT_TAG/NODE_OPT_DESC
  （"我同意过什么/我的审批意见"可查）；
- **审批进度**：按 flowInstId+nodeCode 聚合 NodeInstance 的 tag 计数（已同意 x/应审 y/未审 z）——
  viewFlow nodeList 出参补一组审批汇总（无 DDL，查询时聚合）；
- **意见列表**：viewFlowNodes 已输出 tag/desc/last_updator，前端按 tag 枚举渲染"同意/拒绝"徽标
  （配人员姓名字典 join，现有机制）。

### 3.5 通知与催办

- **发送时机扩展**：sendNodeArriveNotice 的 noticeType 加 `R`（结果通知——汇聚通过/否决时通知
  发起人与已审批人，复用 NotificationCenter 通道与模板字段）；
- **催办**：`POST /flow/manager/node/{nodeInstId}/urge`（或 taskManager 组件 optType）——对指定
  待办发 NotificationCenter 提醒（记录催办人与时间到操作日志）；频次由前端控制（后端不限次）。

---

## 4. 分阶段实施

| 批次 | 内容 | DDL | 工作量 | 依赖 |
| --- | --- | --- | --- | --- |
| **A1 结果语义与提交入口** | SubmitOptOptions/submitFlow 加 approvalResult/approvalOpinion 参数位与校验映射；已办投影补 tag/desc；viewFlowNodes 审批徽标数据就绪 | 零 | ~1.5 人日 | 无（可先行） |
| **A2 汇聚结果感知** | convergeType 加 O/W；resolveCollectReady 结果计数扩展（A 型否决、O/W 就绪与不可能达标判定）；否决主动收敛（复用关闭兄弟骨架）+ 拒绝策略 end/toPrev | 零 | ~2.5 人日 | A1（结果枚举） |
| **A3 审批节点宏** | 编辑器"审批环节"宏（G+C+E 组合模板+语义属性面板）；拒绝策略 route（第二条出口线）；多实例 V 型执行语义补齐；人员公式函数（deptManager/leader） | 零 | ~3 人日 | A2 |
| **A4 驳回策略完善** | toStart（提交人可用驳回）封装；submitFlow/新组件 approveFlow（approve/reject/return 三动作语义化入口，内部映射 submitOpt+策略） | 零 | ~2 人日 | A2/A3 |
| **A5 通知与催办** | noticeType=R 结果通知；urge 端点/组件动作 | 零 | ~1.5 人日 | A2 |

**建议执行序：A1 → A2 → A3 → A4/A5**（A1/A2 是语义核心，A3 是易用性主体，A4/A5 可并行）。

## 5. 关键设计决策说明

### 5.1 为什么用 NODE_OPT_TAG 承载结果而不是加列

- tag/desc 已贯穿 提交入口→DTO→PO→两处查询投影→过滤条件，加列则全链路要改；
- 非审批节点 tag 继续自由使用，语义读取只在审批汇聚判定与审批查询——**按上下文区分语义，零侵入**；
- 若未来需要强约束（DB 枚举/索引统计），再升级为专列（届时数据已在 tag 中可迁移）——方案保留此演进路径。

### 5.2 为什么保持 G+C+E 三节点组合（编辑器宏）而不是内嵌复合审批节点

- 引擎节点模型（单职责：展开/办理/汇聚）不变，通用性零损伤；
- 组合显式可见可调（高级用户可展开宏微调多实例/汇聚参数）——符合"审批模式=通用机制的封装"定位；
- 内嵌复合节点需改 submitToNextOptNode 展开模型与令牌结构，风险与收益不匹配。

### 5.3 与历史设想（ApproveFlowEngine）的关系

历史设想的"有序阶段+条件跳过+独立任务状态机"是**另一套引擎**（路线 B，已明确不采纳）；本方案
复用其**业务规则资产**（会签/或签/票决 passRule、拒绝策略、指派公式、意见结构）但落在通用引擎
机制上（§6.2 定位声明不变：互不兼容的设想仅作参考素材）。

### 5.4 兼容性红线

- convergeType 现有 A/R/L/V 值语义不变（A 增强为"无 reject 才过"——严格化，存量无 tag 数据的
  审批组合原本就不区分结果，行为等价；如需完全保守可加开关，**建议直接增强**并在发布说明明示）；
- 非审批节点的 nodeOptTag 自由用法、汇聚 R/L/V 完成数语义、flowDispatch 调度语义均不动。

## 6. 测试计划

| 层次 | 重点用例 |
| --- | --- |
| 单元 | resolveCollectReady 结果计数矩阵（A×reject/O/W×参数×不可能达标）；approvalResult 枚举校验；否决收敛关闭兄弟 |
| 集成（H2） | 3 人会签全 agree 通过 / 第 2 人 reject 立即否决（其余 F+无 tag）/ 或签第 1 人过（其余收敛）/ 票决 2/3 / 拒绝策略 end/toPrev/toStart/route / 已办查询含结果 |
| 编辑器 | 审批宏生成组合正确性；属性面板双向绑定；办理页双按钮模板 |
| 契约 | submitFlow/approveFlow 组件参数（approvalResult/approvalOpinion）三处契约源同步 |

## 7. 待确认决策点

1. **convergeType A 型增强**（无 reject 才过）：直接严格化（推荐，存量无结果数据行为等价）还是加开关保守过渡？
2. **拒绝策略默认值**：`end`（推荐，最安全）还是 `toStart`（政企常见"驳回发起人"）？
3. **approveFlow 独立组件 vs submitFlow 加参数**：推荐 **submitFlow 加参数为主**（少一个组件），approveFlow 作为 A4 的语义化薄壳可选——是否需要？
4. **多实例 V 型补齐**：读变量给人列表的变量名约定（`approver_<nodeCode>`？还是统一 `approverList` 按节点映射）？
5. **催办频次**：后端不限次（推荐，前端控制）还是加每日限次？
