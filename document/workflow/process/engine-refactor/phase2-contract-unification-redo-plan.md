# 工作流 Phase 2 重做方案：命令与查询契约统一

> 编写日期：2026-07-24
>
> 基线 commit：`9bfea59f`（已提交的 Phase 0/1 修复）
>
> 关联文档：
> - [`workflow-engine-code-review-and-refactoring-plan.md`](./workflow-engine-code-review-and-refactoring-plan.md)（总评审与分阶段计划）
> - [`todolist.md`](./todolist.md)（工作记录）
>
> 状态：**待确认，确认后执行**。本文不含已完成的实现，只定义方案与执行步骤。

## 1. 背景与目的

总计划的 Phase 2 目标是「统一命令和查询契约（重构起点）」：消除字符串 `Map`/`JSONObject`
带来的隐式协议，把归属字段（`topUnit`/`applicationId`）从可写业务字段改为上下文派生字段。

前期由 codex 推进了一半，在 `workflow/commons` 下新增了 13 个类（一批 `*Command`、
`WorkflowExecutionContext`、`WorkflowQueryCondition` 等），并改动了 3 个 Service 接口、
3 个实现、2 个 Controller、6 个 DDE Operation。复核后判断：**查询侧方向正确，命令侧
引入了大量冗余包装类，且与计划的多条原则冲突**。同时核查发现 Phase 0/1 仍有若干缺口
未关闭。

本文档定义：

1. Phase 0/1 核查结论（决定是否具备进入 Phase 2 的前提）；
2. Phase 2 的纠正方案（删壳、保留类型化查询、`ExecutionContext` 作为守卫参数）；
3. 分阶段执行步骤（回退 → 补缺口 → 重做 → 验证）。

## 2. Phase 0/1 核查结论

核查对象：当前工作区代码（已提交的 `083b0e8b` + `9bfea59f`，以及部分未提交改动）。
核查基准：计划第 5 节的缺陷描述与第 9.1 节的验收标准。**Phase 1 只要求"关闭可观察的
行为/数据/查询错误"，不要求完整重构。**

### 2.1 P0（Phase 0）

| 缺陷 | 状态 | 关键证据 | 缺口 |
| --- | --- | --- | --- |
| 5.1 租户条件可被覆盖 | ✅ 已关闭 | `FlowManagerController`/`FlowTaskController`/`ViewFlowController`/`FlowDefineController`/`FlowEngineController` 全部改为可信实体强制 `put`/`set` 覆盖；全仓 `putIfAbsent("topUnit"…)` 零命中；`FlowOptAuthUtil.assertPermission` 附带"当前用户属于该 topUnit"校验；DAO SQL `WHERE a.TOP_UNIT = :topUnit` 兜底 | 无 |
| 5.2 DDE 租户/实体归属 | ✅ 已关闭 | `WorkflowDdeTenantGuard`（`requireTopUnit`/`assertFlow`/`assertNode`）覆盖空租户拒绝、实体租户一致、节点-流程归属一致；11 个 Operation 全部接入或等价实现；`CreateFlowOperation` 的 `workTeam`/`flowOrganize` NPE 已用 null 检查消除 | 无 |
| 5.3 RoleRelegate 字段漂移 | ✅ 已关闭 | PO(`relegateId`/`relegateStatus`/`lastUpdator`/`lastUpdateTime`) 与 DAO 排序/查询、Service 保存/更新、待办委托 SQL 全链路一致；委托 SQL 已约束 `g.TOP_UNIT=a.TOP_UNIT` 且 `RELEGATE_STATUS='T'` | 无 |
| 5.4 任务迁移 | ⚠️ 部分关闭 | 见 §2.3「关键发现」 | 见下 |
| 5.5 列表参数重复解析 | ✅ 已关闭 | `OptNodeParamUtil.getStringListParam` 改为 `null`/`JSONArray`/`Collection`/`标量` 四分支互斥 | 无 |
| 5.6 定义创建/发布/复制 | ⚠️ 部分关闭 | 自赋值、发布字段复制源对象、`getFlowInfo` 吞异常、复制 `sourceId` 顺序均已修复 | 并发发布只加了 `synchronized` 单机锁，缺 DB 唯一约束（`FLOW_CODE+FLOW_VERSION`）+ 冲突重试，集群部署下仍可能重号 |
| 5.7 版本迁移遗留 SQL | ✅ 已关闭 | `upgradeFlowVersion` SQL 全部改用 `f_flow_node_instance`/`f_flow_node_info`/`f_flow_instance`/`FLOW_VERSION`；全仓 `WF_NODE_INSTANCE` 等遗留表名零命中 | 无 |

### 2.2 P1（Phase 1）

| 缺陷 | 状态 | 关键证据 | 缺口 |
| --- | --- | --- | --- |
| 5.8 状态变更规则 | ⚠️ 部分关闭 | 新增状态白名单 `MANAGED_FLOW_STATES`/`MANAGED_NODE_STATES`；`updateInstanceState`/`updateNodeInstState`/`updateFlowState` 入口校验合法值；`stopInstance` 拒重复终止；`executeStateChange` 统一入口 | `updateFlowState` 走的批量 SQL（`NodeInstanceDao.updateNodeStateById`）只过滤 `NODE_STATE='N'`，PAUSE/SUSPEND 节点不联动，与 `stopInstance`/`updateInstanceState` 的循环联动规则不一致；底层返回语义仍混杂 |
| 5.9 删除依赖不完整 | ✅ 已关闭 | `cleanupFlowInstance` 在同一事务清理 FlowEvent/FlowWarning/FlowVariable/FlowOrganize/FlowWorkTeam/FlowStage/NodeInstance/FlowInstance；`deleteFlowInstByIds` 标注 `@Transactional` | 无 |
| 5.12 DAO 查询契约 | ⚠️ 部分关闭 | `:nodeName_in`/`:nodeNames_in` 拼写已统一 | **`listUserStaticTask`/`listUserGrantorTask`/`listUserCompleteTasks`/`listUnitTask` 等 UserTask 查询未强制必填 topUnit，无 topUnit 时退化为跨租户查询——实质安全缺口** |
| 5.14 空值/分页/复杂度 | ✅ 已关闭 | 四个 `list*ForMap` 返回空集合；`FlowModuleController` 真分页 + `pageNo/pageSize` 范围校验；`listFlowInstDetailed` 空返回空数组、按 `flowInstId` 分组线性组装 O(N+M) | 无 |
| 5.15 脚本错误语义 | ⚠️ 部分关闭 | 未知函数（`default` 分支）、括号缺失（`beginFunction`/`endFunction`）均抛 `ObjectException` | 函数内参数为 null / 业务对象不存在仍与"无返回值"共用 `null`/`break`（`setValue`/`saveValue`/`saveParentValue` 等），不可区分 |

### 2.3 关键发现：工作区改动混杂，回退有连带风险

核查 5.4 时确认：`moveUserTaskToByOs` 的 `return 0`、`assert` 改异常、`lastUpdateUser → lastUpdator`、
实际更新计数等修复，**不在已提交的 `083b0e8b` 中，而是在当前未提交的 Phase 2 工作区里**
（codex 推进 Phase 2 时顺带修的，与 Command 壳交织在同一个文件中）。

含义：**不能简单 `git checkout`/`git clean` 回退整个工作区，否则会把 5.4 等真实 P0/P1
修复一并丢掉。** 回退必须走"先分离、再回退"的流程（见 §6.1）。

5.4 当前仍未完全关闭的两点：
- `/moveUserTaskTo` 与 `/moveSelectedUserTaskTo` 在 `nodeInstIds` 为空时仍返回 0，
  "全部迁移"语义在 API 契约层未兑现；Phase 2 新增的 `transferTasks` 是内部壳，未暴露成端点。
- 迁移相关方法（`moveUserTaskTo`/`moveUserTaskToByOs`/`innerMoveUserTaskTo`/`transferTasks`）
  均未标注 `@Transactional`，多节点迁移中途抛异常时已更新的节点不回滚。

### 2.4 核查总览

| 结论 | 项 |
| --- | --- |
| ✅ 已关闭 | 5.1、5.2、5.3、5.5、5.7、5.9、5.14 |
| ⚠️ 初查部分关闭 | 5.4、5.6、5.8、5.12、5.15（**已被 §2.5 更正**） |

> 上表为初次核查（混杂工作区）的结论；回退后重新核查发现存在误判，更正见 §2.5。

### 2.5 核查更正（2026-07-24，回退到干净 `9bfea59f` 后重新核查）

初次核查（§2.1–§2.4）基于"混杂工作区"（含未提交的 Phase 2 改动），把部分本就在
commit `083b0e8b`/`9bfea59f` 里的修复误记为"未提交工作区改动"。回退到干净基线后重新
核查，更正如下：

- **5.4**：`return 0`→实际计数、`assert`→`ObjectException`、`lastUpdateUser`→`lastUpdator`、
  `formUser`→`fromUser` 四项修复**均在 commit `083b0e8b`**（git diff 可证），非工作区改动。
  干净基线上 5.4 主体已关闭；唯一遗留是迁移方法缺 `@Transactional`（已在阶段 B 补齐）。
- **5.6**：`publishFlowDef` 的 `synchronized` + 完整字段复制 + `sourceId` 顺序均在 commit 里，
  主体已关闭；集群并发唯一约束属可选增强（随集群部署推迟）。
- **5.8**：状态白名单 + 入口校验在 commit 里；Phase 2 新增的 `executeStateChange` 已随回退
  消失（符合预期）。批量节点联动缺口归 Phase 2-3 状态机统一。
- **5.12**：`:nodeName_in` 统一在 commit；UserTask 链路 topUnit 由 Controller（5.1）+ DDE
  （5.2）入口强制注入兜底，实际隔离成立。
- **5.15**：未知函数/括号错误抛异常在 commit；参数 null 静默归 Phase 3 函数注册表。

**结论：干净基线 `9bfea59f` 上 P0/P1 基本全部关闭。** 阶段 B 实际范围缩水为下表（取代
§6.2 原 B1–B5）：

| 项 | 工作 | 状态 |
| --- | --- | --- |
| 5.4 迁移事务 | `moveUserTaskTo`(3 重载)/`moveUserTaskToByOs` 加 `@Transactional`，保证多节点迁移原子性 | ✅ 已完成，编译通过 |
| 5.6 集群并发 | DB 唯一约束 `FLOW_CODE+FLOW_VERSION` + 冲突重试 | ⏸ 推迟，随集群部署专门处理 |
| 5.8 批量联动 | `updateFlowState` 节点联动一致性 | ⏸ 归 Phase 2-3 状态机统一 |
| 5.15 参数 null | 脚本函数参数缺失错误语义 | ⏸ 归 Phase 3 函数注册表 |

按计划原则，阶段 B（5.4 事务）已完成，可进入 Phase 2 重做。

## 3. 对 codex Phase 2 半成品的判断

### 3.1 做对的部分（保留）

- **查询条件类型化**：`WorkflowQueryCondition` / `WorkflowStatsCondition` 把 `Map` 解析
  收敛到 `fromMap`/`toFilterMap` 单一入口，分组字段经 `normalizedGroupBy` 白名单，符合
  Phase 2 任务 5。
- **`WorkflowExecutionContext` 概念**：作为"可信执行上下文 + 租户守卫"是计划 5.2 与
  Phase 2 任务 1 明确要求的；`requireTopUnit()` 有价值。

### 3.2 做错的部分（核心问题）

**(a) `CreateFlowCommand` / `SubmitFlowCommand` 是纯冗余包装——字段来回搬运 3 趟。**

```java
// FlowEngineController（codex 改后）
options.setTopUnit(flowInfo.getTopUnit());          // ① 写进 options
options.setSessionUser(...); options.setLoginInfo(...);
return flowEngine.createInstance(CreateFlowCommand.of(options,
    WorkflowExecutionContext.builder()
        .topUnit(flowInfo.getTopUnit())             // ② 又写进 context
        .operator(options.getSessionUser())         //    从 options 抠到 context
        .locale(options.getClientLocale())
        .loginInfo(options.getLoginInfo())
        .build()));

// FlowEngineImpl
public FlowInstance createInstance(CreateFlowCommand command) {
    CreateFlowOptions options = command.toOptions(); // ③ toOptions() 又写回 options
    ...
}

// CreateFlowCommand.toOptions()
options.setTopUnit(context.requireTopUnit());        // ③
options.setSessionUser(context.getOperator());
...
```

`topUnit`/`sessionUser`/`locale`/`loginInfo` 在 `options ↔ context` 之间倒了 3 次，
Service 内部用的还是原来的 `options`。Command 没承载任何新信息，也没把任何
`Map`/`JSONObject` 类型化——`CreateFlowOptions`/`SubmitOptOptions` 本来就是强类型对象。
此外 `toOptions()` 修改内部 `final options` 的状态，多次调用行为不一致，是设计缺陷。

> 结论：**`FlowOptParamOptions` 及其子类本身就是命令/选项对象**（有 fluent builder、
> `loadFromMap`、全部业务字段）。再套一层 Command 是多余的。

**(b) `TaskTransferCommand` 与 `TaskMove` 高度重叠。** 两者 8 个字段完全相同
（`fromUser`/`toUser`/`moveDesc`/`nodeInstIds`/`taskAssigned`/`unitCode`/`roleType`/`roleCode`），
`transferTasks()` 内部把这些字段一个个 `set` 回 `TaskMove` 再调旧 `moveUserTaskTo`，
典型壳模式。

**(c) 状态/委托/迁移命令成了"双轨并行"。** `executeStateChange`/`transferTasks`/
`executeDelegation`/`upgradeFlowVersion(Command)` 内部只是 `switch(action){ case → 旧方法 }`，
把类型命令拆回旧的 String/参数方法，没有实现计划 5.8 要求的"单一状态转换规则"。更糟的是
**Controller 一个都没调用这些新方法**（全仓 controller 包 grep 零命中），只有 DDE Operation
在用——同一业务（停止流程、任务迁移、委托）现在有两条代码路径，行为随时漂移，违背计划
"同一变更集直接切换、不保留兼容适配器"原则。

**(d) 把"归属不可注入"误实现为"DTO 内嵌 context"。** 计划任务 3 的本意是 topUnit 不能由
调用方填写、必须从可信上下文派生。正确做法是 Service 入口用可信值强制覆盖 options 的
topUnit；codex 的做法是给每个 DTO 内嵌一个 context 字段，反而更啰嗦。

**(e) 提前建壳，地基未稳。** 5.4 底层 bug 还在（且修复仅存于未提交工作区），就先套了
`TaskTransferCommand`；5.8 状态规则未被测试固定，就先建了 `executeStateChange` 的 switch 壳。

## 4. Phase 2 新方案设计原则

1. **Options / TaskMove 本身就是 Command DTO，不再外包一层。** 它们已是强类型，不是
   `Map`/`JSONObject`。
2. **`WorkflowExecutionContext` 是 Service 方法的独立参数（归属守卫），不内嵌到任何 DTO。**
   Service 入口第一行用 `context.requireTopUnit()` 强制覆盖 options/taskMove 的 topUnit，
   从而修掉 P0 5.1/5.2 的根因（调用方注入）。
3. **查询条件不强制构造完整 context。** 只用到 `topUnit`/`applicationId` 的地方直接赋值；
   `WorkflowExecutionContext` 只在写命令里作为守卫参数出现。
4. **先关缺陷再做契约。** §6.2 补齐 5.4/5.6/5.8/5.12/5.15 后，再做命令契约统一；
   状态机统一按计划留到 Phase 2-3，不提前建 switch 壳。
5. **不保留兼容适配器、不设兼容窗口。** 项目未上线，同一错误契约在同一变更集直接切换。
6. **外部契约变更须同步前端。** 项目未上线，不留兼容补丁/适配器；凡改动 REST 端点契约或
   DTO 字段，必须在同一变更集同步修改前端（工作流前端主要在
   `locode-www/packages/editor-plugins/workflow` 与 `apps/locode-shell/src/locode/flow-*-resources.ts`）。
   纯后端内部重构（删除内部 Command 壳、Service 签名变化）不影响 REST 契约，前端无需改动。
   代码改完不自动提交，等用户确认后再 commit。

## 5. 逐项处置

### 5.1 `commons` 类处置表

| 类 | 处置 | 说明 |
| --- | --- | --- |
| `CreateFlowCommand` | ❌ 删除 | 纯壳，§3.2(a) |
| `SubmitFlowCommand` | ❌ 删除 | 纯壳 |
| `TaskTransferCommand` | ❌ 删除 | 与 `TaskMove` 合并，§3.2(b) |
| `WorkflowStateCommand` | ❌ 删除 | switch 壳，状态机留 Phase 2-3 |
| `WorkflowStateAction` | ❌ 删除 | 随上 |
| `WorkflowDelegationCommand` | ❌ 删除 | 委托 CRUD 用原方法 + topUnit 守卫 |
| `WorkflowDelegationAction` | ❌ 删除 | 随上 |
| `FlowVersionMigrationCommand` | ❌ 删除 | 用原 `upgradeFlowVersion` 签名 + topUnit 守卫 |
| `WorkflowCommandResult` | ❌ 删除 | 只被壳方法使用 |
| `WorkflowExecutionContext` | ✅ 保留并改造 | 作为 Service 写命令的守卫参数；**删除 `fromOptions` 工厂**（它是字段搬运的根源之一）；保留 `fromDataOptContext`/`builder`/`system`/`requireTopUnit` |
| `WorkflowQueryCondition` | ✅ 保留并改造 | 保留类型化；把 `applyContext(context)` 拆出轻量 `withTrustTenant(topUnit, applicationId)`，查询场景不再被迫构造 6 字段 context |
| `WorkflowStatsCondition` | ✅ 保留 | 内部组合 `WorkflowQueryCondition`，随之改造 |
| `WorkflowQueryType` | ✅ 保留 | 枚举，无变化 |

### 5.2 Service 接口目标签名

```java
// FlowEngine —— 写命令：options + context 两参数，不建 Command
FlowInstance createInstance(CreateFlowOptions options, WorkflowExecutionContext context);
List<String>    submitOpt    (SubmitOptOptions options, WorkflowExecutionContext context);

// FlowInstManager —— 查询：保留类型化条件（codex 做对的部分）
JSONArray listFlowInstance    (WorkflowQueryCondition condition, PageDesc pageDesc);
JSONArray listFlowNodeInstances(WorkflowQueryCondition condition, PageDesc pageDesc);
JSONArray statFlowInstances   (WorkflowStatsCondition condition);
JSONArray statFlowNodeInstances(WorkflowStatsCondition condition);
// 删除：executeStateChange(WorkflowStateCommand)、upgradeFlowVersion(FlowVersionMigrationCommand)
// upgradeFlowVersion 原签名保留，内部补 context/租户守卫

// FlowTaskManager —— 任务迁移：强化 TaskMove，不建 Command
// 删除 transferTasks(TaskTransferCommand)、executeDelegation(WorkflowDelegationCommand)
// moveUserTaskTo(TaskMove, UserInfo) 保留并增强（见 §5.3），加 @Transactional
```

### 5.3 `TaskMove` 增强（合并 `TaskTransferCommand` 的独有能力）

`TaskMove` 在现有字段基础上补齐"全部迁移"的过滤维度，`context` 作为方法参数而非 DTO 字段：

```java
public class TaskMove {
    // 现有：fromUser, toUser, operatorUser, moveDesc, nodeInstIds,
    //       applicationId, taskAssigned, unitCode, roleType, roleCode
    // 新增（原 TaskTransferCommand 的全局过滤维度）：
    private boolean allApplications;   // 是否跨应用迁移（默认 false，限定当前应用）
    private String  flowInstId;        // 按流程实例过滤
    private String  flowCode;          // 按流程定义过滤
    private String  flowOptId;         // 按业务主键过滤
    private String  flowOptTag;        // 按业务标签过滤
}
// 签名：int moveUserTaskTo(TaskMove taskMove, UserInfo operator, WorkflowExecutionContext context)
//       → 入口 context.requireTopUnit() 强制覆盖 taskMove.applicationId 归属；@Transactional
```

### 5.4 调用方改造示例（before / after）

```java
// ===== FlowManagerController.listFlowInstances =====
// after：不再构造完整 context，直接给条件赋可信租户
WorkflowQueryCondition condition = WorkflowQueryCondition.fromMap(searchColumn);
condition.withTrustTenant(applicationInfo.getTopUnit(), applicationInfo.getApplicationId());
JSONArray listObjects = flowInstManager.listFlowInstance(condition, pageDesc);

// ===== FlowEngineController.createFlowInstance =====
// after：options + context 分别传入，Service 入口强制覆盖 topUnit
options.setTopUnit(flowInfo.getTopUnit());   // 可省，Service 会强制覆盖
return flowEngine.createInstance(options,
    WorkflowExecutionContext.builder()
        .topUnit(flowInfo.getTopUnit())
        .applicationId(flowInfo.getApplicationId())
        .operator(options.getSessionUser())
        .build());

// ===== CreateFlowOperation（DDE）=====
// after：context 来自 DataOptContext，不建 Command
createFlowOptions.loadFromMap(optParams);
FlowInstance instance = flowEngine.createInstance(createFlowOptions,
    WorkflowExecutionContext.fromDataOptContext(dataOptContext));
```

## 6. 分阶段执行步骤

### 6.1 阶段 A：分离与回退（先做，且需再次确认）

目的：得到干净的 `9bfea59f` 基线，同时不丢失工作区里混入的 P0/P1 修复思路。

1. **备份当前工作区**（双保险，便于回查）：
   - `git diff > document/ai-prompt/workflow/_archive/phase2-wip-tracked.diff`
   - 未跟踪的新增类复制到 `_archive/phase2-wip-untracked/`
   - `git stash push --include-untracked -m "phase2-wip-backup"`
2. **回退到干净基线** `9bfea59f`（工作区操作，不动已提交历史）。
3. **对干净基线重新确认 P0/P1 状态**：本文 §2 的核查基于"混杂工作区"，回退后部分
   "已修复"可能退回"未修复"（典型如 5.4）。需对照 §2.4 表重新核对 5.4/5.6/5.8 等。
4. 从备份 diff 中提取可复用的 P0/P1 修复片段作为参考（不直接 cherry-pick，按 §6.2 重做）。

> ⚠️ `git stash`/`git clean` 属不可逆操作。**本步实际执行前会再次向用户确认。**

### 6.2 阶段 B：补齐 P0/P1 缺口（⚠️ 已被 §2.5 更正缩水，实际仅 5.4 事务，下表为初版）

按安全/正确性优先级：

| 顺序 | 缺陷 | 工作 | 验收 |
| --- | --- | --- | --- |
| B1 | 5.12 | `listUserStaticTask`/`listUserGrantorTask`/`listUserStaticAndGrantorTask`/`listUserCompleteTasks`/`listUnitTask`/`listUserDynamicTask`/`listUserAllTask` 入口强制 `requireTenantFilter(topUnit)`，空则抛异常 | 无 topUnit 时查询直接失败，不退化为跨租户 |
| B2 | 5.4 | 迁移方法加 `@Transactional`；明确 `/moveUserTaskTo` 契约（`nodeInstIds` 为空=按条件全部迁移，而非返回 0）；`moveUserTaskTo` 增强为支持全局过滤（合并 §5.3 的 TaskMove 字段） | 多节点中途失败全回滚；空列表走条件迁移并返回实际计数 |
| B3 | 5.6 | 并发发布：DB 唯一约束 `FLOW_CODE + FLOW_VERSION` + 冲突重试（或乐观锁），替代单机 `synchronized` | 集群下并发发布不重号、不覆盖 |
| B4 | 5.8 | `updateFlowState` 的批量节点联动规则与 `stopInstance`/`updateInstanceState` 对齐（PAUSE/SUSPEND 节点一并处理）；统一返回语义 | 同一状态变更无论入口，节点联动结果一致 |
| B5 | 5.15 | 脚本函数参数为 null / 业务对象不存在改为抛可定位异常，不再与"无返回值"共用 `null`/`break` | 参数缺失/对象不存在错误可区分、可测试 |

每项补齐配最小回归测试（租户隔离、计数、回滚、并发、联动、错误语义）。

### 6.3 阶段 C：Phase 2 重做（按新方案）

依赖：阶段 B 全部验收通过。

1. **保留并改造**：`WorkflowExecutionContext`（删 `fromOptions`）、`WorkflowQueryCondition`
   （`applyContext` → `withTrustTenant`）、`WorkflowStatsCondition`、`WorkflowQueryType`。
2. **删除**：§5.1 表中所有 ❌ 类。
3. **改 Service 签名**：§5.2。`createInstance`/`submitOpt` 改为 `(options, context)`；
   查询方法保留 `(WorkflowQueryCondition, …)`；删除 4 个壳方法。
4. **改调用方**：`FlowEngineController`/`FlowManagerController`（查询）/`FlowTaskController`
   （迁移）/6 个 DDE Operation 全部切到新契约，同一变更集完成，不留旧入口。
5. **`TaskMove` 增强**：§5.3，迁移能力直接做进 `moveUserTaskTo`。

### 6.4 阶段 D：验证

1. `mvn -pl locode-platform-core -am clean compile` 通过；
2. 已有测试全绿；
3. 新增/补充测试：两租户隔离（5.1/5.12）、任务迁移计数与回滚（5.4）、并发发布（5.6）、
   状态联动一致性（5.8）、脚本错误语义（5.15）、查询条件契约（Phase 2）；
4. 全仓 + 前端 + DDE fixture 搜索，确认旧 `*Command`/旧 `JSONObject` 写命令入口无残留。

### 6.5 前端同步范围（基于核查）

核查（前端根目录 `locode-www/`）结论：**本轮后端改动前端基本无需修改代码**，只需回归验证。

| 改动项 | 触及前端？ | 说明 |
| --- | --- | --- |
| Phase 2 删 Command 壳、Service 改 `(options, context)` | 否 | 纯后端内部重构；`createInstance`/`submitOpt` 的 REST 请求体仍是 `CreateFlowOptions`/`SubmitOptOptions`，字段未变 |
| 查询类型化 `WorkflowQueryCondition` | 否 | Controller 仍走 `collectRequestParameters → fromMap`，REST query 参数契约不变；本轮不做查询参数重命名 |
| 5.4 `TaskMove` 字段 | 已同步 / 可选 | 前端已用 `fromUser`（全仓无 `formUser` 残留）；前端只调 `/flow/task/moveSelectedUserTaskTo`（批量端点），不调单条 `/moveUserTaskTo`；本轮新增字段设为**可选**（`allApplications` 默认 `false`），前端不传即按当前应用过滤 |
| 5.6 / 5.8 / 5.12 / 5.15 缺口修复 | 否 | 内部逻辑/SQL/校验修复，不改 REST 契约 |

前端重点回归点（验证阶段覆盖，预期无需改代码）：

- 任务迁移：`apps/locode-shell/src/locode/flow-instance-resources.ts:645`（`moveInstanceNodeTasks`）、`packages/editor-plugins/workflow/src/instance/InstanceOutlinePanel.tsx:592`、类型 `packages/editor-plugins/workflow/src/types.ts:418`（`FlowInstanceNodeTaskMovePayload`）
- 实例查询：`flow-instance-resources.ts:256`（`listInstances`）

命名差异（记录，本轮不统一）：DDE 网关设计态契约 `packages/schema/contracts/gateway/nodes/task-manager.ts` 用 `isAllApp`，运行时 `TaskMove` 拟用 `allApplications`——分属设计态属性面板与运行时 DTO 两个层面，本轮不强求一致，后续若需对齐再统一。

## 7. 待确认决策点

请确认以下五点，确认后按 §6 顺序执行：

1. **回退策略**：采用 §6.1 的"备份 + stash + 回退到 `9bfea59f` + 重新核查"路径
   （推荐，最干净），还是改为"不回退、在工作区精准拆除 Command 壳、保留 P0/P1 修复"
   （省事但易残留）？——**推荐前者**。
2. **补缺口顺序与范围**：§6.2 的 B1–B5 是否全部在本轮完成？还是仅做安全/正确性相关的
   B1（5.12）、B2（5.4），其余随 Phase 2-3 推进？——**推荐 B1–B5 全做**，因为它们都是
   进入 Phase 2 重构的前置条件。
3. **写命令契约形态**：`createInstance(options, context)` 两参数（推荐），还是保留单参数
   `options`、context 由 Service 内部从其他渠道获取？
4. **`TaskMove` 增强 vs 新 DTO**：合并进 `TaskMove`（推荐，少一个类），还是另建一个
   纯迁移 DTO？
5. **文档与提交节奏**：按记忆约定，代码改完先告知、不自动 commit；每个阶段（A/B/C/D）
   完成后分别汇报，是否在每个阶段结束各产出一次提交（由你确认后提交）？
6. **`TaskMove` 新增字段语义**：`allApplications` 默认 `false`（按当前应用过滤）、其余过滤
   字段（`flowCode`/`flowOptId`/`flowOptTag`/`flowInstId`）可选——前端现状就是不传这些字段，
   按此默认语义前端无需改动。确认按此默认语义？
