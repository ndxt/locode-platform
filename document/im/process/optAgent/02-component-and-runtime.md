# 02 组件与运行架构

> 以下新增字段、类型和接口均为建议契约，不表示当前代码已提供。先按试点实现必要部分，不一次性建设全部框架。

## 1. 对应用开发者提供什么

产品形态是在应用配置中启用“业务助手”，并复用页面物料中的 `AgentBubble`。对话工作台是它的后续展示模式。`OptAgent` 是本方案名称，不要求立即更换现有物料名。

### 1.1 开发者接入流程

1. **启用应用助手**：选择现有 Agent Profile、展示位置、默认业务范围、模型和调用预算。
2. **选择业务能力**：从应用已发布 API 中勾选可发现、可查询、可办理的接口；默认不暴露全部工具。现有 toolSet 作为范围引用，不能复制维护接口定义。
3. **补齐业务描述**：用途、用户常用说法、必要参数、操作后果、对象选择方式和成功结果。可由设计期神笔生成候选，开发者确认。
4. **绑定页面**：为复杂操作指定办理页/查看页，标明业务参数映射；已有工作流优先读取 PageBinding。
5. **选择问数能力**：第一期勾选统计 API；后期另行勾选已准入的分析数据集与指标。
6. **预览与发布**：以不同业务角色运行验收问题；随应用配置发布，引用已发布工件，输出缺失绑定和冲突诊断。

开发者不需要写 Agent 循环和通用提示词。平台负责工具协议、参数表单、鉴权、回执、图表适配和观测。开发者仍负责业务规则和指标口径，模型只能提供建议。

### 1.2 最小应用配置

建议把以下配置纳入应用现有扩展配置及发布快照；具体持久字段在阶段 0 确认，避免先建独立配置中心。示例值均为说明用途的占位 ID。

```json
{
  "version": "1",
  "applicationId": "APP_HR",
  "enabled": true,
  "profileId": "business-assistant",
  "displayMode": "floating",
  "toolSetId": "HR_APPROVED_TOOLS",
  "capabilities": {
    "navigation": true,
    "forms": true,
    "analyticsApi": true,
    "analyticsSql": false
  },
  "ontologyRefs": [],
  "analyticsDatasetIds": [],
  "maxToolCallsPerTurn": 8,
  "defaultTimeZone": "Asia/Shanghai"
}
```

`toolSetId` 与 profile allowlist 只能缩小用户的业务权限。SQL 数据集需单独准入。身份、租户、令牌、可信确认状态都不能由这些前端配置字段赋值。

### 1.3 组件分层

| 层 | 位置建议 | 职责 |
| --- | --- | --- |
| 可复用类型 | `packages/schema` 中的业务交互类型 | Surface、页面引用、表单描述、数据集描述的单一类型来源 |
| 通用渲染 | `packages/engine` | 渲染合法 PageSchema；提供必要受限能力入口，不依赖 Agent 或编辑器 |
| 助手交互 | 先扩展 `apps/applications/src/runtime/agent` | 任务卡、表单提交、图表交互、运行页面桥接 |
| 共用运行组件 | IM 接入时按实际重复抽到 `packages/locode-runtime-components` 或独立运行组件包 | 共享 Surface 渲染与宿主桥接，避免 IM 反向导入应用源码 |
| 设计时配置 | 现有物料契约、setter、应用配置界面 | 暴露业务助手配置；不在 editor 插件中实现业务 Runtime |
| 业务编排 | 现有 web-api Runtime | 动态发现、意图和参数生成、有限工具循环 |
| 业务服务 | Java `im`、`page`、`dde` 所属域 | 会话关联、执行记录、准入和查询执行 |

## 2. 总体架构

```mermaid
flowchart TB
  U[应用用户] --> UI[AgentBubble / IM / 会话工作台]
  UI --> H[交互宿主：表单、导航、图表]
  UI <--> N[现有 Node Agent Runtime]
  N <--> L[模型适配与服务端密钥]
  N --> C[授权能力发现与详情]
  N --> P[交互提案与参数收集]
  P --> H
  H --> X[Java 受控操作入口]
  N --> X
  C --> M[API 元数据 / 页面 / 可选本体 / 指标]
  X --> D[正式 DDE 与工作流]
  X --> Q[受控分析查询]
  D --> R[业务结果与现有日志]
  Q --> R
  R --> S[持久回执与结果引用]
  S --> UI
```

图中的“受控操作入口”是对现有业务调用路径的薄封装：解决当前对话提交确实需要的校验、去重和回执。它不重新实现角色系统、业务事务、工作流或本体运行引擎。

## 3. 业务能力目录：聚合读取，不重复建事实源

### 3.1 目录的内容

| 内容 | 权威来源 | 新增或补充项 |
| --- | --- | --- |
| 业务 API | 已发布 `OptApiInfo.extProps` 和现有 API 定义 | 输入输出补齐、用途、副作用、成功判断、幂等约定 |
| 页面能力 | 已发布页面、菜单及参数定义 | 页面用途、适用对象、允许的导航参数 |
| 流程办理 | 流程发布版本与 PageBinding | 读取办理/查看页映射，不平行复制节点 pageId |
| 领域语义 | 可选本体发布快照 | 输出运行端有权读取的摘要、动作实现引用 |
| 问数能力 | 统计 API 与已准入分析数据集 | 指标、维度、时间和关联口径，详见 03 |

将这些来源组装成当前请求的能力视图即可。试点用应用/模块过滤与关键词检索；确有召回不足后增加同义词、混合检索和重排。暂不建全平台向量库、对象索引或动作派生表。

### 3.2 API 扩展元数据示例

输入输出继续使用现有 `extProps` 规范；建议只在其下增加 `x-agent` 扩展，承载当前表单和检索需要的字段。下面不是完整 extProps：

```json
{
  "x-agent": {
    "enabled": true,
    "intents": ["请假", "申请休假"],
    "purpose": "提交请假申请，创建待审批记录",
    "interaction": {
      "preferred": "form",
      "fallbackPageId": "PAGE_LEAVE_APPLY",
      "fields": {
        "/body/leaveType": { "widget": "select", "dictionaryRef": "LEAVE_TYPE" },
        "/body/startDate": { "widget": "date" },
        "/body/endDate": { "widget": "date" }
      }
    },
    "execution": {
      "effect": "write",
      "confirmation": "submit",
      "idempotency": "business-key",
      "receiptLookupApiId": "API_LEAVE_BY_REQUEST",
      "resultEntityPath": "/data/leaveId"
    }
  }
}
```

类型、必填、枚举值、精度以输入 Schema 和业务端为准；UI 扩展只说明如何展示和选择。字典、远程选择器引用服务端登记的资源/API ID，不能是模型给出的任意 URL。业务人名、产品名先经有权查询的选择器解析成 ID；出现同名对象由用户选择。

`effect/confirmation/idempotency` 是开发者审核并发布的执行配置，仍需服务端验证。MCP `annotations` 只提供提示：GET 可能有副作用，POST 可能只查询，PUT 未必实现业务幂等，内部 API 也可能调用外部 HTTP。因此不能仅按 HTTP 方法自动决定风险或重试策略。

### 3.3 版本与冲突规则

- 工具身份用服务端解析的完整 `optApiId`，语义 name 供模型选用，发布时检查唯一性；UUID 前缀不能作为数学意义上的唯一性保证。
- 执行绑定 `definitionDigest`：覆盖 API 执行定义、输入输出契约、相关助手配置和发布状态。当前文档信息更新未必改变 publishTime，故只比较发布时间不够。
- 本体绑定没有实现、页面不存在、接口停用、定义冲突时，候选不可执行；明确返回待接入或契约过期。
- 正式业务用户只消费发布态；设计期候选和 fakeData 不能用于生成“真实业务完成”或“真实统计”结论。
- 目录缓存必须绑定租户、用户/权限指纹、应用、过滤条件和定义版本；权限变化失效，执行时再验。无实际缓存压力时先不建设缓存。

### 3.4 工具发现与真实 MCP 的区别

`/dde/meta/mcp-tools?detail=summary` 是 LOCODE 的发现摘要 API，不是可直接原样充当标准 `tools/list` 的响应：标准工具声明需要 `inputSchema`。本地 Agent 先调用“搜索业务能力”，再为少量候选取 full，并加入模型可调用工具集。

建议首轮检索 5～10 个候选，取 1～3 个完整契约；数量与实际 token 预算共同限流。分页耗尽与检索失败分别返回，不能把查询异常伪装成“没有权限内业务”。

对外正式 MCP 的 JSON-RPC、初始化、能力协商和身份委托可以后续适配，不能因为对象命名为 MCP 就宣称整套传输协议已具备。依据：[MCP Tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)。

## 4. 动态界面：结构可生成，能力由宿主约束

### 4.1 统一交互面 Surface

Surface 指会话中可更新的一块交互区域，如表单、图表、任务详情或已发布页面。外层只保存交互身份和引用，内部复用现有渲染能力。

```json
{
  "version": "1",
  "surfaceId": "SURFACE_001",
  "sessionId": "SESSION_001",
  "taskId": "TASK_001",
  "revision": 2,
  "kind": "form",
  "title": "请假申请",
  "contentRef": { "type": "oneTimePage", "pageId": "OTP_001" },
  "actionRef": { "actionId": "ACTION_001" },
  "state": "collecting",
  "expiresAt": "2026-09-15T12:00:00Z"
}
```

服务端校验当前用户、租户、应用、会话、Surface 和 action 的归属。`state` 是展示投影；业务完成状态来自执行记录。消息保存 Surface 引用与必要摘要，避免复制多份完整表单和结果数据。

支持的类型按阶段增加：`navigation`、`form`、`result`、`chart`、`page`、`task`。不将任意 HTML、JS、React 代码或远程插件包作为模型输出类型。

### 4.2 表单生成流程

```text
完整 inputSchema + 已发布 UI 提示 + 对话已收集参数
  → 确定性字段映射（日期、数字、枚举、关联对象）
  → 模型只建议布局、文案、预填值及必要字段分组
  → 服务端校验 FormSpec、参数来源与资源引用
  → 编译器生成受限 PageSchema
  → 复用 engine 和可信组件渲染
  → 用户补充、校验、提交
```

不满足表单子集的复杂契约（大型主从表、富文本编辑、复杂文件处理或业务定制校验）直接打开已发布业务页。生成失败最多修复一次；仍失败返回参数清单或已绑定页面。

首期允许文字、数值、日期、枚举、受控对象选择和普通布局。禁止模型定义 `script`、自由表达式、HTML 注入、动态模块导入、任意 datasource、自动提交 watcher，以及绕过受控入口的业务调用。关联选择器的读取也须鉴权。

不能只删除 `script` 字段：表达式、生命周期、watcher、事件、嵌套组件和资源引用都可能触发执行。推荐**先校验有限 FormSpec，再由可信编译器生成完整 PageSchema**；模型不能直接提交任意 PageSchema。编译器所需表达式由模板生成，外部数据只作为值。

已有发布页面有更大的功能范围，由应用原有开发/发布责任保证，不和临时生成页面共用同一信任级别。内嵌页面通过宿主参数和回执桥接，不能依赖模型操作 DOM。

### 4.3 交互事件

在既有 SSE/客户端协议上逐步扩展：

| 事件/命令 | 作用 | 可信来源 |
| --- | --- | --- |
| `surface.upsert` | 创建或更新表单、图表、页面卡 | 服务端校验后的提案 |
| `surface.submit` | 用户提交字段值和当前 revision | 前端 → 服务端；不能等同业务授权 |
| `action.confirm` | 提交确认或批准一个操作实例 | 已认证用户交互；绑定 action、参数摘要和版本 |
| `action.result` | 成功、失败、待核对、业务 ID | Java 执行记录 |
| `navigation.request` | 请求打开已授权页面 | 服务端返回 pageId 和允许参数 |
| `navigation.completed` | 页面已打开或用户返回 | 前端；仅表示导航完成 |

每个事件有 `eventId/sessionId/taskId/revision`，重放去重；过时 revision 不覆盖新表单。已有 `message_delta/source/tool_confirmation/tool_success` 可兼容映射，但工具成功事件必须与可信回执关联，不能任由客户端伪造“已办理”。传输事件不等于持久业务状态。

## 5. 可靠业务执行

### 5.1 最小平台工具面

这些是业务助手的逻辑工具，名称可以在实现时统一；不强制逐个暴露成新 HTTP 端点。

| 工具 | 功能 | 模型能否直接触发 |
| --- | --- | --- |
| `search_capabilities` / `describe_capability` | 按当前作用域发现页面、业务操作与统计 API | 可以，仅返回授权内容 |
| `query_business` | 执行已审核为只读的业务 API | 参数完整且准入时可以 |
| `prepare_action` | 固定业务操作、预填参数、生成待办理卡 | 可以；不产生业务写副作用 |
| `open_business_page` | 解析已发布页面与上下文参数 | 可以，由宿主执行导航 |
| `get_action_result` | 获取本人任务的可信回执 | 可以 |
| `submit_action` | 发起实际写操作 | 需满足应用配置与用户确认规则；模型无权制造确认凭据 |
| `query_analytics` | 统计 API 或已准入分析计划 | 按问数策略和预算执行 |

“帮我提交某记录”且信息完整时，可直接显示可提交的摘要卡，不再要求填写空表单。用户点击“提交”已是一次确认，普通写操作不再叠加无意义的第二次弹窗。删除、大批量修改等操作按业务政策展示对象、数量和影响；审批继续走业务流程角色。

需要确认的操作，`submit_action` 不以无约束工具暴露给模型。Node 的 Agent 委托身份只能读取、准备和查询回执；确认由携带用户认证的可信 UI 通道提交。若执行必须经过 Node，则 Java 给 UI 签发仅绑定该 action、参数摘要、定义摘要、用户与有效期的一次性执行许可，Node 只转交，Java 原子校验并消费。许可不进入模型上下文；`confirmed=true`、机器人文本和普通工具结果均不能替代许可。

如要支持免点击的自然语言确认，必须由宿主将一个明确待办、未变更参数和用户新消息绑定成一次用户意图事件，再经服务端策略判定。普通模型消息或工具返回中的“同意”无效；不在多个待办之间猜确认对象。首期使用卡片提交简化歧义。

### 5.2 提交顺序

1. 按当前认证上下文解析用户、租户和应用，服务端解析工具 ID，拒绝任意执行 URL。
2. 检查应用启用、工具准入、实际用户 API 权限、发布状态、定义摘要和对象级权限。
3. 验证表单 revision、参数 Schema、对象 ID；身份字段从会话注入，禁止模型覆盖。
4. 固定 `actionId + 参数摘要 + 定义摘要 + 对象版本 + 用户确认`，CAS 抢占执行权。
5. 进入与正式 DDE HTTP 路径等效的鉴权、数据范围、事务和日志链路。复用服务时不能漏掉控制器承担的权限逻辑。
6. 按业务成功契约读取结果；HTTP 200、SSE 完成或 `isAccept` 均不单独代表业务成功。
7. 保存业务 ID、DDE 日志/流程实例关联和回执；幂等刷新页面卡；必要时同步 `isAccept` 作为展示标记。

### 5.3 状态机及异常语义

```mermaid
stateDiagram-v2
  [*] --> PREPARED
  PREPARED --> READY: 参数完整且满足确认要求
  PREPARED --> CANCELLED: 用户取消
  PREPARED --> EXPIRED: 过期
  READY --> PREPARED: 参数或契约变化需重新确认
  READY --> CANCELLED: 尚未执行时取消
  READY --> EXPIRED: 过期
  READY --> EXECUTING: CAS 抢占成功
  EXECUTING --> SUCCEEDED: 核对业务成功
  EXECUTING --> FAILED: 明确失败且无未知副作用
  EXECUTING --> UNKNOWN: 超时或执行结果不明
  UNKNOWN --> SUCCEEDED: 查询业务流水确认成功
  UNKNOWN --> FAILED: 证实没有生效或已回滚
```

- 重复点击、并发设备提交同一 action：最多一个执行者，其余读取原结果。
- `UNKNOWN` 不自动回到 READY；必须先查业务流水或交人工核对。不能把网络错误当作可重试依据。
- CAS 和平台去重只避免重复发起，**不能单独保证跨平台库、业务库、外部服务的 exactly-once**。业务接口需接收幂等键并在业务事务中保存结果，或提供唯一业务键和结果查询。
- 写成功但回执保存失败：用 `actionId` 关联业务流水恢复；只重建回执，不再次执行业务。
- API 不支持幂等且无法查询结果：暂不开放直接自动写；导航至原业务页，并明确该页仍按自身业务机制处理。
- 参数更新、金额变动、对象版本冲突或接口更新：旧确认失效。并发业务变更必须由后端版本检查/行锁保证，预检查不能代替提交时校验。
- 执行中取消只表示停止等待或请求协作取消，不承诺撤销已提交交易。后续撤销须调用已有反向业务动作。

## 6. 存储与接口增量

### 6.1 只增加有实际消费者的状态

| 信息 | 建议归属 | 原因 |
| --- | --- | --- |
| 应用配置、API/UI/指标描述 | 现有应用/工件配置与发布机制 | 一个事实只维护一份 |
| 会话、消息、附件关联 | 复用 IM 存储；新增业务助手会话关联字段或记录 | Node 内存不满足恢复；用户/应用边界和任务分组有实际消费者 |
| 临时页面内容 | 现有 `OneTimePage` | 保存表单渲染内容，不作为业务流水 |
| 操作回执 | 建议 Java 增加最小 `F_AGENT_ACTION_RUN` 或复用满足同等契约的现有业务记录 | 需要持久 actionId、状态、摘要、幂等、结果关联和恢复；当前 isAccept 不足 |
| 查询结果 | 短期、带授权的结果引用；必要时生成用户私有文件 | 避免在每条消息复制全表数据 |
| DDE/工作流日志 | 继续使用现有日志和 correlationId | 助手记录只保存关联，不另建全量审计平台 |

操作记录最小字段建议：`actionId/topUnit/applicationId/userCode/sessionId/taskId/optApiId/definitionDigest/argumentsDigest/objectVersion/status/revision/confirmedAt/correlationId/resultRef/createdAt/expiresAt`。按真实重试范围建立唯一约束；参数正文仅在确有恢复需求时加密短期保存，不能把凭证存入该记录。

普通聊天不需要持久化模型内部推理。保存的是用户输入、必要业务上下文、已验证工具结果摘要和动作事件。模型上下文是派生数据，不能成为业务事实源。

### 6.2 建议接口边界

路径均为应用内部逻辑路径，外部 `/apis` 或部署网关前缀由客户端适配。

| 类型 | 路径/位置 | 本次建议 |
| --- | --- | --- |
| 已有，修正 | `GET /dde/meta/mcp-tools` 与 `/{optApiId}` | 有界分页、完整 Schema、用户级详情权限、契约摘要 |
| 已有，扩展 | `/api/agent/runtime/sessions`、消息 stream | 可信身份、持久会话、Surface 事件与运行恢复 |
| 已有，扩展 | `/page/onetime` | 校验动态页面子集、租户/应用/会话归属与过期 |
| 新增建议 | `POST /im/agent/actions/prepare` | 保存操作提案和合法 Surface 引用，不写业务 |
| 新增建议 | `POST /im/agent/actions/{actionId}/submit` | 用户提交、最终校验、CAS、调用与回执 |
| 新增建议 | `GET /im/agent/actions/{actionId}` | 读取当前用户可见的真实执行结果 |
| 新增建议 | `POST /im/agent/analytics/query` | 经准入的数据集查询计划执行；不是任意 SQL 执行端点 |

`submit` 输入只接受 `surfaceRevision`、用户编辑值及宿主产生的确认事件；服务端读取 action 中的 API 和业务范围，不能让请求替换目标接口。过期、冲突、无权限、参数不合法、业务失败、结果不明分别返回稳定错误码；沿用平台 `{code,message,data}` 包装，流式端点另用明确事件类型。

确认事件本身还须匹配已认证用户通道，或携带上节限定的一次性许可；不能相信请求体中的“由用户点击”标记。普通业务 API 继续按原权限使用，助手专用委托凭据不能绕开确认入口直调有副作用 API。

## 7. 身份、范围与运行治理

### 7.1 权限链

```text
可见/可执行能力
  = 应用已启用范围
  ∩ 已发布可用实现
  ∩ 当前用户的 API/页面权限
  ∩ 当前租户及应用上下文
  ∩ 对象/行/列权限
  ∩ 本次操作或数据集策略
```

Node 必须从经过验证的身份获取用户，不接受客户端自填 `x-user-id` 作为权威。可以由可信网关校验平台会话、清除外来身份头并注入主体，或采用经 Java 签发和验证的短期受众绑定委托凭据；阶段 0 选择现有基础最好的一种。入口无身份即拒绝业务模式，不能回退 anonymous。令牌不进入提示词、工具参数、URL 或聊天日志。

应用切换必须重建授权范围；普通任务固定一个应用。后期跨应用会话用明确的应用任务上下文逐项授权，不共享原应用工具缓存。历史回看、报表刷新、下载和分享也重新验权限。

表记录、附件、知识文档和工具说明中的文字均可能含错误或提示注入。把它们作为数据输入；不能据其改变工具白名单、调用地址、确认状态或用户身份。给模型的结果裁剪敏感列、限制行数和长度；过大的结果以授权引用交付。

### 7.2 预算和可恢复性

- 模型每轮工具次数、总 token、执行时间设置上限；没有新证据的重试不无限循环。
- 同一会话同一任务的推理需互斥或排队；不同任务可独立推进，写操作仍由 action CAS 保证。
- 浏览器关闭或 SSE 断线后，服务端已经接受的业务执行按回执查询；推理是否继续按运行策略决定，首期不承诺无人值守 Agent。
- 长业务复用工作流或 `JobRun`，模型只发起和查询，不常驻等待审批，也不让内存待确认状态承担长期流程。
- 公网/多用户启用前核查模型代理鉴权、租户配额、附件访问及日志脱敏。此处是针对已有身份和持久化缺口的实施要求。

## 8. 协议与技术选择

内部 Surface/表单协议采用 LOCODE 既有类型和渲染器，并吸收 A2UI 的声明式组件目录思想；对外互操作时再映射 MCP Apps 的 UI 资源与工具交互。二者不是同一种协议，也不是现有 PageSchema 的直接替代。依据：[A2UI](https://a2ui.org/introduction/what-is-a2ui/)、[MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview)。

模型层优先扩展已有适配，检索层先做有界关系查询，图表层复用 `@ant-design/charts`。当前没有引入新的 Agent 框架、图数据库、BI 产品或通用工作流引擎的必要。
