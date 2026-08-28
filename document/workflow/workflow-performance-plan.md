# 工作流引擎待办查询性能专项方案

> 编写：2026-08-26。对应背景：`workflow-engine-overview.md` §5.4 复评之外的独立结构性问题——
> 平台库流程状态 × 业务库业务数据的**跨库联合待办查询**。
>
> 基于主流引擎公开资料调研（Camunda 官方博客/论坛、Flowable 论坛/GitHub、国内实践）与本引擎
> 全量代码调研（证据附 file:line）。**待确认后分批实施**。

---

## 1. 目标

解决"待办查询需要同时按业务数据与流程状态过滤"的场景在待办量大时的性能问题：

1. **复杂条件待办查询**：按业务库字段（金额、类型、状态、申请人等）+ 流程状态（待办/委托/
   机构）联合过滤、排序、**数据库侧真分页**——不再是"查全量到内存再对接"；
2. **大数据量可扩展**：待办 10 万级时列表查询仍是毫秒/秒级（现状结构在万级即劣化）；
3. **对业务侵入可控**：业务侧接入成本低（理想是编排级配置，不改业务库结构）；
4. **不破坏平台/业务库边界**：业务事实源仍在业务库，平台侧只存查询投影。

## 2. 典型场景

**场景 A：业务过滤的待办列表**（最常见）
> 请假管理页：查"我（或我机构）的待办中，请假类型=事假、且申请时间在本月"的列表，按申请
> 时间倒序分页。请假数据在业务库 `leave_apply` 表，待办状态在平台库。

现状链路：taskList（平台库，只能按 flowOptTag/flowOptName 过滤）→ sqlQuery（业务库查全量相关
数据）→ join/filter（DDE 内存对接）→ **内存分页**。待办 1 万条时：业务查询也是万级、内存
join 万级、分页失真（无法数据库分页）。

**场景 B：待办列表带业务字段展示**
> 待办列表每行要显示业务标题、金额、申请人——现状每页 N 条拿 flowOptId 二次查业务库补全
> （或全量拉业务数据）。轻则 N+1，重则全量。

**场景 C：统计口径待办**
> 按业务类型分组统计当前待办数量——现状只能全量拉取后内存 statistic。

三个场景的共同根因：**过滤/排序/分页所需的业务字段不在流程待办行上，而两库无法在 SQL 层
join**（无同实例保证，见 §3.3-1）。

## 3. 现状调研与结论

### 3.1 本引擎现状链路

**待办查询（平台库侧）**：`FlowTaskQueryServiceImpl` 8 类方法 → `UserTaskListDao` 4 类 SQL
（static/grantor/dynamic/unit）+ union 组合。SQL 固定三表 join（`f_flow_node_instance b
join f_flow_instance a join f_flow_node_info c`），实例级业务过滤仅两处：`flowOptTag`
**等值**（UserTaskListDao.java:119）与 `flowOptName` **like**（:121）；`flowOptId`（业务主键）
在待办 SQL 与 UserTask 投影中**完全缺席**（只在 flowQuery 实例查询可用，FlowInstanceDao.java:33）。

**业务数据（业务库侧）**：业务库是租户注册的外部 DataService（`DataService.java:21`，
serviceUrl 独立配置）；DDE `sqlQuery` 组件单 databaseId（QuerySqlOperation.java:111），**明确
无法访问平台主库**（document/dde/DataMiddlePlatform/阶段0-详细工作计划.md:244-245）；跨源
关联唯一方式是 `JoinDataOperation` **内存排序归并 join**（全量加载、内存分页）。

**性能结构性缺陷**（与方案无关也该修）：
- `f_flow_node_instance` 仅有 FLOW_INST_ID 一个二级索引——待办过滤列 NODE_STATE/
  TASK_ASSIGNED/USER_CODE/UNIT_CODE/ROLE_CODE/CREATE_TIME **全部无索引**
  （createTables.sql:484-486）；`f_flow_instance` 无 (TOP_UNIT, INST_STATE) 索引；
  `f_role_relegate`（grantor 待办 join）**零二级索引**（:1139-1156）；
- dynamic 待办按用户机构数动态展开 OR 串（UserTaskListDao.java:359-378），机构多则 SQL 膨胀；
- all/staticGrantor 为多段 union + sum(count) 二次查询。

**同步/事件机制现状**（方案素材）：引擎**无 Spring 事件/监听器**（workflow 模块零
ApplicationEventPublisher）；FlowEventInfo 是流程内同步节点信箱（10 分钟轮询、payload 2000
字符、不含待办/业务数据）；OperationLogCenter 是可丢的异步审计（队列 1000 满/3 秒批）不可作
可靠同步源。**业务→流程冗余写入通道已存在**：createFlow/submitOpt 时业务传
flowOptName/flowOptTag 写入 FlowInstance（FlowExecutionServiceImpl.java:245-247/:369-376），
且**可在运行中刷新**。

### 3.2 主流工作流引擎的解决方案对比

> 来源：Camunda 官方博客 [Custom Queries](https://camunda.com/blog/2017/12/custom-queries/)
> 与 [架构选型](https://camunda.com/blog/2020/04/how-to-choose-the-right-camunda-architecture/)、
> [Camunda 论坛 Enhancing Tasklists with Business Data](https://forum.camunda.io/t/enhancing-tasklists-with-business-data/28886)、
> [Flowable 论坛 Slow task search（23 万任务）](https://forum.flowable.org/t/slow-performance-using-task-search-api/2159)、
> [Flowable GitHub #1656 变量查询低效](https://github.com/flowable/flowable-engine/issues/1656)、
> [CSDN 高性能待办已办表设计](https://blog.csdn.net/vbirdbest/article/details/135707331)、
> [知乎 待办查询口径与摘要表](https://zhuanlan.zhihu.com/p/2074951121589580404)、
> [知乎 按变量查询加强（冗余表）](https://zhuanlan.zhihu.com/p/1949855102153262087)。

| 引擎/实践 | 方案 | 说明 | 对本引擎的适用性 |
| --- | --- | --- | --- |
| Flowable/Camunda 通用 | **businessKey 关联 + 应用层补全** | 引擎只存业务键，列表页应用代码二次查业务库补字段 | 仅适用场景 B（展示补全，页级 N 条）；无法解决场景 A 的联合过滤分页 |
| Flowable 变量查询 | taskVariableValueEquals | 官方公认大数据量下慢（变量表 join + 字节数组表），论坛/GitHub 均证实；官方建议**避免用变量做过滤** | 反面教材：不要把业务字段塞流程变量做过滤条件 |
| Camunda 官方推荐 | **Custom SQL join ACT 表×业务表**（同库）/ **物化视图**（denormalize 到一个视图直接查） | 同库时 join 自建表；物化视图是"待办宽表"的数据库表达 | 本平台两库无同实例保证 → join 降级为可选优化（P4）；物化视图思想可用**表**替代（P2） |
| Camunda 7 SOA 最佳实践 | **remote engine + 订阅引擎事件维护本地副本**（业务系统自建 task list，TaskListener/History Event 同步） | 微服务下业务侧存流程状态副本 | 对应本引擎 P3（业务侧冗余流程状态）——需要业务应用配合 |
| Camunda 8 Tasklist | 独立任务列表服务，事件流投影到 **Elasticsearch** | 产品化的"事件投影"模式 | 引入 ES 属重基建；本引擎量级不需要 |
| 国内主流实践 | **自建高性能待办表**：TaskListener 在任务创建时把业务单号/标题/申请人等冗余写入自建待办表 + 高频列建索引，列表只查自建表 | CSDN/知乎 系列文章的标准方案 | **最贴合**——对应本引擎 P2（平台侧待办快照表），但同步时机用引擎内同事务双写（比监听器更简单且一致） |

**共识结论**：没有任何主流引擎在运行时做跨库 join 待办查询；公认路线是**反规范化**——要么
业务字段冗余到引擎侧（摘要/自建待办表），要么流程状态冗余到业务侧（事件订阅/回调），join
只在同库时作为 custom query 优化。

### 3.3 本引擎的约束清单

1. **无同实例保证**：业务库是租户 DataService，与平台库无部署关系假设 → 跨 schema 单条
   SQL join 只能作为"同实例部署时的可选优化"，不能作基线；
2. **无引擎事件机制**：无 Spring Event/监听器 → 事件订阅式同步需先建事件机制；但引擎
   创建/提交待办发生在**引擎事务内**，同事务双写是更直接可靠的同步点；
3. **冗余写入通道现成**：create/submit 时业务字段已写入 FlowInstance 且可运行中刷新
   （§3.1）——扩展它成本最低；
4. **治理边界**：数据中台架构定论"F_DDE_JOB_RUN 是平台主库承载业务状态的唯一例外"——
   向平台库加待办快照表需论证：**待办本来就是平台库数据（f_flow_node_instance）**，快照表
   存的是"流程待办行的业务投影"（与 flowOptName 同性质、非业务事实源），不破坏"业务数据
   在项目库"的边界——论证写入 §5 决策点；
5. **拉模式同步模板现成**：DDE 数据中台 M1.2（页批全量）/M1.3（水位增量）模板 + F_DDE_JOB_RUN
   job 基础设施，可承载 P3 的业务侧同步组合。

## 4. 总体设计：分层路线（P0→P3→P2→P4，2026-08-26 修订）

> 总纲（修订：**P3 业务侧待办表升为主推**——评审指正：平台侧快照无法满足所有复杂业务查询，
> 业务规则千变万化只有业务侧自己建表才能自由扩展；且 P2 快照表与现有两表 join 的增量有限）：
> **P0 治索引无条件先行**（独立缺陷）→ **P1 补齐现有两表 join 的业务过滤位**（FLOW_OPT_ID 进
> 待办 SQL + 索引，零 DDL，覆盖简单场景）→ **P3 业务侧待办表**（主推：操作后对账同步到业务库，
> 满足任意复杂业务查询）→ P2 平台侧快照表**降级为可选**（统一待办中心等平台自身需求时才建）；
> P4 同实例直查作为部署优化。

### P0 索引与查询治理（无条件先行，~1 人日）

无论走哪条路线，现有索引缺失是独立缺陷（附录 A DDL）：

```sql
-- 待办高频过滤（覆盖 static/unit/dynamic 的核心路径）
CREATE INDEX idx_node_todo ON f_flow_node_instance (NODE_STATE, TASK_ASSIGNED, USER_CODE, CREATE_TIME);
CREATE INDEX idx_node_todo_unit ON f_flow_node_instance (NODE_STATE, UNIT_CODE, ROLE_CODE);
-- 实例侧（topUnit 过滤 + 业务标签过滤）
CREATE INDEX idx_inst_todo ON f_flow_instance (TOP_UNIT, INST_STATE);
CREATE INDEX idx_inst_opt_tag ON f_flow_instance (FLOW_OPT_TAG, TOP_UNIT);
-- grantor 待办的委托 join（当前全表扫）
CREATE INDEX idx_relegate_grantor ON f_role_relegate (GRANTOR, TOP_UNIT);
-- P1：业务主键过滤（待办 SQL 补 FLOW_OPT_ID 条件后生效）
CREATE INDEX idx_inst_opt_id ON f_flow_instance (FLOW_OPT_ID, TOP_UNIT);
```

配套：分析 dynamic 待办 OR 串的执行计划，必要时改 `(unit_code, role_code) IN` 直积形式；
union 查询的 count 合并保留但受益于索引。

### P1 现有两表 join 的业务过滤位补齐（零 DDL，~1 人日）

评审指正成立：待办快照表的大部分字段可由 `f_flow_instance join f_flow_node_instance` 得到
（BIZ_KEY≈FLOW_OPT_ID、BIZ_TYPE≈FLOW_OPT_TAG、BIZ_TITLE≈FLOW_OPT_NAME）——先把现有
join 路径的业务过滤能力补齐：

- **FLOW_OPT_ID 进待办 SQL**：TASK_INSTANCE_FILTERS 加 `[ :flowOptId| and a.FLOW_OPT_ID =
  :flowOptId]`（等值）与 `flowOptIds_in`（IN）；UserTask 投影补 flowOptId 字段；白名单加键。
  现状 flowOptId 在待办 SQL 中完全缺席（§3.1）——这是最直接的缺口；
- **FLOW_OPT_TAG 多值**：支持 `flowOptTags_in`（业务类型多选过滤），现状仅单值等值；
- 配合 P0 的 `(FLOW_OPT_TAG, TOP_UNIT)` 索引与新增 `(FLOW_OPT_ID, TOP_UNIT)` 索引；
- 能力边界：覆盖"按业务主键/类型过滤待办"的简单场景（业务建流程时已传三字段）；
  **任意业务字段组合过滤、复杂统计仍做不到**——这正是 P3 的领域。

### P2 平台侧待办快照表（**降级为可选**，平台统一待办中心时才建，~4 人日）

> 修订说明：原主推方案经评审降级——(a) 快照字段大部分与现有两表 join 重叠（增量仅
> BIZ_SNAPSHOT 与免 join）；(b) 平台侧预设的业务维度（BIZ_KEY/BIZ_TYPE/BIZ_QUERY_JSON）
> **无法满足所有复杂业务查询**——业务规则千变万化，平台猜不全也不该猜；(c) 业务侧自建待办表
> （P3）在满足复杂查询上能力上限更高且不增加平台复杂度。

保留场景：平台要建**统一待办中心**（跨应用聚合待办，产品缺口 #1）时，平台需要一个自己的
待办投影——彼时按原设计建 `f_flow_task_view`（宽表 + 引擎同事务双写 + 夜间对账，设计见
git 历史版本），业务维度由各应用接入时声明。在统一待办中心立项前不实施。

### P3 业务侧待办表（**主推方案**，操作后对账同步，~3 人日 + 业务建表）

> 对应 Camunda 7 SOA"业务系统自建 task list"模式与芋道 ruoyi-vue-pro 的
> [审批接入（业务表单）最佳实践](https://doc.iocoder.cn/bpm/use-business-form/)
> （业务表冗余 processInstanceId + 事件监听更新状态）。同步机制采用评审提出的
> **操作后对账同步**（比逐事件 TaskListener 挂钩更稳健——不依赖每个事件的钩子配置，
> 幂等对账天然容错）。

**核心设计**：业务库自建待办表（字段由业务自由扩展，含但不仅限于）：

```sql
-- 业务库（业务自主扩展业务字段、索引、甚至直接 join 业务表）
CREATE TABLE biz_flow_task (
  NODE_INST_ID varchar(32) PRIMARY KEY,     -- 平台待办行的锚点
  FLOW_INST_ID varchar(32) NOT NULL,
  FLOW_CODE    varchar(32),
  NODE_CODE    varchar(100), NODE_NAME varchar(200),
  USER_CODE varchar(32), UNIT_CODE varchar(32),
  ROLE_TYPE varchar(10), ROLE_CODE varchar(100),
  TASK_ASSIGNED varchar(1), GRANTOR varchar(32),
  NODE_STATE varchar(1), CREATE_TIME datetime,
  DEADLINE_TIME datetime, TIMER_STATUS varchar(1),
  -- 业务自由扩展：可直接加业务字段列，或直接 join 本库业务表
  KEY idx_bft_user (USER_CODE, NODE_STATE, CREATE_TIME)
  -- + 业务字段的索引由业务按查询需求自建
);
```

**同步机制（操作后对账，评审方案）**：在创建流程、提交流程、流程状态管理操作后，**查询该
流程实例的全部当前待办，整体对账同步到业务侧**——关闭（删除/置完成）已办理的，插入新建的：

1. 平台提供**待办清单查询能力**（已有：DDE viewFlow `viewType=nodeList` 按实例查全部节点、
   REST `/flow/manager/instance/{id}/nodeList`；可加轻量 `taskSnapshot` 出参只含待办行标准
   结构，方便对账比对）；
2. 同步动作由 **DDE 编排完成**（不引入引擎直连业务库）：
   `createFlow/submitFlow/flowStatus` 之后接同步节点——
   `viewFlow(nodeList) → filter(待办行) → sqlWrite(业务库 biz_flow_task，按 FLOW_INST_ID
   对账 merge：先删本实例旧行再插当前行，或按 NODE_INST_ID upsert+清理)；
3. 一次操作待办数通常个位数，**单实例对账成本极低且幂等**（重跑结果一致）；
4. 做成**一键编排模板**（"待办同步"片段，业务接入时拖入流程编排即可），平台提供模板与
   文档，业务表结构业务自定（模板只要求 NODE_INST_ID 锚点列）。

**查询收益**：业务列表页 = 业务表 join biz_flow_task（同库 SQL，任意字段过滤排序分页统计）；
biz_flow_task 字段不够就直接加列（业务自库）——**满足所有复杂业务查询**，这正是平台侧方案
做不到的。

**一致性说明**：同步点在操作后的编排内（提交事务提交后执行），与平台库存在短暂窗口
（秒级）；对账式同步天然收敛（下一次任何操作都会重新对账该实例）；可选夜间全量对账
Job 兜底（DDE 定时任务调 viewFlow 全量比对）。

#### P3.1 平台能力盘点（2026-08-26 补充，同步链路可行性已核验）

**结论：现有组件可完整拼通同步链**，四类关键机制齐备：

| 机制 | 现状 | 证据 |
| --- | --- | --- |
| 增量拉取 | `viewFlow(viewType=lastUpdateNode, timeSpan)` → `List<NodeInstance>`（含 nodeState/userCode/nodeName 等全字段，经 putDataSet 落数据集） | ViewFlowOperation.java:61-74 |
| 数据集引用 | 下游组件用 `{"__type__":"variable","value":"<节点ID>.<字段>"}` 引用前序数据集（`nodeId.flowInstId` 等） | BizModelJSONTransform.java:114-194；watermark-increment.json 先例 |
| 对账 upsert | `sqlWrite` 的 `writeType=merge`（存在则 update 否则 insert，批量路径有 IN 判存）——按 NODE_INST_ID 主键直接可用 | WriteSqlOperation.java:159/:604-714 |
| 参数化删除 | `sqlRun` 支持 delete + `runParams` 模板引用前序 flowInstId | RunSqlOperation.java:91-168 |
| 字段映射/挑行 | `map`（改名/挑列）、`filter`（按 nodeState 挑待办行）、`join/append/defineData` | MapDataOperation/FilterDataOperation |

**状态区分**：lastUpdateNode 输出带 NODE_STATE（N/W/T/P/S=活动、C/F/B=已办）——新增待办与已关闭天然可分；汇聚强制关闭会 setLastUpdateTime（会被增量窗口捕获）；中间多次变更合并为最终状态（按节点全量快照对账无害）。

**四个能力缺口**（均为小改动或纯编排工作量）：

| # | 缺口 | 最小补齐 |
| --- | --- | --- |
| G1 | 无"一键模板/片段"运行时机制（现状=手工复制 flow JSON） | P3a 交付"待办同步片段" flow JSON + 占位符 + 接入文档（复刻数据中台 BestPractice 阶段1-集成模板交付形态）；编辑器"插入片段"按钮后置 |
| G2 | 增量拉取只有 timeSpan 回看（锚点是查询时刻 now），无显式水位参数——两次同步间隔 > timeSpan 会漏且无法找回 | 模板内**保证 timeSpan > 编排内最大间隔**（重叠由 NODE_INST_ID merge 幂等吸收）+ 夜间全量对账兜底；可选：ViewFlowOperation 加绝对时间水位参数（改动集中两处） |
| G3 | deleteFlow 后 viewFlow 报错（实例 null）、节点行物理删除——该实例业务待办无法靠 lastUpdateNode 收敛 | 模板的 deleteFlow 分支自行 `sqlRun(delete ... where FLOW_INST_ID=:flowInstId)` 清业务表；夜间对账用 flowQuery 活实例清单反查孤儿 |
| G4 | sqlWrite 依赖业务表注册元数据（DataService + f_meta_*） | 模板文档写明接入前提（业务表本就要注册 DataService）；嫌重可用 sqlRun 手写 `on duplicate key update` 但失去批量/事务策略——不推荐 |

#### P3.2 待办同步步骤（业务侧接入操作手册）

**一次性接入**（每业务应用）：
1. 业务库建待办表（§4 P3 表结构，NODE_INST_ID 主键锚点 + 业务自由扩展字段/索引）；
2. 业务库注册 DataService 并同步表结构元数据（sqlWrite 前提）；
3. 复制"待办同步片段" flow JSON，替换占位符（业务表 tableId、业务扩展字段映射）；
4. 把片段接入业务编排：创建流程 API、提交 API、状态管理 API 的流程操作节点之后各挂一份（或同一 API 内串联）。

**每次运行的同步步骤**（编排内自动执行）：
1. **流程操作**（createFlow / submitFlow / flowStatus）——引擎事务已提交，输出 flowInstId 落数据集；
2. **viewFlow(lastUpdateNode)**——按 flowInstId + timeSpan 拉最新变动节点（**全量变动，含活动与已关闭**，不做状态过滤——关闭态行的 LAST_UPDATE_TIME 同样被更新，会出现在增量里，随 upsert 把本地行置为关闭状态，即"同步关闭本地"本身；过滤掉反而丢信息）；
3. **（可选）map**——仅当业务表列名与 NodeInstance 驼峰属性名（nodeInstId/flowInstId/nodeName...）不一致或需要挑列/业务扩展字段映射时才加；**两侧字段名一致时直接省略**，sqlWrite 的 fieldMap 直接消费步骤 2 的输出数据集；
4. **sqlWrite(merge)**——按 NODE_INST_ID 主键 upsert：输入里有的行，存在则更新（含状态从已办转回待办等场景）、不存在则插入；**不物理删除任何行**，业务表上业务自加的字段也不受影响（merge 只更新 fieldMap 映射的列）；同时给本批行写入** SYNC_BATCH 批次号**（调用方生成，UUID/时间戳）；
5. **孤儿收敛（兜底：窗口外的历史遗漏）**——窗口内的关闭已由步骤 4 的 upsert 覆盖（关闭行在增量里）；此处只处理业务表中仍为活动态、但不在本次输入中的行（timeSpan 窗口之外的旧变更遗漏）。**SYNC_BATCH 打标方案**（模板默认，解决"not in 输入列表"无法参数化的问题）：`update 业务待办表 set NODE_STATE='F' where FLOW_INST_ID=:flowInstId and NODE_STATE in ('N','W','T','P','S') and SYNC_BATCH <> :syncBatch`——本批 upsert 的行都带本批次号，"活动态且批次号非本批"即窗口外遗漏，精确且幂等（同批次重复执行结果一致）；
6. （deleteFlow 分支）**sqlRun(delete)** 清空该实例业务待办行——仅此场景物理删除（平台侧行也已物理删除，业务行保留无意义）。

> 读回比对路径（sqlQuery 查业务表现存 NODE_INST_ID → 与输入求差集 → 逐个置状态）语义等价但多一次查询，仅在无法给业务表加 SYNC_BATCH 列时退而使用。

**兜底**：夜间全量对账 Job（jobSubmit 已有基础设施）——flowQuery 拉平台活实例清单 → 每实例重跑步骤 2-5 → 反查业务表孤儿行删除。

#### P3.3 同步编排模板逻辑（flow JSON 结构）

> 可执行模板与集成测试已交付：`document/dde/BestPractice/阶段5-流程业务集成/`
> （原"阶段5-工作流待办同步"，2026-08-28 扩展为流程业务集成三表最佳实践；
> `sql/workflow-biz-tables.sql` 三表 DDL + `flows/todo-sync-demo.json` + README；
> `TodoSyncFlowDemoTest` 三场景真实 MySQL 验证）。以下为结构逻辑，表达式写法以下列**实测约定**为准：
> callParams 中跨数据集引用必须 `{"__type__":"template","value":"=节点ID.字段"}`——**裸字符串 `"=节点ID.字段"` 不会被求值**（`OptNodeParamUtil.fetchValue` 只处理 `__type__` 包装值）；fieldMap 行内字段用 `${字段}`，引用行外全局值（批次号）用 `${__.节点ID.字段}`。

```
[业务API编排]
  ├─ ① createFlow / submitFlow / flowStatus(optType=...)     流程操作（id: flowOp）
  │     └─ 输出数据集：flowOp.flowInstId / flowOp.nextNodeInstIds
  ├─ ② viewFlow (id: syncPull)
  │     ├─ flowInstId: {"__type__":"template","value":"=flowOp.flowInstId"}   ← 必须结构化包装，裸 "=flowOp.flowInstId" 不求值
  │     ├─ viewType: "lastUpdateNode"
  │     └─ timeSpan: "{{TIME_SPAN}}"（默认 30m，占位符——须大于编排内最大间隔）
  ├─ ③（可选）map (id: mappedRows)                                 ← 仅改名/挑列/业务扩展映射时才加
  │     ├─ dataSource: {"__type__":"variable","value":"syncPull"}（引用②的输出数据集，含活动+已关闭全部变动行）
  │     └─ fieldMap: nodeInstId→NODE_INST_ID, flowInstId→FLOW_INST_ID, flowCode→FLOW_CODE,
  │        nodeCode→NODE_CODE, nodeName→NODE_NAME, userCode→USER_CODE, unitCode→UNIT_CODE,
  │        roleType→ROLE_TYPE, roleCode→ROLE_CODE, taskAssigned→TASK_ASSIGNED,
  │        grantor→GRANTOR, nodeState→NODE_STATE, createTime→CREATE_TIME,
  │        deadlineTime→DEADLINE_TIME, timerStatus→TIMER_STATUS
  │        + {{BIZ_FIELD_MAP}}（业务扩展字段映射占位）
  ├─ ④ sqlWrite (id: upsertTodo)                                  ← 主写路径：upsert（含关闭态更新）
  │     ├─ tableId: "{{BIZ_TODO_TABLE_ID}}"（业务表元数据 ID 占位）
  │     ├─ writeType: "merge"（存在按 NODE_INST_ID 更新，不存在插入）
  │     ├─ data: {"__type__":"variable","value":"syncPull"}（③省略时直接引用②；有③时为 mappedRows）
  │     └─ fieldMap: NODE_INST_ID→"${nodeInstId}", FLOW_INST_ID→"${flowInstId}", ...（行内字段用 ${字段}）
  │        + SYNC_BATCH→"${__.flowOp.syncBatch}"（批次号：行外全局值，__. 前缀从 BizModel 根取 flowOp 数据集）
  │        （列名=业务表列；只写映射列，业务自加列不受影响）
  └─ ⑤ sqlRun (id: closeStale)                                     ← 孤儿收敛兜底：不删行，置关闭态
        ├─ databaseId: "{{BIZ_SERVICE_ID}}"（业务库 DataService ID——sqlRun 必填）
        ├─ runSql: "update {{BIZ_TODO_TABLE}} set NODE_STATE='F'
        │            where FLOW_INST_ID=:flowInstId
        │              and NODE_STATE in ('N','W','T','P','S')
        │              and SYNC_BATCH <> :syncBatch"
        └─ runParams: flowInstId/syncBatch ← =flowOp.flowInstId / =flowOp.syncBatch（list-as-map template 项）
[deleteFlow 分支（挂 flowStatus deleteFlow 之后）]
  └─ sqlRun: "delete from {{BIZ_TODO_TABLE}} where FLOW_INST_ID=:flowInstId"
[夜间对账 Job（可选）]
  └─ flowQuery(活实例) → 循环重跑 ②-⑤ → 清业务表孤儿
```

**关键约束**（模板文档必须写明）：
- **不物理删除业务待办行**（除 deleteFlow 分支）——收敛语义是置 NODE_STATE='F'（业务可查询关闭轨迹）；业务自加字段 merge 不触碰；
- timeSpan 必须**大于**编排内①→②的最大可能间隔（含排队/重试），重叠拉取由 merge 幂等吸收——宁可重叠不可漏；
- **不做状态过滤，全量按时间同步**——关闭态（C/F/B）行随增量返回并经 upsert 更新本地状态（即同步关闭）；加 filter 只留活动态会把关闭信息丢掉；
- ④⑤ 顺序不可颠倒：先 upsert（打本批次号）后收敛（"批次号非本批"判遗漏；若先收敛后 upsert 会把刚插入的行误关）；
- 事务策略建议 batch+stop（对账失败即停，下次操作重拉全量快照自愈）。

### P4 同实例跨 schema 直查（部署级优化，0 开发）

平台库与业务库部署在同一 MySQL 实例时（私有化小客户常见），DDE `sqlQuery` 写跨 schema
join SQL（`平台库.f_flow_node_instance join 业务库.leave_apply`）单条 SQL 完成联合查询——
当前机制已支持（sqlQuery 任意 SELECT），**只需授权该 DataService 账号跨 schema 读权限**。
文档化为"同实例部署优化路径"与自建视图方案，不作为基线能力。

## 5. 关键决策点

### 5.1 主推 P3 而非 P2（2026-08-26 评审修订，已定）

评审指正三点均成立：(a) 快照表字段与现有两表 join 高度重叠（BIZ_KEY≈FLOW_OPT_ID、
BIZ_TYPE≈FLOW_OPT_TAG、BIZ_TITLE≈FLOW_OPT_NAME，增量仅 BIZ_SNAPSHOT）；(b) 平台侧预设的
业务维度**无法满足所有复杂业务查询**——业务规则千变万化，平台猜不全也不该猜，简单场景现有
join+P1 补齐即够、复杂场景只有业务侧自建表才自由；(c) P3 的同步点（创建/提交/状态管理后）
清晰、单实例对账幂等低成本。**P3 能力上限最高（业务任意扩展字段/索引/直连业务表）且平台
复杂度零增加**，升为主推；P2 降级为统一待办中心立项时的可选项。### 5.2 平台库边界论证（针对可选的 P2，保留备用）

"F_DDE_JOB_RUN 是平台主库业务状态唯一例外"的边界针对的是**数据中台治理**（项目业务数据
不进平台库）；`f_flow_task_view` 存的是**流程待办行的业务投影**——与 f_flow_instance 的
flowOptName 同性质（流程引擎为完成自身待办查询职责而持有的业务摘要），业务事实源仍在业务库
（快照不含业务全量字段、以 node_instance+对账为准、可随时从业务库重建）。不破坏边界。

### 5.3 P2 的双写机制说明（如实施 P2 时适用）

本引擎无事件机制（建机制成本高）；主流引擎用事件订阅是因为引擎与业务系统**跨进程**（SOA），
而本引擎的待办生成本来就在平台库事务内——双写零新增基建、无一致性窗口、对账兜底即可。

### 5.4 待确认决策点

1. **P1 的 flowOptId/flowOptTags_in 补齐**：推荐做（零 DDL 一天，简单场景收益直接）——是否纳入首批？
2. ~~P3 对账同步的比对方式~~ 已定（2026-08-26 评审）：**merge upsert + 孤儿置关闭态**
   （按 NODE_INST_ID，存在更新/不存在插入，不在输入中的活动行置 NODE_STATE='F'，不物理删除——
   先删后插会抹掉业务扩展字段，已否决）。
3. **P3 是否需要平台加专用轻组件**（taskSnapshot 只返回待办行标准结构）：复用 viewFlow
   nodeList 过滤（推荐，零开发）还是加专用 optType？
4. **P0 索引清单确认**：六索引（附录 A.1）+ P1 的 (FLOW_OPT_ID, TOP_UNIT)——是否按此执行？

## 6. 实施计划

| 批次 | 内容 | DDL | 工作量 | 依赖 |
| --- | --- | --- | --- | --- |
| **P0 索引治理** | 附录 A.1 索引 + dynamic OR 串执行计划分析与优化 | 索引 | ~1 人日 | 无（可立即） |
| **P1 过滤位补齐** | FLOW_OPT_ID/flowOptTags_in 进待办 SQL 与白名单、UserTask 投影、(FLOW_OPT_ID, TOP_UNIT) 索引 | 索引 | ~1 人日 | 无 |
| **P3a 待办同步编排模板** | "操作后对账同步"片段模板（viewFlow nodeList→filter→sqlWrite 对账 merge）；接入文档（业务表要求：NODE_INST_ID 锚点列）；可选夜间对账模板 | 零（业务库建表） | ~2 人日 | 无 |
| **P3b 示例与验证** | 用一个真实业务场景（如请假）接入模板验证端到端（同步→业务库 join 查询分页）；性能基准 | 零 | ~1 人日 | P3a |
| **P2 平台快照表**（可选） | 统一待办中心立项时按附录 A.2 实施 | 1 表 | ~4 人日 | 产品决策 |
| **P4 文档** | 同实例跨 schema 直查优化路径文档化 | 零 | ~0.5 人日 | 无 |

**执行序：P0 → P1 → P3a → P3b**（P0/P1 平台侧独立收益；P3 主推路径；P2 待产品决策；P4 随手）。

## 7. 测试计划

| 层次 | 重点用例 |
| --- | --- |
| 单元 | 双写时机（生成/完成/回退/迁移/级联删除各路径快照行一致）；对账（孤儿删除/缺失补齐）；JSON 过滤白名单校验 |
| 集成（H2/MySQL） | P1：flowOptId/flowOptTags_in 过滤正确性；P3：同步对账幂等（重跑一致）、关闭已办+新建新待办、业务库 join 查询真分页、夜间对账收敛；万级待办分页性能对比 |
| 契约 | taskList 组件新参数（querySource/bizKey/bizType/bizQuery/updateBizSnapshot）三处契约源同步 |
| 性能基准 | P0 前后 explain 对比；P2 切换前后同数据量分页时延对比（目标：10 万待办 P95 < 500ms） |

## 附录 A：DDL 变更清单

### A.1 P0 索引（在线执行，无表结构变更）

```sql
CREATE INDEX idx_node_todo ON f_flow_node_instance (NODE_STATE, TASK_ASSIGNED, USER_CODE, CREATE_TIME);
CREATE INDEX idx_node_todo_unit ON f_flow_node_instance (NODE_STATE, UNIT_CODE, ROLE_CODE);
CREATE INDEX idx_inst_todo ON f_flow_instance (TOP_UNIT, INST_STATE);
CREATE INDEX idx_inst_opt_tag ON f_flow_instance (FLOW_OPT_TAG, TOP_UNIT);
CREATE INDEX idx_relegate_grantor ON f_role_relegate (GRANTOR, TOP_UNIT);
-- P1：业务主键过滤（待办 SQL 补 FLOW_OPT_ID 条件后生效）
CREATE INDEX idx_inst_opt_id ON f_flow_instance (FLOW_OPT_ID, TOP_UNIT);
```

### A.2 P2 快照表（f_flow_task_view，可选——统一待办中心立项时用）

```sql
CREATE TABLE f_flow_task_view (
  VIEW_ID varchar(32) NOT NULL,
  NODE_INST_ID varchar(32) NOT NULL,
  FLOW_INST_ID varchar(32) NOT NULL,
  FLOW_CODE varchar(32) DEFAULT NULL,
  NODE_CODE varchar(100) DEFAULT NULL,
  NODE_NAME varchar(200) DEFAULT NULL,
  TOP_UNIT varchar(32) NOT NULL,
  APPLICATION_ID varchar(32) DEFAULT NULL,
  USER_CODE varchar(32) DEFAULT NULL,
  UNIT_CODE varchar(32) DEFAULT NULL,
  ROLE_TYPE varchar(10) DEFAULT NULL,
  ROLE_CODE varchar(100) DEFAULT NULL,
  TASK_ASSIGNED varchar(1) DEFAULT NULL,
  GRANTOR varchar(32) DEFAULT NULL,
  NODE_STATE varchar(1) NOT NULL,
  CREATE_TIME datetime DEFAULT NULL,
  DEADLINE_TIME datetime DEFAULT NULL,
  TIMER_STATUS varchar(1) DEFAULT NULL,
  BIZ_KEY varchar(200) DEFAULT NULL COMMENT '业务主键（业务库反查键，等值/IN 过滤）',
  BIZ_TYPE varchar(100) DEFAULT NULL COMMENT '业务类型/单据类型',
  BIZ_QUERY_JSON json DEFAULT NULL COMMENT '业务过滤字段（白名单键，等值/IN）',
  BIZ_TITLE varchar(500) DEFAULT NULL COMMENT '业务标题（待办列表展示）',
  BIZ_SNAPSHOT json DEFAULT NULL COMMENT '业务展示快照（列表行展示免二次查库；非事实源）',
  PRIMARY KEY (VIEW_ID),
  UNIQUE KEY uk_task_view_node (NODE_INST_ID),
  KEY idx_tv_user (TOP_UNIT, USER_CODE, NODE_STATE, CREATE_TIME),
  KEY idx_tv_unit (TOP_UNIT, UNIT_CODE, ROLE_CODE, NODE_STATE),
  KEY idx_tv_biz_key (TOP_UNIT, BIZ_KEY),
  KEY idx_tv_biz_type (TOP_UNIT, BIZ_TYPE, NODE_STATE)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='流程待办快照（平台侧反规范化宽表，以 node_instance 为准+对账兜底）';
```

同步要求：createTables.sql / H2 schema.sql 同步；对账 Job 复用 PlatformTimedTasks 夜间调度
（新增 cron 配置项 `flow-task-view-reconcile-cron`）。
