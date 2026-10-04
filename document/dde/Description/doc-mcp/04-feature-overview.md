# 功能描述文档：DDE 接口元数据 · 文档生成 · MCP 工具

> 版本：v1.0（草案）
> 面向：产品 / 架构 / 研发 / 测试
> 关联规范：`01-extprops-spec.md`、`02-openapi-document-spec.md`、`03-mcp-tools-spec.md`
> 状态：**功能设计完成，待评审；暂不落地实现**。

---

## 1. 一句话概述

让 DDE 中设计的每一个业务 API，**一次维护、四处可用**：运行时执行、浏览器在线文档（OpenAPI 3.0）、Postman 一键导入、AI 助手（MCP）自动理解与调用。

---

## 2. 背景与问题

当前平台业务 API（`OptApiInfo` / `OptApiDraft`）的元数据存在三处割裂：

| 割裂点 | 表现 | 后果 |
|--------|------|------|
| 参数描述只够运行时用 | `extProps.params` 只有 `paramName/paramType/defaultValue`，缺请求体、缺响应结构 | 设计者口头沟通返回值，前端联调靠猜 |
| AI 助手"看得见、调不对、读不懂" | `McpToolBuilder` 只输出 `inputSchema`，无 `outputSchema`；工具名是 UUID | LLM 命中率低、调用后无法解读结果 |
| 文档靠人写 | 无 OpenAPI 自动生成，无 Postman 导出 | 文档与实现脱节，过期严重 |

根因：**没有一个统一的、结构化的接口元数据载体**。本功能就是在 `extProps` 上建立这个载体，并实现三个对外适配层。

---

## 3. 三大能力

### 能力一：接口元数据结构化维护（数据层）

- **是什么**：定义 `OptApiInfo.extProps` 的标准 JSON 格式（`01-extprops-spec.md`），完整描述入参（含请求头）、请求体、响应、示例。
- **怎么维护**：在网关接口设计器里提供可视化编辑器（参数表 / JSON Schema 编辑器 / 响应示例），写入 `extProps`；也可通过 `PUT /dde/meta/{optApiId}` 直接提交。
- **关键设计**：extProps 用扁平友好字段（`paramName`/`paramIn`/`type`/`format`/`defaultValue`、`contentType`、`statusCode`）；前端展示达 Swagger 水平（**OpenAPI 3.0 仅为展示参考，非 extProps 合规标准**）；研发期可自由重构，不保留旧格式兼容。

### 能力二：接口文档自动生成（文档层）

- **是什么**：以 `applicationId`（应用编号）为查询参数，生成**单个应用**的 OpenAPI 3.0 文档，浏览器内 Swagger UI 在线阅读与试调；应用内接口按 `ModuleInfo`（模块）分组显示；支持单接口、单模块、单应用三种粒度。
- **怎么用**：
  - 浏览器访问"应用接口文档"页，加载 `/dde/meta/applications/{applicationId}/openapi.json`。
  - 接口展示页每个接口可点"导出 Postman"（`/dde/meta/{optApiId}/postman`）下载单接口 Collection v2.1。
- **关键点**：与平台 springdoc 文档隔离，不合并；业务路径基于 `/dde/gateway/{applicationId}{routeUrl}`。

### 能力三：MCP 工具描述生成（AI 层）

- **是什么**：按用户权限，把其可见的已发布接口转成 MCP Tool 描述，供 AI 助手发现、调用、解读。
- **怎么用**：
  - AI 助手通过 `/dde/meta/mcp-tools?detail=summary` 拉取工具摘要做意图匹配；
  - 命中后 `/dde/meta/mcp-tools/{optApiId}?detail=full` 取参数定义；
  - 由平台 MCP 网关代理真实调用。
- **关键点**：补齐 `outputSchema`；语义化工具名；两级粒度控 token。

---

## 4. 用户场景

### 场景 A：低代码开发者设计接口（@设计态）

> 张工在网关编辑器里设计"查询用户详情"接口。

1. 拖出开始节点，配 `routeUrl=/user/{userId}`、`taskType=G`。
2. 在"接口文档"侧栏填：path 参数 `userId`（必填）、响应 200 的 JSON Schema（含 `code/message/data`）、示例值。
3. 保存 → 写入 `extProps`。
4. 点"预览文档" → 弹出 Swagger UI，所见即所得。
5. 发布后，AI 助手立即可见该工具。

### 场景 B：前端工程师联调（@文档态）

> 李工要对接"查询用户详情"。

1. 打开应用的在线 OpenAPI 文档。
2. 找到接口，看参数与响应结构，直接"Try it out"试调。
3. 或导出 Postman Collection 离线调试。
4. 用 openapi-generator 生成 TypeScript 类型。

> 不再需要"找后端问返回值长啥样"。

### 场景 C：业务用户借助 AI 助手（@运行态）

> 王经理在 IM 里问助手："帮我查一下 U0000001 的信息。"

1. 助手拉取用户权限内的工具摘要（summary）。
2. LLM 命中 `hr_user_getById`。
3. 拉取该工具 full schema，按 `inputSchema` 生成 `{userId:"U0000001"}`。
4. 平台 MCP 网关代为调用 `/dde/run/{optApiId}`。
5. 按 `outputSchema` 解读返回，回复："张三，状态在职。"

### 场景 D：API 治理（@管理态）

> 管理员发布应用前，检查接口文档完整度。

- 文档页标注哪些接口缺响应 schema（`warnings` 提示）。
- 未填响应的接口在 MCP 里会被标记"返回值结构未定义"，倒逼补全。

---

## 5. 整体架构与数据流

```
                         ┌──────────────────────────────────────────┐
                         │           网关接口设计器（前端）           │
                         │   参数表 / JSON Schema 编辑器 / 响应示例  │
                         └───────────────────┬──────────────────────┘
                                             │ PUT /dde/meta/{optApiId}
                                             ▼
   ┌─────────────────────────────────────────────────────────────────────┐
   │                F_OPT_API_INFO.ext_props  (单一数据源)                │
   │   { params, requestBody, responses, headers, examples, ... }        │
   └─────────────────────────────────────────────────────────────────────┘
       │                              │                                    │
       │ 运行时                       │ 文档适配层                          │ AI 适配层
       │ getApiDefaultParams          │ OpenApiAssembler                    │ McpToolBuilder
       ▼                              ▼                                    ▼
   ┌──────────┐        ┌──────────────────────────┐       ┌──────────────────────────┐
   │ DDE 引擎 │        │  OpenAPI 3.0 文档        │       │  MCP Tool 描述           │
   │ 执行接口 │        │  /dde/meta/.../openapi   │       │  /dde/meta/mcp-tools/*  │
   └──────────┘        └──────────────────────────┘       └──────────────────────────┘
                            │  │                                │
                   Swagger UI  │ Postman                 AI 助手（IM / 个人助理）
                   （浏览器）  │ 导出                        ↓ tools/call
                               ▼                       平台 MCP 网关 → /dde/run/{id}
                          前端联调 / SDK 生成
```

### 数据一致性

- **唯一写入点**：`extProps`（通过 `PUT /dde/meta/{optApiId}`，同步写 `F_OPT_API_INFO` 与 `F_OPT_API_DRAFT`，并失效缓存）。
- **三个读出方向**各自有适配层，互不依赖，任何一个消费方出问题不影响其他。

---

## 6. 与现有系统的关系

| 现有组件 | 关系 |
|----------|------|
| `OptApiInfo` / `OptApiDraft` | 数据宿主；`extProps` 字段格式升级，`schemaProps` 不动 |
| `getApiDefaultParams()` | 运行时消费方，零改动（仅可选补 `paramType=B` 分支） |
| `ApiMetaController` | 既有端点重写 + 新增端点；`/mcp-tools/*` 整体重构 |
| `McpToolBuilder` | 重写：补 outputSchema、语义化 name、annotations |
| `ApiMetaDataServiceImpl` | 增强：校验、缓存、关联 Module/Application 信息 |
| `ApiRouteController` / `RunApiController` | 不改；MCP 真实调用复用 `/dde/run/{optApiId}` |
| springdoc（平台 Controller 文档） | **并存不合并**，两套 Swagger UI |
| 网关编辑器（`schemaProps.gatewayEditorDocument`） | 不改；`extProps` 与 `schemaProps` 职责分离 |

---

## 7. 价值与收益

| 角色 | 收益 |
|------|------|
| 低代码开发者 | 可视化维护接口文档，设计即文档，减少重复劳动 |
| 前端 / 移动端 | 在线文档 + 试调 + SDK 生成，联调效率显著提升 |
| 业务用户 | AI 助手能正确理解并调用业务接口，真正"对话式操作业务" |
| API 治理 | 文档完整度可视、可度量，倒逼质量提升 |
| 平台 | 统一元数据底座，未来对接 ESB / 网关 / 测试平台都可复用 |

---

## 8. 关键设计决策摘要

| 决策 | 选择 | 理由 |
|------|------|------|
| 元数据载体 | 复用 `extProps`，不新建表 | 避免数据分散；该列本就是"扩展信息" |
| 请求体/响应描述语言 | JSON Schema | 与 OpenAPI / MCP 同构，无需转换 |
| 运行时默认参数来源 | 仅 `params` 数组（不含 header） | 向后兼容，避免污染运行上下文 |
| OpenAPI 与 springdoc | 两套并存 | 数据源、生成时机、受众都不同 |
| MCP 工具名 | 语义化 slug（持久化） | 提升 LLM 意图匹配 |
| MCP 两级粒度 | summary → full | 控制 token，适配大规模接口集 |
| Postman | 单向导出 | 导入需求弱；导出即可 |
| extProps 字段命名 | 扁平友好（`paramName`/`paramIn`/`defaultValue`/`contentType`/`statusCode`） | 维护/前端/运行时最直观；OpenAPI/Postman 为转换产物（v1.3 已采纳） |

> 各决策的完整论证见对应规范文档。

---

## 9. 范围边界（不做的事）

- 不改 DDE 流程引擎执行逻辑（`dataOptDescJson` 的解析与执行）。
- 不替换 springdoc 为平台 Controller 生成文档的能力。
- 不做 Postman → extProps 的反向导入。
- 不在本期实现 MCP `tools/call` 的完整代理（仅约定规范，实现见研发计划二期）。
- 不做接口自动化测试（OpenAPI 可作为测试平台的输入，但测试执行不在范围）。

---

## 10. 文档导航

| 文档 | 内容 |
|------|------|
| `01-extprops-spec.md` | `extProps` 数据格式规范（数据层） |
| `02-openapi-document-spec.md` | OpenAPI 3.0 文档生成规范（文档层） |
| `03-mcp-tools-spec.md` | MCP 工具描述规范（AI 层） |
| `04-feature-overview.md` | 本文，整体功能描述 |
| `05-implementation-plan.md` | 研发步骤与计划 |
| `README.md` | 目录索引与阅读指引 |
