# MCP 工具描述文件规范（AI 助手用）

> 版本：v1.0（草案）
> 关联：`ApiMetaController` 中 `/dde/meta/mcp-tools/*` 全部端点（**整体重新设计**）、`McpToolBuilder`（重写）、`ApiMetaDataServiceImpl`
> 依赖：`01-extprops-spec.md`
> 状态：**已部分落地，2026-09-16 P0 复核**。当前源码已有授权目录、详情、分页、输入/输出 Schema 和 annotations；不再以“暂不落地”估算。业务助手试点的实现与部署证据见 [P0 验收](../../../im/process/optAgent/14-p0-definition-and-resident-acceptance.md)，本文其余条目仍应逐项对照实现。

> P0 扩展：完整工具 `_meta.definitionDigest` 是已发布契约与执行定义的 SHA-256，供应用助手配置固定准入版本；`_meta.execution.effect` 来自 `extProps.x-agent.execution.effect`，HTTP 方法提示不代替业务 effect。摘要不赋予调用权限，也不覆盖子 API、数据源和表结构的传递版本。

---

## 1. 目标

把用户**权限范围内、已发布**的业务 API（`OptApiInfo`）转换成 [MCP（Model Context Protocol）](https://modelcontextprotocol.io/) 的 **Tool 描述**，供 AI 助手（个人助理 / IM 智能助手）：

1. **发现**：在 `tools/list` 阶段快速匹配用户意图（"帮我查张三的考勤" → 命中考勤查询接口）。
2. **调用**：在 `tools/call` 阶段按 `inputSchema` 生成正确参数。
3. **解读**：通过 `outputSchema` 知道返回值结构，进而总结给用户。

### 现状回顾（要重写的原因）

`McpToolBuilder.java` 当前实现：

| 维度 | 现状 | 问题 |
|------|------|------|
| 工具 `name` | `optApiId`（UUID22） | 对 LLM 不语义化，意图匹配靠 description 单点支撑 |
| `description` | 优先 `optDesc`，否则模板拼 `optName + HTTP + routeUrl + apiTag` | 模板缺模块/应用上下文；LLM 选工具时缺业务归属 |
| `inputSchema` | 仅识别 `paramName/paramType(S/N/T)/defaultValue/description/required/enumValues` | 未识别 `paramIn/array/format`；无 `paramType=B` |
| `outputSchema` | ❌ 无 | AI 调用后无法解读返回值（本次重点补齐） |
| 规模控制 | `limit` 截断 + `truncated` 标记 | 一个大租户可能上千接口，summary 全量仍可能 token 爆炸 |
| `applications` 端点 | 返回 `applicationId`，但 `applicationName` 直接填了 ID | 名称不可读 |

> 现有端点路由（`/dde/meta/mcp-tools`、`/mcp-tools/{optApiId}`、`/mcp-tools/applications`）的**职责保留**，但**实现全部重写**，并补齐 outputSchema、语义化 name、应用可读名称等。

---

## 2. MCP Tool 描述对象结构

参考 MCP `2025-06-05` 规范，单个 Tool 描述对象（full 粒度）：

```jsonc
{
  // —— 标识 ——
  "name": "hr_user_getById",              // 语义化 slug（见 §3），全局唯一
  "title": "查询用户详情",                 // 人类可读标题（MCP 2025-06-05+）
  "description": "...",                    // 见 §4，含应用/模块/参数提示

  // —— 输入输出 Schema（JSON Schema 子集）——
  "inputSchema":  { /* 见 §5 */ },
  "outputSchema": { /* 见 §6 */ },

  // —— 行为标注（MCP annotations，给 client/LLM 的提示）——
  "annotations": {
    "title": "查询用户详情",
    "readOnlyHint": true,                  // 只读（GET 类）
    "destructiveHint": false,              // 非破坏性
    "idempotentHint": true,                // 幂等
    "openWorldHint": false                 // 不访问外部网络（仅平台内）
  },

  // —— Locode 私有元数据（供 client 拼真实调用 URL）——
  "_meta": {
    "optApiId": "abc123",
    "applicationId": "AppHR",
    "applicationName": "人力资源系统",
    "moduleId": "ModUser",
    "moduleName": "用户管理",
    "taskType": "G",
    "httpMethod": "GET",
    "gatewayUrl": "/dde/gateway/user/{userId}",
    "runUrl": "/dde/run/abc123",
    "apiTag": "用户"
  }
}
```

summary 粒度（省 token，首轮匹配用）只保留 `name / title / description / annotations`，**不含** `inputSchema / outputSchema`。

---

## 3. 工具命名策略（`name`）

### 3.1 方案：语义 slug + optApiId 后缀（D1，已定）

`name` = `{语义slug}_{optApiId前12位}`，例如：

- `hr_user_getById_f8a3c2d9e1b7`
- `hr_attendance_list_a2c4e6b8d0f1`

**语义 slug**（给 LLM 在工具列表里区分）= `{appShort}_{moduleShort}_{verb}{subject}`：

- `appShort`：应用 `appName` 的拼音首字母 / 英文短名（≤12 字符）
- `moduleShort`：模块短名（≤12 字符）
- `verb`：由 `taskType` 推断（GET→`get`/`list`/`query`，POST→`create`/`save`，PUT→`update`，DELETE→`delete`）
- `subject`：从 `routeUrl` 末段或 `optName` 提取主语

**optApiId 后缀**：取 `optApiId` 前 12 位（UUID22 的 12 位前缀在同租户内冲突可忽略），**保证全局唯一，无需冲突检测/hash 逻辑**。

### 3.2 长度控制（MCP `name` ≤ 64 字符）

| 部分 | 上限 |
|------|------|
| 语义 slug（规范化后截断） | ≤ 40 |
| 分隔符 `_` | 1 |
| optApiId 前缀 | 12 |
| **合计** | ≤ 53（安全） |

> 若要用全 22 位 `optApiId`，slug 须截断至 ≤ 41。默认采用前 12 位。派生失败时回退为 `tool_{optApiId前12位}`（保底唯一）。

### 3.3 稳定性与持久化

slug 的语义部分可能因应用/模块/路径改名而变化。为保证 `name` 稳定（MCP client 可能缓存工具列表）：

- **首次生成后持久化**，存入 `extProps.mcpToolName`，此后直接读取、不再重算。
- 改名**不自动更新**已持久化的 `name`（除非用户手动触发"重新生成"）。
- `ToolNameResolver.resolve(optApi)`：优先读 `extProps.mcpToolName`；缺失则生成、回写、返回。

> `optApiId` 始终在 `_meta` 中保留，`tools/call` 同时接受 `name` 或 `optApiId` 寻址。

### 3.4 持久化字段：`extProps.mcpToolName`（D2，已定）

| 项 | 说明 |
|----|------|
| 位置 | `OptApiInfo` / `OptApiDraft` 的 `extProps` 内 |
| key | `mcpToolName` |
| 类型 | String |
| 写入时机 | 接口首次进入 MCP 工具集，或用户手动"重新生成"时，由 `ToolNameResolver` 写入 |
| 命名理由 | `mcpToolName` 明确"AI 助手(MCP)调用标识"用途，区别于将来其他"工具名"概念 |
| 性能 | `listUserApis` 已 select `EXT_PROPS`，解析成本低；将来若需独立索引/批量查询可提升为独立列 |

---

## 4. `description` 生成

依旧"优先 `optDesc`"，但**降级模板增强**，并统一追加一行结构化摘要，供 LLM 匹配：

```
{optDesc}                                    // 有则填，无则用下一行模板
【模板】{optName}。所属：{applicationName}/{moduleName}。HTTP {method}。标签：{apiTag}。

【结构化摘要（始终追加）】
- 用途：{optName}
- 归属：{applicationName} / {moduleName}
- 调用：HTTP {method} {runUrl}
- 路径别名：{gatewayUrl}            // 仅 routeUrl 非空时给出，人类可读
- 入参：{n} 个（{必填数} 必填）     // 来自 inputSchema
- 返回：{顶层结构一句话}            // 来自 outputSchema，无则"返回值结构未定义"
```

> 设计意图：即便设计者没写 `optDesc`，LLM 也能从结构化摘要里获得足够的匹配信号（应用、模块、方法、入参规模）。

---

## 5. `inputSchema` 生成

输入源：`extProps.params`（query/path/cookie，**不含 header**，见 §5.1）+ `extProps.requestBody`。

### 5.1 参数 → properties

`extProps.params` 每项是扁平结构（见 01 §4）。`McpToolBuilder` 用 `paramName` 作 key，把 `type`/`format`/`enum`/`items`/约束组装成该 property 的 JSON Schema：

| 来源字段 | 处理 |
|---------|------|
| `paramName` | property 的 key |
| `type`+`format`+`enum`+`items`+约束 | 组装为 JSON Schema（`type`/`format`/`enum`/`items`/...） |
| `paramIn` | path 在描述里标"路径参数"，query 标"查询参数"；**paramIn=header 默认不计入 inputSchema** |
| `defaultValue` | 作为该 property 的 `default` |
| `required` | 为 `true` 的加入 inputSchema 顶层 `required[]` |

> **header 参数**：会话令牌、租户头由平台自动注入，无需 LLM 生成，故默认跳过 `paramIn=header`。若某 header 确需 LLM 提供，在 param 上加 `"mcpExpose": true` 强制计入。

### 5.2 请求体 → properties.body

当 `extProps.requestBody` 存在时，在 `inputSchema.properties` 里加一个 `body` 字段，schema 取 `extProps.requestBody.schema`，`required` 视 `requestBody.required` 决定是否加入顶层 `required[]`。

> MCP 的 `inputSchema` 是一个扁平 object，把 path/query 参数和 body 都平铺成 properties。client 调用时，平台侧的 MCP 网关负责把 `body` 放进请求体、其余按 `paramIn` 放进 path/query。

### 5.3 示例

```jsonc
"inputSchema": {
  "type": "object",
  "properties": {
    "userId": { "type": "string", "description": "用户ID（路径参数）", "example": "U0000001" },
    "fields": { "type": "array", "items": { "type": "string" }, "description": "返回字段（查询参数）" },
    "body":   { "type": "object", "description": "请求体", "properties": { "reason": { "type": "string" } } }
  },
  "required": ["userId"]
}
```

---

## 6. `outputSchema` 生成（**新增重点**）

输入源：`extProps.responses`。取**第一个 2xx 响应**的 schema 作为 `outputSchema`：

```jsonc
"outputSchema": {
  "type": "object",
  "properties": {
    "code":    { "type": "integer", "description": "0=成功" },
    "message": { "type": "string" },
    "data":    { "type": "object", "properties": { "userId": {"type":"string"}, "userName": {"type":"string"} } }
  },
  "required": ["code", "data"]
}
```

### 降级（无 responses 时）

- `outputSchema` 省略
- `description` 末尾追加："返回值结构未定义；调用后请依据实际响应解读。"
- 若有 `fakeData`，把它作为 outputSchema 的 `example` 附上（无正式 schema，但给 LLM 一个样本）：

```jsonc
"outputSchema": { "type": "object", "example": { /* fakeData 解析 */ } }
```

---

## 7. `annotations` 行为标注

由 `taskType` 自动推断，帮助 client 决定是否需要用户确认：

| taskType | readOnlyHint | destructiveHint | idempotentHint |
|----------|--------------|-----------------|----------------|
| `G` | true | false | true |
| `P` | false | false | false |
| `U` | false | false | true |
| `D` | false | **true** | true |

> `destructiveHint=true` 时，MCP client 通常会弹"二次确认"。DELETE 类自动标破坏性，符合直觉。

`openWorldHint` 恒为 `false`（业务 API 不直接访问外部网络）。

---

## 8. `/dde/meta/mcp-tools/*` 端点重新设计

> 所有端点都需要登录（`@CertificateFilter`），`topUnit` 必填。

### 8.1 `GET /dde/meta/mcp-tools` —— 工具列表（发现）

| 参数 | 必填 | 说明 |
|------|------|------|
| `topUnit` | ✅ | 租户 |
| `applicationId` | ❑ | 应用过滤 |
| `moduleId` | ❑ | 模块过滤 |
| `apiTag` | ❑ | 标签过滤 |
| `taskType` | ❑ | 类型过滤（G/P/U/D 等） |
| `keyword` | ❑ | 关键字（匹配 optName/optDesc） |
| `detail` | ❑ | `summary`（默认）/ `full` / `input-only` / `output-only` |
| `cursor` | ❑ | 游标分页（新增，替代深分页） |
| `limit` | ❑ | 默认 50，上限 200 |

返回：

```jsonc
{
  "tools": [ /* summary 或 full，按 detail 决定 */ ],
  "totalCount": 128,           // 满足条件的总数（非本页大小）
  "nextCursor": "eyJv...",     // 还有更多时返回；无则省略
  "truncated": false           // 是否因 limit 截断（兼容旧字段）
}
```

> `detail` 新增 `input-only` / `output-only`：让 client 按需只取 inputSchema 或 outputSchema，进一步省 token。

### 8.2 `GET /dde/meta/mcp-tools/{optApiId}` —— 单工具详情（命中后取参）

| 参数 | 必填 | 说明 |
|------|------|------|
| `detail` | ❑ | `summary` / `full`（默认）/ `input-only` / `output-only` |

返回单个 Tool 描述对象（§2 结构）。命中工具后，client 用此端点拉 full schema，再发起 `tools/call`。

> 相比 8.1 列表里直接给 full，**两步走**（summary 选 → full 取参）是省 token 的关键。

### 8.3 `GET /dde/meta/mcp-tools/applications` —— 可访问应用目录

当前实现把 `applicationName` 直接填成 ID，不可读。**重写**：关联 `ApplicationInfo` 返回真实名称与概览：

```jsonc
[
  {
    "applicationId": "AppHR",
    "applicationName": "人力资源系统",
    "appType": "L",
    "apiCount": 34,            // 该应用下用户可见的接口数（供 client 展示规模）
    "modules": [               // 可选，?withModules=true 时返回
      { "moduleId": "ModUser", "moduleName": "用户管理", "apiCount": 12 }
    ]
  }
]
```

### 8.4 新增 `GET /dde/meta/mcp-tools/diff` —— 工具集差异（可选，二期）

供 client 本地缓存工具集后增量同步：传入 `since=<上次同步时间>`，返回新增 / 变更 / 删除的 `optApiId` 列表。避免每次全量拉取。

---

## 9. 两级粒度与工具发现流程

```
┌─ tools/list（首轮，summary，省 token）─────────────┐
│  GET /mcp-tools?detail=summary&keyword=...         │
│  → LLM 在 name+title+description 里匹配意图         │
└──────────────────────────────────────────────────────┘
                         │ 命中某工具
                         ▼
┌─ 取参（full）────────────────────────────────────────┐
│  GET /mcp-tools/{optApiId}?detail=full              │
│  → 拿到 inputSchema，LLM 生成参数                    │
└──────────────────────────────────────────────────────┘
                         │ 发起调用
                         ▼
┌─ tools/call（平台 MCP 网关代理）─────────────────────┐
│  平台按 _meta.runUrl 发起真实 HTTP（MCP 调用按 ID）  │
│  返回结果按 outputSchema 校验/裁剪后回给 LLM         │
└──────────────────────────────────────────────────────┘
```

> **注意**：本文档只覆盖"描述文件生成"（前两步）。第三步 `tools/call` 的真实 HTTP 代理由平台 MCP 网关实现（见 §11），不在 `ApiMetaController` 范围。

---

## 10. 权限过滤

继承现有 `ApiMetaDataServiceImpl.listUserApis` 的核心机制（已核实源码）：

```
用户 → SecurityMetadata.getUserRolesByTopUnit(topUnit, userCode) → roleCodes
     → F_ROLE_POWER join F_OPT_API_INFO
     → 过滤：is_deleted='F' AND opt_status='N' AND publish_time IS NOT NULL
```

**重写时的增强点**：

| 项 | 现状 | 增强 |
|----|------|------|
| 发布检查 | 仅 `opt_status='N'` | 增加 `publish_time IS NOT NULL`（未发布的不进 MCP） |
| 应用归属 | 仅过滤 `applicationId` | 同步校验该应用属于当前 `topUnit` |
| 排序 | `OPT_ORDER desc, OPT_NAME` | 同上，保持稳定顺序（利于 cursor 分页） |
| 缓存 | 无 | 按 `(topUnit, userCode, 过滤条件)` 缓存 summary；用户权限变更时失效 |

---

## 11. 从描述文件到真实调用（`tools/call` 代理）

虽然实现不在本期，但规范需约定：client 拿到 Tool 描述后如何真实调用。

- **调用入口**：优先 `_meta.runUrl`（`/apis/dde/run/{optApiId}`，按 ID，不依赖 path 参数路由）。
- **参数映射**：
  - client 传入的 `arguments` 中，`paramIn=path` 的值替换 `runUrl` 不适用（run 接口不用 path），改为整体作为 query / body 提交。
  - `paramIn=query` → URL query；`body` → 请求体；`headers` → header。
- **鉴权**：复用当前用户会话令牌（MCP client 透传 `access-token`）。
- **响应**：原样返回 HTTP 响应体；由 LLM 依据 `outputSchema` 解读。

> 真正的 `tools/call` HTTP 端点设计（是否复用 `RunApiController`、是否新建 MCP 专用 gateway）见 `05-implementation-plan.md` 二期。

---

## 12. 规模与 token 控制

| 场景 | 策略 |
|------|------|
| 单租户上千接口 | summary 强制限 200 条/页 + cursor；`totalCount` 告知全量 |
| 接口描述超长 | 单个 `description` 截断到 500 字符，超出的 `optDesc` 放 `_meta.longDesc` 供按需取 |
| schema 嵌套深 | `outputSchema` 深度截断到 5 层，更深层用 `{type:object, description:"..."}` 折叠 |
| 列表 token 预算 | 建议一次 summary 不超 ~8k tokens（约 50 条 full 或 200 条 summary），由 client 按 limit 控制 |

---

## 13. 完整示例

### 13.1 summary（列表项）

```jsonc
{
  "name": "hr_user_getById",
  "title": "查询用户详情",
  "description": "按用户ID查询用户详细信息。\n- 用途：查询用户详情\n- 归属：人力资源系统 / 用户管理\n- 调用：HTTP GET /dde/run/abc123\n- 路径别名：/dde/gateway/user/{userId}\n- 入参：1 个（1 必填）\n- 返回：{code,message,data{userId,userName,...}}",
  "annotations": { "title": "查询用户详情", "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false }
}
```

### 13.2 full（单工具详情）

```jsonc
{
  "name": "hr_user_getById",
  "title": "查询用户详情",
  "description": "...（同上）",
  "inputSchema": {
    "type": "object",
    "properties": {
      "userId": { "type": "string", "description": "用户ID（路径参数）", "example": "U0000001" }
    },
    "required": ["userId"]
  },
  "outputSchema": {
    "type": "object",
    "properties": {
      "code":    { "type": "integer", "description": "0=成功" },
      "message": { "type": "string" },
      "data":    { "type": "object", "properties": { "userId": {"type":"string"}, "userName": {"type":"string"}, "status": {"type":"string","enum":["A","I","D"]} } }
    },
    "required": ["code", "data"]
  },
  "annotations": { "title": "查询用户详情", "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
  "_meta": {
    "optApiId": "abc123",
    "applicationId": "AppHR",
    "applicationName": "人力资源系统",
    "moduleId": "ModUser",
    "moduleName": "用户管理",
    "taskType": "G",
    "httpMethod": "GET",
    "gatewayUrl": "/dde/gateway/user/{userId}",
    "runUrl": "/dde/run/abc123",
    "apiTag": "用户"
  }
}
```

---

## 14. 落地清单（供研发计划参考）

| 新增 / 改动 | 文件 |
|-------------|------|
| 重写 | `McpToolBuilder.java`（语义化 name、补 outputSchema、annotations、增强 description） |
| 重写 | `ApiMetaController` 三个 `/mcp-tools/*` 端点 + 新增 cursor 分页 / `detail` 取值 |
| 改 | `ApiMetaDataServiceImpl.listUserApis`：补 `publish_time` 过滤、cursor 分页、关联 ApplicationInfo |
| 新增 | `ToolNameResolver.java`（slug 派生 + 冲突处理 + 持久化） |
| 新增（二期） | MCP `tools/call` 代理端点（真实 HTTP 调用） |
| 新增（二期） | `/mcp-tools/diff` 增量同步 |
