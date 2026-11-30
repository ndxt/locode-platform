# API 请求返回元数据

所属领域：dde。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

## 1. 目标与范围

`optDesc` 是接口的展示说明。普通草稿创建、更新、工作区保存及新正文导入时，后台将其截为不超过 256 个 UTF-16 单元的前缀，边界保留完整代理对；超长说明不会阻止保存。已有 `schemaProps.gatewayEditorDocument.meta.optDesc` 与该列使用同一前缀。节点说明、SQL、脚本及 `extProps` 中的请求、响应和详细说明保持完整；原键快照恢复不改写历史正文。

### 1.1 要解决的问题

接口设计（生成）阶段，需要把一个业务 API 的**入参结构、请求体结构、响应结构、示例值**完整地记录下来，满足：

| 消费方 | 用途 | 现状 |
|--------|------|------|
| **DDE 运行时** | 从 params 的类型、格式和 defaultValue 生成运行默认参数 | 原生 API 草稿和正式记录均使用字段合同 |
| **前端接口文档** | 显示正式接口的参数、请求体、响应和示例 | 应用门户已有只读动态 Swagger 页面。[展示与导出](api-documentation.md) |
| **授权工具目录** | 输出输入结构与可用的成功响应结构 | full 描述使用 `inputSchema`；首个 2xx 响应有对象形式的 schema 时提供 `outputSchema`。[工具发现](tool-discovery.md) |
| **Postman** | 生成单接口 Collection v2.1 | 展开应用 Swagger 页的一份正式接口，点击“下载 Postman 集合”。 |

### 1.2 设计目标

1. **扁平友好优先**：extProps 字段语义化、扁平、易编辑、运行时易读；不为外部标准（OpenAPI）合规而牺牲直观性。
2. **JSON Schema 表达类型**：参数与正文的类型用 JSON Schema 词汇（`type`/`format`/`enum`/`items`/约束），与 MCP `inputSchema/outputSchema` 自然同构。
3. **单一数据源**：参数与返回结构只在 extProps 维护一次；前端展示、MCP 由适配层各自读取，OpenAPI/Postman 是转换产物。
4. **修改字段约定时同步消费者**：在草稿、运行默认值、文档和工具描述分别验证同一份元数据。

### 1.3 不在本文范围

- `dataOptDescJson`（操作流程图）：由网关编辑器维护。
- `schemaProps`：承载网关编辑器文档（`gatewayEditorDocument`），与 extProps 职责不同。
- OpenAPI 3.0 合规性：extProps **不要求**符合 OpenAPI 3.0；OpenAPI 仅为展示参考（见 §11）。
- 权限过滤与发布流程：见[授权工具发现](tool-discovery.md)与[工件合同](contracts.md)。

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

完整工具描述用 `inputSchema` 说明输入，并从已发布的 `responses` 提取成功响应的 `schema` 作为 `outputSchema`。建议按真实 HTTP 响应填写，供助手核对可引用的字段，也供接口文档展示。缺少成功响应结构时，工具详情会给出 `MISSING_OUTPUT_SCHEMA`。[工具描述实现](../../../locode-platform-core/src/main/java/net/locode/platform/dde/utils/McpToolBuilder.java)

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
| 前端文档 | 显示未声明响应，fakeData 单独作为桩数据展示 |
| Postman | 无响应条目时省略响应示例 |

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

## 10. 保存时的非阻断校验

保存 extProps 时，`updateApiDocument` 调用 `ExtPropsSupport.validate` 检查以下约定，并将警告列表返回给调用者。权限及写入失败另按原生接口处理。[校验实现](../../../locode-platform-core/src/main/java/net/locode/platform/dde/utils/ExtPropsSupport.java)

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

## 11. OpenAPI 导出候选的字段映射

应用门户直接读取 ApiDocView。若以后需要独立的 OpenAPI 3.0 导出，可以参考下列映射。

| extProps（扁平） | 展示用 OpenAPI 3.0 |
|------------------|---------------------|
| `params[].paramName/paramIn` | `parameters[].name/in` |
| `params[].type/format/enum/items/约束` | `parameters[].schema.{...}` |
| `params[].defaultValue` | `parameters[].schema.default` |
| `requestBody.contentType + schema + example` | `requestBody.content.{ct}.{schema,example}` |
| `responses[].statusCode + schema + example` | `responses.{statusCode}.content.{ct}.{schema,example}` |

> 上表是候选导出的字段映射。现行门户直接展示 ApiDocView，独立 OpenAPI JSON 导出尚未实施。[展示与导出](api-documentation.md)

---

## 12. 单接口 Postman Collection 导出

后端可导出单接口的 Postman Collection v2.1。主要字段映射如下。

| extProps 路径 | Postman Collection v2.1 位置 |
|-----------------|-------------------------|
| `routeUrl` + `params[paramIn=path]` | `item.request.url.raw` / `url.variable[]` |
| `params[paramIn=query]` | `item.request.url.query[]` |
| `params[paramIn=header]` | `item.request.header[]` |
| `requestBody.example` | `item.request.body.raw` |
| `responses[].example` | `item.response[].body` |
| `optName` | `item.name` |

> 门户下载使用 `GET /dde/meta/{optApiId}/postman`。操作入口与权限见[动态文档](api-documentation.md#下载单接口-postman-集合)。

---

## 13. 实现入口

运行默认值与文档警告由 [ExtPropsSupport](../../../locode-platform-core/src/main/java/net/locode/platform/dde/utils/ExtPropsSupport.java)维护。业务助手工具描述由 [McpToolBuilder](../../../locode-platform-core/src/main/java/net/locode/platform/dde/utils/McpToolBuilder.java)投影。正式接口文档与单接口导出见[动态文档](api-documentation.md)，字段及响应的修改须分别核对这些消费者。

## 14. 术语表

| 术语 | 含义 |
|------|------|
| extProps | `OptApiInfo`/`OptApiDraft` 的扩展属性 JSON 列，核心载体 |
| `paramIn` | 参数位置：path / query / cookie / header |
| `type`+`format` | JSON Schema 类型与格式，extProps 的类型语言（替代旧 `paramType` 短码） |
| 展示用 OpenAPI | 适配层从 extProps 转换出的 OpenAPI JSON，仅供 Swagger UI 等展示，**非 extProps 标准** |
| MCP | Model Context Protocol，AI 助手调用工具的协议 |
| fakeData | 接口独立列，运行时桩数据；与 `responses[].example` 不同职责 |
