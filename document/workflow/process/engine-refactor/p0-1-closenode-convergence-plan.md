# P0-1+P1-3「关闭节点逻辑收敛」实施方案（已完成）

> 编写：2026-07-28。前置：低风险包已提交（`da446b81`）。
> 状态：**已完成**（2026-07-29）。已补回归测试、完成四处关闭逻辑收敛，并通过模块测试与 Spring 容器启动验证。

## 1. 现状（重复点）

"关闭节点 + 结束子流程"逻辑分散在 4 处，约 60 行同构：

| 位置 | 行 | 目标状态 | 备注 |
| --- | --- | --- | --- |
| `FlowExecutionServiceImpl.closeNodeInstanceInside(Collection, Date, userCode)` | L92 | F | public，唯一对外入口；内部被 L574/L815 调用 |
| `FlowNodeDispatchServiceImpl.disableOtherBranchNodes` | L82-119 | F | 内联：同 token 节点 + 结束 W 子流程 |
| `FlowNodeDispatchServiceImpl.resetFlowToThisNode` | L434-534 | **B** | 内联：下层节点（closeNodeType A/N/O 分支） |
| `FlowScriptRuntimeImpl.private closeNodeInstanceInside(NodeInstance)` | L457-470 | F | 副本，硬编码 `"system"`；被 closeNodes/closeAllIsolatedNodes/closeAllOtherNodes 调用 |

## 2. 收敛方案

### 2.1 `closeNodeInstanceInside` 加 `targetState` 参数（低风险，现有 F 行为不变）
- 接口 `FlowExecutionService`：`void closeNodeInstanceInside(Collection<NodeInstance> sameNodes, Date currentTime, String userCode, String targetState);`
- Impl L101：`ni.setNodeState(NodeInstance.NODE_STATE_FORCE)` → `ni.setNodeState(targetState)`
- 现有 2 调用（L574/L815）末尾加 `NodeInstance.NODE_STATE_FORCE`

### 2.2 FlowScriptRuntimeImpl（P1-3）
- 注入 `@Lazy private FlowExecutionService flowExecutionService;`（解循环：Execution→Script 自动节点，Script→Execution 需 @Lazy）
- 删 private `closeNodeInstanceInside(NodeInstance)`（L457-470）
- `closeNodes`/`closeAllIsolatedNodes`/`closeAllOtherNodes` 中的 `closeNodeInstanceInside(ni)` →
  `flowExecutionService.closeNodeInstanceInside(List.of(ni), DatetimeOpt.currentUtilDate(), "system", NodeInstance.NODE_STATE_FORCE)`

### 2.3 FlowNodeDispatchServiceImpl.disableOtherBranchNodes（P0-1，置 F）
- 现内联循环（L219-238）改为：遍历收集匹配 token 的节点到 `List<NodeInstance> toClose`，循环后 `flowExecutionService.closeNodeInstanceInside(toClose, updateTime, optUserCode, NodeInstance.NODE_STATE_FORCE)`
- 保留结尾 `flowInst` 的 lastUpdator/lastUpdateTime/updateObject

### 2.4 FlowNodeDispatchServiceImpl.resetFlowToThisNode（P0-1，置 B）
- 现内联循环（L635-666）改为：收集匹配节点到 list，`closeNodeInstanceInside(list, updateTime, updateUser, NodeInstance.NODE_STATE_ROLLBACK)`
- 保留 closeNodeType A/N/O 分支判断与后续新节点创建逻辑

## 3. 测试需求（收敛前必须补，否则盲改核心调度无兜底）

已新增 `FlowNodeDispatchServiceImplTest`、`FlowScriptRuntimeImplTest` 专门回归测试，覆盖收敛前后关闭行为等价性。

### 3.1 FlowNodeDispatchServiceImplTest（新建）
- `disableOtherBranchNodes`：构造 FlowInstance + 多 token 的 NodeInstance，验证仅同 token 的活动节点置 F、W 态节点触发子流程 `endInstance`、flowInst 更新
- `resetFlowToThisNode`：验证下层节点置 B（ROLLBACK）、W 子流程结束、closeNodeType=O 关闭其他分支

### 3.2 FlowScriptRuntimeImplTest（新建）
- `closeNodes`/`closeAllIsolatedNodes`/`closeAllOtherNodes`：验证目标节点置 F、userCode="system"

## 4. 风险
- 循环依赖：Execution↔Script，靠 `@Lazy` 破环；已通过 Spring 容器启动验证。
- disable/reset 是核心调度（回退/重置/分支关闭），行为等价靠 §3 测试兜底。
- 收敛后 `closeNodeInstanceInside` 的 targetState 入参需在调用方显式传，避免误用。

## 5. 关键文件
- `/Users/codefan/projects/centit/locode/locode-platform-core/src/main/java/net/locode/platform/workflow/service/FlowExecutionService.java`
- `.../service/impl/FlowExecutionServiceImpl.java`（L92/L574/L815）
- `.../service/impl/FlowScriptRuntimeImpl.java`（L457-511，注入区 L39-52）
- `.../service/impl/FlowNodeDispatchServiceImpl.java`（disableOtherBranchNodes L82、resetFlowToThisNode L434）
- 参照：`workflow-service-impl-structure-analysis.md` §6 P0-1/P1-3

## 6. 完成与验证记录

- `mvn -o -pl locode-platform-core test`：291 个测试全部通过。
- `mvn -o -f locode-background-apis/pom.xml -Dtest=BackgroundApisContextLoadTest test`：Spring 上下文测试通过。
- `mvn -o -f locode-background-apis/pom.xml test`：17 个测试全部通过。
- 测试 profile 设置 `framework.session-redis.enabled=false`，并提供无操作 Session Repository，避免连接外部 Redis；生产环境默认仍启用 Redis Session。
