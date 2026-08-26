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

## 4. 总体设计：分层路线（P0→P4，按投入递增）

> 总纲：**先治索引（P0 无争议），再按场景选冗余方向**——轻过滤走 P1（扩展业务摘要字段），
> 复杂过滤/大分页走 P2（平台侧待办快照表，主推）；业务列表页为主的产品形态走 P3（业务侧
> 冗余流程状态）；同实例部署加 P4 直查优化。P0 与 P1/P2/P3 不互斥，P2 是能力上限最高的主推方案。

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
```

配套：分析 dynamic 待办 OR 串的执行计划，必要时改 `(unit_code, role_code) IN` 直积形式；
union 查询的 count 合并保留但受益于索引。

### P1 业务摘要扩展（轻冗余，适合过滤字段少且稳定的场景，~2 人日）

扩展现有 flowOpt 模式——不建新表，把少量业务过滤字段写入流程实例：

- `f_flow_instance` 加 **`BIZ_FIELDS json`** 列（MySQL JSON；展示快照 + 查询字段同存）；
- 写入通道复用 create/submit 的 options（`bizFields` 参数，DDE createFlow/submitFlow 组件透传）；
- 过滤支持：`JSON_EXTRACT` 等值/范围（MySQL 8 函数索引可建生成列），白名单键校验；
- 待办 SQL 加 JSON 过滤段（与 flowOptTag 同款条件段模式）；投影带出 bizFields 供场景 B 展示。

**能力边界**：适合"过滤字段 ≤ 3 个且业务侧愿意在创建/变更时写摘要"；JSON 过滤无索引兜底时
退化为 P0 索引 + 过滤。不适合多字段任意组合过滤与大数据量。

### P2 平台侧待办快照表（主推方案，自建高性能待办表，~4 人日）

对应国内主流实践与 Camunda 物化视图思想，**同步机制升级为引擎内同事务双写**（比
TaskListener 事件更简单且无一致性窗口）：

**表设计（平台库，DDL 见附录 A）**：`f_flow_task_view`——待办行的反规范化宽表：

| 字段组 | 字段 | 来源 |
| --- | --- | --- |
| 主键/关联 | VIEW_ID(PK)、NODE_INST_ID(uniq)、FLOW_INST_ID、FLOW_CODE、NODE_CODE/NODE_NAME | 待办生成时写入 |
| 办理维度（可索引） | TOP_UNIT、APPLICATION_ID、USER_CODE、UNIT_CODE、ROLE_CODE/ROLE_TYPE、TASK_ASSIGNED、GRANTOR | 节点实例冗余 |
| 节点状态 | NODE_STATE、CREATE_TIME、DEADLINE_TIME、TIMER_STATUS | 节点实例冗余 |
| **业务维度（可索引）** | **BIZ_KEY（业务主键，等值/IN）**、**BIZ_TYPE（业务类型）**、**BIZ_QUERY_JSON（其余过滤字段 JSON）**、BIZ_TITLE（展示标题）、BIZ_SNAPSHOT（展示快照 JSON，场景 B 免二次查库） | 创建/提交时业务传入 |
| 索引 | (TOP_UNIT, USER_CODE, NODE_STATE, CREATE_TIME)、(TOP_UNIT, UNIT_CODE, ROLE_CODE, NODE_STATE)、(TOP_UNIT, BIZ_KEY)、(TOP_UNIT, BIZ_TYPE, NODE_STATE) | — |

**同步时机（引擎事务内，无事件机制依赖）**：
- **待办生成**：`submitToNextOptNode` 创建节点实例处（含多实例展开、子流程）插入快照行；
- **待办消失**：节点完成/关闭/回退/迁移（`closeNodeInstanceInside`/`updateNodeInstWithStateCheck`
  成功后）删除快照行；`deleteFlowInstById` 级联清理；
- **业务摘要刷新**：提交时 options 携带 bizFields 更新快照（与 flowOptName 刷新同点位）；
- 双写与待办变更**同事务**——崩溃即同崩溃，无最终一致窗口（优于 Camunda 事件订阅模式）；
  快照行仅是投影，**以 node_instance 为准的定时对账**兜底（复用 FlowDataCleanupServiceImpl
  夜间 Job：孤儿快照删除 + 缺失快照补齐，对账差异告警）。

**查询入口**：
- 新 DAO 查询 `f_flow_task_view` 单表（业务过滤=普通列 + JSON_EXTRACT，数据库侧真分页真排序）；
- taskList 组件（REST `/flow/task` 与 DDE taskList）加 `querySource=snapshot` 参数（默认
  保留原行为，按应用灰度切换）；**taskList 组件新增 bizKey/bizType/bizQuery queryParams 键**；
- 场景 C 统计：单表 group by，直接复用统计白名单机制。

**业务接入方式**：创建流程（DDE createFlow）时传 `bizKey/bizType/bizQuery/bizTitle/bizSnapshot`
（组件参数透传）；业务数据变更需刷新摘要时由业务编排显式调新增的 DDE 组件动作
`taskManager optType=updateBizSnapshot`（或 submitFlow 时顺带刷新）。

### P3 业务侧冗余流程状态（反向冗余，业务列表页形态，~1.5 人日 + 业务配合）

业务表加流程状态列（PROC_INST_ID、TASK_STATE、ASSIGNEE、NODE_NAME），由业务应用在流程
回调（DDE 编排监听节点提交/到达事件，或主动轮询 flowQuery）时更新——对应 Camunda 7 SOA
"业务系统自建 task list"模式。

- 平台侧工作：把"提交后回写业务表状态"做成**编排模板**（复用 M1.3 水位增量模板思路）+
  文档；提供流程状态变化的通知（审批方案的 noticeType=R 结果通知可复用）；
- 适用：业务系统的列表页以业务表为主体（常见 ERP 形态），待办只是列表的一个筛选；
- 不适合平台统一待办中心形态（要每个业务表都改）。

### P4 同实例跨 schema 直查（部署级优化，0 开发）

平台库与业务库部署在同一 MySQL 实例时（私有化小客户常见），DDE `sqlQuery` 写跨 schema
join SQL（`平台库.f_flow_node_instance join 业务库.leave_apply`）单条 SQL 完成联合查询——
当前机制已支持（sqlQuery 任意 SELECT），**只需授权该 DataService 账号跨 schema 读权限**。
文档化为"同实例部署优化路径"与自建视图方案，不作为基线能力。

## 5. 关键决策点

### 5.1 主推 P2 而非 P1/P3 的理由（已定）

- P1 上限低（少量字段 + JSON 过滤索引受限），解决不了"任意业务字段组合过滤 + 大分页"；
- P3 要每个业务表配合改结构，与平台统一待办中心（产品缺口 #1）方向相悖——但作为编排模板
  保留给业务列表页形态；
- P2 一次投入解决 A/B/C 三场景（过滤分页/展示快照/统计），同步机制利用引擎事务内双写（比
  主流引擎的事件订阅更简单更强一致），是能力上限与实现成本的平衡点。

### 5.2 平台库边界论证（已定）

"F_DDE_JOB_RUN 是平台主库业务状态唯一例外"的边界针对的是**数据中台治理**（项目业务数据
不进平台库）；`f_flow_task_view` 存的是**流程待办行的业务投影**——与 f_flow_instance 的
flowOptName 同性质（流程引擎为完成自身待办查询职责而持有的业务摘要），业务事实源仍在业务库
（快照不含业务全量字段、以 node_instance+对账为准、可随时从业务库重建）。不破坏边界。

### 5.3 为什么用同事务双写而非事件订阅（已定）

本引擎无事件机制（建机制成本高）；主流引擎用事件订阅是因为引擎与业务系统**跨进程**（SOA），
而本引擎的待办生成本来就在平台库事务内——双写零新增基建、无一致性窗口、对账兜底即可。

### 5.4 待确认决策点

1. **taskList 默认查询源切换**：snapshot 就绪后默认切快照表（推荐，性能即达）还是长期保留
   双入口按参数切换（保守）？
2. **BIZ_QUERY_JSON 的过滤深度**：只支持等值/IN（推荐，可加函数索引生成列）还是支持范围/
   like（实现复杂，JSON 无索引场景退化）？
3. **P1 是否实施**：P2 已覆盖 P1 能力（BIZ_KEY/BIZ_TYPE 即结构化过滤位）——P1 可**不做**
   （推荐），或作为"不改表结构的轻量过渡"先行？
4. **对账 Job 的频率**：每日夜间（推荐）还是每小时？

## 6. 实施计划

| 批次 | 内容 | DDL | 工作量 | 依赖 |
| --- | --- | --- | --- | --- |
| **P0 索引治理** | 附录 A.1 六索引 + dynamic OR 串执行计划分析与优化 | 索引 | ~1 人日 | 无（可立即） |
| **P2a 快照表与双写** | f_flow_task_view 建表（附录 A.2）；引擎双写（生成插入/完成删除/摘要刷新/级联清理）；对账 Job | 1 表+索引 | ~2.5 人日 | 无 |
| **P2b 查询入口与组件** | 快照表 DAO 查询（真分页/排序/JSON 过滤）；taskList 组件 querySource/bizKey/bizType/bizQuery 参数（REST+DDE 契约三源同步）；updateBizSnapshot 动作 | 零 | ~1.5 人日 | P2a |
| **P2c 切换与回归** | 集成测试（双写一致性/对账/三场景查询）；默认源切换决策执行 | 零 | ~1 人日 | P2b |
| **P3 编排模板**（可选） | "业务表回写流程状态"模板 + 文档 | 零 | ~1.5 人日 | 可独立 |
| **P4 文档** | 同实例跨 schema 直查优化路径文档化 | 零 | ~0.5 人日 | 无 |

**执行序：P0 → P2a → P2b → P2c**（P0 独立收益先行；P1 建议不做，P2 全覆盖；P3/P4 按需）。

## 7. 测试计划

| 层次 | 重点用例 |
| --- | --- |
| 单元 | 双写时机（生成/完成/回退/迁移/级联删除各路径快照行一致）；对账（孤儿删除/缺失补齐）；JSON 过滤白名单校验 |
| 集成（H2/MySQL） | 场景 A：bizKey+bizType+user 联合过滤真分页（结果与内存对接一致）；场景 B：快照展示免二次查库；场景 C：单表 group 统计；崩溃注入对账收敛；万级待办分页性能对比 |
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
```

### A.2 P2 快照表（f_flow_task_view）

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
