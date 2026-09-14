# 工作流领域参考（状态码 / 计时器 / 委托 / 脚本函数）

> Phase 6 项2 交付。梳理工作流引擎核心领域常量与规则，供维护与排障参考。常量值以代码为准（`po/FlowInstance.java`、`po/NodeInstance.java`、`po/FlowWarning.java`、`service/impl/FlowScriptRunTimeImpl.java`）。

## 1. 流程实例状态 `INST_STATE`（`f_flow_instance.INST_STATE`，常量在 `FlowInstance`）

| 值 | 常量 | 含义 |
| --- | --- | --- |
| N | `FLOW_STATE_NORMAL` | 正常运行中 |
| C | `FLOW_STATE_COMPLETE` | 正常完成 |
| F | `FLOW_STATE_FORCE` | 强制结束（超时自动终止 / 管理员强止） |
| P | `FLOW_STATE_PAUSE` | 暂停 |

合法转换：`N → C`（正常完成）、`N → F`（强制结束）、`N ↔ P`（暂停/恢复）。完成/强制结束后的实例不再接受普通提交。

## 2. 节点实例状态 `NODE_STATE`（`f_flow_node_instance.NODE_STATE`，常量在 `NodeInstance`）

| 值 | 常量 | 含义 |
| --- | --- | --- |
| N | `NODE_STATE_NORMAL` | 正常（待办 / 在办） |
| B | `NODE_STATE_ROLLBACK` | 已回退 |
| C | `NODE_STATE_COMPLETE` | 完成 |
| F | `NODE_STATE_FORCE` | 强制结束 |
| W | `NODE_STATE_WAITE_SUBPROCESS` | 等待子流程返回 |
| P | `NODE_STATE_PAUSE` | 暂停 |
| S | `NODE_STATE_SUSPEND` | 挂起（等待前置 / 同步） |
| T | `NODE_STATE_SYNC` | 同步节点（等待事件触发） |

提交校验（`NodeInstanceDao.updateNodeInstWithStateCheck`）：仅 `NODE_STATE in ('N','W','T')` 的节点可提交，保证"同一节点有效提交只成功一次"。

## 3. 计时器状态 `TIMER_STATUS`（`NodeInstance` / `FlowInstance` / `FlowStage` 共用，常量在 `FlowWarning`）

| 值 | 常量 | 含义 |
| --- | --- | --- |
| F | `TIMER_STATUS_NO_LIMIT` | 不计时（默认） |
| N | `TIMER_STATUS_NOT_BEGIN` | 未开始 |
| T | `TIMER_STATUS_RUN` | 计时中 |
| P | `TIMER_STATUS_SUSPEND` | 计时暂停 |
| W | `TIMER_STATUS_WARN` | 已预警 |
| E | `TIMER_STATUS_EXCEED` | 已逾期处理 |
| S | `TIMER_STATUS_SYNC` | 同步节点 |

**流转**：`F`（默认不计时）→ `T`（计时中）→ `W`（达到 warning_time，已预警）→ `E`（达到 deadline_time，已逾期处理）；`P` 可在计时中插入（暂停/恢复）。

**定时任务 `FlowTimedTaskImpl.doFlowTimerJob`** 每批次（`@Scheduled` cron）跑 8 个 step（步骤级 try/catch 隔离）：
- 预警类（node/stage/flow warning）：`warning_time < now` 且 `TIMER_STATUS='T'` → 发通知 + 存 `FlowWarning`(W) + 置 `W`/`E`。
- 超时类（node/stage/flow expire）：`deadline_time < now` 且 `TIMER_STATUS in ('T','W')` → 按 `expireOpt` 分派 `END_FLOW`（强制结束流程）/ `SUBMIT`（自动提交节点）/ `CALL_API`（调 DDE 网关）+ 存 `FlowWarning`(E) + 置 `E`。
- 事件 `runEventTask`：`optState='N'` 的事件匹配同步节点 `submitOpt`。
- 同步节点 `doTimerSyncNodeEvent`：`deadline_time < now` 的同步节点自动提交。

每条记录单项 try/catch（Phase 4 项4 修复），失败置 `E` 避免重复触发；批次入口生成 `correlationId`（Phase 6 项3）。

## 4. 委托 `RoleRelegate`（`f_role_relegate`）

- `RELEGATE_STATUS='T'` 启用（`FlowTaskDelegationServiceImpl` 创建委托时置 `'T'`）。
- **生效条件**（`UserTaskListDao` 委托任务查询的 join，全部需满足）：
  - `g.GRANTOR = b.user_code`（委托人 = 节点当前执行人）
  - `g.TOP_UNIT = a.TOP_UNIT`（同租户）
  - 业务匹配二选一：`g.MODULE_ID` 不空且 `= a.MODULE_ID`（按业务模块委托）；或 `(g.unit_code 空或 = b.unit_code) and (g.ROLE_CODE 空或 = b.ROLE_CODE)`（按机构/角色委托）
  - `g.RELEGATE_STATUS='T'` 且 `g.RELEGATE_TIME < now` 且 `(g.EXPIRE_TIME 空或 > now)`（在有效期内）
- 生效后：被委托人 `GRANTEE` 在待办列表看到该任务——`USER_CODE` 取 `g.GRANTEE`、`AUTH_DESC='权限委托'`、`GRANTOR` 取 `g.GRANTOR`（对比静态/动态任务的 `'引擎分配'`、`b.GRANTOR`）。

## 5. 脚本函数 `FlowScriptRunTime`（脚本节点 `OPT_TYPE=script` 可调用，分派在 `FlowScriptRunTimeImpl`）

| 函数 | 作用 |
| --- | --- |
| `setValue` | 设置当前节点变量 |
| `saveValue` | 保存变量 |
| `saveGlobalValue` | 保存全局（流程级）变量 |
| `saveSuperValue` | 保存上级变量 |
| `saveParentValue` | 设置父流程变量 |
| `setNextOptUser` | 指定下一节点办理人 |
| `closeNodes` | 按环节代码关闭节点 |
| `closeAllIsolatedNodes` | 关闭所有游离节点 |
| `closeAllOtherNodes` | 关闭所有其它节点（非本节点全部关闭） |
| `deleteFlowWorkTeam` | 删除办件角色用户 |
| `assignFlowWorkTeam` | 设置办件角色用户 |
| `deleteFlowOrganize` | 删除办件机构 |
| `assignFlowOrganize` | 设置办件机构 |
| `event` | 发送流程消息（当前流程） |
| `parentEvent` | 发送流程消息（父流程） |
| `sendMessage` | 发送通知消息 |
| `runIf` | 条件执行 |

> 函数注册表重构（计划 §5.15 / 路线图 §3.6）暂缓：当前 17 个函数为编译期 switch 分派（非插件式），未知函数/参数错误语义已在 Phase 1 启用严格语义。
