# 接口文档展示规范（类 Swagger 风格）

> 版本：v1.3（草案）
> 关联：`ApiMetaController.getApiDocument`（重写）、新增按应用聚合端点
> 依赖：`01-extprops-spec.md`
> 状态：**设计要求与实现核对并存，不能把下列全部条目视为已交付。**

> **2026-09-28 实现核对**：后端 `ApiDocAssembler` / `ApiMetaController` 已从正式
> `OptApiInfo` 的 `extProps.params/requestBody/responses`、`optDesc`、`fakeData` 动态构造
> `ApiDocView`，MCP 也读取同源契约。接口编辑和生成维护这些字段，不保存独立 Swagger/OpenAPI
> 快照。应用文档页直接消费动态 `ApiDocView`，不再经过前端 OpenAPI 中间结构；未声明的 schema、
> 状态码保持缺失并提示，不依据示例补造。此前静态快照工具与读取路径已移除，不保留兼容入口。
>
> **2026-10-06 实现核对**：声明了请求体或响应的 schema/example、但未指定 `contentType` 时，
> 后台生成文档沿用 DDE 的默认 `application/json`，显式媒体类型优先。`1xx/204/205/304` 响应不补
> 正文媒体类型，不凭空创建请求体或响应，也不写回项目 `extProps`。文件流、RAW 标量等非 JSON
> 合同应显式声明媒体类型。前端保留返回的真实 schema、显式示例和全部参数约束，不生成示例。
> 正式入口为 `#/swagger/{applicationId}`，页签标题为 `[项目名称] - 接口文档`；分组读取
> `GET /app/workspace/{applicationId}/snapshot` 的 `fileTree`，无工作区读取权限时仍可按正式模块展示。
> 当前展示页没有 OpenAPI 导出入口，未使用的前端聚合导出函数已删除。
>
> 实现与本草案仍有差异：现有应用文档目录尚未按 `publish_time` 过滤，因此 UI 准确称“正式元数据”，
> 不将目录收录直接视为已发布证据；当前 `PUT /dde/meta/{id}` 会同时改正式与草稿元数据，草稿工具
> 不走该端点。发布过滤、缓存及其它导出/试调要求按实际代码与后续验收单独确认。
> 本轮交付和测试见 [接口契约统一记录](../../../shenbi/process/2026-09-28-api-contract-unification.md)。

> **v1.3 定位（重要）**：
> - 本规范产出的是**前端接口文档展示**，目标是达到类似 Swagger 的展示水平（分组、参数表、请求体、响应、在线试调）。
> - **OpenAPI 3.0 不是合规标准**，只是展示样式参考。是否用 Swagger UI（需转一份展示用 OpenAPI JSON）或自研组件，由实现决定。
> - **Postman 导出必选**：接口展示页每个接口提供"导出 Postman"按钮（单接口 Collection v2.1）。

---

## 1. 目标

把 `OptApiInfo.extProps`（扁平格式，见 `01`）+ 接口属性 + 所属 `ModuleInfo` / `ApplicationInfo`，组装成**前端可渲染的接口文档展示数据**，供：

1. **浏览器展示**：在线接口文档（Swagger 风格），开发者阅读与试调。
2. **前端联调**：参数、请求体、响应结构清晰可读。

### 1.1 与 OpenAPI 3.0 的关系

| 维度 | 说明 |
|------|------|
| extProps 是否合规 OpenAPI | **否**。extProps 用扁平友好格式（`01`） |
| OpenAPI 3.0 的角色 | **展示样式参考**；可选地由适配层转一份展示用 OpenAPI JSON 喂 Swagger UI |
| 是否必须用 Swagger UI | **否**。可自研组件消费展示数据（`ApiDocView`，§4） |

### 1.2 与 springdoc 的边界

项目已用 `springdoc-openapi 2.2.0` 为**平台自身 Controller**生成文档。**本文档是另一套**，描述**业务动态 API（`OptApiInfo`）**，两者不合并：

| 维度 | springdoc（平台原生） | 本文（业务动态 API） |
|------|----------------------|---------------------|
| 数据来源 | Java Controller 注解 | `F_OPT_API_INFO.extProps` |
| 生成时机 | 启动时反射 | 运行时按 extProps 组装 |
| 访问入口 | `/apis/swagger-ui.html` | `/apis/dde/meta/...`（见 §7） |

---

## 2. 数据来源

| 展示项 | 来源 |
|--------|------|
| 文档标题（聚合） | `ApplicationInfo.appName` |
| 文档描述 | `ApplicationInfo.applicationDesc` |
| 分组（类 Swagger tags） | `ModuleInfo.moduleName`（按模块分组） |
| 分组描述 | `ModuleInfo.moduleDesc` |
| 接口名 / 说明 | `OptApiInfo.optName` / `optDesc` |
| 接口 HTTP 方法 | `OptApiInfo.taskType`（§3.1） |
| 接口路径 | `OptApiInfo.routeUrl`（§3.2） |
| 参数 / 请求体 / 响应 | `OptApiInfo.extProps`（扁平，`01` §4/§5/§6） |

> 文档以 `applicationId` 为查询参数，**只展示单个应用**的接口；应用内接口按 `ModuleInfo`（模块）分组显示。

---

## 3. 路径与方法推导（展示用）

### 3.1 HTTP 方法（`taskType` → method）

| `taskType` | method | 展示 |
|------------|--------|------|
| `G` | GET | ✅ |
| `P` | POST | ✅ |
| `U` | PUT | ✅ |
| `D` | DELETE | ✅ |
| `T`（定时）/ `M`（消息）/ `S`（子模块） | — | ❌ 不进文档（非 HTTP），可在说明区文字列出 |

### 3.2 路径（D3，已定）

业务 API 运行时入口（已核实源码）：

| 入口 | Controller | 完整 URL |
|------|-----------|----------|
| gateway（按路径） | `ApiRouteController` `/dde/gateway` | `/apis/dde/gateway/{applicationId}{routeUrl}` |
| run（按 ID） | `RunApiController` `/dde/run` | `/apis/dde/run/{optApiId}` |

**展示规则（各司其职）**：

| 场景 | 用哪个 |
|------|--------|
| 文档展示 / 试调（给人） | `routeUrl` 非空 → gateway（`/dde/gateway/{applicationId}{routeUrl}`）；为空 → run |
| MCP 调用（给 AI） | 始终用 run（`/dde/run/{optApiId}`），按 ID 稳定 |

> 当文档展示用 gateway 时，**在描述信息中附上 `optApiId`**（gateway 路径本身不含 ID，附 ID 便于追溯/调试/与 run 入口对照）。MCP 给 AI 调用一律用 run——按 ID 最稳，不依赖 routeUrl。

applicationId 使用接口所属应用 ID，保留大小写并编码为单个路径段；normalizeRouteUrl 统一以 / 开头、去重复 /、去尾部 /。拼装时保留完整 routeUrl，即使它首段与应用 ID 相似也不移除。缺少应用 ID 时不生成 gateway 地址；客户端直接使用返回的 gatewayUrl，不再次添加应用前缀。

### 3.3 path 参数校验

`routeUrl` 中每个 `{xxx}` 应在 `extProps.params` 有对应 `paramIn=path` 项（`01` §10 C2）。不满足时展示仍列出占位，并 warn。

---

## 4. 展示数据 `ApiDocView`（核心产物）

`getApiDocument` 面向**前端文档展示页**，返回扁平、易渲染的 `ApiDocView`（直接消费 extProps 扁平字段，**不依赖 OpenAPI 合规**）：

```jsonc
{
  "optApiId": "...",
  "optName": "分页查询用户",
  "optDesc": "...",
  "applicationId": "...", "applicationName": "...",
  "moduleId": "...", "moduleName": "...",
  "taskType": "G", "httpMethod": "GET",
  "routeUrl": "/user/list",
  "gatewayUrl": "/dde/gateway/{applicationId}/user/list",
  "runUrl": "/dde/run/{optApiId}",
  "apiTag": "...",

  "parameters": [ /* 从 extProps.params 映射的展示项：paramName/paramIn/required/type/format/description/defaultValue/example/enum */ ],
  "requestBody": { /* extProps.requestBody 原样或微调展示 */ },
  "responses":   [ /* extProps.responses 原样或微调展示 */ ],

  "fakeData": "...",
  "warnings": [ "C2: routeUrl 占位符 {userId} 未在 params 中定义" ]
}
```

聚合文档（按应用）= `ApiDocView` 列表 + 应用信息 + 模块分组树。

### 4.1 服务层

`ApiMetaDataServiceImpl.getApiDocument(optApiId)`：取 `OptApiInfo`（缓存）→ 取 `ModuleInfo`/`ApplicationInfo` → 组装 `ApiDocView` → 执行校验收集 warnings。

新增 `ApiDocAssembler`（纯函数式，无 DB 依赖）：`buildApiDoc(OptApiInfo, ModuleInfo, ApplicationInfo)`、`buildAppDoc(List<OptApiInfo>, ApplicationInfo, List<ModuleInfo>)`。

---

## 5. （可选）导出 OpenAPI JSON

D4 选自研展示组件，**展示不依赖 OpenAPI JSON**。本节仅作为"导出 OpenAPI"扩展操作保留（类似导出 Postman），非展示必需。

若实现导出，由 `OpenApiPresenter` 从扁平 extProps 转换（`01` §11）：

- `paramName/paramIn` → `name/in`
- `type/format/defaultValue` → `schema.{type,format,default}`
- `requestBody.{contentType,schema,example}` → `requestBody.content.{ct}.{schema,example}`
- `responses[].{statusCode,schema,example}` → `responses.{statusCode}.content.{ct}.{...}`

> 优先级低；展示走自研组件 + `ApiDocView`（§4/§6）。

---

## 6. 浏览器展示方案（D4，已定：自研）

采用**自研前端组件**，直接消费 `ApiDocView`（§4）渲染接口文档。

| 维度 | 说明 |
|------|------|
| 数据源 | `ApiDocView`（扁平展示数据，§4） |
| 渲染 | 模块分组 → 接口列表 → 参数表 / 请求体 / 响应 / 试调 |
| 试调 | 组件内发起真实 HTTP（走展示路径：`routeUrl` 非空用 gateway，否则 run），会话令牌自动带 |
| 扩展点 | 每接口可挂自定义操作（**导出 Postman**、复制 cURL、导出 OpenAPI 等） |

> 选自研的理由：风格统一、可深度定制、便于扩展（接口级 Postman 导出、与平台其他页面联动）。代价是渲染工作量，但 `ApiDocView` 扁平，组件实现可控。

### 6.1 试调鉴权

组件发起试调时，从浏览器会话取 `access-token` 注入请求头。

---

## 7. REST 端点设计

> 前缀 `/dde/meta`（context-path `/apis`）。

| 方法 | 路径 | 说明 | 状态 |
|------|------|------|------|
| GET | `/dde/meta/{optApiId}` | 单接口文档（`ApiDocView`，扁平展示数据） | **重写** |
| GET | `/dde/meta/applications/{applicationId}/doc` | 按应用聚合的展示数据（`ApiDocView` 列表 + 分组） | 新增（核心） |
| GET | `/dde/meta/applications/{applicationId}/modules/{moduleId}/doc` | 按模块聚合 | 新增 |
| GET | `/dde/meta/applications/{applicationId}/openapi.json` | **可选**：导出 OpenAPI JSON（扩展操作，低优先） | 可选 |
| GET | `/dde/meta/{optApiId}/postman` | **单接口 Postman 导出（必选，接口展示页按钮）** | 新增（核心） |
| GET | `/dde/meta/applications/{applicationId}/postman.json` | 应用级批量 Postman 导出（可选） | 可选 |
| PUT | `/dde/meta/{optApiId}` | 保存 extProps（已存在，补校验） | 增强 |

聚合端点只含**已发布**接口（`is_deleted='F'` 且 `opt_status='N'` 且 `publish_time is not null`）。

---

## 8. 缓存策略

- 粒度：按 `(applicationId, 模块过滤)` 缓存聚合 `ApiDocView`。
- 载体：复用 `OptApiInfoCache` 模式。
- 失效：`updateApiDocument` / 发布 / 删除 / 移动模块 → 失效对应应用。
- TTL：默认 10 分钟兜底。

---

## 9. 非功能要求

| 项 | 要求 |
|----|------|
| 规模 | 单应用文档过大时支持 `?module=` 按模块拆分 |
| 列表接口 | 返回 `objList` 的自动标注，便于展示分页结构 |
| OpenAPI JSON 校验（若实现 §5） | 通过 `swagger-cli validate`（CI 自检） |

---

## 10. 落地清单（供研发计划参考）

| 新增 / 改动 | 文件 |
|-------------|------|
| 新增 | `ApiDocAssembler.java`（组装 `ApiDocView` / 聚合文档） |
| 新增 | `ApiDocView.java`（展示 VO） |
| 改 | `ApiMetaDataServiceImpl.getApiDocument` → 组装 `ApiDocView` |
| 改 | `ApiMetaController`：新增 `/applications/{appId}/doc` 等端点，重写 `getApiDocument` |
| 可选 | `OpenApiPresenter.java`（转展示用 OpenAPI JSON，选 Swagger UI 时） |
| 可选 | `PostmanExporter.java`（Postman 导出，低优先） |
| 新增 | 前端"应用接口文档"页（Swagger UI 或自研组件） |
