# IM 机器人 MCP 能力描述接口设计

> 关联文档：[im-bot-design.md](./im-bot-design.md)  
> 时间：2026-07-01

> **状态（2026-09-16 核实）：设计稿，实现已偏离本文落点**。
> §3.9/§8 所列 `im/meta/`（ImMetaController/ImUserToolDao/McpToolBuilder）已随 974d61c83（2026-07-03）删除，
> user-tools 一类接口由 DDE 域承接：`ApiMetaController`（`/dde/meta/mcp-tools`、`/mcp-tools/{optApiId}`、
> `/mcp-tools/applications`，`locode-platform-core/.../dde/controller/ApiMetaController.java`）+
> `dde/utils/McpToolBuilder.java`。分页用 `cursor` 游标（非本文 §3.2 的 `limit` 设计）；`McpToolBuilder`
> 现含语义命名/title/annotations/outputSchema（超出 §3.5 映射表）。§3.8 的 `user-tools/modules` 端点无对应实现。
> `im/bot/`（ImBotAgent 及 4 个工具类）与 `prompts/im-bot-system.md` **从未按本文落地**；
> 二阶段 capability（PlatformCapability 等）亦未实施。本文作为接口设计参考保留。

---

## 一、背景与设计目标

机器人在群聊中的能力**不限于调查问卷**，问卷只是平台预置的一项通用功能。平台应该提供一个可扩展的"通用能力注册"机制，后续可以持续维护和添加新的通用能力（问卷、投票、签到、任务分发……）。

与此同时，机器人在**个人聊天**场景中，需要知道当前用户在整个平台的权限范围内能访问哪些业务接口，才能根据用户意图找到对应接口、生成预填表单。

本文件设计两类"MCP 能力描述接口"：

| 类型 | 对应场景 | 说明 |
|---|---|---|
| **平台通用能力（群聊）** | 群聊机器人 | 平台预置的、面向群聊的通用能力列表，可后台维护 |
| **用户权限 API（个人聊天）** | 个人对话机器人 | 当前用户权限范围内所有可用的业务 API，以 MCP tool 格式描述 |

---

## 二、平台通用能力接口

### 2.1 设计思路

群聊机器人的能力清单由**平台统一维护**，每项能力：
- 有固定的标识符（`capabilityId`）
- 包含对 Agent 的自然语言描述（`description`）—— Agent 读此描述决定是否调用
- 包含调用参数 schema（`inputSchema`）—— Agent 按此生成参数
- 指向一个后端实现入口（`endpoint`）

这与 MCP 的 `tool` 定义完全对齐，可以直接用 MCP Tool 格式表示。

### 2.2 数据模型：`PlatformCapability`

```
表：F_PLATFORM_CAPABILITY
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `capabilityId` | VARCHAR(32) PK | 能力ID，如 `survey`、`vote`、`checkin` |
| `capabilityName` | VARCHAR(100) | 能力名称（中文），如"调查问卷" |
| `description` | TEXT | 给 AI Agent 读的能力描述（自然语言），说明此能力的用途、适用场景、触发条件 |
| `inputSchema` | TEXT (JSON) | 符合 JSON Schema draft-7 的参数定义，Agent 按此构造调用参数 |
| `endpoint` | VARCHAR(200) | 后端处理入口路径，如 `/im/capabilities/survey/create` |
| `httpMethod` | VARCHAR(8) | POST / GET |
| `scope` | VARCHAR(8) | `group`（仅群聊）/ `chat`（仅单聊）/ `all`（均可） |
| `isEnabled` | CHAR(1) | T=启用，F=禁用 |
| `orderInd` | INT | 排序 |
| `createTime` | DATETIME | — |

### 2.3 预置能力示例

**调查问卷（`survey`）：**
```json
{
  "capabilityId": "survey",
  "capabilityName": "调查问卷",
  "description": "在群聊中创建调查问卷，让群成员填写。适用于收集意见、统计信息、投票等场景。当用户要求收集信息、征集意见、进行调查时触发。问卷由标题、说明和若干问题（单选、多选、文本）组成。提交后自动汇总结果通知管理员。",
  "scope": "group",
  "endpoint": "/im/capabilities/survey/create",
  "httpMethod": "POST",
  "inputSchema": {
    "type": "object",
    "required": ["title", "questions"],
    "properties": {
      "title": { "type": "string", "description": "问卷标题" },
      "description": { "type": "string", "description": "问卷说明（可选）" },
      "deadline": { "type": "string", "format": "date-time", "description": "截止时间（可选）" },
      "questions": {
        "type": "array",
        "description": "问题列表",
        "items": {
          "type": "object",
          "required": ["label", "type"],
          "properties": {
            "label": { "type": "string", "description": "问题文本" },
            "type": { "type": "string", "enum": ["text", "radio", "checkbox"], "description": "问题类型" },
            "options": { "type": "array", "items": { "type": "string" }, "description": "选项列表（单选/多选时必填）" },
            "required": { "type": "boolean", "default": false }
          }
        }
      }
    }
  }
}
```

**群签到（`checkin`，预留示例）：**
```json
{
  "capabilityId": "checkin",
  "capabilityName": "群签到",
  "description": "发起群签到活动，记录成员到场情况。适用于会议确认、活动报名等场景。",
  "scope": "group",
  "endpoint": "/im/capabilities/checkin/create",
  "httpMethod": "POST",
  "inputSchema": {
    "type": "object",
    "required": ["title"],
    "properties": {
      "title": { "type": "string", "description": "签到标题，如'周一早会签到'" },
      "deadline": { "type": "string", "format": "date-time", "description": "截止时间（可选）" }
    }
  }
}
```

### 2.4 后端接口

```
GET  /im/meta/capabilities                    — 获取全部已启用通用能力（以 MCP Tool 格式返回）
GET  /im/meta/capabilities/{scope}            — 按 scope 过滤（group / chat / all）
POST /im/admin/capabilities                   — 管理员新增能力
PUT  /im/admin/capabilities/{capabilityId}    — 管理员修改能力
PUT  /im/admin/capabilities/{capabilityId}/toggle — 启用/禁用
```

**`GET /im/meta/capabilities` 返回格式（直接对齐 MCP Tool 规范）：**

```json
{
  "tools": [
    {
      "name": "survey",
      "description": "在群聊中创建调查问卷…（同上 description 字段）",
      "inputSchema": { ... }
    },
    {
      "name": "checkin",
      "description": "…",
      "inputSchema": { ... }
    }
  ]
}
```

返回格式完全符合 [MCP Tools 规范](https://spec.modelcontextprotocol.io/specification/server/tools/)，Agent 可以直接将此接口的响应当作工具列表注入上下文。

---

## 三、用户权限 API 的 MCP 描述接口

### 3.1 设计原则：独立实现，不拼接现有接口

`GET /sys/auth/applications/{topUnit}` + `GET /sys/auth/apis/{applicationId}` 是两个面向**前端权限控制**设计的轻量接口（只返回 ID 集合，不含接口详情），如果在 MCP 描述场景里对每个应用都调用一次 `currentUserOptPowers` 再逐一查 `OptApiInfo` 详情，会产生 N+1 查询，且这两个接口本身没有为"批量拉取 API 详情"优化过。

因此**单独实现一个接口** `GET /im/meta/user-tools`，内部直接写一条关联查询，一次性拿到"用户当前有权限、已发布"的全部 API 详情，思路借鉴 `RolePowerDao.listApiIdsByRoleCodesAndAppId` 的 JOIN 方式，但扩展到取完整字段并支持后述的过滤条件：

```sql
SELECT api.*
FROM F_ROLE_POWER rp
INNER JOIN F_OPT_API_INFO api ON rp.OPT_API_ID = api.OPT_API_ID
WHERE rp.ROLE_CODE IN (:userRoleCodes)
  AND api.is_deleted = 'F'
  AND api.opt_status = 'N'
  -- 以下为可选过滤条件（见 3.2 节）
  AND (:applicationId IS NULL OR api.APPLICATION_ID = :applicationId)
  AND (:moduleId      IS NULL OR api.MODULE_ID = :moduleId)
  AND (:apiTag        IS NULL OR api.api_tag = :apiTag)
  AND (:keyword       IS NULL OR api.OPT_NAME LIKE :keywordLike OR api.OPT_DESC LIKE :keywordLike)
```

- `userRoleCodes` 来自 `SecurityMetadata.getUserRolesByTopUnit(topUnit, userCode)`（复用现有角色查询，这一步无法绕开——角色是权限判定的基础事实）
- 应用范围（`canAccessApplications` 覆盖的应用集合）作为该 SQL 的隐式约束：`F_ROLE_POWER` 关联的 `APPLICATION_ID` 天然就是用户被授权的应用，不需要额外交集运算
- 新建 `ImUserToolDao`（或在 `OptApiInfoDao` 新增方法）承载此查询，**不复用/拼接** `AuthController` 现有的两个端点

### 3.2 过滤条件设计（控制描述文件体积）

一个租户下已发布 API 可能有几百个，全量转换成 MCP Tool 会带来两个问题：
1. **token 成本**：每个 Tool 的 `description` + `inputSchema` 平均 100~300 token，200 个接口就是 2~6 万 token，注入 system prompt 前就把上下文预算花掉大半
2. **匹配噪音**：工具越多，LLM 越容易选错工具（尤其是同类接口，如多个"查询"接口）

因此 `GET /im/meta/user-tools` 必须支持过滤，按**收窄粒度从粗到细**设计：

| 参数 | 粒度 | 使用场景 |
|---|---|---|
| `topUnit` | 必填，租户 | 始终需要 |
| `applicationId` | 应用级 | **最常用**：机器人已识别用户在问"OA系统"相关问题，只需该应用接口列表 |
| `moduleId` | 模块级 | 应用内进一步收窄，如 OA 应用下只要"请假模块" |
| `apiTag` | 标签级 | 跨应用但同类接口，如只要打了"审批"标签的接口 |
| `taskType` | HTTP 方法级 | 只要 `P`（写操作）或 `G`（查询），按 Agent 场景过滤只读/写操作 |
| `keyword` | 全文关键词 | 在 `optName`/`optDesc`/`apiTag` 做 LIKE 匹配，模糊定位 |
| `limit` | 结果数量上限 | 兜底保护，防止误配置导致返回过大 |

**典型调用模式（按场景排列）：**

```
场景1：机器人刚启动，尚不知道用户想问什么
  GET /im/meta/user-tools?topUnit=T0001&limit=50
  → 只返回精简版（无 inputSchema，只有 name+description），Agent 先看"目录"

场景2：用户提到"请假"，Agent 想缩小范围
  GET /im/meta/user-tools?topUnit=T0001&keyword=请假
  → 全文检索命中的少数接口，含完整 inputSchema

场景3：已知用户在讨论 OA 系统（如群名、历史对话上下文推断）
  GET /im/meta/user-tools?topUnit=T0001&applicationId=oa_app
  → 该应用下用户可访问的全部接口

场景4：只需要该应用某个具体模块
  GET /im/meta/user-tools?topUnit=T0001&applicationId=oa_app&moduleId=leave_module
  → 最小范围，通常几个接口
```

### 3.3 两级详略度（进一步节省 token）

在过滤条件之外，增加 `detail` 参数控制单个 Tool 描述的详细程度：

| `detail` 值 | 返回内容 | 适用场景 |
|---|---|---|
| `summary`（默认） | 仅 `name` + `description`，不含 `inputSchema` | 场景1"看目录"，用于 Agent 第一轮意图匹配 |
| `full` | 完整 MCP Tool（含 `inputSchema` + `_meta`） | 场景2~4，Agent 已确定要调用的工具，需要参数定义 |

典型的两阶段调用（进一步压缩首轮 token 消耗）：

```
Round 1: GET /im/meta/user-tools?topUnit=T0001&detail=summary
  → Agent 从摘要中匹配到 oa_leave_apply

Round 2: GET /im/meta/user-tools/oa_leave_apply?detail=full
  → 取该工具的完整 inputSchema，用于生成表单
```

这与官方 MCP 的 `tools/list`（摘要）+ 按需 `tools/call` 前的 schema 校验思路一致，只是这里显式拆成两个 HTTP 调用。

### 3.4 数据组装流程

```
Step 1: userRoleCodes = SecurityMetadata.getUserRolesByTopUnit(topUnit, userCode)

Step 2: 执行 3.1 节的关联 SQL（已应用 3.2 节的过滤条件），
        直接拿到 List<OptApiInfo>（已发布、已授权、匹配过滤条件）

Step 3: 按 3.3 节的 detail 参数：
        - summary：仅取 optApiId/optName/optDesc 生成精简描述
        - full：调用 McpToolBuilder 做完整字段转换（含 extProps → inputSchema）

Step 4: 返回 MCP Tools JSON
```

这一流程**只有一次数据库查询**（Step 2），相比"先查应用集合再逐应用查权限再逐权限查详情"的多轮调用方式，性能和实现复杂度都更优。

### 3.5 `OptApiInfo` 字段到 MCP Tool 的映射

| MCP Tool 字段 | 来源 | 说明 |
|---|---|---|
| `name` | `optApiId` | Tool 的唯一标识符，如 `oa_leave_apply` |
| `description` | `optDesc` + `optName` + `routeUrl` + `taskType` | 合并生成完整描述（详见 3.3 节） |
| `inputSchema` | `extProps.params` | 转换为 JSON Schema |

**`extProps.params` 到 JSON Schema 的转换：**

`extProps` 的结构：
```json
{
  "params": [
    { "paramName": "startDate", "paramType": "T", "defaultValue": "" },
    { "paramName": "endDate",   "paramType": "T", "defaultValue": "" },
    { "paramName": "reason",    "paramType": "S", "defaultValue": "" },
    { "paramName": "leaveType", "paramType": "S", "defaultValue": "年假" }
  ]
}
```

转换为 JSON Schema：

```json
{
  "type": "object",
  "properties": {
    "startDate": { "type": "string", "format": "date-time", "description": "startDate" },
    "endDate":   { "type": "string", "format": "date-time", "description": "endDate" },
    "reason":    { "type": "string", "description": "reason" },
    "leaveType": { "type": "string", "description": "leaveType", "default": "年假" }
  }
}
```

`paramType` 映射规则：

| `paramType` | JSON Schema type | format |
|---|---|---|
| `S` (String) | `string` | — |
| `N` (Number) | `number` | — |
| `T` (Time/Date) | `string` | `date-time` |

### 3.6 `description` 生成规范

AI Agent 依赖 `description` 理解工具用途。当 `optDesc` 有值时以它为主，没有时用规则自动生成：

```
[优先] optDesc（API 设计者手写的说明，最高质量）

[降级] 自动生成模板：
  "{optName}。HTTP {taskType} {routeUrl}。所属应用：{applicationName}，模块：{moduleName}。"

[增强] 如有 apiTag，附加：
  "标签：{apiTag}。"
```

**设计建议：**
- 鼓励 API 设计者填写 `optDesc`，字段标题已是"操作说明"
- 提供 `extProps` 中 `params` 的参数描述字段扩充（见 3.7 节）
- 平台在 API 管理界面展示"MCP 描述预览"，帮助设计者优化描述质量

### 3.7 `extProps` 结构扩充建议

现有 `extProps.params` 的每项缺少 `description` 字段，导致生成的 JSON Schema 参数无语义说明。建议扩充每个参数项的字段：

```json
{
  "params": [
    {
      "paramName": "leaveType",
      "paramType": "S",
      "defaultValue": "年假",
      "description": "请假类型，可选值：年假、病假、事假、调休",
      "required": true,
      "enumValues": ["年假", "病假", "事假", "调休"]
    }
  ]
}
```

新增字段说明：

| 新字段 | 类型 | 说明 |
|---|---|---|
| `description` | String | 参数的自然语言说明，直接写入 MCP Tool inputSchema 的 description |
| `required` | Boolean | 是否必填，默认 false |
| `enumValues` | String[] | 枚举值列表（可选），提示 Agent 可填的值范围 |

这些字段的扩充**不破坏现有结构**（向下兼容），只需在 API 管理 UI 上增加对应输入项。

### 3.8 新增后端接口

#### 主接口：`GET /im/meta/user-tools`

```
GET /im/meta/user-tools?topUnit={topUnit}
    &applicationId={可选}
    &moduleId={可选}
    &apiTag={可选}
    &taskType={可选，G|P|U|D}
    &keyword={可选}
    &detail={summary|full，默认 summary}
    &limit={可选，默认 50}
```

- **认证：** 需要登录（读取 session 中的 `userCode`）
- **返回：** MCP Tools 格式的 JSON

**`detail=summary`（默认，用于 Agent 首轮意图匹配）：**

```json
{
  "tools": [
    { "name": "oa_leave_apply", "description": "提交请假申请。支持年假、病假、事假、调休类型。" },
    { "name": "oa_leave_cancel", "description": "撤销尚未审批通过的请假申请。" }
  ],
  "totalCount": 2,
  "truncated": false
}
```

**`detail=full`（用于 Agent 已确定工具后取参数定义）：**

```json
{
  "tools": [
    {
      "name": "oa_leave_apply",
      "description": "提交请假申请。支持年假、病假、事假、调休类型。需填写开始时间、结束时间和请假原因。",
      "inputSchema": {
        "type": "object",
        "required": ["startDate", "endDate", "leaveType"],
        "properties": {
          "startDate":  { "type": "string", "format": "date-time", "description": "请假开始时间" },
          "endDate":    { "type": "string", "format": "date-time", "description": "请假结束时间" },
          "reason":     { "type": "string", "description": "请假原因" },
          "leaveType":  { "type": "string", "description": "请假类型", "enum": ["年假","病假","事假","调休"], "default": "年假" }
        }
      },
      "_meta": {
        "optApiId":       "a1b2c3d4e5f6...",
        "applicationId":  "oa_app",
        "applicationName":"OA系统",
        "moduleId":       "leave_module",
        "routeUrl":       "/oa/leave/apply",
        "taskType":       "P",
        "apiTag":         "人事"
      }
    }
  ],
  "totalCount": 1,
  "truncated": false
}
```

`_meta` 字段供 Agent 在调用后端时定位接口（不是 MCP 标准字段，用下划线区分）。`truncated=true` 表示结果被 `limit` 截断，提示 Agent 应加过滤条件收窄范围而不是假设已拿到全量。

#### 辅助接口

```
GET /im/meta/user-tools/{optApiId}?detail=full   — 获取单个 API 的完整 MCP Tool 描述（Round 2 调用，见 3.3 节）
GET /im/meta/user-tools/applications             — 列出用户可访问的应用（id+name），供 Agent 判断先用哪个 applicationId 过滤
GET /im/meta/user-tools/modules?applicationId=   — 列出该应用下用户可访问的模块（id+name），供进一步收窄
```

`applications` / `modules` 两个辅助接口让 Agent 能"先看分类目录再决定过滤条件"，而不必一次性拉全量摘要——这对应用数量多、单应用接口也多的租户尤为重要。

### 3.9 实现位置

> ⚠️ 2026-09-16 复核：本节目录结构已失效——`im/meta/` 包已删，现行实现在 `dde/controller/ApiMetaController.java`（`/dde/meta/mcp-tools*`）与 `dde/utils/McpToolBuilder.java`，见文首状态横幅。

```
locode-platform-core/src/main/java/net/locode/platform/im/
└── meta/
    ├── ImMetaController.java       路径：/im/meta
    │   ├── GET /im/meta/capabilities            — 通用能力（Section 2）
    │   ├── GET /im/meta/user-tools              — 用户权限 API 列表（含过滤参数，本节）
    │   ├── GET /im/meta/user-tools/{optApiId}   — 单个工具完整详情
    │   ├── GET /im/meta/user-tools/applications — 应用目录
    │   └── GET /im/meta/user-tools/modules      — 模块目录
    ├── ImUserToolDao.java           独立的关联查询（3.1 节 SQL），不复用 AuthController 的两个端点
    └── McpToolBuilder.java          工具类：OptApiInfo → MCP Tool JSON 转换（summary/full 两种粒度）
```

```
locode-platform-core/src/main/java/net/locode/platform/im/
└── capability/
    ├── po/PlatformCapability.java
    ├── dao/PlatformCapabilityDao.java
    ├── service/PlatformCapabilityManager.java
    └── service/impl/PlatformCapabilityManagerImpl.java
```

---

## 四、Agent 如何使用这两类接口

### 4.1 个人聊天（使用用户权限 API）

```
用户："帮我申请明天的年假"
        ↓
ImBotAgent 初始化时（或首次调用时）：
Round 1（意图匹配，摘要级）：
  GET /im/meta/user-tools?topUnit=T0000001&keyword=请假&detail=summary
  → 返回少量候选工具的 name+description，注入 LLM 上下文
        ↓
LLM 分析用户意图，从候选中匹配到工具 oa_leave_apply
        ↓
Round 2（取参数定义，完整级）：
  GET /im/meta/user-tools/oa_leave_apply?detail=full
  → 拿到该工具的 inputSchema + _meta
        ↓
LLM 调用工具，构造参数（startDate=明天, leaveType=年假）
        ↓
GeneratePageTool 根据 API schema 生成 PageSchema（表单页面）
  → 预填：startDate=明天, leaveType=年假
        ↓
SendGenPageTool 创建 OneTimePage + 发送 genPage 消息
        ↓
用户前端渲染表单，补充 reason，确认提交
        ↓
POST /im/onetime/{pageId}/accept
  → 根据 _meta.optApiId 找到后端接口，实际调用 POST /oa/leave/apply
```

> 若 `keyword` 未能命中（用户表述模糊，如"我想请几天休息"未直接出现"请假"字样），Agent 可先调用 `GET /im/meta/user-tools/applications` 看应用目录，引导用户确认业务系统后再按 `applicationId` 过滤，避免无过滤条件的全量拉取。

### 4.2 群聊（使用通用能力，二阶段范围）

> 本节对应开发计划的**二阶段**，依赖第一阶段落地的 `McpToolBuilder` 等基础设施，但业务逻辑（`survey` 能力、提交汇总）在二阶段单独实现，不在第一阶段范围内。

```
用户（群内）："@机器人 发个本周工作总结问卷"
        ↓
ImBotAgent（群聊模式）初始化时：
  GET /im/meta/capabilities?scope=group
  → 将返回的 tools 注入 LLM 工具调用上下文
        ↓
LLM 匹配到工具 survey
  → 调用工具，构造参数：
    { "title": "本周工作总结", "questions": [...] }
        ↓
POST /im/capabilities/survey/create（后端实现：生成 OneTimePage + 批量发给群成员）
        ↓
群成员各自填写并提交
  POST /im/onetime/{pageId}/accept
        ↓
提交汇总后通知群管理员
```

---

## 五、MCP 描述质量优化

### 5.1 `optDesc` 的书写规范

为了让 AI 能准确理解和匹配 API，`optDesc` 的书写建议遵循以下模板：

```
【用途】一句话说明这个接口做什么。
【适用场景】用户在什么情况下会用到（可选，但推荐）。
【注意事项】有哪些限制或前提条件（可选）。
```

**示例：**
```
提交请假申请。支持年假、病假、事假和调休类型。
用户需提供开始时间、结束时间和请假原因，
开始时间不能早于今天，结束时间不能早于开始时间。
```

平台应在 API 管理界面的 `optDesc` 编辑区提供此模板提示。

### 5.2 语义搜索增强（可选，后期）

3.2 节的 `keyword` 参数是 SQL `LIKE` 全文匹配，对"请假"能命中"请假申请"，但命不中语义相近但字面不同的表述（如用户说"休息几天"）。当工具数量超过 50 个、`LIKE` 命中率不足时，可升级为**向量语义检索**：

- 对每个 API 的 `optDesc` 预计算 embedding，存入向量库（或 MySQL 8 的向量类型/外部向量库）
- `keyword` 参数命中数量为 0 或过少时，自动降级走向量检索兜底
- 这与现有的 `mcp__locode_file__search` 工具的设计思路一致，可复用其检索基础设施

**优先级说明：** 这是后期增强项，不阻塞第一阶段。第一阶段的 `LIKE` 匹配 + `applicationId`/`moduleId` 过滤已能覆盖大多数场景（用户提及具体业务名词，或 Agent 已知当前对话所属应用）。

---

## 六、修订 im-bot-design.md 的要点

本文档的设计对 [im-bot-design.md](./im-bot-design.md) 有以下修订建议：

1. **第一节目标**：群聊机器人能力不限于调查问卷，而是"平台通用能力"的统一调度，问卷是其中一项

2. **第三节架构**：`ImBotAgent` 初始化应区分两种工具来源：
   - 个人聊天：`GET /im/meta/user-tools`（动态，随用户权限变化，本文档 3.1~3.9 节）
   - 群聊：`GET /im/meta/capabilities`（静态，平台统一维护，本文档 2.1~2.4 节）

3. **`SearchApiTool` 的实现方式**：不基于 `AuthController` 现有两个端点拼接查询，而是独立实现 `ImUserToolDao` 一次性关联查询（见 3.1 节），并暴露过滤参数（3.2 节）供 Agent 按场景收窄范围

4. **LLM 调用**：`ImBotAgent.run()` 初始化时先按 3.3 节的两阶段调用拉取工具列表（`summary` 摘要 → 命中后取 `full` 详情），而不是硬编码工具集或一次性拉全量详情

---

## 七、开发计划（分两阶段）

### 第一阶段：个人聊天（个人助理）—— 本文档第三节

聚焦"用户权限 API 的 MCP 描述接口"，是个人聊天场景的前置依赖，**优先交付**：

- [ ] `ImUserToolDao`：3.1 节的关联查询（角色 → 权限 → API 详情一次查询）
- [ ] `McpToolBuilder`：`OptApiInfo` → MCP Tool 转换，支持 `summary`/`full` 两种粒度（3.3、3.5 节）
- [ ] `ImMetaController`：
  - `GET /im/meta/user-tools`（含 3.2 节全部过滤参数：`applicationId`/`moduleId`/`apiTag`/`taskType`/`keyword`/`detail`/`limit`）
  - `GET /im/meta/user-tools/{optApiId}`
  - `GET /im/meta/user-tools/applications`
  - `GET /im/meta/user-tools/modules`
- [ ] `extProps` 结构扩充（3.7 节）：`description`/`required`/`enumValues`，需同步更新 API 管理界面的编辑表单
- [ ] `optDesc` 书写规范落地（5.1 节）：API 管理界面编辑区增加模板提示

**验收标准：** 给定一个已登录用户，调用 `GET /im/meta/user-tools?topUnit=xxx&keyword=请假` 能返回其权限范围内、名称或描述含"请假"的接口列表，且 `detail=full` 时的 `inputSchema` 可直接喂给具备工具调用能力的 LLM 并生成合法调用参数。

### 第二阶段：群聊助手 —— 本文档第二节

依赖第一阶段的 `McpToolBuilder` 基础设施（复用 summary/full 的返回结构），但 `PlatformCapability` 是独立的数据模型和管理界面：

- [ ] `PlatformCapability` PO / DAO / Service（2.2 节）
- [ ] 预置 `survey`（调查问卷）能力数据（2.3 节）
- [ ] `ImMetaController` 增加 `GET /im/meta/capabilities`（含 `scope` 过滤）
- [ ] 管理员维护通用能力的界面（新增/修改/启用禁用）
- [ ] `survey` 能力的后端实现（生成 `OneTimePage` + 群成员批量发送 + 提交汇总通知管理员，流程见 [im-bot-design.md](./im-bot-design.md) 第 3.3 节）

**验收标准：** 管理员可在界面新增一条能力记录（如"群签到"）无需改代码即可被机器人识别调用；`survey` 能力走完"发起→群成员填写→汇总通知管理员"全流程。

---

## 八、文件列表

> ⚠️ 2026-09-16 复核：本节为设计稿清单。第一阶段三个文件的现行形态是 `ApiMetaController` + `ApiMetaDataServiceImpl` + `dde/utils/McpToolBuilder`（均 DDE 域）；`im/bot/` 全部类与 `prompts/im-bot-system.md` 从未创建。

### 第一阶段新增文件

```
locode-platform-core/src/main/java/net/locode/platform/im/meta/
├── ImMetaController.java       GET /im/meta/user-tools/*（本阶段）+ /im/meta/capabilities（占位，二阶段实现）
├── ImUserToolDao.java          3.1 节的关联查询
└── McpToolBuilder.java         OptApiInfo → MCP Tool 转换（summary/full）
```

```
locode-platform-core/src/main/java/net/locode/platform/im/bot/
├── ImBotAgent.java             （骨架，二阶段前只支持个人聊天）
└── tools/
    ├── SearchApiTool.java      调用 GET /im/meta/user-tools（summary）
    ├── GetApiSchemaTool.java   调用 GET /im/meta/user-tools/{id}（full）
    ├── GeneratePageTool.java   AI 生成 PageSchema
    └── SendGenPageTool.java    创建 OneTimePage + 发送 genPage 消息
```

### 第二阶段新增文件

```
locode-platform-core/src/main/java/net/locode/platform/im/capability/
├── po/PlatformCapability.java
├── dao/PlatformCapabilityDao.java
├── service/PlatformCapabilityManager.java
└── service/impl/PlatformCapabilityManagerImpl.java
```

```
locode-platform-core/src/main/java/net/locode/platform/im/bot/tools/
└── (群聊场景工具，如 SendSurveyTool.java、CollectSubmissionsTool.java)
```

```
locode-background-apis/src/main/resources/prompts/
└── im-bot-system.md             机器人 system prompt 模板（含个人/群聊两套模板）
```
