# 审批模式方案交叉检查报告

> 检查日期：2026-08-28；检查对象：`workflow-approve-mode-plan.md` 方案本身 + A1-A6 六批次
> 及白盒修复共 7 个提交（`90f842830` ~ `5adfa0cf5`，已提交未推送）。
> 方法：方案全文研读、7 个提交逐文件 diff、核心链路源码走读（提交钩子/判定/聚合/选线/
> 重开/变量/通知催办/宏/校验脚本）、缺陷临时复现测试（验证后即删）、测试复跑。

## 1. 总体结论

- **方案质量**：架构决策（C 节点声明式规则 + 出口条件选线 + token 隔离 + 零 DDL）成立且
  论证充分，决策点与边界（转办/撤回归流程管理）清晰，实施清单到文件级，属于可执行方案。
- **实施到位度**：§6.1 的 20 项全部落地，2 处等价偏差已在文档声明；复跑测试
  core 72/72、审批集成 22/22、workflow 插件 86/86 全绿（schema 3417 未复跑，沿用提交记录）。
- **但存在 3 个高危缺陷**（B1/B2/B3，均已复现或源码确证）：减签/回退后并行组**永久卡死**、
  串行链回退后**跳层直接通过**、并行组并发提交可**覆盖已落库审批**。方案自身对这些交互
  场景给出了"零改动天然兼容"的错误预期，属于方案盲区 + 实现缺陷的复合问题。
- 另有中低危缺陷 7 项（B4-B10）与方案增强建议 6 项（E1-E6）。整改方案见 §5。

## 2. 方案完备性分析

### 2.1 方案的优点（确认成立）

- 判定放 C 节点声明式规则（§5.1）与 expireOpt 同构，汇聚内核零改动——推演正确；
- 双出口 = transCondition 条件选线零特判（§4.3），高级用户可改写条件，通用性红线（§5.6）清晰；
- L/F 共享串行重开内核、F 与已有 addPreNode 前加签的对比（§4.4a）定位准确；
- 边界取舍（§5.8）有代码现状核实支撑，避免了范围膨胀。

### 2.2 方案遗漏 / 可补充点（E 系列建议）

| # | 建议 | 说明 |
| --- | --- | --- |
| E1 | **去重应可关闭**：`approve.dedup: false`（缺省 true） | 同人自动沿用缺省生效合理，但"同人在不同环节必须真实复审"（经办/复核同人不同责）是政企真实场景，目前无逃生门 |
| E2 | **拒绝必填意见**：`approve.opinionRequired` | 政企审批"驳回必须写明理由"是高频合规要求；现仅前端软约束 |
| E3 | **补一节 expireOpt × 审批组的交互语义** | 审批节点配超时动作（尤其 C 强制完成）时，强制完成的实例无 tag，进入判定后口径未定义（与 B5 同源）；方案只字未提 |
| E4 | **补一节并发提交语义** | 两人同组同时提交（一同一拒）的判定口径（拒绝优先？先到先得？）方案未定义，实现存在真实竞态（B3），设计应先定口径再改代码 |
| E5 | **审批节点 nodeCode 必填入发布校验** | `_approveResult_<nodeCode>` 依赖 nodeCode 非空（`saveApproveConclusions` 对空 nodeCode 跳过全局副本），跨环节消费会无声缺失 |
| E6 | **§3.4 文档残留"票决填 2 或 2/3"** | 与已定稿的十进制口径（整数或 0-1 比率）矛盾，删掉"2/3"写法 |

## 3. 实施到位情况核对（A1-A6）

逐项核对 §6.1 清单，结论：**20 项全部真实落地**，关键落点均已源码核实：

- A1：`SubmitOptOptions` 三参数位 + 入口枚举校验收口（`applyApprovalParams`）、DDE
  `SubmitFlowOperation` 透传、已办投影补 tag/desc、契约三源同步——到位；
- A2：`PageBindingSupport.parseApproveRule/validateApproveFormat`、发布校验接线
  （`FlowDefineImpl:176`）、`FlowApproveServiceImpl` 判定矩阵、提交后钩子
  （`submitOptInside:451`）、`_approvals` 求值与 `_approveResult_<nodeCode>` 全局副本、
  同人自动沿用（M2 修正后只认同意类历史）、approveSummary 查询聚合——到位；
- A3：宏（G+C / 单 C + 出线条件预填）、ApproveRuleField、M4 切模式联动 G 增删、
  V 型展开、L/F 串行重开、人员公式——到位；
- A4：`rejectAction=toStart` 办理人显式驳回 + 权限测试——到位（决策点 2 approveFlow 不做，符合）；
- A5：noticeType=R 收敛通知 + urge 端点（日限次 SQL 下推、与超时预警同表同概念）——到位；
- A6：skill references/校验脚本/示例同步——**基本到位，1 份文档漏改（B6）**。

**测试复跑**（本机）：core `FlowApproveServiceImplTest + PageBindingSupportApproveTest +
FlowExecutionServiceImplTest` 72/72；locode-background-apis 审批集成 4 类 22/22；
workflow 插件 86/86；validate-flow-json.mjs 对 examples 目录通过。

## 4. 缺陷清单（按严重级）

### 高危

**B1 减签/回退产生的 F 态实例被计入 pending → S/O/W 收敛永久卡死**
`ApproveSupport.summarize()` 把"非 C 态"一律计 pending，含 F（强制关闭）与 B（回退）态。
而方案 §5.7-6 明确声称"减签……被关闭实例置 F 无 tag 不参与判定，零改动"——**与实现矛盾**。
已用临时单测复现：S 会签 3 人减签 1 人、其余 2 人全同意 → 判定 PENDING（应 PASS），环节
死锁只能管理员干预；O 或签减签后其余全拒 → PENDING（应 REJECT）。同理，toPrev/toStart
回退后 G 重新展开（token 从 1 重新编号）时旧 F 实例同 nodeId 同组令牌仍在组内，同样卡死。
波及 W 模式的"不可能达标"否决判定（pending 虚高，否决延迟到永远）。

**B2 L/F 串行链回退后跳层直接通过（绕过全部后续审批人）**
`resolveNextApprover` 的轮次指针 = `collectGroup().size()`（含历史轮次已完成实例）。
上游 toPrev/toStart 回退后再次到达 L 节点时，旧轮次 C 态实例仍在组内，新一轮第 1 人
同意后 rounds 被旧实例抬高 → 列表越界 → 返回 null → `judgeSerialApprove` 判 **PASS**，
整条链剩余人员被跳过直接通过。已复现：列表 [u1,u2,u3]、旧 3 轮已审、回退后新首实例
u1 同意 → next=null、verdict=PASS（应重开给 u2）。这是审批语义级事故（该审的人没审就过了）。

**B3 并行组并发提交竞态：兄弟关闭走无条件 update，可覆盖已落库的审批**
`submitOpt` 无流程级锁，判定基于请求进入时加载的内存快照；`applyApproveConvergence`
持久化本实例用状态条件更新（安全），但 `closeGroupSiblings → closeNodeInstanceInside`
对非 W 态实例用**无条件** `updateObject`。场景：S 组 u1 同意与 u2 拒绝并发——u2 按旧
快照判 REJECT，关兄弟时把 u1 已落库的 C 态实例覆盖为 F：u1 接口已返回成功，但其"同意"
从 `_approvals`/审计/结论聚合中消失；O 模式存在反向窗口（陈旧快照的 PASS 盖过已落库
reject，结论变量写错）。可靠性专项对 W 态/流程终结已做条件收口（R-B），审批关兄弟是
新增主路径但未享同等防护。

### 中危

**B4 同人自动沿用的"已审集合"会被非审批节点的自由 tag 污染**
`applyAutoApprove` 扫描流程内**全部** C 态实例的 tag（只要 `isAgreeTag`）。§4.2 声明
非审批节点 tag 自由用法不变——业务节点若恰好写 "agree"，该用户到达后续任何审批节点
都会被误判"已审过"自动通过，且 desc 标注"自动通过(去重)"留假审计。已审集合应限定
"带 approve 规则的节点实例"。

**B5 审批节点空 tag 提交（老页面/DDE 直调不带 approvalResult）语义未定义且自相矛盾**
C 态无 tag 实例：S 判定里既非同意也非 pending → 全组提交即 PASS（空白票=同意票）；
W 判定里等效弃权。两种模式口径互斥且方案/skill 均未写明。expireOpt 超时强制完成
（E3）落入同一盲区。建议审批节点提交入口强制 `approvalResult` 必填（宏生成页面天然
满足），或显式定义"空 tag = 弃权"并计入 `_approvals.abstainCount`。

### 低危

- **B6** skill `approval-flow-patterns.md` 的变量表与"Token isolation"段仍写 M1 修复前
  旧口径（`_approveResult` 落组令牌层），与实现"裸名一律不落库（仅出口线即时求值）"矛盾——
  AI agent 会学到在下游分支路由用裸名 `_approveResult`，运行时取不到值。正是方案
  skill 同步约定要防的知识漂移，修复提交改了该文件但漏了这两处。
- **B7** `validate-flow-json.mjs` 只接受目录入参，传单个 .flow.json 文件 ENOTDIR
  崩溃（A6-3 的自然用法是校验单文件）。
- **B8** 方案 §3.4"票决（填 2 或 2/3）"与十进制口径矛盾（同 E6，文档残留）。
- **B9** F 模式办理页"同意并转审"第三按钮（选人 → nextApprover）未落地：后端参数/
  DDE/schema 契约齐备，编辑器侧零痕迹（§4.5 与 §7 测试计划均列了该项）。F 链目前
  只能靠自定义页面调 submitFlow 传 nextApprover，宏的开箱体验不完整。
- **B10** `_approveResult_<nodeCode>` 在 nodeCode 为空时静默不写，发布校验未强制
  审批节点必填 nodeCode（同 E5）。

## 5. 整改方案（按优先级，估计工作量）

| # | 对应 | 整改内容 | 验证 | 工作量 |
| --- | --- | --- | --- | --- |
| R1 | B1 | `summarize` 的 pending 只计活跃态（N/W/T/S/P，即 `checkIsNotCompleted`）；F/B 态另计 `canceledCount` 供 `_approvals`/approveSummary 展示；判定、内置变量、查询汇总三处口径统一 | 集成：减签后 S 收敛 / O 否决 / 回退重展开后正常收敛 | ~0.5 人日 |
| R2 | B2 | L/F 轮次指针改用**当前实例令牌序号**（baseToken 后数字段，首轮无序号=1）替代组大小；reopen 的 nextRound 同步改"当前轮次+1"（天然单调且不受历史实例影响）；`_approvals` 聚合保留全轮次展示 | 集成：toPrev 回退后重走 L 全链不跳层；F 同理 | ~0.5 人日 |
| R3 | B3 | ① `closeGroupSiblings` 改条件关闭（`closeNodeInstIfStateIn` 活跃态集合，复用 R-B 模式）；② 本实例持久化后、判定前按 DB 最新组态重判（或判定用 DB 查询而非内存快照）；③ 方案补 E4 并发口径（建议"拒绝优先"，与 S 语义一致） | 并发集成测试：两线程同组一同一拒，断言无 C→F 覆盖、结论与口径一致 | ~1 人日 |
| R4 | B4 | `applyAutoApprove` 已审集合限定为带 approve 规则的节点（按 nodeId 取 NodeInfo optParam 判定，可加实例级缓存）；顺带落地 E1 `approve.dedup` 开关 | 单测：非审批节点写 "agree" tag 不触发自动通过 | ~0.5 人日 |
| R5 | B5/E2/E3 | 审批节点提交入口校验 approvalResult 必填（可配 `approve.allowBlankSubmit` 逃生）；补 reject 必填意见选项；文档补 expireOpt 交互一节 | 入口单测 + 集成 | ~0.5 人日 |
| R6 | B6/B8/E5/E6 | skill 文档 M1 口径补改；方案 §3.4 删"2/3"；发布校验补审批节点 nodeCode 必填 | validate 脚本过示例 | ~0.2 人日 |
| R7 | B7 | validate-flow-json.mjs 支持单文件入参（statSync 判文件/目录） | 正反例单文件 | ~0.1 人日 |
| R8 | B9 | 办理页模板补 F 模式"同意并转审"按钮（选人控件 → agree+nextApprover 提交链） | 编辑器模板测试 | ~1 人日 |

**建议顺序**：R1+R2+R3 一个修复批次（均为收敛正确性，共享测试基建）；R4+R5 一批
（入口与前置规则）；R6-R8 随顺手批。每批独立提交，与既有批次风格一致。

## 6. 残留风险说明

- schema 契约测试（3417）本次未复跑，沿用提交记录结论；
- B3 的彻底闭环依赖 E4 口径先定（拒绝优先 vs 先到先得），建议先定口径再动手；

### 6.1 跨节点令牌碰撞（已评估，结论：暂不修复）

**问题描述**：引擎的 runToken 序号分配是**按节点各自为政**的，非全流程统一——
G 多实例展开每次从 1 编号（`expandUserMultiInstances` 的 `nRn = 1`）；
`resetFlowToThisNode` 回退重开取 `fetchTheMaxMultiNodeTokenInd(nodeId) + 1`
（只数同一节点）；R2 整改后的审批串行重开取组内最大轮次+1（只数本节点本组）。
因此"会签环节（G 展开 T.1~T.3）+ 后续逐层环节（L 重开出 T.2）"的混合流程里，
**不同节点的两个实例会持有同一个令牌 T.2**。

**影响评估**：令牌相同的两实例共享变量前缀层（`FlowVariable` 按最长前缀匹配），
但变量名带 nodeCode 前缀（`cu_APPROVE` vs `cu_ROUTER`），环节代码不同即互不可见，
绝大多数场景无害。真正有害的窄路径是 `resolveTokenGenerationConflict`（冲退检测）
按令牌前缀不区分节点地强制关闭活动子实例——需"同节点循环回退 + 混合拓扑"同时
成立才可能误伤，纯审批流程构造不出来。

**为什么标"同款暴露面"**：命名空间共享是引擎既有设计，非本次引入——
`resetFlowToThisNode` 与 G 展开历来如此（回退后 G 重新展开甚至会重用**同节点**的
旧令牌 T.1/T.2，R1 修复后旧 F 实例已不干扰判定）。R2 整改后审批重开令牌在组内
单调递增、不回退重用，最糟的跨世代复用（会导致 FlowVariable 主键冲突）已消除，
剩下的仅是跨机制共享。

**暂不修复的结论与理由**：

1. 实际危害路径苛刻且基本无害（变量名 nodeCode 隔离兜底）；
2. 只修审批路径无意义——`resetFlowToThisNode` 与 G 展开的同款暴露面仍在，
   要修须引擎级统一令牌分配；
3. 引擎级修复的正确做法是**全流程令牌计数器**（FlowInstance 维护序号，或查询
   全实例最大数字后缀），把三处序号分配（G 展开 / 回退重开 / 审批重开）收敛到
   同一"流程级最大序号+1"分配器，令牌结构不变（数字段、同代次），对冲退检测
   语义零影响；但改动触及冲退检测/汇聚/回退多条主路径，属可靠性专项独立议题，
   预估 1-2 人日含回归。届时审批重开（`reopenApproveNode` 的 maxSerialRound 处）
   一行切换即可。

## 7. 整改执行记录（2026-08-29，R1-R8 全部落地）

> 决策：E4 并发口径采纳**先到先得**（拒绝优先在 O/W 模式下与模式定义冲突，且严格成立
> 需推迟收敛或回滚下游，代价远超收益；S 模式下两者天然同结果）。

| # | 状态 | 落地内容 |
| --- | --- | --- |
| R1 | ✅ | `ApproveSupport.summarize` pending 只计活跃态，F/B 另计 `canceledCount`；判定/内置变量/查询汇总共用同一实现 |
| R2 | ✅ | L/F 链位置按 epoch（prevNodeInstId 世代，`ApproveSupport.countEpochRounds`）推进；重开令牌取 `maxSerialRound+1` 保证全组唯一；maxChainLength 按 epoch 链长计 |
| R3 | ✅ | 流程行排他锁（`FlowInstanceDao.lockFlowInstanceForUpdate`）+ 组状态 FOR UPDATE 当前读刷新（`listFlowNodeInstsForUpdate`）+ 兄弟条件关闭（`closeNodeInstIfStateIn` 活跃态集合）；获锁后本实例已被收敛关闭则报状态错误 |
| R4 | ✅ | `applyAutoApprove` 已审集合限定带 approve 规则的节点（`collectApproveNodeIds`）；新增 `approve.dedup` 开关（E1，缺省 true） |
| R5 | ✅ | `validateApproveSubmission`：审批节点交互式提交必须携带结果枚举（667），`allowBlankSubmit` 逃生；`opinionRequired` 拒绝必填意见（668，E2）；F 无结论+nextApprover 自动置 agree；方案补 §4.3b（E3/E4） |
| R6 | ✅ | skill 变量表/token 隔离段改 M1 口径；方案 §3.4 删"2/3"；发布校验审批节点 nodeCode 必填（E5，`FlowDefineImpl.checkFlowDef`） |
| R7 | ✅ | `validate-flow-json.mjs` 单文件入参支持（statSync 判文件/目录），单文件与目录模式均验证通过 |
| R8 | ✅ | 办理页模板抽为 `flow-task-page-template.ts`，F 模式追加"加签转审人"字段 + "同意并转审"按钮（submitTransfer：agree+nextApprover）；面板布尔键同步（防 H1 类丢键回归） |

**测试**：新增并发（两线程同组一同一拒，3 轮两种时序断言）、减签收敛/否决、回退重跑全链、
提交约束（667/668/allowBlankSubmit/F 宽松语义）、布尔键往返、F 模板共 9 项用例。
回归全绿：core 757/757、审批集成 29/29、workflow 插件 89/89、插件 tsc 无错。

**残留说明更新**：B3 并发已闭环（先到先得口径 + 行锁实现）；跨节点令牌碰撞经评估
暂不修复，完整描述与结论见 §6.1（reopen 令牌组内最大轮次+1 单调递增，组内跨世代
复用已消除，剩余仅为引擎既有的跨机制命名空间共享）。
