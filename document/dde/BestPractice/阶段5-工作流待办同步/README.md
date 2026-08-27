# 阶段 5 工作流待办同步模板

> 对应 `document/workflow/workflow-performance-plan.md` P3（业务侧待办表，主推方案）。
> 平台能力前置已就绪：`viewFlow(viewType=lastUpdateNode, timeSpan)`（2026-08-26 提交 3ab3c85d5）。
>
> 与阶段 1 模板同样：**项目级可复制样例，不是平台内置协议**；不在 locode 主库建表。

## 使用前提

1. 在业务库执行 [`sql/todo-sync-tables.sql`](./sql/todo-sync-tables.sql) 建 `biz_flow_task`（表名/字段可调整，`NODE_INST_ID` 主键与 `SYNC_BATCH` 列不可少）。
2. 业务库注册为 DataService，并同步表元数据（sqlWrite 前提）。
3. 复制 `flows/todo-sync-demo.json`，替换 `{{...}}` 占位符（见下表），将 demo 前部的 `defineData` 节点替换为真实的 `createFlow` / `submitFlow` / `flowStatus` 流程操作节点。
4. 不把真实数据库地址、账号、密码提交到模板或 flow JSON。

## 占位符

| 占位符 | 含义 | 示例 |
| --- | --- | --- |
| `{{todoTableId}}` | 业务待办表的元数据表 ID（sqlWrite 用） | `ds_lobby.meta_biz_flow_task` |
| `{{todoTable}}` | 业务待办表物理表名（sqlRun 用） | `biz_flow_task` |
| `{{todoServiceId}}` | 业务库 DataService ID（sqlRun 的 databaseId） | `ds_lobby` |
| `{{flowInstId}}` | 流程实例 ID（测试 demo 用参数；真实接入来自流程操作节点输出） | API 请求参数 |
| `{{syncBatch}}` | 本次同步批次号（UUID / 时间戳，孤儿收敛依据） | 调用方生成传入 |
| `{{timeSpan}}` | 增量回看窗口（必须大于编排内最大间隔） | `30m` |

## 模板写法要点（实测约定，勿改）

- **callParams 中引用上游数据集**必须用结构化表达式 `{"__type__":"template","value":"=节点ID.字段"}`；
  裸字符串 `"=节点ID.字段"` 不会被求值（`OptNodeParamUtil.fetchValue` 只处理 `__type__` 包装）。
- **fieldMap 中引用行内字段**用 `${字段}`（如 `${nodeInstId}`，行上下文 = 当前输入行）；
  **引用行外的全局值**（如批次号）用 `${__.节点ID.字段}`（`__.` 前缀 = 从 BizModel 根取数据集，
  见 `DataRowVariableTranslate`/`BizModelJSONTransform.fetchRootData`）。
- **sqlRun 必须带 `databaseId`**（业务库 DataService ID），否则参数校验报 701。
- demo 的 `defineData` 参数名为 `jsonValue`（非 template）。

## 同步语义（对账式，不物理删除）

```
流程操作节点（createFlow / submitFlow / flowStatus）
   └─ 输出 flowInstId 落数据集
② viewFlow(lastUpdateNode, timeSpan)   全量变动（含活动 N/W/T/P/S 与关闭 C/F/B，不过滤）
③ sqlWrite(writeType=merge)           按 NODE_INST_ID upsert：
                                       存在→更新（关闭态行随增量把本地行置关闭 = 同步关闭本地）
                                       不存在→插入；SYNC_BATCH ← 本次批次号
④ sqlRun(孤儿收敛)                     update set NODE_STATE='F'
                                       where 本实例 and 仍活动态 and SYNC_BATCH <> 本次批次
                                       （仅窗口外历史遗漏；业务自加字段不受影响）
deleteFlow 分支                         sqlRun 物理删除本实例全部行（唯一删除场景）
夜间对账 Job（可选兜底）                 flowQuery 活实例清单 → 重跑②③④ → 清业务表孤儿
```

### 关键约束

- **不做状态过滤**：关闭态行的 LAST_UPDATE_TIME 同被更新、必在增量里，upsert 即同步关闭；加 filter 反而丢信息。
- **SYNC_BATCH 机制**：解决"not in 输入列表"无法参数化的问题——本批 upsert 的行打本批次号，收敛条件是"活动态且批次号非本批"，精确且幂等（同批次重复执行结果一致）。
- **③→④ 顺序不可颠倒**：先 upsert 后收敛（先收敛会把刚插入的行误关）。
- **timeSpan 宁可重叠不可漏**：必须大于编排内流程操作→viewFlow 的最大间隔（含排队/重试）；重叠拉取由 merge 幂等吸收。
- 事务策略建议 `batch + stop`（对账失败即停，下次操作重拉全量快照自愈）。
- 已办轨迹天然保留：业务表行被 update 为 C/F 状态而非删除。

## 测试

- Demo 流程（`flows/todo-sync-demo.json`）：`defineData` 模拟流程操作输出，走完整 ②③④ 链路。
- 集成测试 `TodoSyncFlowDemoTest`（真实 MySQL test 库）：覆盖三个场景——
  1. 全量同步：3 行变动（2 活动 1 关闭）upsert 落库，状态正确；
  2. 孤儿收敛：业务表预置 1 行本批未见的旧活动行 → 同步后置 F；
  3. 幂等：同批次重复执行结果一致。
