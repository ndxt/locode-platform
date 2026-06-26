# 工作流引擎优化方案

> 生成日期：2026-06-26  
> 分析范围：后端 workflow 模块 + DDE 工作流组件 + 前端 workflow 插件 + locode-shell 调用层

---

## 一、现状总结

### 1.1 整体架构

```
前端（editor-plugins/workflow）
  ↕ FlowHostAdapter 命令总线
locode-shell / admin（实际 HTTP 调用层）
  ↕ REST API
后端 Controller（5个）+ Service（4个核心）
  ↕
DDE 引擎（10个工作流 bizopt 组件）
  ↕
数据库（15张工作流表）
```

### 1.2 后端接口分类总览

| 分类 | 路径前缀 | Controller | 接口数量 |
|------|----------|------------|----------|
| 流程定义 | `/flow/define` | FlowDefineController | 25 |
| 模块数据交换 | `/flow/module` | FlowModuleController | 24 |
| 流程引擎 | `/flow/engine` | FlowEngineController | 38 |
| 流程管理 | `/flow/manager` | FlowManagerController | 28 |
| 任务管理 | `/flow/task` | FlowTaskController | 18 |
| 查看统计 | `/flow/view` | ViewFlowController | 4 |

**合计：137 个 REST 接口**

### 1.3 DDE 工作流组件总览

| 组件名 | 注册类型 | 主要功能 |
|--------|----------|----------|
| CreateFlowOperation | `createFlow` | 创建流程实例 |
| SubmitFlowOperation | `submitFlow` | 提交/流转节点 |
| FlowRuntimeOperation | `flowRuntime` | 运行时操作（回退/撤回/加签/锁定等） |
| FlowScriptOperation | `flowScript` | 执行流程脚本 |
| FlowDispatchOperation | `flowDispatch` | 分发调度（消息触发等） |
| TaskListOperation | `taskList` | 查询待办/已办列表 |
| FlowStatusOperation | `flowStatus` | 流程/节点状态变更 |
| TaskManagerOperation | `taskManager` | 任务委托管理 |
| ViewFlowOperation | `viewFlow` | 流程状态图/时序图 |
| AWorkflowOperationRegister | — | 基类/注册器 |

---

## 二、接口有效性分析

### 2.1 前端已明确使用的接口

#### /flow/define（全部25个均被使用）
所有定义类接口都在 admin 后台（base_vue）和 locode-shell（synced-vfs/backend-vfs）中有对应调用。

#### /flow/module（全部24个均被使用）
变量/阶段/角色/机构的 CRUD 接口，在 admin 后台和 locode-shell 的 flow-module-resources.ts 中完整使用。

#### /flow/engine（36/38 被使用）
几乎全部被使用。

#### /flow/manager（26/28 被使用）
几乎全部被使用。

#### /flow/view（2/4 被使用）
`GET /flow/view/nodes/{flowInstId}` ✓  
`GET /flow/view/flowGraph/{flowInstId}` ✓

### 2.2 前端**未使用**的接口（后端有、前端无调用）

#### /flow/view 中未使用（2个）

| 接口 | 说明 | 问题 |
|------|------|------|
| `GET /flow/view/blankFlowGraph/{flowCode}` | 获取空白流程图（无实例，仅显示定义） | **前端未调用**，但有实际价值 |
| `GET /flow/view/nodeStats` | 节点实例统计 | **前端未调用**，功能不完整 |

#### /flow/task 中未使用（15/18 未被直接调用）

前端 **admin 后台对 /flow/task 几乎没有调用**，locode-shell 只调用了：
- `GET /flow/task/nodeOperators/{nodeInstId}`
- `POST /flow/task/moveSelectedUserTaskTo`

以下接口均**未被前端直接调用**（通过 DDE `taskList` 组件间接使用）：

| 接口 | 说明 |
|------|------|
| `GET /flow/task/userTasks` | 用户所有待办 |
| `GET /flow/task/staticTasks` | 静态待办 |
| `GET /flow/task/grantorTasks` | 委托人待办 |
| `GET /flow/task/dynamicTasks` | 动态待办 |
| `GET /flow/task/staticAndGrantorTasks` | 静态+委托待办 |
| `GET /flow/task/completeTasks` | 已办列表 |
| `GET /flow/task/flowActiveNodeOperators/{flowInstId}` | 活动节点操作人 |
| `POST /flow/task/relegate` | 新建委托 |
| `PUT /flow/task/relegate` | 更新委托 |
| `PUT /flow/task/relegate/valid` | 启用/禁用委托 |
| `POST /flow/task/relegate/batchByModule` | 按模块批量委托 |
| `GET /flow/task/relegate/grantor/{grantor}` | 查看我发出的委托 |
| `GET /flow/task/relegate/grantee/{grantee}` | 查看我收到的委托 |
| `GET /flow/task/relegates` | 委托列表查询 |
| `DELETE /flow/task/relegate/{relegateNo}` | 删除委托 |
| `POST /flow/task/moveUserTaskTo` | 任务转移（全部） |
| `POST /flow/task/moveUserTaskToByOs` | 任务转移（按操作系统） |

**说明**：这些接口不是无效接口——待办中心、委托管理是工作流的核心功能。问题是 **admin 后台缺少对应的任务管理页面**，这些接口目前只能通过 DDE 组件在低代码页面中间接使用。

#### /flow/manager 中的 2 个可疑接口

| 接口 | 说明 | 问题 |
|------|------|------|
| `POST /flow/manager/instance/state` | 通用状态设置（body 含 action 字段） | 与 `suspend/activate/stop` 功能**重叠**，是旧版统一接口 |
| `GET /flow/manager/instances/detailed` | 详情列表（含关联节点信息） | 与 `GET /flow/manager`（基础列表）存在**部分重叠** |

### 2.3 功能重复的接口

| 重复组 | 接口 | 建议 |
|--------|------|------|
| 任务转移 | `POST /flow/task/moveUserTaskTo` vs `POST /flow/task/moveSelectedUserTaskTo` | moveUserTaskTo 转移用户所有任务，moveSelectedUserTaskTo 按条件筛选后转移，语义不同，但参数结构类似，可合并为一个接口加 `selectedOnly` 参数 |
| 流程状态变更 | `POST /flow/manager/instance/state`（旧）vs `suspend/activate/stop` 三个独立接口 | 旧接口可废弃，保留三个语义明确的接口 |
| 工作组分配 | `POST /flow/engine/workTeam`（批量）vs `POST /flow/engine/workTeam/single`（单个） | 可合并为一个接口，批量传数组、单个传一元素数组 |
| 机构分配 | 同上，`/organize` vs `/organize/single` | 同建议 |
| 角色委托查询 | `GET /flow/task/relegate/grantor/{grantor}` vs `GET /flow/task/relegate/grantee/{grantee}` vs `GET /flow/task/relegates` | 三个接口目的相似，可合并为一个带过滤参数的接口 |

### 2.4 缺失的必要接口

以下是从产品目标出发，**现在缺少但应有**的接口：

| 分类 | 缺失接口 | 说明 |
|------|----------|------|
| 任务中心 | `GET /flow/task/myTasks`（统一待办入口） | 目前待办查询分散在 5 个接口（staticTasks/grantorTasks/dynamicTasks 等），前端无法简单调用。需要一个聚合接口，按 `taskSource=static/grantor/dynamic/all` 参数区分 |
| 任务中心 | `GET /flow/task/myCompletedTasks` | 已办列表，目前前端没有对应页面 |
| 流程催办 | `POST /flow/manager/instance/{flowInstId}/urge` | 催办节点，发送消息给当前处理人 |
| 流程撤回 | 目前 reclaimNode 只撤回单个节点 | 缺少"撤回整个流程（回到发起人）"的接口 |
| 流程转办 | `POST /flow/engine/transferNode` | 将当前节点任务转给他人（与委托不同，委托是授权代办，转办是彻底移交） |
| 流程加签 | 目前 `prepNode` 仅做前置加签 | 缺少后置加签（在当前节点之后插入新节点） |
| 阶段统计 | `GET /flow/view/stageStats/{moduleId}` | 按模块查阶段耗时统计 |
| 流程监控 | `GET /flow/view/flowStats/{moduleId}` | 流程完成率、超时率等汇总统计 |
| 批量操作 | `POST /flow/manager/instances/batchStop` | 批量终止流程（目前只有批量删除） |
| 事件管理 | `/flow/engine/event/*` | FlowEventInfo 表和 FlowEventManager 服务已有，但缺少 REST 接口暴露 |

---

## 三、接口分类合理性评估

### 3.1 现有分类问题

**问题一：/flow/engine 职责过宽（38个接口）**

`/flow/engine` 混合了：
- 流程运行控制（createInstance/submitOpt/rollBackNode/reclaimNode）
- 节点运维操作（prepNode/isolatedNode/duplicateMultiNode/lockTask）
- 实例数据管理（workTeam/organize/flowVariable/nodeVariable）

建议拆分：
- `/flow/engine` — 保留流程流转核心（createInstance/submitOpt/rollBackNode/reclaimNode/viewNextNode）
- `/flow/engine/data` → 划入 `/flow/manager` 或单独 `/flow/team` — 工作组/机构/变量管理
- `/flow/engine/ops` → 划入 `/flow/manager` — 高级运维（加签/游离节点/复制节点）

**问题二：/flow/manager 与 /flow/engine 边界不清**

`/flow/manager` 中有：
- `POST /flow/manager/instance` — 创建实例（与 `/flow/engine/createInstance` 功能相同！**重复**）
- `POST /flow/manager/node/{nodeInstId}/assign` — 分配节点任务（应属 engine 范畴）

**复核：`/flow/manager/instance`（POST）是"更新流程实例业务信息"（flowOptName/flowOptTag/userCode/unitCode），与 `/flow/engine/createInstance` 功能不同，不重复。** `/flow/manager/node/{nodeInstId}/assign`（分配节点任务）从职责上属于运维操作，放在 manager 分类下是合理的。

**问题三：/flow/task 缺少前端页面对接**

`/flow/task` 的18个接口大量无前端调用，但这些是待办中心的核心功能，说明**待办中心（任务中心）页面尚未实现**，是产品的重大缺口。

**问题四：/flow/view 功能不完整**

`/flow/view` 只有4个接口，其中2个前端未用，缺少流程统计分析能力。

### 3.2 建议的接口重新分类

| 分类 | 路径 | 职责 |
|------|------|------|
| 流程定义 | `/flow/define` | 不变 |
| 模块配置 | `/flow/module` | 不变 |
| 流程执行（用户操作） | `/flow/engine` | 缩减为核心流转：createInstance/submitOpt/rollBack/reclaim/viewNextNode/viewNextNodeOperator |
| 任务管理（用户视角） | `/flow/task` | 扩展：待办/已办/委托/转办/催办（补齐前端页面） |
| 实例运维（管理员视角） | `/flow/manager` | 实例状态控制 + 节点状态控制 + 日志/预警查询 + 工作组/机构/变量管理（从 engine 迁入） |
| 流程监控统计 | `/flow/view` | 补充统计接口：流程图/时序图/节点统计/阶段统计/流程监控看板 |

---

## 四、DDE 工作流组件分析

### 4.1 现有组件完整度评估

| 组件 | 完整度 | 问题 |
|------|--------|------|
| `createFlow` | ✅ 完整 | 支持 flowCode/moduleId/flowOptId 等全部参数 |
| `submitFlow` | ✅ 完整 | 支持普通提交、条件路由、多用户指定 |
| `flowRuntime` | ⚠️ 基本完整 | 支持 rollback/reclaim/prepNode/lockTask 等，但**缺少 transferNode（转办）** |
| `flowScript` | ⚠️ 基本完整 | 执行流程脚本，但脚本能力文档不完整 |
| `flowDispatch` | ⚠️ 部分 | 消息/事件分发，但 FlowEventManager 的完整能力未暴露 |
| `taskList` | ✅ 完整 | 支持 7 种 taskType，覆盖所有待办查询场景 |
| `flowStatus` | ⚠️ 基本完整 | 支持 stop/suspend/activate/delete，但**缺少 urge（催办）** |
| `taskManager` | ⚠️ 部分 | 支持委托和任务转移，但**缺少批量委托按角色/阶段维度** |
| `viewFlow` | ⚠️ 部分 | 支持 nodeList/flowGraph，但**缺少统计类 viewType**（如 stageStats/flowStats） |

### 4.2 缺失的 DDE 组件

| 建议新增组件 | 功能 | 优先级 |
|-------------|------|--------|
| `flowNotify` | 流程消息通知：催办、到期提醒、自定义消息推送（目前消息通知依赖外部组件） | P1 |
| `flowApprove` | 审批流快捷操作：同意/拒绝/退回，封装 submitFlow 的常见审批场景，**减少配置复杂度** | P1 |
| `flowQuery` | 流程实例查询：按条件查流程实例列表、状态汇总，供业务页面展示 | P2 |
| `flowTimer` | 计时管理：暂停/恢复计时、重设期限（目前通过 flowStatus 只能处理状态，计时需要调 manager 接口） | P2 |

### 4.3 flowRuntime 组件能力增强

`flowRuntime` 目前支持的 optType：
- `rollback`：回退
- `reclaim`：撤回
- `prepNode`：前置加签
- `isolatedNode`：游离节点（知会）
- `lockTask`：锁定任务
- `duplicateNode`：复制多实例节点
- `reStartFlow`：重置到首节点

**建议增加：**
- `transferNode`：转办（将任务彻底移交他人）
- `appendNode`：后置加签
- `disableOtherBranch`：手动关闭其他分支（目前需调 engine 接口，未在组件中暴露）

---

## 五、产品功能补全方向

从"面向政府企业办公业务流程"的产品目标出发，当前工作流引擎具备强大的底层能力，但在以下**高频使用场景**缺乏完整支持：

### 5.1 P0 — 待办中心缺失

**现状**：`/flow/task` 下有完整的待办查询后端接口，但 admin 后台、locode-shell 均无对应的"待办中心"页面。  
**影响**：用户只能通过低代码页面配置 taskList DDE 组件查看待办，无法使用平台内置的统一待办视图。  
**建议**：
1. 在 locode-shell 工具栏/侧边栏增加"待办中心"入口
2. 实现 `GET /flow/task/myTasks`（聚合接口，减少前端多次请求）
3. 待办中心支持：待办列表、已办列表、我发起的流程、委托管理

### 5.2 P0 — 审批流场景优化

**现状**：流程引擎是通用引擎，审批流（同意/拒绝/退回）需要在节点配置中手动配置路由条件和操作类型，配置复杂。  
**建议**：
1. 新增 `flowApprove` DDE 组件，封装常见审批操作，提供 `approve/reject/return` 三种 optType
2. 在流程编辑器节点配置面板中增加"审批模式"快捷配置（自动生成同意/拒绝两条路由）
3. FlowInfo 增加 `flowClass=APPROVE` 标记，引擎针对审批流做优化（如：拒绝自动终止流程）

### 5.3 P1 — 流转通知机制

**现状**：流程流转时无内置通知机制，依赖外部消息推送。  
**建议**：
1. 新增 `flowNotify` DDE 组件，在流程关键节点（提交、到达、超时、完成）自动触发通知
2. 与 foundation 模块的 NotificationCenter 集成
3. 支持通知模板配置（节点到达时发送给谁、发送什么内容）

### 5.4 P1 — 流程监控与统计

**现状**：`/flow/view` 只能查看单个流程的状态图，缺少多维度统计。  
**建议**：
1. 补充 `GET /flow/view/flowStats` — 流程汇总统计（总数、完成率、平均时长、超时率）
2. 补充 `GET /flow/view/stageStats` — 阶段耗时统计
3. 补充 `GET /flow/view/nodeStats` — 节点积压情况（已有接口但前端未用）
4. 在 admin 后台增加流程监控看板

### 5.5 P2 — 流程版本升级

**现状**：`PUT /flow/manager/`upgrade`/{flowCode}` 接口存在，但升级逻辑（现有实例迁移）不明确。  
**建议**：
1. 明确版本升级策略：现有运行中实例继续用旧版，新实例用新版
2. 提供"强制迁移"选项：将特定实例迁移到新版本
3. 前端流程列表明确展示版本状态

### 5.6 P2 — 子流程能力

**现状**：NodeInstance 中有 `subFlowInstId` 字段，FlowInstance 有 `isSubInst/preInstId/preNodeInstId` 字段，说明子流程在设计上已有支持。  
**建议**：
1. 验证子流程的完整可用性（创建 → 执行 → 回调父流程）
2. 如子流程能力不完整，补充子流程 DDE 组件（`createSubFlow`）
3. 在流程编辑器中支持"调用子流程"节点类型的可视化配置

---

## 六、接口清理建议

### 6.1 建议废弃（标记后逐步移除）

| 接口 | 原因 |
|------|------|
| ~~`POST /flow/manager/instance`~~ | ~~已复核：该接口为"更新流程实例业务信息"（flowOptName/flowOptTag/userCode/unitCode），与 createInstance 不重复，不废弃~~ |
| `POST /flow/manager/instance/state` | 被 `suspend/activate/stop` 三个语义化接口取代 |
| `POST /flow/task/moveUserTaskTo`（全量转移） | 功能包含在 `moveSelectedUserTaskTo` 中，加 `selectedAll=true` 参数替代 |
| `POST /flow/task/moveUserTaskToByOs` | 按操作系统转移使用场景极少，可由 moveSelectedUserTaskTo 的过滤条件覆盖 |

### 6.2 建议合并

| 当前接口 | 合并建议 |
|----------|----------|
| `POST /flow/engine/workTeam` + `POST /flow/engine/workTeam/single` | 合并，批量传数组即可 |
| `POST /flow/engine/organize` + `POST /flow/engine/organize/single` | 同上 |
| `GET /flow/task/relegate/grantor/{grantor}` + `GET /flow/task/relegate/grantee/{grantee}` + `GET /flow/task/relegates` | 合并为 `GET /flow/task/relegates?grantor=&grantee=&...` |

### 6.3 建议补充

| 新接口 | 说明 |
|--------|------|
| `GET /flow/task/myTasks` | 聚合待办接口 |
| `POST /flow/engine/transferNode` | 节点转办 |
| `POST /flow/manager/instance/{id}/urge` | 催办 |
| `GET /flow/view/flowStats` | 流程统计 |
| `GET /flow/view/stageStats` | 阶段统计 |
| `POST /flow/engine/appendNode` | 后置加签 |

---

## 七、执行计划

### Phase 1 — 接口治理（2-3周）
1. **废弃重复接口**：标记 `/flow/manager/instance/state`(POST) 为废弃，下个版本移除（`/flow/manager/instance`(POST) 已复核为更新业务信息接口，不废弃）
2. **合并接口**：workTeam/organize 的 single vs batch 接口合并，委托查询三合一
3. **补充文档**：对 `/flow/task` 下所有接口补充 Swagger `@Operation` 说明

### Phase 2 — 待办中心（3-4周）
1. 实现 `GET /flow/task/myTasks` 聚合接口
2. locode-shell 实现"待办中心"面板
3. 实现 `GET /flow/task/myCompletedTasks` 已办接口

### Phase 3 — 审批流增强（2-3周）
1. 新增 `flowApprove` DDE 组件
2. 流程编辑器支持"审批模式"节点快捷配置
3. 实现 `POST /flow/engine/transferNode`（转办接口）

### Phase 4 — 通知与监控（3-4周）
1. 新增 `flowNotify` DDE 组件，集成 NotificationCenter
2. 补充 `/flow/view` 统计接口
3. admin 后台增加流程监控看板

### Phase 5 — 子流程与高级能力（按需）
1. 验证并完善子流程能力
2. 新增 `flowTimer` DDE 组件
3. 流程版本升级策略文档化

---

## 八、风险提示

1. **废弃接口前需确认前端调用**：`/flow/manager/instance`(POST) 在 admin 后台 `flowManagerApi.add` 中被调用，废弃前需同步修改前端
2. **接口合并需要版本管理**：建议保留旧接口并标记 `@deprecated`，给前端留过渡期
3. **待办中心涉及权限**：不同用户只能看到自己的待办，需确认现有接口的权限检查逻辑正确
4. **子流程能力未经完整测试**：数据模型支持但业务逻辑可能不完整，建议先做 E2E 测试再开放前端入口
