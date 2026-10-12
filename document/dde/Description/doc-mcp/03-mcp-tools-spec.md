# MCP 工具描述文件规范（AI 助手用）

> 版本：v1.0（草案）
> 关联：`ApiMetaController` 中 `/dde/meta/mcp-tools/*` 现有端点、`McpToolBuilder`、`ApiMetaDataServiceImpl`；按需演进，保留已有职责及授权设计
> 依赖：`01-extprops-spec.md`
> 状态：**已部分落地，2026-09-17 整理**。P0 已完成授权目录、详情、分页、输入/输出 Schema 和 annotations 的试点验收，见 [P0 基线](../../../im/process/optAgent/p0-baseline.md)。本文其他扩展仍须对照实现，不因 P0 完成自动视为已交付。
>
> 应用业务助手遵循[总体设计](../../../im/Description/application-business-assistant.md)：根据当前用户、租户、应用动态发现能力，目录只在应用浏览器内存缓存；不提供独立工具集维护接口，不保存 Node/IDE 目录文件。浏览器缓存不作为授权或执行定义来源，模型前和调用时均由服务端重验。API 描述仍由原工件维护。

> P0 扩展：完整工具 `_meta.definitionDigest` 是已发布契约与执行定义的 SHA-256；P0 曾用应用配置固定摘要名单，P1 改为发现时取得、操作时绑定、执行时核对，不再维护人工摘要表。`_meta.execution.effect` 来自 `extProps.x-agent.execution.effect`，HTTP 方法不代替业务 effect。摘要不赋予调用权限，也不覆盖子 API、数据源和表结构的传递版本。

---

## 1. 目标

把用户**权限范围内、已发布**的业务 API（`OptApiInfo`）转换成 [MCP（Model Context Protocol）](https://modelcontextprotocol.io/) 的 **Tool 描述**，供 AI 助手（个人助理 / IM 智能助手）：

1. **发现**：在 `tools/list` 阶段快速匹配用户意图（"帮我查张三的考勤" → 命中考勤查询接口）。
2. **调用**：在 `tools/call` 阶段按 `inputSchema` 生成正确参数。
3. **解读**：通过 `outputSchema` 知道返回值结构，进而总结给用户。

### 当前可复用基线（2026-09-17）

`listUserTools` 与 `getUserTool` 就是为 opt agent 取得当前用户授权 API 及 MCP 描述的现有入口。P0 已验证租户/应用绑定、列表与详情一致鉴权、发布/停用过滤、有界分页、输入/输出 Schema、显式 effect 与定义摘要。P1 直接复用，不重新建设工具目录维护服务；不足的响应契约可按需调整。

应用运行时显式传 `topUnit/applicationId`，身份取服务端登录上下文。summary 检索后按需取 full，浏览器仅缓存派生视图。2026-09-20 源码已为 MCP 列表/详情补 `Cache-Control: private, no-store`；尚无 ETag 或已核实的统一权限版本，仍需重读授权分页目录。后续章节保留描述规范及扩展设计，不能把其中所有候选扩展视为已实现或必须整体重写。

后台访问控制以现有设计为准；必要变更先提出冲突，由用户修改。公开页面定义继续匿名可读、一次性页面要求登录，与 MCP API 授权目录分别按各自职责运行。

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
    "gatewayUrl": "/dde/gateway/AppHR/user/{userId}",
    "runUrl": "/dde/run/abc123",
    "apiTag": "用户"
  }
}
```

summary 保留 `name / title / description / annotations`，另含轻量 `_meta`：`optApiId/topUnit/applicationId/moduleId/definitionDigest/execution.effect/asyncRun`。它不包含 inputSchema/outputSchema、inputBindings 或执行 URL；完整契约按需读取 full。effect 只采用资源明确声明的 read/write，其余为 unknown，不按 GET 推定只读。不从工具名短后缀或 description 反解析 ID，不伪造权限版本。此响应扩展不改变现有授权规则。

`_meta.asyncRun` 在 summary/full 中均为布尔值，来自正式 API 的原生 `async_run` 字段，不从 `extProps` 推断或覆盖。元数据查询在计算摘要后仍保留该字段供工具构建器投影。助手参数提交把调用前读取到的异步标记随既有会话执行记录保存；异步返回 code=0 只显示“已受理，业务结果待核实”，保留后台原始响应。标记不增加执行限制或版本锁，不承诺调用前后重发布时的原子一致性。普通 DDE 异步响应目前没有统一任务 ID，实际完成情况须使用对应业务已有状态查询/页面，不能推断完成或生成虚构任务标识。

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

输入源：`extProps.responses`。取**第一个 2xx 响应**的 schema 原样作为 `outputSchema`，不自动包裹或剥离 `data`。schema 应描述当前接口的实际 HTTP 响应：普通 `resultType: data` 包含平台的 `{ code, message, data }`，`raw` 按原值描述；先核对输出方式，不能仅把结束节点业务结果当作完整 HTTP 合同。普通包装响应示例：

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

## 8. `/dde/meta/mcp-tools/*` 现有端点及演进契约

> 所有端点需要登录（`@CertificateFilter`）。列表/应用目录要求 topUnit；详情保留从登录会话补租户的 ID-only 兼容行为，应用助手仍显式传 topUnit/applicationId。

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

### 8.4 候选扩展 `GET /dde/meta/mcp-tools/diff` —— 授权目录差异（尚未实现）

供应用浏览器缓存后按需增量同步。不能仅用 `since=<发布时间>`：角色新增/撤销、成员变化、应用政策、资源停用/删除也会改变可见性。必须先有可信的用户权限与资源版本，且覆盖新增、变化及撤销。版本不连续或无法证明一致时回退授权全量/分页读取。P1 先完成正确刷新，不依赖此扩展；不在服务端建立另一份可维护目录。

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

**当前边界与后续增强**：

| 项 | 现状 | 增强 |
|----|------|------|
| 发布检查 | P0 已验证发布/停用过滤 | 保留并覆盖发布变化回归 |
| 应用归属 | P0 已验证租户/应用绑定 | 沿用现有设计，不用客户端声明替代校验 |
| 分页 | P0 已验证有界分页与游标 | 浏览器保留筛选条件及完整性；刷新时不混合旧批次 |
| 能力目录缓存 | 当前未实现应用动态缓存 | 应用浏览器内存按租户、应用、用户、登录代次、过滤/分页及服务端版本隔离；TTL、身份/权限/发布变化失效。后端逐请求鉴权，不新增服务端目录缓存 |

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
  "description": "按用户ID查询用户详细信息。\n- 用途：查询用户详情\n- 归属：人力资源系统 / 用户管理\n- 调用：HTTP GET /dde/run/abc123\n- 路径别名：/dde/gateway/AppHR/user/{userId}\n- 入参：1 个（1 必填）\n- 返回：{code,message,data{userId,userName,...}}",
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
    "gatewayUrl": "/dde/gateway/AppHR/user/{userId}",
    "runUrl": "/dde/run/abc123",
    "apiTag": "用户"
  }
}
```

---

## 14. 落地状态与后续计划

| 状态 | 内容 |
| --- | --- |
| 已有 | McpToolBuilder、ToolNameResolver、ApiMetaController、ApiMetaDataServiceImpl；不再次整体重写 |
| P0 已验 | 授权目录/详情、发布过滤、有界分页、输入输出契约、effect、definitionDigest |
| P1 已实现 | summary 的资源 ID/归属/摘要、个性化 HTTP 缓存、浏览器目录与 Node 按需重验；实际验收见执行计划 |
| P2 生成链路 | 2026-09-21 补 ShenBi 技能及 MCP 草稿转换的 extProps 保留；完整生成发布联调待验。extProps.swagger 不代替 params/requestBody/responses |
| 按需扩展 | 外部 MCP tools/call 传输、可靠版本驱动的 diff；不是应用助手 P1 的前置条件 |

阶段任务及验收统一维护在[执行计划](../../../im/process/optAgent/execution-plan.md)，避免在此保留第二套过期的重写清单。

### 元数据摘要与统一执行规则（P2）

助手使用当前用户凭据调用普通 `/dde/run` 接口，执行请求不携带助手专属定义校验头。2026-09-21 按用户确认移除 Java 的助手执行摘要匹配、定义复制及同步接口限定；执行统一依赖现有权限判断、发布状态和 `OptApiInfoCache` 本次读取的正式定义。`definitionDigest` 继续用于能力缓存及助手调用前的契约重验，不构成从助手读取元数据到后台执行之间的版本锁定。明确只读可直接查询，其他有权接口由用户通过参数卡片提交，effect 不替代原业务授权。异步请求沿用原后台受理语义，最终结果跟踪单独适配，不能把“已受理”当作业务完成。

摘要算法版本为 2，统一 JDBC T/F 与 Java Boolean，以及缓存周期缺省值的序列化表示；旧摘要必须通过授权 MCP 入口刷新，不手工维护。摘要描述当前 API 的契约与执行定义，不提供执行版本锁定，也不承诺锁定子 API、数据源、表结构或配置等传递依赖。
