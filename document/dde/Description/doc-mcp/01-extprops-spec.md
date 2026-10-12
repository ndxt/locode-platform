# OptApiInfo / OptApiDraft `extProps` 接口元数据格式规范

> 版本：v1.3（草案）
> 适用对象：`locode-platform-core/src/main/java/net/locode/platform/dde/po/OptApiInfo.java` 与 `OptApiDraft.java` 的 `extProps` 字段
> 关联文件：`McpToolBuilder.java`、`ApiMetaDataServiceImpl.java`、`ApiMetaController.java`、`OptApiInfo.getApiDefaultParams()`
> 状态：**规范制定完成，待评审；暂不落地实现。**

> **v1.3 定位（重要）**：
> - extProps 用**对维护者/前端/运行时最直观的扁平格式**，字段名语义化（`paramName`/`paramIn`/`defaultValue`/`contentType`/`statusCode`）。
> - **OpenAPI 3.0 不是 extProps 的合规标准**，只是前端展示时**参考的样式**（达到类似 Swagger 的展示水平）。需要 Swagger UI 时，由适配层从扁平 extProps 转一份**展示用** OpenAPI JSON。
> - **Postman Collection 导出不是必须特性**，作为接口的一个**可选单独操作**（见 §12）。
>
> **v1.3 相对 v1.2 的回退**：放弃"字段全对齐 OpenAPI（`name`/`in`/`content` map/`schema.default`）"，回到扁平友好字段；保留与 OpenAPI 无关的独立改进（`type`+`format`、`headers` 并入 `params`、`getApiDefaultParams` 重构）。

---

## 1. 目标与范围

### 1.1 要解决的问题

接口设计（生成）阶段，需要把一个业务 API 的**入参结构、请求体结构、响应结构、示例值**完整地记录下来，满足：

| 消费方 | 用途 | 现状 |
|--------|------|------|
| **DDE 运行时** | 取默认参数拼装运行上下文（`getApiDefaultParams()`） | ✅ 已实现，将按本规范重构 |
| **前端接口文档展示** | 类 Swagger 风格的在线文档（参数/请求体/响应/试调） | ❌ 缺失 |
| **MCP Tool 描述** | 供 AI 助手理解接口、生成调用参数 | ⚠️ 已实现 `inputSchema`，**缺响应 schema** |
| **Postman 导出** | 接口展示页单接口导出 Postman | ❌ 缺失（**必选**） |

### 1.2 设计目标

1. **扁平友好优先**：extProps 字段语义化、扁平、易编辑、运行时易读；不为外部标准（OpenAPI）合规而牺牲直观性。
2. **JSON Schema 表达类型**：参数与正文的类型用 JSON Schema 词汇（`type`/`format`/`enum`/`items`/约束），与 MCP `inputSchema/outputSchema` 自然同构。
3. **单一数据源**：参数与返回结构只在 extProps 维护一次；前端展示、MCP 由适配层各自读取，OpenAPI/Postman 是转换产物。
4. **研发期可演进**：无历史存量数据，可自由重构 extProps 与 `getApiDefaultParams()`。

### 1.3 不在本文范围

- `dataOptDescJson`（操作流程图）：由网关编辑器维护。
- `schemaProps`：承载网关编辑器文档（`gatewayEditorDocument`），与 extProps 职责不同。
- OpenAPI 3.0 合规性：extProps **不要求**符合 OpenAPI 3.0；OpenAPI 仅为展示参考（见 §11）。
- 权限过滤与发布流程：见 `03-mcp-tools-spec.md` 与 `05-implementation-plan.md`。

---

## 2. 设计原则

| 原则 | 说明 |
|------|------|
| **扁平语义化字段** | 用 `paramName`/`paramIn`/`defaultValue`/`contentType`/`statusCode` 等直观字段，不用通用 `name`/`in` |
| **统一 parameters 数组** | path/query/cookie/header 都在 `params`，用 `paramIn` 区分；header 不单独分组 |
| **类型用 JSON Schema 词汇** | 参数与正文的类型字段为 `type`/`format`/`enum`/`items`/约束（替代旧 `paramType` 短码） |
| **示例与桩数据分离** | `example` 是文档示例；`fakeData`（独立列）是运行时桩数据 |
| **OpenAPI 仅为展示参考** | 不要求 extProps 合规 OpenAPI；展示层需要时由适配层转换（§11） |

---

## 3. 顶层结构总览

```jsonc
{
  "extProps": {
    "specVersion": "1.3",            // 本规范版本（可选，缺省按 1.3）

    "params": [        // 所有请求参数（path/query/cookie/header），见 §4
      { "paramName": "userId", "paramIn": "path", "required": true,
        "description": "用户ID", "type": "string", "format": "uuid",
        "defaultValue": "U0000001", "example": "U0000001" }
    ],

    "requestBody": {   // 请求体（POST/PUT/DELETE），见 §5
      "contentType": "application/json",
      "description": "新增用户",
      "required": true,
      "schema": { /* JSON Schema */ },
      "example": { /* ... */ }
    },

    "responses": [     // 响应体列表，见 §6
      { "statusCode": "200", "description": "成功",
        "contentType": "application/json",
        "schema": { /* JSON Schema */ },
        "example": { /* ... */ } }
    ],

    "security": [      // 鉴权说明（可选），见 §7
      { "type": "bearer", "description": "平台会话令牌" }
    ],

    "examples": {      // 命名示例集（可选），见 §8
      "success": { /* ... */ }
    }
  }
}
```

> 所有顶层 key 都是**可选**的。

---

## 4. `params`：请求参数

### 4.1 字段定义

| 字段 | 类型 | 必需 | 取值 / 含义 | 备注 |
|------|------|------|-------------|------|
| `paramName` | String | ✅ | 参数名 | path 参数须与 `routeUrl` 的 `{xxx}` 一致 |
| `paramIn` | String | ❑ | `query`（默认）/ `path` / `cookie` / `header` | header 不进运行时默认参数 Map（§4.4） |
| `required` | Boolean | ❑ | 是否必填 | path 强制 true；MCP 据此填 `required[]` |
| `description` | String | ❑ | 参数说明 | 缺省时 MCP 退化为 `paramName` |
| `type` | String | ❑ | `string`（默认）/ `number` / `integer` / `boolean` / `array` | 替代旧 `paramType` 短码 |
| `format` | String | ❑ | `date` / `date-time` / `uuid` / `int64` / `email` / ... | 细化 type |
| `defaultValue` | Any | ❑ | 默认值，按 `type`+`format` 强转 | 运行时 `getApiDefaultParams` 消费 |
| `example` | Any | ❑ | 文档示例 | 缺省时可降级取 `defaultValue` |
| `enum` | Array | ❑ | 枚举可选值 | 非空时文档/MCP 填 `enum` |
| `items` | Object | ❑ | `type=array` 时的元素 schema | 多值 query 用 |
| `minimum`/`maximum`/`minLength`/`maxLength`/`pattern` | — | ❑ | JSON Schema 约束 | 可选 |

### 4.2 `type`+`format` 与运行时强转

| `type` | `format` | 运行时强转（`getApiDefaultParams`） |
|--------|----------|-------------------------------------|
| `string`（默认） | — | 原样 |
| `string` | `date` / `date-time` | `DatetimeOpt.castObjectToDate` |
| `number` / `integer` | — | `NumberBaseOpt.castObjectToNumber` |
| `boolean` | — | `BooleanBaseOpt.castObjectToBoolean` |
| `array` | — | 原样（List） |
| 缺省 | — | 原样 |

> 相比旧 `paramType(S/N/T)` 短码：`integer` 与 `number` 分离、`date` 与 `date-time` 精度可分、`boolean` 一等公民。这是纯类型表达力提升，与 OpenAPI 对齐无关。

### 4.3 示例

```jsonc
"params": [
  { "paramName": "userId",     "paramIn": "path",   "required": true, "type": "string", "format": "uuid", "description": "用户ID", "example": "U0000001" },
  { "paramName": "status",     "paramIn": "query",  "type": "string", "enum": ["A","I","D"], "defaultValue": "A" },
  { "paramName": "pageNo",     "paramIn": "query",  "type": "integer", "defaultValue": 1, "minimum": 1 },
  { "paramName": "createTime", "paramIn": "query",  "type": "string", "format": "date" },
  { "paramName": "tags",       "paramIn": "query",  "type": "array", "items": { "type": "string" }, "description": "标签（多值）" },
  { "paramName": "topUnit",    "paramIn": "header", "required": true, "type": "string", "description": "租户机构号", "example": "T0000001" }
]
```

### 4.4 运行时：`getApiDefaultParams` 重构

```
for p in params:
    if "header".equals(p.paramIn):           // header 不进业务参数上下文
        continue
    if p.defaultValue == null:
        continue
    map[p.paramName] = castByType(p.defaultValue, p.type, p.format)
return map
```

- `path`：出现在 `routeUrl` 的 `{placeholder}`（校验见 §10 C2）。
- `query`：URL 查询串。
- `cookie`：Cookie。
- `header`：协议头（`Authorization`、`topUnit`、`X-Tenant-Id`）；**不参与**默认参数 Map，仅供文档/MCP/Postman 展示。

---

## 5. `requestBody`：请求体（POST / PUT / DELETE）

仅当 `taskType ∈ {P, U, D}` 且有请求体时填写。与顶层 `requestBodyType`（`obj`/`file`）配合：`obj`→`application/json`，`file`→`multipart/form-data`。

扁平结构（不用 content map）：

```jsonc
"requestBody": {
  "contentType": "application/json",
  "description": "新增用户请求体",
  "required": true,
  "schema": {
    "type": "object",
    "properties": {
      "userName": { "type": "string", "minLength": 1 },
      "age":       { "type": "integer", "minimum": 0 },
      "roles":     { "type": "array", "items": { "type": "string" } }
    },
    "required": ["userName"]
  },
  "example": { "userName": "张三", "age": 30, "roles": ["admin"] }
}
```

> 一个接口通常只有一个 contentType，扁平结构比 content map 更易编辑和读取。需要转 OpenAPI 展示时，适配层再包成 `content: {<ct>: {schema, example}}`。

动态接口文档中，有 `schema` 或显式 `example` 的请求体未填写 `contentType` 时，
`ApiDocAssembler` 默认显示 `application/json`，与 DDE POST/PUT 缺省请求类型一致。
显式媒体类型优先，`multipart/form-data` 等非 JSON 合同必须声明；此默认值不写回 `extProps`。

---

## 6. `responses`：响应体（**重点补齐**）

### 6.1 为什么必须有

当前 `McpToolBuilder` 只输出 `inputSchema`，AI 不知道返回值长什么样。接口文档展示也需 responses。因此列为**强烈建议填写**（仍可选，避免无数据报错）。

### 6.2 结构（扁平数组）

```jsonc
"responses": [
  {
    "statusCode": "200",
    "description": "成功",
    "contentType": "application/json",
    "schema": {
      "type": "object",
      "properties": {
        "code":    { "type": "integer", "description": "0=成功" },
        "message": { "type": "string" },
        "data":    { "type": "object", "properties": { "userId": {"type":"string"}, "userName": {"type":"string"} } }
      },
      "required": ["code", "data"]
    },
    "example": { "code": 0, "message": "ok", "data": { "userId": "U0000001", "userName": "张三" } }
  },
  {
    "statusCode": "400",
    "description": "参数校验失败",
    "contentType": "application/json",
    "schema": { "type": "object", "properties": { "code": {"type":"integer"}, "message": {"type":"string"} } },
    "example": { "code": 400, "message": "userId 不能为空" }
  }
]
```

### 6.3 Locode 平台标准响应包装

`responses[].schema` 描述实际 HTTP 响应正文。普通 DDE `resultType: data` 将结束节点的业务结果包装为 `{ code, message, data }`（业务分页结果在 `data` 中为 `{ objList, pageDesc }`）；`resultType: raw` 则按原值返回，文件输出按实际媒体类型描述。应核对当前输出方式与确认的响应，不能仅根据结束节点推断的业务结构剥离 `data`，也不能给 RAW 或原生 fake 输出臆造包装。动态文档及 MCP 原样投影已保存的响应 schema，不自动补包装或解包。可在展示层复用 `#LocodeEnvelope`、`#LocodePageData` 片段，避免每接口重复。

动态文档中的响应已声明 `schema` 或显式 `example`、但未填写 `contentType` 时，
默认显示 `application/json`，沿用普通 DDE JSON 响应约定；显式类型优先。
`1xx/204/205/304` 不补正文媒体类型；未声明正文结构或示例的响应也不补。
文件下载、RAW 标量等非 JSON 返回应显式声明正确媒体类型。默认值不修改运行行为或存储合同。

### 6.4 降级策略（无 responses 时）

| 消费方 | 无 `responses` 时的降级 |
|--------|-------------------------|
| MCP | `outputSchema` 省略；description 追加"返回值结构未定义" |
| 前端文档 | 占位 `200`，schema 取 `fakeData` 反推；无则留空 |
| Postman | 响应示例取 `fakeData`，否则留空 |

---

## 7. `security`：鉴权说明（可选）

仅作文档展示：

```jsonc
"security": [ { "type": "bearer", "description": "平台统一会话令牌（access-token）" } ]
```

---

## 8. `examples`：命名示例集（可选）

```jsonc
"examples": {
  "success": { "code": 0, "message": "ok", "data": { /* ... */ } },
  "empty":   { "code": 0, "message": "ok", "data": { "objList": [], "pageDesc": {} } }
}
```

---

## 9. 完整示例（GET 分页查询）

```jsonc
{
  "specVersion": "1.3",
  "params": [
    { "paramName": "keyword",  "paramIn": "query", "type": "string", "description": "用户名关键字" },
    { "paramName": "status",   "paramIn": "query", "type": "string", "enum": ["A","I","D"], "defaultValue": "A" },
    { "paramName": "pageNo",   "paramIn": "query", "type": "integer", "defaultValue": 1, "minimum": 1 },
    { "paramName": "pageSize", "paramIn": "query", "type": "integer", "defaultValue": 20, "minimum": 1, "maximum": 200 },
    { "paramName": "topUnit",  "paramIn": "header", "required": true, "type": "string", "description": "租户机构号", "example": "T0000001" }
  ],
  "responses": [
    { "statusCode": "200", "description": "分页用户列表", "contentType": "application/json",
      "schema": {
        "type": "object",
        "properties": {
          "code":    { "type": "integer" },
          "message": { "type": "string" },
          "data": {
            "type": "object",
            "properties": {
              "objList": { "type": "array",
                "items": { "type": "object", "properties": { "userId": {"type":"string"}, "userName": {"type":"string"}, "status": {"type":"string","enum":["A","I","D"]} } } },
              "pageDesc": { "type": "object",
                "properties": { "pageNo": {"type":"integer"}, "pageSize": {"type":"integer"}, "totalRows": {"type":"integer"}, "totalPages": {"type":"integer"} } }
            }
          }
        },
        "required": ["code", "data"]
      },
      "example": { "code": 0, "message": "ok",
        "data": { "objList": [ { "userId": "U0000001", "userName": "张三", "status": "A" } ],
                  "pageDesc": { "pageNo": 1, "pageSize": 20, "totalRows": 1, "totalPages": 1 } } }
    }
  ]
}
```

---

## 10. 校验规则（保存时建议执行）

保存 extProps（`PUT /dde/meta/{optApiId}`）时，建议在 `updateApiDocument` 执行轻量校验，**失败不阻断**，只回传 `warnings`：

| 编号 | 规则 |
|------|------|
| C1 | `params` 内同一 `paramIn` 下 `paramName` 不可重复 |
| C2 | `paramIn=path` 的 `paramName` 必须出现在 `routeUrl` 的 `{xxx}` 中；反之亦然 |
| C3 | `type` 取值在 `{string, number, integer, boolean, array}` 内 |
| C4 | `type=array` 时必须有 `items` |
| C5 | `requestBody.contentType` 在白名单内 |
| C6 | `responses` 中 `statusCode` 唯一 |
| C7 | `responses` 建议至少有一条 `statusCode` 为 `2XX` 或 `200` |

---

## 11. 转换为展示用 OpenAPI（**仅为展示参考，非 extProps 标准**）

extProps **不要求**符合 OpenAPI 3.0。当前端要用 Swagger UI（或类似组件）展示时，由适配层从扁平 extProps **转一份展示用 OpenAPI JSON**。转换关系：

| extProps（扁平） | 展示用 OpenAPI 3.0 |
|------------------|---------------------|
| `params[].paramName/paramIn` | `parameters[].name/in` |
| `params[].type/format/enum/items/约束` | `parameters[].schema.{...}` |
| `params[].defaultValue` | `parameters[].schema.default` |
| `requestBody.contentType + schema + example` | `requestBody.content.{ct}.{schema,example}` |
| `responses[].statusCode + schema + example` | `responses.{statusCode}.content.{ct}.{schema,example}` |

> 这份 OpenAPI JSON 是**适配层产物**，定位"展示参考"，不回写、不作为 extProps 的合规要求。是否实现此转换、是否用 Swagger UI，由前端展示方案决定（见 `02-openapi-document-spec.md`，将更名为"接口文档展示规范"）。

---

## 12. Postman Collection 导出（**必选**，接口展示页单接口导出）

Postman 导出是**必选特性**，入口在接口展示页的每个接口（"导出 Postman"按钮），导出单接口 Collection v2.1。转换关系：

| extProps 路径 | Postman Collection v2.1 位置 |
|-----------------|-------------------------|
| `routeUrl` + `params[paramIn=path]` | `item.request.url.raw` / `url.variable[]` |
| `params[paramIn=query]` | `item.request.url.query[]` |
| `params[paramIn=header]` | `item.request.header[]` |
| `requestBody.example` | `item.request.body.raw` |
| `responses[].example` | `item.response[].body` |
| `optName` | `item.name` |

> 端点：`GET /dde/meta/{optApiId}/postman`（单接口，接口展示页用）；可选应用级 `/applications/{appId}/postman.json` 批量导出。

---

## 13. 演进说明（研发期重构，无兼容包袱）

项目尚在研发，extProps 无历史存量数据，**不提供旧格式迁移路径**，直接采用 v1.3。相对旧实现的变更：

| 项 | 旧实现 | v1.3 |
|----|--------|------|
| 参数对象 | `{paramName, paramIn, paramType(S/N/T), defaultValue, enumValues}` | `{paramName, paramIn, type, format, defaultValue, enum, ...}`（扁平 + JSON Schema 类型） |
| 请求头 | 顶层 `headers` 数组 | 并入 `params`，`paramIn=header` |
| 请求体 | 无 | 扁平 `{contentType, schema, example}` |
| 响应 | 无 | 数组 `[{statusCode, contentType, schema, example}]` |
| 运行时默认参数 | `switch(paramType)`，全量入 Map | 按 `type`+`format` 强转 `defaultValue`；跳过 `paramIn=header` |
| OpenAPI / Postman | — | OpenAPI 仅为展示参考；**Postman 导出必选（单接口）** |

> 旧字段 `paramType`/`enumValues`/顶层 `headers` 在新代码中不再读取；遗留数据人工修正（研发期可接受）。

---

## 14. 落地涉及的代码改动清单（供研发计划参考）

> 仅列举，不在此执行。详见 `05-implementation-plan.md`。

| 文件 | 改动 |
|------|------|
| `OptApiInfo.java` / `OptApiDraft.java` | **重构 `getApiDefaultParams()`**：读 `params[].paramName/paramIn/type/format/defaultValue`，跳过 `paramIn=header`（§4.4） |
| `ApiMetaDataServiceImpl.updateApiDocument` | 新增 §10 校验 |
| `McpToolBuilder.buildInputSchema` | 读 `params[]` 的 `type/format/enum/items`，跳过 `paramIn=header`（除非 `mcpExpose`）；补 `outputSchema` |
| 新增 `ApiDocView` 组装器 | 从扁平 extProps 组装前端展示用文档视图（参数表/请求体/响应） |
| 可选 `OpenApiPresenter` | 从扁平 extProps 转**展示用** OpenAPI JSON（喂 Swagger UI）；非合规要求 |
| 可选 `PostmanExporter` | Postman 导出的单独操作 |
| 前端网关编辑器 | 参数表 / 请求体 / 响应可视化编辑器，写入扁平 extProps |

---

## 15. 术语表

| 术语 | 含义 |
|------|------|
| extProps | `OptApiInfo`/`OptApiDraft` 的扩展属性 JSON 列，核心载体 |
| `paramIn` | 参数位置：path / query / cookie / header |
| `type`+`format` | JSON Schema 类型与格式，extProps 的类型语言（替代旧 `paramType` 短码） |
| 展示用 OpenAPI | 适配层从 extProps 转换出的 OpenAPI JSON，仅供 Swagger UI 等展示，**非 extProps 标准** |
| MCP | Model Context Protocol，AI 助手调用工具的协议 |
| fakeData | 接口独立列，运行时桩数据；与 `responses[].example` 不同职责 |
