# 阶段 5 流程业务集成最佳实践

> 演进说明：本目录原名"阶段5-工作流待办同步"（`workflow-performance-plan.md` P3 性能专项的交付物），
> 2026-08-28 扩展为**流程相关业务集成的全景最佳实践**——不止解决待办查询性能，覆盖业务侧接入
> 工作流所需的完整数据模型：待办行、流程业务档、操作流水三张表与配套编排模板。
> 平台能力前置：`viewFlow(viewType=lastUpdateNode, timeSpan)`（3ab3c85d5）、
> `createFlow` 输出 FlowInstance 数据集、审批节点 `optParamsJson.approveSummary`（A2-6）。
>
> 与阶段 1 模板同样：**项目级可复制样例，不是平台内置协议**；三张表都建在业务库，不建 locode 主库。

## 1. 定位与边界

**问题根源**：平台库（f_flow_instance / f_flow_node_instance）存流程状态，业务库存业务数据，
两库无同实例部署假设、SQL 层无法 join。所有"按业务字段过滤/展示/统计待办"、"跨业务类型统一待办"、
"审批轨迹与操作留痕"的需求，都需要业务侧有自己的表来承接。

**三条设计原则**：

1. **业务事实源在业务库**：请假单、报销单等业务表保持独立完整；本方案三张表只存"流程视角的
   投影 + 公共摘要"，不是业务事实源，可随时从业务库与平台库重建；
2. **平台零内置**：三张表全部由业务建在业务库（表名/字段可调整，锚点列除外），平台不建快照表、
   不增加引擎复杂度——这是性能方案评审定论（P3 主推、P2 降级可选）的延续；
3. **DDE 编排承载同步**：本引擎无事件/监听器机制，同步点在**流程操作之后的编排内**（操作后对账 +
   显式追加），幂等对账天然容错，不依赖引擎改造。

**业界对照**：Camunda/Flowable 的 history 层（ACT_HI_* 技术轨迹 + audit task 业务轨迹）与本方案
"待办行/流程档（状态投影）+ 操作流水（业务轨迹）"的双层结构同构；国内主流统一待办实践
（钉钉/飞书审批、CSDN/知乎系列文章）的标准四表——独立业务表、审批单主表、统一待办表、审批记录表
——分别对应本方案的：业务表（业务自建）、biz_flow_info、biz_flow_task、biz_flow_opt_log。

## 2. 三表模型

| 表 | 粒度 | 行数/流程 | 写入方式 | 主场景 |
| --- | --- | --- | --- | --- |
| `biz_flow_task` | 节点实例（待办行） | N 行 | 对账同步（merge upsert + 孤儿收敛） | 待办列表、业务过滤、直达办理页 |
| `biz_flow_info` | 流程实例（业务档） | 1 行 | 操作后 upsert | 统一待办中心、跨业务流程列表、我发起的 |
| `biz_flow_opt_log` | 操作（执行过程） | 递增 | append-only insert | 审批轨迹、操作时序、审计留痕 |

**锚点关系**（平台 ↔ 业务）：

```
平台 f_flow_instance ──FLOW_INST_ID──> biz_flow_info（1:1）
        └─ f_flow_node_instance ──NODE_INST_ID──> biz_flow_task（1:1）
                    └─ runToken / prevNodeInstId ──> biz_flow_opt_log.RUN_TOKEN / PREV_NODE_INST_ID（时序分支维度）

业务表（leave_apply 等）──BIZ_ID = flowOptId──> biz_flow_info（N:1，一单据一流程）
```

三表同在业务库：统一待办页一条 SQL 完成 `biz_flow_info join biz_flow_task`（或直接查
biz_flow_task + 业务表 join）；详情页查 `biz_flow_opt_log` 按 (FLOW_INST_ID, OPT_TIME) 排序。

## 3. 典型应用场景

### S1 统一待办中心（跨业务类型）

> OA 系统里有请假、报销、资源申请等多个流程业务，业务结构差别很大，但需要一个统一页面展示
> 所有业务的待办：按业务类型分类、按时间排序、可搜索标题、可直达办理页。

- 数据源：`biz_flow_task`（待办行）+ `biz_flow_info`（业务类型/标题/摘要）；
- 列表 SQL：`select i.BIZ_TYPE, i.BIZ_TITLE, i.BIZ_EXT_JSON, t.* from biz_flow_task t
  join biz_flow_info i on t.FLOW_INST_ID = i.FLOW_INST_ID where t.USER_CODE = :user and
  t.NODE_STATE in ('N','W','T','P','S') order by t.CREATE_TIME desc`——同库 join、真分页；
- 直达办理页：`t.OPT_PARAMS` 存了 viewFlow 出参的页面绑定 JSON（viewPageId/mode/params），
  前端不经平台接口即可还原"办理页面"跳转（与平台 `task-page-link.ts` 桥接协议一致）；
- 业界参照：钉钉/飞书审批的统一待办、轻流的角色化待办分类（按业务类型/状态分级筛选）。

### S2 业务过滤的待办列表（性能，原 P3 主题）

> 请假管理页：查"我机构的待办中，请假类型=事假、申请时间在本月"，按申请时间倒序数据库侧真分页。

- 过滤字段在业务库（leave_apply 或 biz_flow_info.BIZ_EXT_JSON），待办状态在 biz_flow_task——
  同库 SQL 任意组合过滤/排序/分页/统计，不再"查全量到内存对接"；
- 待办 10 万级仍秒级：待办表索引（USER_CODE, NODE_STATE, CREATE_TIME）+ 业务自建索引。

### S3 审批进度与详情页

> 单据详情页要显示：流程走到哪个环节、谁在办、历史谁批过、批注是什么。

- 当前环节：`biz_flow_info.CURRENT_NODES`（活动待办行聚合的展示快照）；
- 历史轨迹：`biz_flow_opt_log where FLOW_INST_ID = :id order by OPT_TIME`——创建/每轮审批意见/
  驳回/移交全在一条时间线上；
- 审批宏进度（同意/否决/待办计数）：待办行的 `OPT_PARAMS.approveSummary`（A2-6 出参）。

### S4 类 git 操作时序（多分支并行）

> 并行会签/多实例审批时，多人同时操作不同"分支"；需要按时间×人员还原操作时序图（谁在哪个
> 分支上何时做了什么），像 `git log --graph`。

| git 概念 | 流水表对应 |
| --- | --- |
| commit（一次提交） | 一条流水行（LOG_ID 自增即时间序） |
| author / 提交时间 | OPT_USER / OPT_TIME |
| branch（分支名） | RUN_TOKEN——T 主干、T.0/T.1 并行分支（token 以 . 分层）、L 前缀临时加签、R 游离 |
| parent（父提交） | PREV_NODE_INST_ID（前序节点实例） |
| diff / message | OPT_PARAMS（参数快照）/ OPT_CONTENT（操作内容） |
| CI status（定性结论） | OPT_RESULT_TAG（操作结果标记：Y/N 或 agree/reject 等业务语义） |
| merge（合并） | 汇聚节点提交（多条分支流水后出现主干流水） |

- 时序图数据：`select * from biz_flow_opt_log where FLOW_INST_ID=:id order by LOG_ID`，
  前端按 RUN_TOKEN 分泳道、PREV_NODE_INST_ID 连线即可还原（平台 viewFlow(nodeList) 的时序图
  同样基于 runToken/prevNodeInstId 两个字段）；
- 加签（addPreNode 产生 L 令牌节点）、驳回重开（rollback 后新轮次节点）天然成为新"分支"。

### S5 操作审计与合规留痕

> 谁在什么时候终止了流程、把任务移交给了谁、催办过几次、发起人补充过什么材料——审计要求
> 关键操作全留痕、不可篡改。

- append-only：只插入不更新不删除；OPT_PARAMS 记录操作参数快照（移交目标人、催办对象、材料清单）；
- 审计查询：按人（OPT_USER + OPT_TIME）、按类型（OPT_TYPE）、按实例（FLOW_INST_ID）三索引直达；
- 与平台 OperationLogCenter（可丢的异步审计）互补：平台日志面向运维排障，本表是业务侧可靠留痕。
  参照 Camunda 8.9 User Operations Audit Log 的集中式用户操作审计方向。

### S6 统计分析

> 按业务类型统计在途/已完成数量、按部门统计发起量、审批时效（发起→完成）分析。

- 在途/完成：`biz_flow_info` 按 (BIZ_TYPE, INST_STATE) 分组计数；
- 时效：FINISH_TIME - CREATE_TIME（biz_flow_info）；
- 环节耗时：`biz_flow_opt_log` 相邻操作的时间差按 OPT_TYPE/NODE_NAME 聚合。

## 4. 表结构

完整 DDL 见 [`sql/workflow-biz-tables.sql`](./sql/workflow-biz-tables.sql)（三表一体，一键执行）。
设计要点：

- **锚点列不可少**：biz_flow_task 的 `NODE_INST_ID`（主键）、biz_flow_info 的 `FLOW_INST_ID`
  （主键）、两表的 `SYNC_BATCH`（对账批次）；biz_flow_opt_log 无对账无锚点约束（LOG_ID 自增）；
- **OPT_PARAMS（text）**：待办表存 viewFlow 出参 optParamsJson（页面绑定 + 审批摘要，S1/S3 用）；
  流水表存操作参数快照（S4/S5 用）——同名不同义，都走"JSON 对象 → TEXT 列自动序列化"链路
  （WriteSqlOperation 对 STRING/TEXT 列执行 castObjectToString，JSONObject 兜底 JSON.toJSONString）；
- **业务可自由扩展**：加列（upsert 只更新 fieldMap 声明的列，业务自加列不受影响）、加索引、
  直接 join 本库业务表；
- **写时冗余，免跨库 join**（opt_idea_info 实战反哺，2026-08-31 增补，逐字段评审后采纳）：
  用户表/机构表/流程引擎表都在**平台库**，业务库不做跨库 join——展示用名称列在
  **写入时**冗余落库（写时上下文现成、零代价；读时免 join；且审计语义要的就是
  "当时的姓名/名称"快照而非现查）。流水表新增：`OPT_USER_NAME`/`OPT_UNIT_NAME`
  （操作人/机构名）、`OPT_RESULT_NAME`（定性结果文字——固定小枚举时前端映射即可，
  业务自定义枚举扩展时此列才显出价值）、`STAGE_CODE`+`STAGE_NAME`（阶段拆分代码/名称
  两列，code 供过滤统计、name 供展示——阶段会改名，单存名称不规范）、`GRANTOR`+
  `GRANTOR_NAME`（代办委托人代码+姓名——委托办理（RoleRelegate）不留委托人，轨迹上
  "B 代办 A 的单"会显示成 B 正常办理，是审计漏洞而非冗余问题）、`BIZ_ID`（业务单据
  主键直挂——按单查轨迹同库直达，免经流程实例中转；旧表拿 FLOW_OPT_TAG 存业务主键
  名实不符，引擎中 flowOptTag 是业务标签，故更名）。流程档新增 `CREATE_USER_NAME`/
  `CREATE_UNIT_NAME`（发起人姓名/机构名——填充路径干净：createFlow 编排时发起人就是
  登录人，姓名在会话现成；统一流程中心列表展示用）。
  **反例（评审后不加）**：待办表不加 USER_NAME/UNIT_NAME——待办行由 P3 同步链写入，
  同步源（viewFlow lastUpdateNode）不带姓名（字典翻译在 REST 层不在 DDE 数据层），
  且办理人可能从未登录业务系统，业务侧没有干净的补写时机；没有干净填充路径的列是
  过分设计。业务若本来就有用户镜像表（政企常见），自行加列从镜像映射即可；
- **命名规范（代码/名称成对）**：`X` 恒为代码、`X_NAME` 恒为显示名（`NODE_CODE`/
  `NODE_NAME`、`STAGE_CODE`/`STAGE_NAME`、`OPT_RESULT_TAG`/`OPT_RESULT_NAME`、
  `GRANTOR`/`GRANTOR_NAME`）；操作维度 `OPT_` 前缀、节点维度 `NODE_` 前缀、业务维度
  `BIZ_` 前缀。旧表 `opt_idea_info` 的 `FLOW_PHASE`（阶段名）、`TRANS_IDEA`（结果文字）、
  `FLOW_OPT_TAG`（业务主键）分别规范化为 `STAGE_NAME`、`OPT_RESULT_NAME`、`BIZ_ID`；
- **流水表不物理删除**：审计语义；确需清理走归档（按 OPT_TIME 分区/搬历史表），不做 update。

## 5. 配置步骤（业务端接入手册）

### 5.1 一次性接入

1. 业务库执行 `sql/workflow-biz-tables.sql`（三表全建或按需建；表名/字段可调整）；
2. 业务库注册为 DataService，并同步表元数据（f_meta_*，sqlWrite 前提）；
3. 复制 `flows/` 下四个模板，替换占位符（见下表）——其中 `submit-approve-demo.json`
   为审批提交示例（submitFlow 带 approvalResult/approvalOpinion/nextApprover，
   审批节点交互式提交必带结果枚举，缺省被 667 拒绝）；
4. 不把真实数据库地址、账号、密码提交到模板或 flow JSON。

| 占位符 | 含义 | 示例 |
| --- | --- | --- |
| `{{todoTableId}}` / `{{infoTableId}}` / `{{logTableId}}` | 三表元数据表 ID（sqlWrite 用） | `ds_lobby.meta_biz_flow_task` |
| `{{todoTable}}` / `{{infoTable}}` | 物理表名（sqlRun 用） | `biz_flow_task` |
| `{{todoServiceId}}` / `{{infoServiceId}}` | 业务库 DataService ID（sqlRun 的 databaseId） | `ds_lobby` |
| `{{flowInstId}}` | 流程实例 ID（测试 demo 用参数；真实接入来自流程操作节点输出） | API 请求参数 |
| `{{syncBatch}}` | 本次同步批次号（UUID / 时间戳，孤儿收敛依据） | 调用方生成传入 |
| `{{timeSpan}}` | 增量回看窗口（必须大于编排内最大间隔） | `30m` |

### 5.2 各业务 API 的编排挂接模式

三张表的写入都挂在业务 API 编排里（demo 前部的 `defineData` 节点即"替换为真实流程操作节点"
的标记）。按业务 API 类型对号入座：

**① 创建类 API（发起请假/报销申请）**：
```
createFlow（输出 FlowInstance 数据集）
  ├─ sqlWrite(merge) biz_flow_info     ← 全量列：flowInstId/flowCode/instState/userCode/
  │                                       unitCode/createTime/flowOptId/flowOptName/flowOptTag
  │                                       + 业务自填 BIZ_EXT_JSON（金额/类型摘要）
  ├─ 日志片段 sqlWrite(insert) biz_flow_opt_log（OPT_TYPE=createFlow，实例级、节点列空）
  └─ 待办同步片段（见 5.3）
```
模板：`flows/flow-info-sync-demo.json`（含 CURRENT_NODES 聚合刷新的 sqlRun）。

**② 办理/审批类 API（提交待办）**：
```
submitFlow（输出 nextNodeInstIds）
  ├─ 日志片段（OPT_TYPE=submit 或 approve/reject——业务按审批宏结果定语义；
  │   OPT_CONTENT=审批意见（表单输入）、OPT_RESULT_TAG=agree/reject 结果定性；
  │   OPT_PARAMS=提交变量摘要）
  ├─ 待办同步片段（增量 upsert 新待办行 + 关闭已办行 + OPT_PARAMS 刷新）
  └─ sqlWrite(merge) biz_flow_info     ← 精简列：INST_STATE/CURRENT_NODES 聚合/SYNC_BATCH/
                                          LAST_UPDATE_TIME（勿全量覆盖 BIZ_EXT_JSON 业务列）
```
审批节点的 approveSummary（同意/否决计数）随待办同步的 OPT_PARAMS 落地，无需单独拉取。

**③ 流程管理类 API（终止/暂停/恢复/删除）**：
```
flowStatus（stopFlow/suspendFlow/activateFlow/deleteFlow）
  ├─ 日志片段（OPT_TYPE 与组件 optType 同名：stopFlow/...；OPT_CONTENT=adminDesc 管理原因、
  │   OPT_RESULT_TAG=Y/N）
  ├─ 待办同步片段（正常对账；deleteFlow 分支改为 sqlRun 物理删除该实例全部待办行——唯一删除场景）
  └─ sqlWrite(merge) biz_flow_info     ← INST_STATE 刷新；进入 C/F 时补 FINISH_TIME
```

**④ 任务管理类 API（移交/委托/催办）**：
```
taskManager（moveTask/createRelegate/urge/...）
  └─ 日志片段（OPT_TYPE=moveTask/urge/...；OPT_PARAMS={"toUser":"...","urgeCount":...}）
```
（移交后待办行变化由下一次对账同步收敛，无需即时拉取。）

**⑤ 纯业务动作 API（补充材料/撤回申请等，不触碰流程）**：
```
业务写入（附件上传/单据更新）
  └─ 日志片段（OPT_TYPE=supplement/recall 等业务自定义；节点列按需：补充材料可关联
      当前待办 NODE_INST_ID，也可实例级留空）
```
这正是"操作可以和流程节点相关也可以不相关"的落点。

### 5.3 待办同步片段（对账式，不变）

```
流程操作节点（createFlow / submitFlow / flowStatus）
   └─ 输出 flowInstId 落数据集
② viewFlow(lastUpdateNode, timeSpan)   全量变动（含活动 N/W/T/P/S 与关闭 C/F/B，不过滤）
③ sqlWrite(writeType=merge)           按 NODE_INST_ID upsert：
                                       存在→更新（关闭态行随增量把本地行置关闭 = 同步关闭本地）
                                       不存在→插入；SYNC_BATCH ← 本次批次号
④ sqlRun(孤儿收敛)                     update set NODE_STATE='F'
                                       where 本实例 and 仍活动态 and SYNC_BATCH <> 本次批次
deleteFlow 分支                         sqlRun 物理删除本实例全部行（唯一删除场景）
夜间对账 Job（可选兜底）                 flowQuery 活实例清单 → 重跑②③④ → 清业务表孤儿
```

模板：`flows/todo-sync-demo.json`（fieldMap 已含 `OPT_PARAMS ← ${optParamsJson}`）。

## 6. 模板写法要点（实测约定，勿改）

- **callParams 中引用上游数据集**必须用结构化表达式 `{"__type__":"template","value":"=节点ID.字段"}`；
  裸字符串 `"=节点ID.字段"` 不会被求值（`OptNodeParamUtil.fetchValue` 只处理 `__type__` 包装）。
- **fieldMap 中引用行内字段**用 `${字段}`（如 `${nodeInstId}`，行上下文 = 当前输入行）；
  **引用行外的全局值**（如批次号）用 `${__.节点ID.字段}`（`__.` 前缀 = 从 BizModel 根取数据集）。
- **sqlRun 必须带 `databaseId`**（业务库 DataService ID），否则参数校验报 701。
- demo 的 `defineData` 参数名为 `jsonValue`（非 template）。
- **JSON 类字段以对象形态传递**（2026-08-28 实测新增）：defineData jsonValue / 上游数据集里的
  JSON 值（OPT_PARAMS、BIZ_EXT_JSON、approveSummary）必须是 JSON **对象**（`=前序.optParamsJson`
  引用或直接写对象字面量）——写成 JSON **字符串**会被模板引擎 `mapTemplateString` 当变量模板
  处理变形（实测 `"{\"token\":\"T.0\"}"` 落库损坏、`"{{bizType}}"` 落空串）。对象 → TEXT 列由
  WriteSqlOperation 的 castObjectToString 自动 `JSON.toJSONString` 序列化，无需手工转字符串。
- **`group_concat` 顺序不保证**：CURRENT_NODES 聚合 SQL 如需稳定顺序，业务自行加 order by 子查询
  或前端排序（实测 MySQL group_concat distinct 顺序不稳定）。

## 7. 同步与一致性语义

| 表 | 语义 | 幂等性 | 一致性窗口 |
| --- | --- | --- | --- |
| biz_flow_task | 对账式（upsert + 孤儿收敛置 F，不物理删除） | SYNC_BATCH 打标，同批次重跑结果一致 | 秒级；下次任何操作重新对账自愈；夜间 Job 兜底 |
| biz_flow_info | 操作后 upsert（创建全量插入，后续刷新只更平台投影列） | 主键 FLOW_INST_ID，重跑一致 | 同上 |
| biz_flow_opt_log | append-only 显式追加 | 无对账（事实流水）；重试去重靠上游 API 幂等 | 操作后即时写入（同编排内，先流程操作后日志） |

**关键约束**（待办同步部分继承原 P3 结论）：

- **不做状态过滤**：关闭态行的 LAST_UPDATE_TIME 同被更新、必在增量里，upsert 即同步关闭；加 filter 反而丢信息。
- **SYNC_BATCH 机制**：本批 upsert 的行打本批次号，收敛条件是"活动态且批次号非本批"，精确且幂等。
- **③→④ 顺序不可颠倒**：先 upsert 后收敛（先收敛会把刚插入的行误关）。
- **timeSpan 宁可重叠不可漏**：必须大于编排内流程操作→viewFlow 的最大间隔（含排队/重试）。
- 事务策略建议 `batch + stop`（对账失败即停，下次操作重拉全量快照自愈）。
- 已办轨迹天然保留：待办行被 update 为 C/F 状态而非删除；流水表永不删除。

### OPT_TYPE 推荐枚举（与平台 DDE 组件 optType 对齐，业务可扩展）

| 来源组件 | 枚举值 |
| --- | --- |
| createFlow | `createFlow` |
| submitFlow | `submit`（或按审批宏结果写业务语义 `approve` / `reject`） |
| flowDispatch | `rollbackNode` / `reclaimNode` / `resetNode` / `addPreNode` |
| flowStatus | `stopFlow` / `suspendFlow` / `activateFlow` / `deleteFlow` / `suspendNode` / `activateNode` / `updateNodeState` |
| taskManager | `moveTask` / `createRelegate` / `updateRelegate` / `changeRelegateValid` / `deleteRelegate` / `urge` |
| 业务自定义 | `supplement`（补充材料）/ `recall`（撤回）/ `view`（查阅）等，按需扩展 |

**OPT_RESULT_TAG 推荐值**（操作结果定性标记，与 OPT_TYPE 正交——类型记"做了什么"，标记记"结果如何"）：
通用 `Y`（成功）/ `N`（失败）；审批场景用业务语义 `agree`（同意）/ `reject`（否决）/ `return`（退回）；
取值不强制，业务自定义枚举即可（列宽 varchar(32)，可过滤可统计——如"被否决的提交"按
`OPT_TYPE=submit and OPT_RESULT_TAG=reject` 检索）。

**OPT_RESULT_NAME 与 OPT_RESULT_TAG 配套**：TAG 存编码（过滤/统计用），NAME 存显示文字
（如 `同意`/`不同意`/`退回补充`）——轨迹页直接渲染 NAME，免字典翻译；两者在提交动作
写入时由业务从表单选项/字典现成带出。

## 8. 测试

三个 demo 均有真实 MySQL 集成测试（test 库；平台侧查询 mock，落库走真实库）：

- `TodoSyncFlowDemoTest`（3 场景）：全量同步含关闭态、SYNC_BATCH 孤儿收敛、同批次幂等；
  **含 OPT_PARAMS 落库断言**（optParamsJson 对象 → JSON 字符串，页面绑定 + 审批摘要可回读）。
- `FlowBizInfoSyncDemoTest`（2 场景）：实例粒度 upsert 落档（业务类型/标题/摘要 JSON）、
  CURRENT_NODES 只聚合活动态待办行、重复执行幂等一流程一行。
- `FlowOptLogDemoTest`（3 场景）：节点级操作全字段落库（RUN_TOKEN/PREV_NODE_INST_ID 分支维度 +
  OPT_PARAMS JSON 快照）、实例级操作可空列落 NULL、LOG_ID 自增随追加递增（append-only 不覆盖）。

## 9. 参考来源

- 平台内部：`document/workflow/workflow-performance-plan.md`（P3 主推论证与评审记录）、
  `workflow-engine-overview.md` §6（业务交互机制全景：optParamsJson 出参、runToken 令牌体系）、
  `workflow-approve-mode-plan.md`（审批宏与 approveSummary）。
- 引擎侧：Camunda [Process History](https://capbpm.com/top-five-things-you-need-to-know-about-camunda-process-history/)
  与 [8.9 User Operations Audit Log](https://roadmap.camunda.com/c/269-user-operations-audit-log)、
  [Flowable Audit](https://documentation.flowable.com/latest/reactmodel/bpmn/reference/audit)
  （技术轨迹 ACT_HI_* × 业务 audit 的双层结构与 history level 思想）。
- 业务侧：[教你学会设计 OA 审批](https://www.woshipm.com/pd/4232274.html)、
  [如何设计一套真正可落地的企业 OA 系统](https://www.cnblogs.com/zhouzhongyan2020/p/19943633)
  （复杂业务独立表 + 统一审批主表）、[CSDN 审批流程设计与数据库设计要点](https://blog.csdn.net/zgscwxd/article/details/160261368)、
  [审批轮次设计](https://www.cnblogs.com/peaceli/archive/2011/11/30/approveworkflow.html)；
  简道云/氚云/飞书帮助文档（转交、加签、退回、撤回的操作语义边界）。
