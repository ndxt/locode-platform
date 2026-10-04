# DDE 接口元数据 · 接口文档 · MCP 工具描述（规范与计划）

> 本目录为 `todolist.md` 所述需求的设计文档集。
> 状态（2026-09-16 核实）：**P1 后端一期已全部实施**（extProps v1.3 扁平格式、`ApiDocView` 文档组装、
> MCP 工具描述含 outputSchema 与 `ToolNameResolver`、Postman 单接口导出，端点见 `ApiMetaController`）；
> **P2 前端二期（自研接口文档展示页）暂不执行**，前端尚无 `ApiDocView` 消费方；P3 增强按需。
> 制定日期：2026-07。
> extProps 格式 **v1.3**：扁平友好字段（`paramName`/`paramIn`/`type`/`format`/`defaultValue`/`contentType`/`statusCode`）；前端展示类 Swagger（**OpenAPI 3.0 仅为展示参考，非 extProps 合规标准**）；Postman 导出必选（接口展示页单接口）。见 `01`/`02`。

---

## 0. 要解决的问题

DDE 中设计的业务 API（`OptApiInfo` / `OptApiDraft`）的参数与返回值结构描述，需要：
1. 维护到 `extProps` 字段；
2. 据此按 `applicationId`（应用编号）生成**单个应用**的类 Swagger 3.0 接口文档（浏览器展示），应用内接口按 `ModuleInfo`（模块）分组显示；
3. 据此 + 用户权限生成供 AI 助手使用的 MCP 工具描述文件。

涉及的核心代码：

| 文件 | 角色 |
|------|------|
| `locode-platform-core/.../dde/po/OptApiInfo.java` | 运行环境接口定义（`extProps` 宿主） |
| `locode-platform-core/.../dde/po/OptApiDraft.java` | 开发环境接口草稿（`extProps` 宿主） |
| `locode-platform-core/.../dde/controller/ApiMetaController.java` | 文档与 MCP 端点（`getApiDocument` 重写、`/mcp-tools/*` 重构） |
| `locode-platform-core/.../dde/utils/McpToolBuilder.java` | MCP Tool 构建器（重写） |
| `locode-platform-core/.../dde/service/impl/ApiMetaDataServiceImpl.java` | 元数据服务（增强） |
| `locode-platform-core/.../application/po/ModuleInfo.java` | 业务模块（文档 tags 来源） |
| `locode-platform-core/.../application/po/ApplicationInfo.java` | 应用信息（文档 info 来源） |

---

## 1. 文档导航

| # | 文档 | 内容 | 面向 |
|---|------|------|------|
| 01 | [`01-extprops-spec.md`](./01-extprops-spec.md) | **`extProps` 数据格式规范**：params / requestBody / responses / headers，兼容 OpenAPI 与 Postman | 后端 |
| 02 | [`02-openapi-document-spec.md`](./02-openapi-document-spec.md) | **接口文档展示规范（类 Swagger）**：`ApiDocView` 展示数据、按应用聚合、`getApiDocument` 重写；OpenAPI 3.0 仅为展示参考 | 后端 + 前端 |
| 03 | [`03-mcp-tools-spec.md`](./03-mcp-tools-spec.md) | **MCP 工具描述规范**：工具命名、inputSchema/outputSchema、`/mcp-tools/*` 重构、权限与规模控制 | 后端 + AI |
| 04 | [`04-feature-overview.md`](./04-feature-overview.md) | **功能描述**：三大能力、用户场景、整体架构、价值收益 | 全体 |
| 05 | [`05-implementation-plan.md`](./05-implementation-plan.md) | **研发步骤与计划**：P0–P4 阶段、文件级任务清单、里程碑、风险 | 研发 + 项目 |
| — | [`todolist.md`](./todolist.md) | 原始需求记录（本目录的起点） | — |

---

## 2. 按角色阅读建议

- **架构 / 评审**：先 `04` 全景 → `01` 数据层 → `05` 计划 → 评审 `02`/`03` 关键决策。
- **后端研发**：`01` → `02` → `03` → `05` 的 P1 任务清单。
- **前端研发**：`02` §9 展示方案 → `04` 场景 B → `05` 的 P2/P4 前端任务。
- **AI / 集成**：`03` → `04` 场景 C → `05` 的 P3/P4。
- **产品**：`04` 即可。

---

## 3. 核心设计速览（一图一段）

**一次维护、四处可用**：

```
           网关接口设计器（前端编辑）
                    │ PUT /dde/meta/{id}
                    ▼
        F_OPT_API_INFO.ext_props  ← 单一数据源
        (params / requestBody / responses / headers)
                    │
      ┌─────────────┼─────────────────┐
      ▼             ▼                 ▼
  运行时执行    OpenAPI 3.0 文档    MCP Tool 描述
(getApiDefault  (Swagger UI 展示    (AI 助手发现/
 Params,零改动)  + Postman 导出)     调用/解读)
```

---

## 4. 待评审的关键决策点

| 编号 | 决策 | 推荐选项 | 详见 |
|------|------|----------|------|
| D1 | 工具命名策略 | **已定**：语义slug + `_` + optApiId前12位（如 `hr_user_getById_f8a3c2d9e1b7`） | `03` §3 |
| D2 | 工具名持久化位置 | **已定**：`extProps.mcpToolName`（首次生成后不变） | `03` §3.4 |
| D3 | 展示路径基准 | **已定**：MCP 用 `/dde/run/{optApiId}`；文档展示/试调 routeUrl 非空时用 `/dde/gateway/{applicationId}{routeUrl}`（描述附 optApiId），否则用 run | `02` §3.2 |
| D4 | 文档展示组件 | **已定**：自研（消费 `ApiDocView`，便于扩展如 Postman 导出、复制 cURL） | `02` §6 |
| D5 | `paramType=B` 是否改动运行时 `getApiDefaultParams` | **已定（v1.3）**：`paramType` 废弃，改用扁平 `type`+`format` | `01` §4/§13 |
| D6 | 请求头是否并入 `params` | **已定（v1.3）**：并入 `params`，`paramIn=header` | `01` §4 |

**已采纳（v1.3，不再评审）**：extProps 用**扁平友好字段**（`paramName`/`paramIn`/`type`/`format`/`defaultValue`/`contentType`/`statusCode`）；`type`+`format` 替代 `paramType` 短码；`headers` 并入 `params`（`paramIn=header`）。**OpenAPI 3.0 仅为前端展示参考，非 extProps 合规标准；Postman 导出必选（接口展示页单接口导出）。** 详见 `01`/`02`。

---

## 5. 现状速览（2026-09-16 按源码重新核实）

P1 后端已实施后的现状（以下为**当前代码事实**，各规范文档中的"现状回顾"小节描述的是 2026-07 制定时的旧现状）：

- `extProps.params` 已是 v1.3 扁平字段（`paramName`/`paramIn`/`type`/`format` 等），请求体、响应结构齐备。
- `McpToolBuilder` 输出 `inputSchema` + `outputSchema`（full 形态含 `_meta`）；工具名经 `ToolNameResolver`：优先 `extProps.mcpToolName`（持久化），否则派生语义 slug（D1/D2 已落地）。
- `ApiMetaController` 端点：`GET /dde/meta/mcp-tools`、`/mcp-tools/{optApiId}`、`/mcp-tools/applications`、`GET /dde/meta/{optApiId}`（返回 `ApiDocView`）、`/applications/{applicationId}/doc`、`/modules/{moduleId}/doc`、`GET /dde/meta/{optApiId}/postman`（`PostmanCollectionExporter`）、`PUT /dde/meta/{optApiId}`。
- 业务 API 运行时入口：`/apis/dde/gateway/{applicationId}{routeUrl}`（按路径）、`/apis/dde/run/{optApiId}`（按 ID）。
- 前端 `ApiDocView` 展示页（P2）未实施，前端暂无消费方。

---

## 6. 阶段与里程碑（摘自 `05`）

| 阶段 | 主题 | 关键产物 | 人力 | 执行 |
|------|------|----------|------|------|
| P0 | 规范评审与冻结 | 6 份文档定稿 | — | 已完成 |
| P1 | **后端全部** | extProps 重构 + `ApiDocView` 组装 + MCP 描述 + Postman 导出 + 所有 `/dde/meta` 端点 | 8–12 人日 | **已实施** |
| P2 | **前端（自研，不用 Swagger UI）** | 接口文档展示页 + 设计器文档编辑器 | 11–18 人日 | 二期，**暂不执行** |
| P3 | 增强 | MCP `tools/call` 代理、增量同步、完整度看板、i18n | 4–8 人日 | 按需 |
| 合计 | — | — | 23–38 人日 | — |

---

## 7. 下一步

1. P2 启动前复核 `02`/`04` 的前端方案（消费 `ApiDocView`、Postman 导出入口）。
2. P3 增强项（MCP `tools/call` 代理、增量同步、完整度看板、i18n）按真实需求排期。
