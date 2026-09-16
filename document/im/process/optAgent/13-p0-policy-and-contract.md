# 13 P0 应用助手配置、限额与最小交互契约

日期：2026-09-16；分支 `codex/opt-agent`，尚未提交。

> 后续更新：完整接口定义摘要、常驻 Java/Node 部署及真实模型只读验收已完成，见 [14](./14-p0-definition-and-resident-acceptance.md)。本文的“尚未部署”等描述是本批次当时状态。

## 1. 应用级配置与默认行为

配置使用既有 Java 应用字段 **`appSetUp.optAgent`**。运行端读取 `/app/info/{applicationId}`，维护沿用有开发权限校验的 `/app/info/config/{applicationId}`，不另建配置存储。

缺少配置时助手默认关闭；无效配置拒绝运行。管理接口不受助手开关影响，开发者仍可以维护配置。该规则作用于升级后的 Runtime；未配置的其他应用不能直接沿用旧 Runtime 会话，需要先由开发者明确启用。

TestOnt01 已通过 UserD 的正式配置入口保存并回读确认，配置见 [p0-assistant-config.json](./p0-assistant-config.json)：

| 配置 | 试点值 | 运行约束 |
| --- | --- | --- |
| `enabled` | true | 会话、附件、消息请求均检查 |
| `allowedApiIds` | 本人查询、审批详情两个 API | 模型只看到白名单内工具；执行前再次检查，与用户 Java 权限取交集 |
| `attachments` | false | 拒绝上传及文件引用入口 |
| `maxSessionsPerUser` | 5 | 同一实例内按用户、租户、应用计数，超过返回 429 |
| `maxMessageChars` | 4000 | 超长消息在调用模型前返回 413，以 JS 字符串长度计数 |
| `maxToolCallsPerTurn` | 4 | 每轮实际 Gateway 调用尝试前计数，超限不再调用 |

硬上限分别为 50 个会话、32000 个消息字符、16 次工具调用。单个会话同时只允许一个活跃消息流，避免并发修改历史；流取消后等待生产者退出才释放锁。新增本人会话删除入口 `DELETE /sessions/{sessionId}`，可以释放会话配额，活跃会话不能删除。

P0 **只允许显式声明读取效果的业务 API**。执行前要求 Java MCP 详情中的 `_meta.execution.effect === "read"`，且 `annotations.readOnlyHint === true`。仅由 GET 推导出来的只读提示不够，缺少显式 effect 也拒绝执行。写操作即使被开发者加入白名单，也不会执行；当前配置不接受 `allowWrites` 字段。前期审批验收使用正式业务接口验证契约，不代表助手写能力已开放。

## 2. 配置版本与保存

对规范化配置计算 SHA-256 `policyDigest`：包含开关、排序去重后的 API 白名单、附件策略和限额。创建会话时保存摘要，后续请求若配置改变返回 409，要求建立新会话；已有会话仍可在当前应用准入允许时删除。

每次 Gateway 执行前重新读取应用配置，比较会话摘要和当前摘要，再验证目标 API 授权；开关关闭、摘要变化、API 不在白名单或不属于只读接口均停止执行。

`policyDigest` **仅覆盖助手配置**，不等于覆盖 API 执行图、输入输出契约的 `definitionDigest`。配置检查与业务调用也不是同一个事务，不承诺撤回已开始的调用。Java 权限校验继续作为最终业务权限检查；原子操作准入、业务幂等和写回执仍待后续实现。

本轮保存完整 appSetUp，保留其他字段；保存前回读比较、保存后验证。首次尝试在登录/读取阶段超时，尚未生成备份和写入检查点，因此未发起配置写入；确认服务正常后重试成功。保存前比较不替代服务端原子版本控制。

- 初始配置脚本：[p0-apply-app-policy.mjs](./scripts/p0-apply-app-policy.mjs)，必须显式 `--apply`。已有 optAgent 配置时停止，不自动覆盖；未知写入结果不自动重试。
- 修改前备份：[p0-app-setup-before-2026-09-16.json](./rollback/p0-app-setup-before-2026-09-16.json)。本次原 appSetUp 为空。
- 回滚时读取最新 appSetUp，只恢复备份对应的 optAgent 状态，保留此后其他字段；经正式配置接口保存。不能把整个旧备份覆盖后续配置。

## 3. 最小交互结构

已定义 [JSON Schema](./p0-interaction-contract.schema.json) 和 [示例](./p0-interaction-examples.json)：

- `surface.navigation`：标题、平台 pageId 和简单参数。没有任意 URL、HTML 或组件代码字段。
- `action.query`：actionId、optApiId、参数和 policyDigest，仅定义查询动作。
- `result.query`：关联 actionId，区分 succeeded/failed/unknown；成功必须有 data，失败或未知必须有 message 且不能携带成功 data。

三类消息都含 protocolVersion 与租户、应用、会话范围。示例中的页面、会话、摘要和结果是格式样例，不代表真实页面、真实摘要或查询回执。

这一步完成 **协议格式定义**，尚未将新消息接入 SSE、导航宿主或渲染器。Schema 校验也不是权限证明：P1 接入时必须与已授权会话绑定，核验 pageId/参数白名单；结果必须由实际服务回执生成，不能将模型构造的 succeeded 当作业务完成。P0 不预建动态表单、自由 SQL 和后期所有图表类型。

## 4. 验证与部署状态

| 验证 | 结果 |
| --- | --- |
| Node 身份、范围、配置、限额与工具回归 | **56/56 通过** |
| web-api TypeScript 检查 | 通过 |
| 配置保存后的真实权限预检 | **21/21 通过** |
| 新 Gateway 入口真实只读查询 | 返回 10 行；没有调用 LLM |
| 试图调用未列入白名单的保存 API | 在执行前拒绝，没有产生业务写入 |
| 交互结构校验 | 3 个合法样例通过，7 个非法样例拒绝 |

汇总证据：[p0-policy-2026-09-16.json](./acceptance/p0-policy-2026-09-16.json)。真实权限脚本已更新为校验试点 policyDigest。

```powershell
# 仓库根目录：检查交互协议
node document/im/process/optAgent/scripts/p0-interaction-contract-check.mjs

# cwd: locode-www/vendor/claude-lib/apps/web-api
node --import tsx --test test/runtime-agent.test.ts test/server-runtime-agent.test.ts
node ../../../../node_modules/typescript/bin/tsc -p tsconfig.json --noEmit
node --import tsx ../../../../../document/im/process/optAgent/scripts/p0-runtime-scope-preflight.mjs
```

应用配置已保存到 Java；**常驻 Node Agent 尚未部署本轮代码**，不能认为旧进程已执行上述限制。真实验证使用当前源码和真实 Java 接口，会话配额与活动锁仍为单实例内存状态，不是跨实例限流或持久会话存储。当前也没有专用配置界面。

## 5. P0 剩余工作

常驻 Node 与前端联动部署、完整 API 定义版本摘要、统计试点接口、写结果查证/幂等准备、未关闭的基线差异及最终端到端验收。应用助手配置已有正式存储与可回滚样本，最小交互类型已有机器可校验定义，但不能据此将整个 P0 标为完成。

本轮不需要用户手工改权限或数据库。
