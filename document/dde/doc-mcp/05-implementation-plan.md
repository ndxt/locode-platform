# 研发步骤与计划

> 版本：v1.3（草案）
> 依据：`01-extprops-spec.md`、`02-openapi-document-spec.md`、`03-mcp-tools-spec.md`、`04-feature-overview.md`
> 决策状态：D1/D2/D3/D4 **全部已定**（见 README §4）。
> 状态：**计划制定完成，待评审；按惯例暂不执行（前端尤其暂不执行）。**

---

## 1. 总体策略

| 原则 | 说明 |
|------|------|
| **后端先行，一期到位** | 一期完成所有后端（数据层 / 文档组装 / MCP 描述 / Postman 导出 / 全部端点），产出稳定 API 供前端对接 |
| **前端自研，二期详规** | 前端**不用 Swagger UI**，自研组件消费 `ApiDocView`；二期写出详细计划与组件拆分，**暂不执行** |
| 扁平友好 + 展示参考 | extProps 扁平字段；OpenAPI 3.0 仅为展示参考 |
| 研发期可演进 | 无历史存量数据，可自由重构 |

---

## 2. 阶段总览

| 阶段 | 主题 | 关键产物 | 人力 | 执行 |
|------|------|----------|------|------|
| **P0** | 规范评审与冻结 | 6 份文档定稿 | — | 待评审 |
| **P1** | **后端全部** | extProps 重构 + `ApiDocView` 组装 + MCP 工具描述 + Postman 导出 + 所有 `/dde/meta` 端点 | 8–12 人日 | 一期 |
| **P2** | **前端（自研）** | 接口文档展示页 + 设计器文档编辑器（**不用 Swagger UI**） | 11–18 人日 | 二期，**暂不执行** |
| **P3** | 增强 | MCP `tools/call` 代理、增量同步、完整度看板、i18n | 4–8 人日 | 按需 |
| 合计 | — | — | 23–38 人日 | — |

---

## 3. P0 · 规范评审与冻结（前置）

评审 `01`–`05` + README，确认 D1–D4 已定方案，打 tag `doc-mcp-v1.3`。评审通过即可启动 P1。

---

## 4. P1 · 第一期：后端全部（8–12 人日）

**目标**：后端从 `extProps` 到所有端点/导出/MCP 描述一次性完成，前端拿到稳定 API 即可对接。

### 4.1 任务清单（文件级，按模块分组）

**A. 数据层（extProps + 运行时）**

| # | 任务 | 文件 |
|---|------|------|
| A1 | 重构 `getApiDefaultParams()`：读 `params[].paramName/paramIn/type/format/defaultValue`，按 `type`+`format` 强转，跳过 `paramIn=header`（`01` §4.4） | `OptApiInfo.java` / `OptApiDraft.java` |
| A2 | `updateApiDocument` 新增校验 C1–C7，回传 `warnings`（`01` §10） | `ApiMetaDataServiceImpl.java` |

**B. 文档组装（ApiDocView）**

| # | 任务 | 文件 |
|---|------|------|
| B1 | 新增 `ApiDocView` VO（`02` §4） | `dde/vo/ApiDocView.java` |
| B2 | 新增 `ApiDocAssembler`：`buildApiDoc` / `buildAppDoc`（按模块分组） | `dde/utils/ApiDocAssembler.java` |
| B3 | 重写 `getApiDocument` → 返回 `ApiDocView`（关联 Module/Application） | `ApiMetaDataServiceImpl.java` / `ApiMetaController.java` |
| B4 | 新增端点：`GET /dde/meta/{optApiId}`（重写）、`GET /applications/{appId}/doc`、`GET /applications/{appId}/modules/{moduleId}/doc` | `ApiMetaController.java` |

**C. Postman 导出（必选）**

| # | 任务 | 文件 |
|---|------|------|
| C1 | 新增 `PostmanCollectionExporter`（`01` §12 映射） | `dde/utils/PostmanCollectionExporter.java` |
| C2 | 新增端点 `GET /dde/meta/{optApiId}/postman`（**单接口，必选**，接口展示页按钮用）；可选 `GET /applications/{appId}/postman.json` 批量 | `ApiMetaController.java` |

**D. OpenAPI 导出（可选，低优先）**

| # | 任务 | 文件 |
|---|------|------|
| D1 | 新增 `OpenApiPresenter`：扁平 extProps → 展示用 OpenAPI JSON（`01` §11） | `dde/utils/OpenApiPresenter.java` |
| D2 | 可选端点 `GET /dde/meta/{optApiId}/openapi.json`、`GET /applications/{appId}/openapi.json` | `ApiMetaController.java` |

**E. MCP 工具描述**

| # | 任务 | 文件 |
|---|------|------|
| E1 | 重写 `McpToolBuilder`：扁平 `type/format/enum/items` → `inputSchema`；补 `outputSchema`（取首个 2xx）；`annotations`（按 taskType）；description 含各司其职调用信息（`03` §4/§5/§6/§7） | `McpToolBuilder.java` |
| E2 | 新增 `ToolNameResolver`：派生"语义slug + `_` + optApiId前12位"，长度 ≤ 64（`03` §3） | `dde/utils/ToolNameResolver.java` |
| E3 | 持久化到 `extProps.mcpToolName`（首次生成后不变；缺失则生成并回写） | `OptApiInfo.java` / `OptApiDraft.java` |
| E4 | 重构 `/dde/meta/user-tools`（cursor 分页、`detail=summary/full/input-only/output-only`）、`/user-tools/{optApiId}`、`/user-tools/applications`（关联 ApplicationInfo + apiCount） | `ApiMetaController.java` |

**F. 服务 / DAO / 缓存**

| # | 任务 | 文件 |
|---|------|------|
| F1 | `listUserApis` 补 `publish_time IS NOT NULL`、关联 ApplicationInfo、cursor 分页 | `ApiMetaDataServiceImpl.java` |
| F2 | 新增"按应用列已发布接口"DAO 方法 | `OptApiInfoDao.java` |
| F3 | 缓存：聚合 `ApiDocView` + user-tools summary（按 appId/用户+过滤条件；`updateApiDocument`/发布/删除时失效） | `OptApiInfoCache` 扩展 |

**G. 测试**

| # | 任务 | 文件 |
|---|------|------|
| G1 | 单测：`ApiDocAssembler`、`PostmanCollectionExporter`、`McpToolBuilder`（含 outputSchema、降级）、`ToolNameResolver`（派生/长度/回退） | `dde/utils/*Test.java` |
| G2 | 集成测试：保存 extProps → `getApiDocument` → `/doc` 聚合 → `/postman` → user-tools | `ApiMetaControllerIT.java` |

### 4.2 验收标准

- [ ] `extProps` 扁平格式落地；`getApiDefaultParams()` 按 `type`+`format` 强转、跳过 `paramIn=header`
- [ ] 保存 extProps 经 C1–C7 校验、回传 `warnings`
- [ ] `GET /dde/meta/{optApiId}` 返回结构正确的 `ApiDocView`
- [ ] `GET /applications/{appId}/doc` 返回聚合展示数据（按 `ModuleInfo` 分组）
- [ ] `GET /dde/meta/{optApiId}/postman` 导出合法 Postman Collection v2.1（单接口）
- [ ] `/user-tools` 的 summary/full 符合 MCP，含 `outputSchema`、`annotations`
- [ ] 工具名 = `语义slug_optApiId前12位`，持久化于 `extProps.mcpToolName`，全局唯一
- [ ] 无 responses 的接口 null-safe 不报错，description 含"返回值结构未定义"
- [ ] `taskType=T/M/S` 不进文档与 MCP

### 4.3 风险

| 风险 | 对策 |
|------|------|
| extProps 字段从旧格式升级 | 研发期无存量，直接用 v1.3；适配层 null-safe 降级 |
| 工具名派生（中文名转 slug）质量 | 派生失败回退 `tool_{optApiId前12位}`；持久化后不再变 |
| 大租户接口规模（MCP summary token） | cursor 分页 + `applications` 端点引导按应用过滤 |

---

## 5. P2 · 第二期：前端（自研，**暂不执行**）

> **明确：前端不用 Swagger UI，采用自研组件，直接消费后端 `ApiDocView`。**
> 本章给出详细计划与组件拆分，供二期启动时直接落地；当前**不执行**。

### 5.1 技术栈与归属

| 模块 | 归属 | 技术栈 |
|------|------|--------|
| 接口文档**展示页**（给人看） | `locode-www/packages/base_vue`（`@locode/base`，管理后台） | Vue 3.5 + Ant Design Vue 4 |
| 接口设计器**文档编辑器**（设计时维护 extProps） | `locode-www/.../editor-plugins/gateway`（网关编辑器） | React 19 + Ant Design 6 |

### 5.2 接口文档展示页（base_vue）

**路由**：`/apps/:applicationId/api-doc`（应用管理下新增"接口文档"入口）。

**页面结构**：

```
ApiDocPage
├─ 顶部工具条：应用选择器 · 模块过滤 · 关键字搜索
├─ 左侧：ModuleTree（模块分组导航，显示 apiCount）
└─ 主区：
   ├─ ApiList（按模块分组的接口卡片列表）
   └─ ApiDetail（点开某接口）
       ├─ ApiHeader（方法徽标 + 展示路径 + optApiId + apiTag）
       ├─ 描述区（optDesc + gateway 路径附 optApiId）
       ├─ ParamTable（参数表）
       ├─ RequestBodyViewer（请求体 schema + example）
       ├─ ResponseTabs（响应状态码 tab + schema + example）
       ├─ TryItPanel（试调）
       └─ 操作条：[导出 Postman] [复制 cURL]（[导出 OpenAPI] 可选）
```

**组件拆分**：

| 组件 | 职责 | 数据来源 |
|------|------|----------|
| `ApiDocPage.vue` | 容器，fetch `/applications/{appId}/doc`，按 `moduleName` 分组 | 聚合 ApiDocView |
| `ModuleTree.vue` | 模块分组导航 + apiCount | 聚合数据的分组树 |
| `ApiList.vue` / `ApiCard.vue` | 接口卡片：方法 + 名称 + 路径 + 标签 | ApiDocView 项 |
| `ApiDetail.vue` | 接口详情容器 | 单个 ApiDocView |
| `ApiHeader.vue` | 方法徽标 + **展示路径**（routeUrl 非空 → gateway + 附 optApiId；为空 → run）+ 标签 | `httpMethod`/`gatewayUrl`/`runUrl`/`optApiId` |
| `ParamTable.vue` | 参数表：paramName / paramIn / required / type+format / defaultValue / description / enum | `parameters[]` |
| `SchemaViewer.vue` | **JSON Schema 树形渲染**（请求体、响应复用） | `requestBody.schema` / `responses[].schema` |
| `ResponseTabs.vue` | 响应状态码 tab 切换 | `responses[]` |
| `ExampleBlock.vue` | 示例 JSON 高亮 | `responses[].example` / `fakeData` 降级 |
| `TryItPanel.vue` | 试调：参数表单 → 发请求 → 显示响应 | 走展示路径，带 `access-token` |
| `ExportPostmanButton.vue` | 点按钮 → `GET /dde/meta/{optApiId}/postman` → Blob 下载 `.json` | 单接口端点 |
| `CurlButton.vue`（扩展） | 复制为 cURL 命令 | 本地拼装 |

**关键交互**：

- **试调**：`TryItPanel` 按参数表生成表单 → 提交时按 §3.2 展示规则选 URL（routeUrl 非空用 gateway，否则 run）→ axios 带 `access-token` 发请求 → 展示状态码与响应体。
- **导出 Postman**：每接口行的 `ExportPostmanButton` 触发下载，文件名 `{optApiId}.postman_collection.json`。
- **复制 cURL**：根据方法、路径、参数、请求体本地拼 cURL，便于外部调试。

### 5.3 接口设计器文档编辑器（gateway，React）

在网关编辑器的接口配置区新增"接口文档"侧栏 Tab，可视化维护 extProps：

| 编辑器 | 维护内容 | 写入 extProps |
|--------|----------|---------------|
| `ParamEditor` | 参数表（增删行）：paramName / paramIn(下拉) / type(下拉) / format / required(开关) / defaultValue / description / enum(逗号或标签输入) | `params[]` |
| `RequestBodyEditor` | contentType(下拉) + SchemaEditor + example | `requestBody` |
| `ResponseEditor` | statusCode 列表(增删) + 每项 contentType + SchemaEditor + example | `responses[]` |
| `SchemaEditor` | JSON Schema 可视化编辑：type / properties / items / required / enum / 约束（minimum 等） | 嵌入 requestBody/responses 的 schema |

**SchemaEditor 选型**：评估开源 `@rjsf/core`（React JSON Schema Form）或 `@uiw/react-json-schema-editor`；若不满足 UI 风格则自研树形（参考网关编辑器现有 `objectListProp` 模式）。一期可降级为"JSON 文本编辑 + 保存前校验"以快速落地，二期再升级可视化。

**contracts 登记**：若新增节点配置项，按网关编辑器约定在 `contracts/gateway/nodes/index.ts` 登记（参考 `document/dde/improve/htmlParse-plan.md` 的 4 处登记）。

**保存**：编辑器提交时拼装扁平 extProps → `PUT /dde/meta/{optApiId}`。

### 5.4 P2 任务清单（前端文件级，启动时落地）

**base_vue（展示页）**：

| # | 任务 | 路径 |
|---|------|------|
| P2-A1 | 接口文档页路由 + 菜单入口 | `src/router/`、`src/views/api-doc/` |
| P2-A2 | `ApiDocPage` + 子组件（上表） | `src/views/api-doc/components/` |
| P2-A3 | 对接 `/dde/meta` 端点的 API 封装 | `src/api/ddeMeta.js` |
| P2-A4 | `SchemaViewer` 通用 JSON Schema 渲染（可抽到公共组件） | `src/components/SchemaViewer/` |
| P2-A5 | `TryItPanel` 试调（带会话令牌） | 同上 |
| P2-A6 | `ExportPostmanButton` 下载 | 同上 |

**gateway 编辑器（文档编辑）**：

| # | 任务 | 路径 |
|---|------|------|
| P2-B1 | "接口文档"侧栏 Tab | `packages/editor-plugins/gateway/src/...` |
| P2-B2 | `ParamEditor` / `RequestBodyEditor` / `ResponseEditor` | 同上 |
| P2-B3 | `SchemaEditor`（评估开源或自研） | 同上 |
| P2-B4 | 保存 → `PUT /dde/meta/{optApiId}` | 同上 |
| P2-B5 | contracts 登记（如需） | `contracts/gateway/nodes/index.ts` |

### 5.5 P2 验收（前端，启动后执行）

- [ ] 展示页正确渲染 `ApiDocView`，按模块分组
- [ ] 展示路径遵循 D3（routeUrl 非空 → gateway + 附 optApiId；为空 → run）
- [ ] 试调可发起真实调用并显示响应
- [ ] 每接口可"导出 Postman"，下载文件能导入 Postman
- [ ] 设计器可维护 params / requestBody / responses，保存到 extProps，刷新文档页生效
- [ ] null-safe（缺 responses/请求体不崩）

### 5.6 P2 工作量

| 子项 | 人力 |
|------|------|
| 展示页（含 SchemaViewer、试调、Postman 导出） | 5–8 人日 |
| 设计器文档编辑器（含 SchemaEditor） | 6–10 人日 |
| 合计 | 11–18 人日 |

---

## 6. P3 · 增强（可选，4–8 人日）

| # | 任务 | 说明 |
|---|------|------|
| P3-1 | MCP `tools/call` 代理端点 | client 调 tool → 平台按 `_meta.runUrl` 真实调用 → 返回结果；严格走 `RunApiController` 权限 |
| P3-2 | `/user-tools/diff` 增量同步 | `since=<时间>` 返回增删改 optApiId，避免全量拉取 |
| P3-3 | 文档完整度看板 | 管理端展示哪些接口缺 responses/示例，量化质量 |
| P3-4 | i18n | optDesc / moduleName 等多语言（按需） |

---

## 7. 里程碑

| 里程碑 | 完成阶段 | 可演示产物 |
|--------|----------|-----------|
| **M1 后端就绪** | P1 | 所有 `/dde/meta` 端点可用；curl 调 `/postman`、`/user-tools` 验证输出正确 |
| **M2 文档在线化** | P2 展示页 | 浏览器看接口文档、按模块浏览、试调、导出 Postman |
| **M3 设计即文档** | P2 编辑器 | 设计器维护 extProps，保存后文档/MCP 同步生效 |
| **M4 AI 闭环** | P3 | 用户自然语言 → 助手命中工具 → 真实调用 → 解读返回 |

---

## 8. 依赖关系

```
P0 (评审)
  └─▶ P1 (后端全部)
        └─▶ P2 (前端:展示页 ∥ 设计器编辑器)
              └─▶ P3 (增强)
```

- P2 完全依赖 P1（对接 `/dde/meta` 端点）。
- P2 内"展示页"与"设计器编辑器"可并行。
- P3 依赖 P1（tools/call 用工具描述）与 P2（看板复用展示组件）。

---

## 9. 风险与对策

| 风险 | 等级 | 对策 |
|------|------|------|
| extProps 旧字段升级 | 中 | 研发期无存量；适配层 null-safe |
| 工具名派生质量 | 中 | 回退 `tool_{optApiId前12位}`；持久化不变 |
| MCP 规模/token | 中 | cursor + `applications` 过滤 |
| `SchemaEditor` 工作量（前端） | 中 | 一期降级 JSON 文本编辑 + 校验；二期可视化 |
| `tools/call` 鉴权越权 | 中 | 严格走 `RunApiController` 现有权限 |

---

## 10. 人力与节奏建议

- **后端主力 1 人**：P1 全程（8–12 人日）。
- **前端 1–2 人**：P2 启动后加入（展示页 + 编辑器可分工，11–18 人日）。
- **AI/集成**：P3 按需。
- 节奏：P1 完成即 M1，前端即可对接；P2 视业务节奏排期；P3 选做。

---

## 11. 不在本计划范围

- DDE 流程引擎本身的能力扩展。
- 平台管理 Controller 的 springdoc 文档改造。
- Postman 反向导入。
- 接口自动化测试平台（OpenAPI 仅作可选输入）。
- 工作流引擎、IM、文件等业务模块改动。

---

## 12. 下一步

1. 评审 6 份文档（P0）。
2. 启动 P1 后端开发（一期目标：M1 后端就绪）。
3. P2 前端按业务节奏排期（本计划已就绪，待启动）。
