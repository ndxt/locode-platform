# 工作流与业务页面接入

所属领域：workflow。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

## 3. 三层桥接契约

### 3.1 PageBinding

NodeInfo.optCode 是办理页 pageId 唯一来源。optParam 已是 JSONObject（JSON_OBJECT），不重复存pageId，也不解析旧URL字符串。实际格式：

```json
{
  "viewPageId": "查看页ID",
  "mode": "form",
  "params": [{ "name": "flowOptId", "from": "flow", "expr": "flowOptId" }],
  "approve": { "mode": "S", "reject": "end" }
}
```

PageBindingSupport组装出参pageId/viewPageId/mode/params/approve/applicationId/moduleId/flowCode/optCode，发布检查映射name、审批枚举和W参数。pageId为空返回null。后端不解析页面正文，参数求值和URL组装由前端桥接完成；var目前仅保留声明，实际求值见backlog WF-03。

### 3.2 第二层：任务上下文 URL 协议（跳转标准）

待办/节点 → 页面的跳转 URL 由**前端桥接器**统一组装（唯一实现，替代各处手拼）：

```
/app/{applicationId}/page/{pageId}?nodeInstId=..&flowInstId=..&userCode=..&taskId=..&<{params 映射求值结果}>
```

- **标准上下文参数集**（保留名，任何绑定不得占用）：`nodeInstId`、`flowInstId`、`userCode`（当前办理人）、`grantor`（代办时委托人）、`taskId`。它们自动成为页面 `params.*`（页面引擎现成机制），页面表单/数据源即可用 `{{ params.nodeInstId }}` 取业务数据、提交给 submitFlow API。
- `params` 映射的求值发生在**前端桥接器**（从待办行/节点记录的既有字段取值），后端不参与 URL 组装——保持工作流后端对页面零感知。
- 页面提交后返回待办：页面动作 `navigate {pageId: 待办页}` 或 `history.back()`，均为页面引擎现成能力。

### 3.3 第三层：提交契约（页面 → 工作流，已有，模板化）

页面的提交链 = 现有动作编排的**模板化**（不新增引擎动作类型）：

```
onLoad:  数据源 fetch(业务数据, params.flowOptId/nodeInstId) → setFormField 回显
提交:    validate(formRef) → callGateway(gatewayFileId=submitFlow包装API,
         data={{ ...values, nodeInstId: params.nodeInstId, userCode: params.userCode }})
         → onSuccess: message + navigate(返回待办)
```

由工作流前端资产包提供**页面模板（preset）**："工作流办理页"脚手架一键生成上述结构（表单字段由业务表元数据或页面作者自定），页面引擎只当它是普通页面——**不修改 engine/schema 核心**。

---

## 5. 关键设计决策说明

### 5.1 optParam 多义性的处理

`optParam` 在不同节点类型下语义不同（C=页面参数 / D(S)=脚本 / D(C)=API 参数 / 子流程=变量）。本方案**只收窄 C 节点**（及游离节点）的 optParam 为 PageBinding JSON，其余用途不动——避免一次性的大迁移；长期若新增结构化列（DDL）再做全量语义拆分（需独立评审）。

### 5.2 为什么参数映射求值放前端而非后端

- 后端求值需要读页面 paramsSchema（跨工件依赖，破坏零依赖红线）；
- 待办行/节点记录上已有所需字段（flowOptId/flowInstId/userCode/optParam），前端求值零额外请求；
- 若未来 DDE 编排需要（如消息里带办理链接），再在 DDE 层提供"组装任务链接"组件（消费统一出参 P1-4，仍不依赖页面包）。

### 5.3 业务交互边界

subject挂接、双页面与完成回调属于条件增强方向，现行接入复用页面和DDE，不恢复旧ApproveFlowEngine/RuleFlowEngine。

### 5.4 独立性验证清单（实施时自查）

- `workflow` 包 Java 无 `net.locode.platform.page` import；
- `page` 包 Java 无 `net.locode.platform.workflow` import；
- `@shenbi/engine`/`@shenbi/schema` 核心包无工作流专用代码（模板/预设放独立资产包）；
- 页面删除/下线只导致跳转失败提示，不影响流程流转；
- 工作流换绑任意 pageId（或外部 URL）无需改引擎代码。

---
