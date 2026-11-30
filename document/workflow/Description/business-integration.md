# 工作流与业务页面接入

所属领域：workflow。状态：当前实现与契约。更新日期：2026-11-04。
业务设置改进及验证范围见 [执行记录](../process/2026-11-04-interactive-node-business-settings.md)。待办同步第 6 节更新/核验：2026-10-24。

## 3. 三层桥接契约

### 3.1 PageBinding

NodeInfo.optCode 保存业务操作，标准页面打开器将它作为办理页 ID。应用待办可以自行决定打开哪个页面或如何办理；空值或 `NO` 表示未指定业务操作，不取消参数配置或审批规则。当前交互节点选择器选择页面，不将任意操作 ID 自动作为 API 执行。

节点定义的 `optParam` 是 JSONObject（JSON_OBJECT）；工作流编辑 JSON 可用对象或 JSON 文本表示。它保存静态节点配置，不重复存 `pageId`。示例：

```json
{
  "viewPageId": "查看页ID",
  "mode": "form",
  "params": [{ "name": "recordId", "from": "flow", "expr": "flowOptId" }],
  "approve": { "mode": "S", "reject": "end" }
}
```

`optParamsJson` 是运行时出参，不是新的数据库字段。普通待办与节点实例列表经 PageBindingSupport 深拷贝完整 optParam，并补充权威 pageId/optCode/applicationId/moduleId/flowCode；原配置、未知扩展键、参数行扩展和空值保留，未指定业务操作时也返回配置。动态实例信息仍在任务/节点记录上，审批节点还可附带 approveSummary。

后端不读取页面正文。参数求值和打开页面由前端完成；参数完整性只进入现有定义诊断，不增加保存/发布门禁。`var` 流程变量仍未实现，见 backlog WF-03；不把未知来源静默解释成常量。

### 3.1.1 编辑面板

业务设置依次为审批规则及细项、业务操作、打开方式、查看页、参数设置。审批标题右侧的小开关负责启用和移除审批；移除只删除 approve，保留其他配置，审批方式不提供可选空值。业务操作标题右侧放置脚手架图标，提示为“生成并绑定办理页（脚手架）”；参数设置标题右侧放置添加参数 `+` 和高级 JSON `</>` 图标，并以提示说明操作，不另占整行。

页面参数说明来自目标页 `paramsSchema`，与业务助手使用相同契约（编辑器读草稿，助手读发布版本）。声明列表与参数名候选只展示需配置的业务参数，并显示类型、描述、必填和枚举；可选声明不因显示就写入节点。查看页不同则同时展示其业务参数声明。参数可自行添加和删除；切换页面、声明读取失败不会删除已配项，加载失败与未声明分别显示。

参数编辑保留空行和空字符串，未知字段只在用户明确改动该字段时更新。参数设置标题旁的 `</>` 图标打开高级编辑，修改完整 optParam JSON：应用合法对象后与表单同步，取消保留原配置；语法错误留在弹窗草稿供修正，不影响原流程保存。原生参数仅用一句自动传入提示说明，不在声明列表逐项显示或进入目标参数名候选；已配置的同名项不清洗，`task` / `flow` 来源仍可供其他业务参数名映射原生字段。

### 3.2 第二层：任务上下文 URL 协议（跳转标准）

待办/节点 → 页面的跳转 URL 由**前端桥接器**统一组装（唯一实现，替代各处手拼）：

```
/applications/{applicationId}/page/{pageId}?nodeInstId=..&flowInstId=..&flowOptId=..&userCode=..&mode=form&<{params 映射求值结果}>
```

- **标准上下文参数集**（保留名，自定义映射不能覆盖）：`nodeInstId`、`flowInstId`、`flowOptId`、`userCode`（办理人）、`grantor`（委托人）、`taskId` 及有效打开方式 `mode`。只传已有值，原生任务没有 taskId 时不虚构。它们成为页面 `params.*`，例如 `{{ params.flowOptId }}` 可读取业务主键。
- 常量映射 `from=const` 保留空字符串和原有空格；JSON 值经 JSON 编码传入，页面按声明解码。`task` 读取任务上下文；`flow` 读取流程实例字段，优先使用来源明确的记录字段，必要时补查当前实例，不把节点状态或办理人误当流程状态或发起人。未知来源保留配置但不求值。
- `mode=view` 或调用方显式查看时优先打开有效 viewPageId；未指定查看页则使用业务操作页。有查看页时，即使业务操作未指定也可查看；无可打开页面时由待办自己处理。`mode` 是页面展示提示，授权仍由原有业务接口判断。生成的办理页在 view 模式禁用表单和提交；自定义页面自行消费其参数。
- 页面提交后返回待办：页面动作 `navigate {pageId: 待办页}` 或 `history.back()`，均为页面引擎现成能力。

### 3.3 第三层：提交契约（页面 → 工作流，已有，模板化）

页面的提交链 = 现有动作编排的**模板化**（不新增引擎动作类型）：

```
onLoad:  数据源 fetch(业务数据, params.flowOptId/nodeInstId) → setFormField 回显
提交:    validate(formRef) → callGateway(gatewayFileId=submitFlow包装API,
         data={{ ...values, nodeInstId: params.nodeInstId, userCode: params.userCode }})
         → onSuccess: message + navigate(返回待办)
```

由工作流前端资产包提供**页面模板（preset）**：选择页面名称及现有提交 API 后，“生成并绑定办理页”创建页面草稿并回填节点 optCode，随后读取新页参数声明。业务表单和数据加载由页面作者补全；创建失败保留原绑定，创建成功不代表已发布。页面引擎只当它是普通页面，不修改 engine/schema 核心。

---

## 5. 关键设计决策说明

### 5.1 optParam 多义性的处理

`optParam` 在不同节点类型下语义不同（C=交互参数 / D(S)=脚本 / D(C)=API 参数 / 子流程=变量）。交互节点在既有 JSON 中使用 mode/viewPageId/params/approve，并保留自定义扩展；其他节点保持自身语义，不新增数据库字段或拆分配置系统。

### 5.2 为什么参数映射求值放前端而非后端

- 页面参数契约读取属于编辑器；工作流后端只提供节点配置和已授权的实例数据；
- 待办行/节点记录已含标准上下文，普通跳转不额外查询页面；只有缺少所需流程字段的映射才补查实例；
- 若未来 DDE 编排需要（如消息里带办理链接），再在 DDE 层提供"组装任务链接"组件（消费统一出参 P1-4，仍不依赖页面包）。

### 5.3 业务交互边界

subject挂接、双页面与完成回调属于条件增强方向，现行接入复用页面和DDE，不恢复旧ApproveFlowEngine/RuleFlowEngine。

### 5.4 独立性验证清单（实施时自查）

- `workflow` 包 Java 无 `net.locode.platform.page` import；
- `page` 包 Java 无 `net.locode.platform.workflow` import；
- `@shenbi/engine`/`@shenbi/schema` 核心包无工作流专用代码（模板/预设放独立资产包）；
- 页面删除/下线只导致跳转失败提示，不影响流程流转；
- 工作流换绑 pageId 无需改引擎代码；自定义待办的外部跳转由应用自行实现，标准打开器不把任意 URL 当页面 ID。

---

## 6. 业务待办同步的完整性合同

平台流程/节点状态是来源，业务待办表是投影。创建、提交以及撤回、退回、停启等会改变待办的业务操作后，若该业务需要业务待办或外部同步，统一调用复用的同步子模块；不需要业务投影时不额外创建同步链路。流水、业务流程摘要分别按各自语义处理，不把“同步待办”当成平台运行前置。

| 模式       | 原生来源                                                                         | 可执行更新                                                        | 缺席行处理                                                                         |
| ---------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 全量对账   | `viewFlow(viewType:nodeList)`，目标实例全部已办与在办节点，当前入口不分页        | 以 nodeInstId 为稳定业务键 merge upsert；使用本次 SYNC_BATCH 标记 | 仅在来源成功完整返回并完成 upsert 后，才能关闭同实例、未出现于完整快照的本地活动行 |
| 时间窗增量 | `viewFlow(viewType:lastUpdateNode,timeSpan)`，仅 LAST_UPDATE_TIME 在窗口内的节点 | 按返回的明确 nodeState merge upsert，包含明确关闭态               | 不关闭；空集合不代表平台无活动待办，遗漏通过另行全量对账补偿                       |

完整快照是对来源集合的语义要求，不由批次号或 timeSpan 大小证明。当前模板采用非分页 nodeList；读取失败、取消、截断或分片未尽时不得当空完整快照做缺席关闭。未来采用分页/分片来源须先证明全部必要页成功且属于同一一致范围，再执行对账，不能把单页模板直接推广。

最小反例是一个仍有效的 N 节点一小时前更新，本轮只拉最近 30m。节点不在增量返回中仍可能有效；按未命中 SYNC_BATCH 置 F 会误关待办。`SYNC_BATCH` 仅用于完整快照对账，与额外设计通用请求幂等系统不同。

执行资源唯一源为 [business-integration/flows](../../../locode-platform-core/src/test/resources/workflow/business-integration/flows/)：全量 `todo-sync-demo.json` 与增量 `todo-increment-sync-demo.json`。两者都使用 nodeInstId merge，正常重跑不重复行，不先删后插抹业务扩展字段。来源失败沿原错误结束，不能吞成空列表。

对账是投影同步，不承诺跨平台库/业务库的原子事务。提交或同步响应不明确时先核原流程/节点/业务记录，不重放流程操作来“补同步”；在实际状态已确认后，按同一目标执行必要的投影补偿。普通系统角色、按钮显隐和同步成功不证明实际办理权限。

回归入口为 [TodoSyncFlowDemoTest](../../../locode-platform-core/src/test/java/net/locode/platform/dde/engine/bizopt/workflow/TodoSyncFlowDemoTest.java)，使用私有 H2、真实 NodeInstanceDao 与 FlowRuntimeQueryServiceImpl 查询和原生 DDE/SQL，不连接默认远程数据库。覆盖窗口外活动与关闭节点、空增量、并行分支、完整对账补偿、来源失败和稳定重跑；该隔离机制验证不等于真实业务现场通过。
