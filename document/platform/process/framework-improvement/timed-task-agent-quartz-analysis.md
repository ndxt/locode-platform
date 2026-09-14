# locode-timed-task-agent 调度实现分析

## 实施状态

本轮已在 `locode-timed-task-agent` 中完成以下改造：

- 移除 `TaskSchedulers` 对 `QuartzJobUtils` 的依赖，直接使用 Quartz API；
- 使用 Agent 专属的 Job/Trigger Group，只清理本 Agent 管理的任务；
- 移除全局 MD5 快捷返回，改为每轮逐项对账数据库期望状态和 Scheduler 实际状态；
- 空 Cron 会删除本地任务，非法 Cron 会记录错误并停用本地任务；
- 单个任务同步失败不会阻断其他任务，下一轮会自动重试；
- 更新 Cron 时显式使用不补执行错过周期的 misfire 策略；
- JobDataMap 只保存 `taskApiId`，不再传递完整 `OptApiInfo` 对象。

本轮暂未修改平台公共模块中的 `QuartzJobUtils`、`AbstractQuartzJob`。Agent 的组件扫描已排除平台核心 Controller，仅保留 Agent 自身的心跳 Controller；核心 Service、DAO 和配置类仍由扫描提供。

## 1. 结论

`locode-timed-task-agent` 的职责是：按照 Agent 的分片配置查询后台定时任务，动态创建、更新、删除本地 Quartz 任务，然后调用后台 API 执行任务。它并不是一个通用的任务编排平台。

在这个场景下，移除 `QuartzJobUtils` 的工作量不大，预计只涉及 `TaskSchedulers` 一个主要类和少量测试/文档调整。可以直接使用 Quartz 的 `JobKey`、`TriggerKey`、`JobDetail`、`CronTrigger` 等 API，并且能够解决已经发现的大部分工具类问题。

但是，是否移除 `QuartzJobUtils` 不是当前最重要的风险。当前 Agent 仍有几个会影响任务同步正确性的严重问题，应优先修复。

## 2. 移除 QuartzJobUtils 的工作量

### 2.1 当前使用范围

Agent 对 `QuartzJobUtils` 的使用集中在：

- `TaskSchedulers` 中注册 `RunTaskJob`；
- 创建或更新 Cron 任务；
- 删除任务。

当前任务类型只有一个：`RunTaskJob`。JobDataMap 只需要传递 `taskApiId`，不需要通用的字符串类型注册机制，也不需要 `JavaBeanJob`、`CallProcessJob` 等能力。

### 2.2 预计改动范围

可以在 `TaskSchedulers` 内增加四个私有方法：

```text
createTask(OptApiInfo)
replaceTask(OptApiInfo)
deleteTask(TriggerKey)
```

实现逻辑直接使用 Quartz API：

1. 根据 `optApiId + moduleId` 构造 `JobKey` 和 `TriggerKey`；
2. 创建 `JobDetail`，Job Class 固定为 `RunTaskJob.class`；
3. 创建 `CronTrigger`，JobDataMap 只保存 `taskApiId`；
4. 新任务使用 `scheduler.scheduleJob(jobDetail, trigger)`；
5. 已有任务使用 `scheduler.rescheduleJob(triggerKey, trigger)`；
6. 删除时使用 `scheduler.deleteJob(jobKey)`，并做好不存在时的幂等处理。

因此，移除工具类不是大规模重构，属于低到中等工作量。它不会改变 Agent 的业务流程，只会把一个过于通用且存在缺陷的静态封装，收敛为 Agent 自己的专用调度逻辑。

## 3. 移除后可以解决的问题

### 3.1 不再需要静态任务类型注册

当前代码需要：

```java
QuartzJobUtils.registerJobType("task", RunTaskJob.class);
```

Agent 实际只有一个任务类，直接传入 `RunTaskJob.class` 更清晰，也避免全局静态注册表带来的：

- 初始化顺序依赖；
- 多 ApplicationContext 之间的状态污染；
- 重复注册静默覆盖；
- 测试之间互相影响。

### 3.2 可以正确控制 JobDetail 和 Trigger

`QuartzJobUtils.createOrReplaceCronJob` 在发现 Trigger 已存在时，只替换 Trigger，没有替换 JobDetail。这样会导致：

- Job Class 不能真正变更；
- JobDetail 中的旧参数可能残留；
- JobKey 和 TriggerKey 被强制设计为同名同组。

当前 Agent 的 Job Class 固定为 `RunTaskJob`，这个问题暂时不明显，但直接在 Agent 内操作 Quartz 后，可以明确规定任务模型，并避免通用工具的隐式行为。

### 3.3 可以让删除逻辑幂等

当前工具类删除任务时依次执行 `pauseTrigger`、`unscheduleJob`、`deleteJob`。当 Trigger 已经不存在时，删除可能直接失败。

Agent 的刷新过程应该把“删除不存在的任务”视为成功，直接通过 JobKey 删除，或先使用 `checkExists` 判断。

### 3.4 可以明确异常和参数校验

当前工具类对非法 Cron 表达式会静默返回；未知 Job 类型也可能在较晚阶段才以空指针形式失败。

Agent 内部可以明确约束：

- `taskCron` 为空时跳过或记录配置错误；
- Cron 非法时记录任务 ID 和表达式；
- 创建/更新失败不更新同步指纹；
- 参数只保存 String 类型的 `taskApiId`。

## 4. 当前仍然存在的严重问题

### 4.1 同步指纹更新时机错误，可能导致失败后不再重试

当前 `refreshTask()` 先调用 `isEqualMd5(list)`。`isEqualMd5` 在发现配置变化时，会立即把新的 MD5 写入 `this.taskMd5`，之后才开始创建、更新和删除 Quartz 任务。

如果中途某个任务操作失败：

1. 数据库配置已经对应新的 MD5；
2. 内存中的 `taskMd5` 也已经是新的 MD5；
3. 下一次刷新发现 MD5 相同，直接返回；
4. 失败的任务不会自动重试。

这是当前最严重的问题之一，可能导致任务长期没有被创建、更新或删除。

建议：

- 先计算配置指纹，但不要立即提交为当前成功指纹；
- 完成全部同步后，再更新 `taskMd5`；
- 或者按任务逐个同步，并用任务级状态记录失败项；
- 只要存在同步失败，下一轮必须重试。

### 4.2 Cron 被清空或配置非法时，旧任务可能继续执行

创建、更新循环会直接跳过 `taskCron` 为空的任务：

```java
if (StringUtils.isBlank(apiInfo.getTaskCron())) {
    continue;
}
```

但后面的删除循环仍然会把这个任务视为“存在”，所以原来的 Trigger 不会被删除。结果是后台已经清空了 Cron，Agent 中的旧任务仍继续执行。

另外，`QuartzJobUtils` 遇到非法 Cron 时会静默返回，调用方不会收到异常；而同步指纹已经提前更新，下一轮也不会重试。

建议：

- 明确约定空 Cron 表示停用任务，并删除已有 Job/Trigger；
- 非法 Cron 必须记录任务 ID、表达式并让本轮同步失败；
- 同步失败时不能提交新的成功指纹。

### 4.3 任务列表为空时会清理所有 Trigger

位置：`TaskSchedulers.refreshTask()` 的空列表分支。

当数据库查询返回空列表时，当前代码会删除 Scheduler 中所有 Trigger。这个行为只有在“该 Scheduler 完全由本 Agent 独占”时才安全。

如果未来同一个 Scheduler 被其他组件使用，或者存在残留的非 Agent 任务，会被误删。

建议：

- 为 Agent 的任务使用固定 Trigger Group，例如 `timed-task-agent`；
- 只查询和删除自己的 Group；
- 不要使用 `GroupMatcher.anyTriggerGroup()` 清理全部任务。

### 4.4 MD5 快捷判断不能发现本地 Scheduler 状态漂移

当前指纹包含：

```text
optApiId + moduleId + taskCron
```

对于当前“Quartz 只保存任务 ID，执行时重新读取数据库配置”的模型，这三个字段基本能够表达期望的调度状态。但只比较数据库列表的 MD5，不能发现 Scheduler 自身的状态变化。例如：

- 某个 Job/Trigger 被意外删除；
- 某次局部操作失败；
- JobDataMap 被错误修改；
- Trigger 类型或关联的 JobKey 不正确。

只要数据库配置没有变化，下一轮刷新就会直接返回，不会重新校验实际 Scheduler 状态。

另外，当前指纹直接连续拼接字段，没有长度或分隔符，不同字段组合理论上可能产生相同的原始字符串。建议使用带字段名/长度的稳定序列化格式，或者不再依赖全局 MD5，而是逐项比较期望状态与实际状态。

### 4.5 使用 `apiInfo.getModuleId()` 作为 Trigger Group，需要确认其稳定性

当前 TriggerKey 是：

```java
TriggerKey.triggerKey(apiInfo.getOptApiId(), apiInfo.getModuleId())
```

如果模块 ID 发生变化，旧任务会被视为不存在，新任务会被创建。当前代码已经把 `moduleId` 纳入指纹，并在下一步清理旧 Trigger，逻辑基本正确。

但前提是 `moduleId` 非空且稳定。如果可能为空或变化频繁，建议使用固定 Group，把模块 ID 作为 JobDataMap 或任务元数据保存。

### 4.6 删除、更新和 Quartz 执行之间没有统一的同步策略

刷新线程可能正在执行：

- 删除某个 Trigger；
- 重排某个 CronTrigger；
- 同时 Quartz 正好触发该任务。

Quartz 通常可以处理这种情况，但业务上需要明确：

- 已经开始执行的任务是否允许继续；
- 删除任务是否只影响下一次触发；
- Cron 修改时是否允许立即触发一次。

当前 Agent 的本地 `runningTask` 只保护同一个 Agent 内的任务执行，不负责配置同步与 Quartz 操作之间的事务一致性。

### 4.7 单 Agent 本地并发控制仍然有生命周期风险

当前 `RunTaskJob` 使用：

```java
ConcurrentHashMap<String, AtomicBoolean>
```

并在执行结束后移除锁。这种做法可以防止同一个 Agent 内部同一任务重叠执行，但需要注意：

- 如果进程崩溃，锁会随进程消失，这是可以接受的本地锁语义；
- 如果一个任务被删除后又以相同 ID 快速重建，旧执行和新执行之间可能存在业务重叠；
- `runOptApi.callApiFromAgent` 如果内部异步返回，本地锁会过早释放；
- 该 Map 是静态的，多个 Spring Context 或测试场景之间会共享状态。

在当前“多 Agent 分片互斥、任务不会迁移”的前提下，不需要跨 Agent 锁，也不需要 `@DisallowConcurrentExecution`。但应确认 `callApiFromAgent` 是同步完成后才返回。

### 4.8 任务执行失败目前不会触发 Quartz 重试

`RunTaskJob` 捕获 `RuntimeException` 后返回 `false`。`AbstractQuartzJob` 收到 `false` 只会调用 `onError`，不会向 Quartz 抛出 `JobExecutionException`。

因此 Quartz 会把这次 Job 执行视为已经完成，而不是失败重试。

这不一定是错误，取决于业务要求：

- 如果失败由后台 API 自己记录和重试，当前行为可以接受；
- 如果需要 Quartz 重试，就应该抛出 `JobExecutionException`，并明确是否 `refireImmediately`。

### 4.9 Agent 组件扫描范围

原实现使用：

```java
@SpringBootApplication(scanBasePackages = "net.locode.platform")
```

这会把平台核心模块中的大量 Controller 一起注册进 Agent。当前实现已经在平台包扫描时排除 `@Controller`（包括 `@RestController`），而 Agent 自己的心跳 Controller 仍通过默认包扫描注册。核心 Service、DAO 和配置类继续保留。

这种改法符合 Agent 只有心跳 Web 接口的定位，同时避免一次性重构核心 Service 的依赖关系。后续仍可以进一步把扫描范围从“排除 Controller 的平台包扫描”收敛为明确的配置模块导入。

## 5. 是否应该移除 QuartzJobUtils

本次已按两阶段完成 Agent 内部改造；平台公共 `QuartzJobUtils` 是否继续保留，仍可由其他模块单独决定。

### 第一阶段（已完成）：Agent 内部专用调度器

可以移除 Agent 对 `QuartzJobUtils` 的依赖，只在 `TaskSchedulers` 中封装少量私有方法：

- `createOrUpdateTask`
- `deleteTask`
- `buildTaskJobDetail`
- `buildCronTrigger`

这一步工作量可控，能直接解决静态注册、通用参数、静默失败、删除非幂等等问题。

### 第二阶段（已完成）：修复同步流程

本轮已完成：

1. 同步指纹只有在全部任务同步成功后才更新；
2. 空 Cron 时删除旧任务，非法 Cron 时让同步明确失败；
3. 只清理 Agent 自己的 Trigger Group；
4. 明确任务删除和正在执行任务之间的行为；
5. 确认执行失败是否需要 Quartz 重试；
6. 补充任务创建、更新、删除失败后的下一轮重试机制。

## 6. 推荐的目标模型

```text
数据库任务配置
       │
       ▼
TaskSchedulers 定时刷新
       │
       ├── 计算期望任务集合
       ├── 读取 Agent 专属 Trigger Group
       ├── 创建缺失任务
       ├── 更新 Cron 或 JobDataMap
       ├── 删除已失效任务
       └── 完成本轮同步对账，失败任务留待下一轮重试
       │
       ▼
Quartz Scheduler
       │
       ▼
RunTaskJob(taskApiId)
       │
       ▼
RunOptApi.callApiFromAgent()
```

目标模型中，Quartz 只负责本地触发，数据库负责任务配置，Agent 分片配置负责决定哪些任务属于当前 Agent，`RunTaskJob` 负责执行单个任务。跨 Agent 的互斥机制不属于当前场景的必要组成部分。

## 7. 最终建议

当前没有必须立即推倒重来的问题，现有架构可以继续演进。本轮已经修复“同步指纹提前更新导致失败不重试”和“Cron 清空后旧任务不删除”；“清理所有 Trigger”也已限制为 Agent 专属任务组。

移除 `QuartzJobUtils` 的工作量符合预期，适合当前 Agent 的单一任务类型场景。后续可单独评估是否继续保留该公共工具类供其他模块使用。
