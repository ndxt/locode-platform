# OpenAPI 与 Postman 文档

所属领域：dde。状态：当前实现与契约。更新日期：2026-10-14。
代码核验：2026-10-14；文档清理基线 `b9177d40d`。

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

## 7. 当前端点与权限

真源为ApiMetaController/ApiMetaDataServiceImpl及PostmanCollectionExporter。

| 方法 | 路径 | 当前行为 |
| --- | --- | --- |
| GET | /dde/meta/{optApiId} | 单接口ApiDocView |
| GET | /dde/meta/applications/{applicationId}/doc | 应用已发布接口，按模块分组 |
| GET | /dde/meta/modules/{moduleId}/doc | 模块聚合 |
| GET | /dde/meta/{optApiId}/postman | 单接口Postman导出 |
| PUT | /dde/meta/{optApiId} | 整体保存extProps/fakeData，校验并返回warnings |

读取文档登录且同租户可读，否则需应用isPublicApiDoc=true；此文档可读策略与MCP目录逐API授权不同。更新文档走写权限，不能因为匿名文档可读就授权编辑或执行。聚合直接组装当前数据；旧“10分钟聚合缓存”仅设计提案，未作为现行事实保留。独立OpenAPI JSON及批量Postman导出端点尚未实现，需实际消费者才另立项，当前ApiDocView就是展示合同。
