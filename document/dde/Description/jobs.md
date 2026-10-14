# JobRun 作业编排

所属领域：dde。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

## 1. 三层架构里的位置

数据中台作业调度采用**控制面 / 共享状态表 / 执行面**三层结构。`F_DDE_JOB_RUN` 是平台主库承载作业运行状态的**唯一例外**（其余业务数据仍在各项目库）。

```
┌─────────────── 控制面（locode-background-apis）───────────────┐
│  JobController REST                hub 作业算子（DDE 流程内）  │
│  /dde/job/submit                   jobSubmit / jobDependency  │
│  /dde/job/backfill                 jobRunQuery / jobRunControl│
│  /dde/job/runs/{id}/rerun|cancel   jobContext                 │
└───────────┬───────────────────────────────────┬───────────────┘
            │ 仅写 PENDING / 改状态              │ 仅写 PENDING
            ▼                                     ▼
        ┌──────────────────────────────────────────┐
        │   F_DDE_JOB_RUN   （平台主库 · 唯一例外） │
        │   PENDING→RUNNING→SUCCESS/FAILED/CANCELLED│
        │   dedupeKey 唯一约束 / progress_json      │
        └────────────────────┬─────────────────────┘
                             │ 轮询 listPendingDue + markRunning CAS 抢占
                             ▼
┌─────────────────── 执行面（locode-timed-task-agent）───────────┐
│  JobRunPoller（fixedDelay 5s）→ JobExecutor 线程池异步执行      │
│   ├ callApiForJob：注入 __job_run_id / __job_business_date，   │
│   │                 按 timeoutSeconds 设截止，绑取消令牌        │
│   ├ SUCCESS → markSuccess → triggerDownstream（推下游 UPSTREAM）│
│   ├ FAILED  → markFailed  → scheduleRetry（RETRY，复制断点）   │
│   ├ scanCancellation（5s）：DB 变 CANCELLED → 令牌协作式停止   │
│   └ scanStaleRunning（30s）：超时 RUNNING 回收                 │
└────────────────────────────────────────────────────────────────┘
        注：core 不反向依赖 agent；协议是 DB 状态，不是 HTTP/MQ
```

**关键点**：控制面（`JobController` 和 hub 算子，运行在 `locode-background-apis` 进程或 agent 内的 DDE 流程）**只写 `PENDING`**；执行面（`locode-timed-task-agent` 的 `JobRunPoller` / `JobExecutor`）轮询并用 `markRunning` CAS 抢占后异步执行。两进程通过 `F_DDE_JOB_RUN` 的状态通信，没有反向依赖、没有 MQ。

---

## 2. 5 个算子功能速览

| 算子 (type) | 职责（一句话） | 关键参数 | 读/写 | 典型用途 |
| --- | --- | --- | --- | --- |
| **jobContext** | 作业「自我记忆」：读写自己当前实例的上下文 | `action`(get\|set) `key`(businessDate/runId/watermark/progress/variables.\<name\>) `value` | 读 + 写 | 断点续跑、步骤间传值、读 businessDate/runId |
| **jobSubmit** | 在主库为同租户目标 API 建 PENDING 并立即返回 | `optApiId` `businessDate` `triggerType`(MANUAL\|UPSTREAM) `variables` `requestKey` | 写（建 PENDING） | 手动起头一个作业、流程内触发下游 |
| **jobDependency** | 运行时依赖 sensor：检查或有界等待上游 | `upstreamJobIds` `mode`(check\|wait) `businessDate` `requireAll` `failOnUpstreamError` `timeoutSeconds` `pollIntervalMillis` | 只读（查上游状态） | 流程跑到一半确认上游就绪再继续 |
| **jobRunQuery** | 外部只读查询当前租户的任意 JobRun | `runId` `optApiId` `businessDate` `jobState` `triggerType` `pageNo` `pageSize` `includeProgress` | 只读 | 监控链路、查实例状态 |
| **jobRunControl** | 对当前租户的 JobRun 做 cancel / rerun | `action`(cancel\|rerun) `runId` | 写（改状态/建新 PENDING） | 停掉卡住实例、重跑失败实例 |

### 各算子边界与返回

- **jobContext**（`job-context-v1`）：`businessDate` / `runId` **只读**（由作业执行器经 `callApiForJob` 注入）；`watermark` / `progress` / `variables.<name>` 可读可写，`set` 经 `JobRunManager.updateProgressValue` 写入 `progress_json`（PROGRESS_VERSION 乐观锁）。**仅在作业运行中可用**（上下文里有 `__job_run_id`），普通 API 调用返回错误。`get` 返回行数 0/1，`set` 返回 1。

- **jobSubmit**（`job-submit-v1`）：调 `submitPending`，返回 `{runId, optApiId, jobState, businessDate, triggerType, deduplicated}`。**不调用 agent、不发起 HTTP、不等待执行**。`parentRunId` 自动取自当前作业上下文；`UPSTREAM` 触发类型要求存在 `parentRunId`。去重靠 `dedupeKey` 唯一约束，命中返回**已存在实例**并标 `deduplicated=true`。

- **jobDependency**（`job-dependency-v1`）：返回 `{status, upstreams[]}`，每项 `{optApiId, latestRunId, state, businessDate}`。服务层只产生 4 态：`READY` / `BLOCKED` / `FAILED` / `NOT_FOUND`；`wait` 超时由**算子层**补一个 `TIMEOUT`（见 §6 易混点）。`wait` 把长 poll 切成 50ms 片段以观察取消令牌，deadline 取 `timeoutSeconds` 与上下文剩余执行时间的较小值。

- **jobRunQuery**（`job-run-query-v1`）：返回 `{runs[], count, pageNo, pageSize, hasMore}`。`jobState` / `triggerType` 走白名单；`pageSize` 硬上限 200；`progress` **默认隐藏**，`includeProgress=true` 才返回（仍按 8KiB 截断）。指定 `runId` 不存在或无权访问返回 NOT_FOUND。

- **jobRunControl**（`job-run-control-v1`）：只支持 `cancel` / `rerun`；传入 `pause` / `resume` 返回「当前版本不支持」。`cancel`：取消活动实例（PENDING/RUNNING），终态实例幂等返回 `alreadyTerminal=true`。`rerun`：对**终态**实例创建新 PENDING，**活动实例拒绝**。返回 `{action, alreadyTerminal, runId, optApiId, jobState, businessDate, triggerType}`。

---

## 3. 公共协作机制（理解场景的前提）

5 个算子背后共用 `JobOrchestrationService`（规则层）和 `JobRunManager`（实例读写），与 `JobController` REST 共享同一套提交、依赖、查询、控制规则。

### 3.1 JobOrchestrationService 方法

| 方法 | 作用 | 对应算子 / 入口 |
| --- | --- | --- |
| `requireRunnableApi` | 校验 API 存在、可运行、符合租户/应用边界 | 所有算子前置 |
| `submitPending` | 建 PENDING；dedupe 命中返回旧实例 | jobSubmit、CRON、UPSTREAM、rerun |
| `submitBackfill` | 按业务日期逐日建 BACKFILL PENDING | **REST `/dde/job/backfill`**（非算子） |
| `checkDependency` | 查上游最新运行状态（不声明 DAG） | jobDependency |
| `queryRuns` | 安全分页读取（强制租户过滤） | jobRunQuery、REST `/dde/job/runs` |
| `cancel` | 取消活动实例；终态幂等 no-op | jobRunControl、REST cancel |
| `rerun` | 重跑终态实例；活动拒绝 | jobRunControl、REST rerun |

输入上限（常量）：`MAX_DEPENDENCIES=50`、`MAX_PAGE_SIZE=200`、`MAX_VARIABLES=50`、`MAX_VARIABLE_BYTES=8KiB`、`MAX_REQUEST_KEY_LENGTH=128`、`MAX_PROGRESS_BYTES=8KiB`。

### 3.2 状态机（隐式 CAS）

```
          markRunning(CAS)            markSuccess
 PENDING ───────────────► RUNNING ──────────────► SUCCESS
    │ markFailed/             │ markFailed/
    │ markCancelled           │ markCancelled
    ▼                         ▼
  FAILED                   FAILED
  CANCELLED                CANCELLED

 终态：SUCCESS / FAILED / CANCELLED（无 PAUSED）
 所有 mark* 都校验前置状态，不满足则不生效（隐式 CAS，不会并发覆盖）
```

### 3.3 去重 = dedupeKey 唯一约束（不是状态检查）

**重要**：`submit` 时**不检查**是否已有 PENDING/RUNNING 实例。去重完全靠 `DEDUPE_KEY` 唯一约束（DDL `uk_dedupe_key`）的 `INSERT ... ON DUPLICATE KEY UPDATE RUN_ID = RUN_ID`——命中则保留旧实例、返回 `deduplicated=true`。

默认 `dedupeKey = optApiId | businessDateMillis | triggerType | parentOrRoot | retryAttempt`。因此「同租户/同作业/同 businessDate 是否复用」的答案是：**仅当 dedupeKey 完全一致才命中复用**；若 `triggerType` 不同或传了不同 `requestKey`，即使状态是 PENDING/RUNNING 也会新建。

显式拒绝活动实例（`hasActive`）**只在 `rerun` 路径**用。

### 3.4 triggerType 五值来源

| triggerType | 谁产生 | 说明 |
| --- | --- | --- |
| `CRON` | agent `RunTaskJob`（Quartz） | 定时起头 |
| `MANUAL` | `jobSubmit` 算子 / REST `/submit` | 手动起头 |
| `UPSTREAM` | agent `triggerDownstream` | 上游 SUCCESS 后自动推下游（机制 A） |
| `BACKFILL` | REST `/backfill` → `submitBackfill` | 补数据逐日 |
| `RETRY` | agent `scheduleRetry` | 失败自动重试（按 `retryCount`） |

**注意**：`jobSubmit` 算子只允许 `MANUAL` / `UPSTREAM`；`BACKFILL` 只能走 REST / 服务层，不通过算子发起。

### 3.5 progress_json、取消、stale 回收、RETRY 链

- **progress_json**：`updateProgress` 走 PROGRESS_VERSION 乐观锁（最多 5 次重试）；`updateProgressValue` 单键原子更新，支持 `variables.<name>` 写入子对象。`jobContext set` 走这里。
- **取消是协作式**：控制面写 `CANCELLED` → agent `scanCancellation`（每 5s）翻 `DataOptCancellationToken`（一个 `AtomicBoolean`）→ DDE 引擎在下一个算子检查点 `checkExecutionAllowed()` 抛异常停止。**不是线程硬中断**。
- **stale 回收**：`scanStaleRunning`（每 30s）扫 `BEGIN_TIME` 超过 `jobStaleSeconds`（下限 60s）且不在活动令牌表的 RUNNING，`markFailed` + `scheduleRetry`。**无 lease / workerId**。
- **RETRY 链**：失败后按 `JobConfig.retryCount` / `retryIntervalSeconds` 建 `RETRY` PENDING（带 `NEXT_RETRY_TIME`），**复制失败实例的 progress_json 作为断点**；重试耗尽走 `alertFailure`。

---

## 4. 重点：两种依赖机制

「作业依赖」在本平台有**两条独立机制**，不要混为一谈。

### 机制 A — 配置态·自动 DAG 推模式（UPSTREAM）

依赖**声明**在目标作业的 `OptApiInfo.extProps.job.upstreamDeps`，由 agent 的 `JobExecutor.triggerDownstream` 在上游 SUCCESS 后**自动**提交下游。

```
[A作业] extProps.job = { businessDateExpr:"T-1" }     ← CRON / MANUAL 起头
   │ 起头 → PENDING → 执行 → markSuccess
   ▼
triggerDownstream：全扫 taskType=T 作业，解析各自的 upstreamDeps
   │ B.upstreamDeps 含 A  且  hasSuccessRun(A, T-1) ✓
   ▼
[B作业] 自动 submit(UPSTREAM, parentRunId=A.runId, businessDate=T-1) → PENDING → 执行
   ※ 编排者无需在 B 流程里写任何依赖节点
```

- **多上游 barrier**：`deps.contains(刚成功的上游)` 且 `deps` 中**每个**上游都在同 businessDate + 同租户下 `hasSuccessRun`，才 submit 下游。所以 A+B→C 时，A 先成功**不会**误推 C。
- **跨租户隔离**：下游 `topUnit` 必须与上游一致，否则 `WARN` 跳过。
- **不检测循环依赖**：由作业配置保证无环（MVP）。
- **适用**：稳定的 DAG 链，"上游完成就自动跑下游"。

### 机制 B — 运行时·主动 check/wait sensor（jobDependency）

依赖的**运行时检查/等待**写在 DDE 流程里，用 `jobDependency` 算子主动探测上游就绪状态。它**不重复声明 DAG**（DAG 仍由 `upstreamDeps` 维护），只做 check/wait。

```
[B作业] jobSubmit(MANUAL) / CRON 起头 → PENDING → 执行其 DDE 流程：
   start → jobDependency(mode=wait, upstreamJobIds=[A], businessDate=T-1)
              │ 轮询 checkDependency：等 A 在同 businessDate 下 SUCCESS
              ▼ status=READY
          → B 业务步骤 → results
   ※ "等上游"显式写在 B 流程里
```

- **mode=check**：只查一次，立即返回状态。
- **mode=wait**：在 `timeoutSeconds`（1~300）内有界轮询，期间每 `pollIntervalMillis`（200~10000）检查一次取消令牌。
- **`requireAll`**（默认 true）：true 需全部上游 SUCCESS 才 READY；false 任一 SUCCESS 即 READY。
- **服务层 4 态**：`READY`（全部/任一就绪）/ `BLOCKED`（未就绪但可继续等）/ `FAILED`（上游失败/取消）/ `NOT_FOUND`（上游从未运行）。`TIMEOUT` 是算子在 `wait` 超时时自己补的。
- **适用**：我的流程跑到一半要确认上游就绪再继续的细粒度编排。

### 对比与能否混用

| 维度 | 机制 A（自动推） | 机制 B（sensor） |
| --- | --- | --- |
| 依赖声明位置 | `extProps.job.upstreamDeps`（配置态） | 不声明，由算子参数传入（运行时） |
| 执行方 | agent `triggerDownstream` | DDE 流程内的 `jobDependency` 算子 |
| 是否需在流程里写节点 | **不需要** | 需要 |
| 上游不就绪时 | 下游根本不被 submit | 下游流程等待或报错 |
| 适用 | 稳定 DAG 自动触发编排 | 流程内对上游的精确判断/等待 |

**两者不互相替代，可混用、各司其职**：`upstreamDeps` 管"自动触发编排"（谁成功后自动推谁），`jobDependency` 管"流程内精确等待"（我跑到这里要确认上游）。两者读的是**同一份** `F_DDE_JOB_RUN` 数据。

> 设计依据：行动计划 §2 / 阶段 0 §2 D4（"推模式：上游 JobRun 成功 → agent 自动触发下游，阶段 0 不需要 DDE 侧 sensor 算子"）；阶段 2 §5.2（"`jobDependency` 只实现 check/wait sensor，不重复做配置声明"）。

---

## 5. 依赖编排场景

### 场景 1 — 两级 A→B 串行（机制 A 版 vs 机制 B 版）

**目标**：A 完成后跑 B。

**机制 A 版（配置态自动推）**——无需在 B 流程写节点：

```
配置态：
  A作业 extProps.job = { "businessDateExpr":"T-1" }                 ← CRON 起头
  B作业 extProps.job = { "upstreamDeps":["<optApiIdA>"], "businessDateExpr":"T-1" }

执行链：
  CRON → [A] SUCCESS ──triggerDownstream(barrier: hasSuccessRun A,T-1)──► [B] UPSTREAM 自动 submit → SUCCESS
```

起头也可用 `jobSubmit(optApiId=<A>, triggerType=MANUAL)` 或 REST `/dde/job/submit`。barrier 按 businessDate 对齐（A、B 同一 T-1）。

**机制 B 版（运行时 sensor）**——B 流程内显式等待，样例见 [`flows/scene1b-dependency-wait.json`](../../../locode-platform-core/src/test/resources/dde/jobs/flows/scene1b-dependency-wait.json)：

```
B 作业 DDE 流程：
  start → jobDependency(mode=wait, upstreamJobIds=["<A>"], businessDate=T-1)
              ──status=READY──► [B 业务步骤] → results
B 起头：jobSubmit(MANUAL) 或 CRON
```

关键节点片段：

```json
{"id":"waitUpstream","type":"jobDependency","callParams":{
  "upstreamJobIds":"{{upstreamOptApiIdA}}","mode":"wait","businessDate":"{{businessDate}}",
  "requireAll":true,"failOnUpstreamError":true,"timeoutSeconds":300,"pollIntervalMillis":1000}}
```

**对比与注意**：机制 A 是声明式自动推（B 不感知上游，靠 agent 推，链路稳定时首选）；机制 B 是流程内主动等（B 自己等，适合 B 需要在等待期间做别的事，或条件化触发）。`wait` 最长 300s，超时算子层返回 `TIMEOUT` 报错。

---

### 场景 2 — 多级 A→B→C 流水线 + 多上游 barrier（A+B 都成功才跑 C）

**目标**：A、B 都成功才跑 C。

**机制 A（barrier 在 `triggerDownstream` 自动完成）**：

```
配置态：
  C作业 extProps.job = { "upstreamDeps":["<A>","<B>"], "businessDateExpr":"T-1" }

执行链（barrier）：
  [A] SUCCESS ──┐
                ├── triggerDownstream: deps=[A,B] 全部 hasSuccessRun ✓ ──► [C] UPSTREAM submit
  [B] SUCCESS ──┘
  （A 先成功时检查 C：B 尚未 SUCCESS → 不推 C，等 B）
```

**可选**：在 C 流程开头放一个 `jobDependency(mode=check, requireAll=true)` 做运行时复核（非必需，自动推已保证 barrier），样例见 [`flows/scene2-multi-upstream-barrier.json`](../../../locode-platform-core/src/test/resources/dde/jobs/flows/scene2-multi-upstream-barrier.json)：

```json
{"id":"checkUpstreams","type":"jobDependency","callParams":{
  "upstreamJobIds":"{{upstreamOptApiIdA}},{{upstreamOptApiIdB}}","mode":"check",
  "businessDate":"{{businessDate}}","requireAll":true,"failOnUpstreamError":true}}
```

**注意**：多上游是 `requireAll` 语义（全 SUCCESS）；跨租户的 `upstreamDeps` 会被 `WARN` 跳过；不检测循环，配置须保证无环。

---

### 场景 3 — 补数据（按 businessDate 区间回溯，BACKFILL）

**目标**：对历史日期区间重跑作业。

**机制**：走 REST `POST /dde/job/backfill`，由 `submitBackfill` 按日逐个创建 `BACKFILL` PENDING，**不走 `jobSubmit` 算子**（算子只 MANUAL/UPSTREAM）。

```
REST: POST /dde/job/backfill  { "optApiId":"<A>", "startDate":"2026-07-01", "endDate":"2026-07-03" }
  → submitBackfill 逐日：A@2026-07-01, A@2026-07-02, A@2026-07-03  （BACKFILL PENDING）

若 B.upstreamDeps=[A]：
  A@2026-07-02 SUCCESS → triggerDownstream（按日 barrier）→ B@2026-07-02 自动 submit
  逐日独立推进，互不干扰
```

**注意**：
- 补数据**不改 `upstreamDeps`**，复用日常 DAG 配置，只是触发类型变成 `BACKFILL`。
- `BACKFILL` 的 dedupeKey 含 businessDate，**同日重复 backfill 命中同一实例**（`deduplicated=true`），不会重复建。
- 若 B 依赖 A，**先补完上游 A 全区间、再补 B**（或保证每日 A 先于 B 就绪），否则 B 的 barrier 会因 A 当日未 SUCCESS 而等待。
- `jobRunQuery` 可用 `triggerType=BACKFILL` 过滤这批实例，观察逐日进度。

---

### 场景 4 — 失败重跑：rerun 的边界

**目标**：对失败（或需重跑）的实例重新执行。

**机制**：`jobRunControl(action=rerun, runId=<终态runId>)` 或 REST `POST /dde/job/runs/{id}/rerun`。

```
终态实例 runX (FAILED)
  → jobRunControl(rerun, runId=runX)
  → 校验：runX 是终态 ✓ ；该作业当前无活动实例 (hasActive) ✓
  → 创建新 PENDING runY：triggerType=MANUAL，requestKey="rerun-<uuid>"，parentRunId=null
  → runY 被 Poller 抢占执行 → SUCCESS 后 triggerDownstream 正常推下游
```

**边界**：
- **只有终态**（SUCCESS/FAILED/CANCELLED）才能重跑；**活动实例（PENDING/RUNNING）被拒绝**。
- **新 runId**，不复用旧 runId；triggerType 是 **MANUAL**（不是 UPSTREAM）；**不传 parentRunId**，因此 rerun 链路**不沿 DAG 推回**上游。
- **rerun 不复制 progress**——是干净的新跑，断点不继承（区别于下文 RETRY）。

**rerun vs RETRY（重要区分）**：
- `RETRY` 是失败后 agent **自动**按 `JobConfig.retryCount` 重试（`scheduleRetry`），**复制 progress 作断点**，triggerType=`RETRY`。
- `rerun` 是**人工手动**重跑，干净新跑，不继承断点。

**技术债**：rerun 跨进程存在极窄 TOCTOU 窗口——同进程内已用 JVM `synchronized`（按 `optApiId|topUnit`）消除，但主 API 与 agent 两个 JVM 同时 rerun 同一终态实例、且在 agent 抢占新 PENDING 之前的窗口，仍靠"目标作业幂等写入"兜底。**彻底闭合需为 `F_DDE_JOB_RUN` 增加活动实例唯一约束（当前 DDL 未实施）**。

**注意**：rerun 的新实例是 MANUAL，**不会自动触发下游**（除非它 SUCCESS 后 `triggerDownstream` 正常推）。要重跑整条链，需逐个 rerun 或对该区间重新 backfill。

---

### 场景 5 — 作业内部断点：jobContext 记 watermark/批次，失败续跑

**目标**：长流程失败重试时从断点续跑，不从头开始。

**机制**：流程内用 `jobContext(set watermark/progress/variables.<name>)` 把运行态进度写入 `progress_json`；失败后 `scheduleRetry` **复制 progress_json** 作为重试实例断点，重试时 `jobContext(get)` 读回续跑。样例见 [`flows/scene5-checkpoint-resume.json`](../../../locode-platform-core/src/test/resources/dde/jobs/flows/scene5-checkpoint-resume.json)：

```
长流程：
  start → jobContext(get watermark) ──► [按水位增量处理] ──► jobContext(set watermark) → results
失败 → scheduleRetry 复制 progress_json → 重试实例 get watermark 读回断点，从中断处续跑
```

关键节点片段：

```json
{"id":"loadCheckpoint","type":"jobContext","callParams":{"action":"get","key":"watermark"}}
{"id":"saveCheckpoint","type":"jobContext","callParams":{"action":"set","key":"watermark","value":"{{newWatermark}}"}}
```

**重要 nuance（如实陈述）**：阶段 1 的集成模板（`watermark-increment.json` 等）把**业务水位**放在**项目库** `dmp_sync_checkpoint` 表，用 `sqlWrite` / `sqlQuery` 按 `expected_version` CAS 维护——**没有用 `jobContext` 节点记业务水位**。因此实践中：
- `progress_json`（`jobContext` 写的对象）更适合**断点续跑 / 重试恢复 / 步骤间传值**这类运行态记忆；
- 真正的**业务水位/批次/治理快照**建议放项目库表显式管理（与阶段 1 一致）。
- `jobContext` 仅在作业运行中可用（上下文有 `__job_run_id`）；`businessDate` / `runId` 只读；`rerun` 不复制 progress（断点不继承，仅 RETRY 继承）。

---

### 场景 6 — 监控与人工介入

**目标**：观察链路状态、停掉卡住的实例。

**机制**：用 `jobRunQuery` 查链路、用 `jobRunControl(cancel)` 停实例。样例见 [`flows/scene6-monitor-cancel.json`](../../../locode-platform-core/src/test/resources/dde/jobs/flows/scene6-monitor-cancel.json)：

```
运维流程：
  jobRunQuery(optApiId=<X>, jobState=RUNNING) ──发现 stuckRunId──► jobRunControl(cancel, runId=stuckRunId)

或直接 REST：
  GET  /dde/job/runs?optApiId=<X>&jobState=RUNNING
  POST /dde/job/runs/{stuckRunId}/cancel
```

关键节点片段：

```json
{"id":"query","type":"jobRunQuery","callParams":{"optApiId":"{{targetOptApiId}}","jobState":"RUNNING","pageNo":1,"pageSize":50}}
{"id":"cancel","type":"jobRunControl","callParams":{"action":"cancel","runId":"{{stuckRunId}}"}}
```

**注意**：
- `cancel` 是**协作式**：写 `CANCELLED` → `scanCancellation`（5s）翻令牌 → 引擎在下个检查点停止；**不是硬中断**，已取消不计失败、不重试。
- 终态实例 `cancel` 幂等（`alreadyTerminal=true`）。
- 卡死的 RUNNING 还有 `scanStaleRunning`（30s）自动回收兜底（`markFailed` + `scheduleRetry`）。
- `jobRunQuery` 的 `progress` 默认隐藏，监控断点需 `includeProgress=true`。

---

## 6. 易混点与禁忌

- **jobContext ≠ jobRunQuery**：两者都碰 `progress_json`，但角色不同——
  - `jobContext` 是**向内、读+写、只操作自己当前实例**，需作业上下文（`__job_run_id`），用 `updateProgressValue` 写；用于断点续跑/步骤传值。
  - `jobRunQuery` 是**向外、只读、查任意实例**，不需作业上下文，`progress` 默认隐藏；用于监控/外部查询。

- **两条依赖机制别混为一谈**：`upstreamDeps`（配置态）是"声明谁是上游、给自动推用"；`jobDependency`（运行时）是"查上游就绪没、给流程内等待用"。一个声明、一个查询，可共存。

- **TIMEOUT 是算子层、不是服务层**：`checkDependency` 服务层只返回 READY/BLOCKED/FAILED/NOT_FOUND 四态；`TIMEOUT` 是 `jobDependency` 算子在 `wait` 超时时自己构造的。

- **dedupe 是 dedupeKey、不是状态检查**：`submit` 不看 PENDING/RUNNING，靠 `dedupeKey` 唯一约束；只有 `rerun` 用 `hasActive` 拒绝活动实例。

- **BACKFILL 不走 jobSubmit 算子**：算子只 MANUAL/UPSTREAM；BACKFILL 走 REST `/dde/job/backfill` / `submitBackfill`。

- **pause/resume 不支持**：状态机没有 PAUSED；`jobRunControl` 的 pause/resume 返回"当前版本不支持"；**不要用 cancel 冒充 pause**（cancel 是终态、不可恢复）。

- **取消是协作式、不是硬中断**：经取消令牌在算子检查点停止，不是线程 `interrupt`。

- **jobContext 仅作业运行中可用**：普通 API 调用（无 `__job_run_id`）返回错误。

- **failOnUpstreamError 在算子层生效**：服务聚合层不读它，但 `jobDependency` 算子用它决定 FAILED 时是否报错退出。

- **单 agent 前提（P6）**：不考虑多 agent 协调、不引入 lease / fencing / Exactly-Once。

---

## 7. 跨进程与边界（如实陈述）

- **控制面只写 PENDING，执行面 CAS 抢占**：`JobController` / hub 算子只写 `PENDING`；`JobRunPoller`（`fixedDelay` 默认 5s）拉 `listPendingDue`，`markRunning` SQL 原子抢占（`where JOB_STATE='PENDING'`），抢到的 `JobExecutor` 异步执行。core 不反向依赖 agent。
- **执行入口 `callApiForJob`**：注入 `__job_run_id` / `__job_business_date`，按 `JobConfig.timeoutSeconds` 设执行截止时间，绑定取消令牌。
- **协作式取消 + stale 回收**：`scanCancellation`（5s）+ `scanStaleRunning`（30s，无 lease）。
- **租户隔离在 Orchestration 层强制**：`requireScopedRun` / `isInScope` / `queryRuns` 强制 `topUnit` 过滤；`Manager` 层是底层能力，留给 poller 做全局扫描。

**已知技术债**：
1. **rerun 跨进程 TOCTOU 窄窗口**：同进程 JVM `synchronized` 已消除，跨进程靠幂等兜底；彻底闭合需 `F_DDE_JOB_RUN` 活动实例唯一约束（**当前未实施**）。
2. **全扫描 DAG trigger**：`triggerDownstream` 全表扫 `taskType=T` 作业解析 `upstreamDeps`；不检测循环依赖（配置保证无环）。
3. **CallApiLog 是可丢失诊断通道**：执行明细日志在 ES、异步批量、定时清理；`JobRun` 才是状态/关系数据真源（`JobRun.runId = CallApiLog.runId`）。
4. **DAG 跨租户只 WARN 不报错**：跨租户依赖打 `WARN` 日志跳过，不抛错。
5. **生产平台库迁移未执行**：阶段 2 验收仅在专用 test 库验证。

---

## 附录 A — 5 个算子 callParams 速查（来自 nodeCallParams fixtures）

**jobContext**
| 参数 | 说明 |
| --- | --- |
| `action` | get\|set，默认 get |
| `key` | businessDate \| runId \| watermark \| progress \| variables.\<name\>，必填 |
| `value` | 写入值（表达式），仅 set 时必填 |

**jobSubmit**
| 参数 | 说明 |
| --- | --- |
| `optApiId` | 目标作业 API ID（必填） |
| `businessDate` | yyyy-MM-dd，可选；省略按目标 JobConfig 解析 |
| `triggerType` | MANUAL 或 UPSTREAM，默认 MANUAL |
| `variables` | 初始变量 JSON 对象，最多 50 键、8KiB，不放凭据 |
| `requestKey` | 显式幂等请求键，可选，最长 128 字符 |

**jobDependency**
| 参数 | 说明 |
| --- | --- |
| `upstreamJobIds` | 上游 API ID，CSV 或数组，最多 50 个 |
| `businessDate` | 业务日期，可选；省略取当前 JobRun businessDate |
| `mode` | check 只查一次 或 wait 有界等待 |
| `requireAll` | 是否全部 SUCCESS，默认 true |
| `timeoutSeconds` | wait 超时 1~300 秒 |
| `pollIntervalMillis` | 轮询间隔 200~10000 毫秒 |
| `failOnUpstreamError` | 上游失败/取消是否报错，默认 true |

**jobRunQuery**
| 参数 | 说明 |
| --- | --- |
| `runId` | 精确 JobRun ID，可选 |
| `optApiId` | 作业 API ID 过滤，可选 |
| `businessDate` | 单日业务日期过滤，可选 |
| `jobState` | PENDING/RUNNING/SUCCESS/FAILED/CANCELLED CSV |
| `triggerType` | CRON/MANUAL/UPSTREAM/BACKFILL/RETRY CSV |
| `pageNo` | 页码从 1 开始，默认 1 |
| `pageSize` | 默认 20，最大 200 |
| `includeProgress` | 默认 false；显式开启仍限制 progress 大小 |

**jobRunControl**
| 参数 | 说明 |
| --- | --- |
| `runId` | 目标 JobRun ID（必填） |
| `action` | cancel 取消活动实例，或 rerun 重跑终态实例 |

---

## 附录 B — triggerType 对照

| triggerType | 产生方 | jobSubmit 算子是否可指定 |
| --- | --- | --- |
| CRON | agent `RunTaskJob`（Quartz） | 否 |
| MANUAL | `jobSubmit` 算子 / REST `/submit` | 是（默认） |
| UPSTREAM | agent `triggerDownstream`（推模式） | 是（需 parentRunId） |
| BACKFILL | REST `/backfill` → `submitBackfill` | 否（仅 REST） |
| RETRY | agent `scheduleRetry` | 否（agent 内部） |

---

## 附录 C — 状态机

```
          markRunning(CAS)            markSuccess
 PENDING ───────────────► RUNNING ──────────────► SUCCESS   (终态)
    │  markFailed/             │  markFailed/
    │  markCancelled           │  markCancelled
    ▼                          ▼
  FAILED (终态)              FAILED (终态)
  CANCELLED (终态)           CANCELLED (终态)

 无 PAUSED 状态；pause/resume 不支持。
 所有转移校验前置状态，不满足不生效（隐式 CAS）。
 终态实例的任何后续 UPDATE 都不会生效。
```
