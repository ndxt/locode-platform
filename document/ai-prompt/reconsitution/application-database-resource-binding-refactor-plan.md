# 应用-数据库资源绑定逻辑重构计划

> 状态：**暂缓实施**（2026-09-09 分析完成并经用户确认；待页面彻底重构时统一执行，届时先复核 §6 决策点与行号）
> 日期：2026-09-09
> 前置：[application-document-refactor-plan.md](./application-document-refactor-plan.md)（`F_APPLICATION_DOCUMENT` 已落地，tableDesign 文档已支持 DOC_NAME 多文档与 docId 寻址）
> 范围：应用与数据库资源（DataService）的绑定/解绑链路收口 + IDE 数据库面板文档列表化 + 资源模块机制退役
>
> 注：文中行号以 2026-09-09 HEAD（feature/ontology 分支）为准，实施时以符号搜索为准。

---

## 1. 现状分析

### 1.1 两处入口的实际位置（先纠正两个认知）

| 认知 | 实际 |
|---|---|
| 「管理页面」在 `apps/applications/` | 管理页面是 **`packages/editor-plugins/admin` 插件**（`AdminApplicationView.tsx`），挂载在 `apps/preview` 宿主，走 workbench `admin` 模式；`apps/applications` 是生成应用的运行时宿主，与本议题无关 |
| 「IDE 页面」的数据库面板在 database-er 插件自己的活动栏 | database-er 的活动栏是 `hidden: true`；实际入口是 **dictionary 插件「数据与资源」面板**底部内嵌的 `DatabaseSidebarPanel`（`dictionary/src/components/DictionarySidebarPanel.tsx:120-122`） |

两处入口最终都通过 `apps/locode-shell/src/locode/admin-command-bindings.ts` 的命令注册表访问后端，但注册的是**两套不同命令**：
- 管理页面：`locode.admin.application.*` 系列（`:1932-2162`，纯 API 转发）
- IDE：`locode.database.*` 系列（`:2519-2660`，host 层编排副作用）

### 1.2 入口一：管理页面（admin 插件）的三个操作

前端调用链统一为：`AdminApplicationView.tsx` → `invokeAdminHostAction`（admin-host.ts:186）→ 插件命令 `admin.invoke`（plugin.tsx:201，含权限校验）→ `application-admin-host.ts` adapter → `admin-command-bindings.ts` → HTTP。

| 操作 | UI 位置 | API | 前端副作用 |
|---|---|---|---|
| 创建应用本地数据库 | 工具栏按钮（AdminApplicationView.tsx:1370-1381 → 907-928）+ 新建应用弹窗勾选串联（1518-1525 → 608-648） | `POST /res/service/createH2/{applicationId}` | 无。仅 toast + `loadResources()` 刷新 |
| 引入资源 | 「引入资源」按钮（:1382-1392 → 893-905）打开 `AdminDatabaseView` 选择器弹窗（1619-1666，已绑定项禁选），确认后 `submitPull()`（:930-974）串行提交 | `POST /app/info/resources`，body `{applicationId, resourceId, resourceType:'1', associationType:'W', topUnit}` | 无。仅刷新 |
| 解除关联 | 资源表格行内 Popconfirm（:1047-1085；H2 内置文件库行不显示解绑按钮 :245-249,1053） | `DELETE /app/info/resources/{applicationId}/{resourceId}` | 无。仅刷新 |

**后端行为**（两处入口共用）：
- `POST /res/service/createH2/{applicationId}`（`DataServiceController.createH2Database:213-261`）：serviceId 固定 `applicationId + ":H2"` → 建 `f_data_service` 记录（serviceType="D"）→ 直接内部调用 `configureApplicationResources` 写绑定。**不建模块、不建文档**。
- `POST /app/info/resources`（`ApplicationController:241-250`，`@CertificateFilter(GROUP_ROLE_RESOURCE_ADMIN)`）→ `ApplicationResourcesManagerImpl.configureApplicationResources:74-86`：校验应用存在 → `assertResourceAdmin`（用应用真实 topUnit 覆盖请求值防伪造）→ **单条 INSERT `f_application_resources`，无任何级联副作用**。
- `DELETE /app/info/resources/{applicationId}/{resourceId}`（`ApplicationController:253-262`，注意：只校验 `checkApplicationDeveloper`）→ `deleteApplicationResource:95-99`：**纯删绑定记录，无任何级联**（不删模块、不删文档、不删 DataService）。

### 1.3 入口二：IDE（database-er 插件 DatabaseSidebarPanel）的操作

前端分层（`apps/locode-shell/src/locode/README.database-resource-loading.md:26`）：UI（database-er 插件）→ host 命令（`database-resource-host.ts`）→ HTTP（`database-resources.ts`）。

#### 引用资源（含弹窗内「新增资源」）

```
「引用资源」按钮（DatabaseSidebarPanel.tsx:1130-1140）
  → 引用弹窗 DatabaseResourceReferenceModal（候选 = GET /res/service?serviceType=D 减去已绑定，
     host 层 listLocodeReferenceableDatabaseResources，database-resource-host.ts:2019-2043）
  → 逐个 execute('locode.database.bindResource')（:898-957）
      → bindLocodeDatabaseResource（database-resource-host.ts:3404-3445）
          → bindExistingLocodeDatabaseResourceWorkflow（database-resources.ts:4204-4252）
              a) POST /app/info/resources（与入口一相同 API；首个资源自动 asDefault='T'）
              b) ensureLocodeDatabaseResourceModule（database-resources.ts:2784-2855）★副作用
                   - ensureLocodeInternalModules（application.ts:590-643）：父模块 {appId}_db
                     （moduleName="内部资源模块（勿删）"，moduleType='C'）惰性创建
                   - POST /app/module 创建资源模块：moduleId = `${appId}_${serviceId}`
                     （getLocodeDatabaseResourceModuleId，database-resources.ts:1473-1478），
                     moduleName = 数据库 serviceName，moduleType='O'，preModuleId={appId}_db
              c) 创建本地隐藏草稿 __db_resource__{serviceId}__context + draft binding
                     （database-draft-bindings.ts:93-136）
  弹窗内「新增资源」→ locode.database.createAndBindResource（:2556-2561）
      → createAndBindLocodeDatabaseResourceWorkflow（database-resources.ts:4139-4202）
        POST /res/service/testConnect → POST /res/service → bindResource → ensureResourceModule，
        绑定失败回滚 DELETE /res/service/{id}
```

tableDesign 文档**不在绑定时创建**，而在首次「打开资源 / 扫描 / 画布保存」时惰性写入：
`PUT /app/document`，body `{applicationId, moduleId: ${appId}_${serviceId}, docType:'tableDesign', docContent}`（`writeLocodeDatabaseResourceTableDesign`，database-resources.ts:3057-3082，无 docName）。docContent 格式由 `createLocodeDatabaseModuleTableDesignContent`（:2024-2041）生成：`{type:'database-er-module-table-design', version:1, resourceId, resourceName, graph, tables, views, relations}`。

#### 解除绑定

```
行内 Unplug 按钮「解除绑定」（DatabaseSidebarPanel.tsx:1207-1217）
  → 确认框「资源本身不会被删除」（:825-831）
  → execute('locode.database.unbindResource')（:834）
      → unbindLocodeDatabaseResource（database-resource-host.ts:3510-3539）
          a) DELETE /app/info/resources/{appId}/{resourceId}（与入口一相同 API）
          b) deleteLocodeDatabaseResourceModule（database-resources.ts:3017-3039）★副作用
             对 `${appId}_${serviceId}` 与 legacy 裸 serviceId 两套模块 ID，
             仅当模块是 {appId}_db 后代时 deleteLocodeModuleTree（:2901-2913）：
               每个模块 → 先列出其全部 tableDesign 文档逐份 DELETE /app/document/{docId}
                          （clearLocodeModuleTableDesign，:2915-2936）→ 再 DELETE /app/module/{moduleId}
          c) 删本地 __db_resource__{serviceId}__* 草稿文件与 draft binding
```

#### 对账同步机制（两处入口「最终一致」的粘合剂）

`syncLocodeDatabaseResourceModules`（database-resources.ts:2938-3015），**每次执行 `locode.database.listResources` 时触发**（侧栏加载、workspace 切换、绑定/解绑后刷新；database-resource-host.ts:1953-1960）：
1. 绑定列表中缺模块的资源 → 补建 `{appId}_{serviceId}` 模块（**管理页面绑定的资源在这里被惰性补建模块**）；
2. 模块名/父模块漂移 → PUT /app/module 修正；
3. 重取模块列表，`preModuleId === {appId}_db` 且不在绑定集合中的**孤儿模块整树删除（连同其全部 tableDesign 文档，先删文档后删模块、子先父后）**——**管理页面解绑的资源在这里被静默清理**。

### 1.4 一致性判断结论

**核心绑定 API 完全一致，副作用编排不一致，靠 IDE 打开时的对账机制兜底实现「最终一致」**：

| 维度 | 管理页面 | IDE |
|---|---|---|
| 绑定 API | `POST /app/info/resources`（createH2 为后端内部同方法） | 相同 |
| 解绑 API | `DELETE /app/info/resources/{appId}/{resourceId}` | 相同 |
| 绑定的模块/文档副作用 | 无（等 IDE 打开时 sync 补建） | 即时建 `{appId}_db` + `{appId}_{serviceId}` 模块；文档惰性 |
| 解绑的模块/文档副作用 | 无（孤儿残留，等 IDE 打开时 sync 删） | 即时删模块树 + 全部 tableDesign 文档 + 本地草稿 |
| 创建本地数据库 | createH2（后端一条龙：资源+绑定） | 引用弹窗内「新增资源」（前端编排，失败回滚删资源） |
| asDefault | 不设置（恒默认 'F'） | 首个绑定资源自动 'T'（database-resources.ts:4216） |
| 权限 | RESOURCE_ADMIN（`@CertificateFilter`） | 同一 API 同一注解；但解绑 API 只要求应用开发者 |

两者不是「逻辑不一致的重复实现」，而是**同一后端 API 的两个前端入口 + 一套只在 IDE 侧运行的前端对账机制**。

### 1.5 现状问题清单（重构动机佐证）

1. **副作用在前端编排**：模块创建/删除是前端多步 HTTP 调用，中途失败（网络断、权限拒）即产生「有绑定无模块」/「有模块无绑定」的中间态，只能靠下次 sync 碰运气修复。
2. **数据丢失无提示**：管理页面解绑后，用户下次打开 IDE 时孤儿模块连同 ER 设计文档被 sync **静默删除**——管理员不知道解绑会删设计稿，开发者不知道设计稿为何消失。
3. **模块树污染**：`{appId}_db`（"内部资源模块（勿删）"）+ 每库一个 `{appId}_{serviceId}` 模块是「tableDesign 文档必须挂模块」时代的产物；`F_APPLICATION_DOCUMENT` 已支持应用级文档（`MODULE_ID = APPLICATION_ID`），这个中间层失去存在必要。
4. **发布链路并不依赖模块**：前端发布只调单表发布 `/res/table/publish/{tableId}`（database-resources.ts:3290）；后端另有 `publishDatabase/{databaseId}`（按库发布，不碰模块）。资源模块在发布链路中无作用。
5. **职责错位**：资源绑定/解绑是管理员职责（后端 `assertResourceAdmin`），却长期暴露在开发者使用的 IDE 面板里。

---

## 2. 重构目标

对应任务书的四点：

1. ~~分析两处逻辑~~ → 见 §1（结论：API 一致、副作用编排不一致）。
2. **资源绑定/解绑入口收敛到管理页面**：删除 IDE 的「引用资源」「新增资源」「解除绑定」入口及 `locode.database.bindResource/unbindResource/createAndBindResource/listReferenceableResources` 命令链。
3. **绑定即建文档，不再建模块**：绑定数据库资源时直接创建**应用级 tableDesign 文档**（`MODULE_ID = APPLICATION_ID`，`DOC_NAME = 数据库名`），不再创建 `{appId}_{serviceId}` 资源模块。
4. **IDE 数据库面板列出应用全部 tableDesign 文档**：包括应用级（数据库）与模块级（业务模块 ER）。

---

## 3. 方案设计

### 3.1 绑定逻辑收口后端：自动创建应用级 tableDesign 文档

**建文档职责放后端**（`ApplicationResourcesManagerImpl.configureApplicationResources`），不放管理页前端。理由：
- 绑定入口有两个（`POST /app/info/resources`、createH2 内部调用），后端收口一处覆盖两处，前端零编排；
- 与绑定记录同一事务，杜绝「有绑定无文档」中间态；
- 管理页面代码零改动。

逻辑（仅 `resourceType = "1"` 数据服务时）：

```java
// configureApplicationResources 末尾追加：
// 1. 查应用级 tableDesign 文档中 docContent.resourceId == resourceId 的（幂等：已存在则跳过）
//    DAO 既有能力：applicationDocumentDao.listDocuments(appId, appId, "tableDesign")
// 2. 不存在则创建：
//    moduleId = applicationId（应用级），docName = serviceName（同名冲突时 serviceName+"("+serviceId+")"）
//    docContent 初始 JSON：{"type":"database-er-module-table-design","version":1,
//                          "resourceId":"...","resourceName":"...",
//                          "tables":[],"views":[],"relations":[],"graph":{"nodes":[],"edges":[]}}
// 3. serviceName 取自 DataService（注入 DataServiceDao/MetaDataCache 均可，同 Maven 模块内包间依赖已存在先例）
```

要点：
- **docContent.resourceId 是资源↔文档的权威关联字段**（DOC_NAME 仅供展示；同一应用绑定两个同名库时 DOC_NAME 加 serviceId 后缀兜底，见决策点 D2）；
- 文档 type 沿用现有常量 `'database-er-module-table-design'`（该值仅 database-resources.ts:66 写入时使用、无读取判断逻辑，沿用零风险；是否改名为 `database-er-table-design` 见决策点 D8）；
- `resourceType = "2/3/4"`（字典/规则/权限表达式）不建文档；
- `ExchangeManagerImpl.importDataDictionary` 的 merge 绑定路径（resourceType="2"）不受影响；
- 顺带补齐 asDefault 语义：绑定时若该应用当前无 `asDefault='T'` 的数据库资源，则本次置 'T'（对齐原 IDE workflow 行为，见决策点 D6）。

### 3.2 解绑逻辑收口后端：级联删除应用级 tableDesign 文档

`deleteApplicationResource(applicationId, resourceId)` 扩展：

1. 先查绑定记录取 `resourceType`（现有 DAO 按主键查询）；
2. 删绑定记录（现状逻辑）；
3. `resourceType = "1"` 时：删除该应用**应用级** tableDesign 文档中 `docContent.resourceId == resourceId` 的文档（解析 JSON 匹配，文档量小无性能问题）。

边界约定：
- 只删应用级文档；**业务模块下的 tableDesign 文档即使引用了该库的表也不动**（那是模块自己的设计，表结构本体 TableStruct 挂 serviceId 下、随资源保留）；
- DataService 资源本体、TableStruct、已发布的 MetaTable 均不动（与现状语义一致：解绑≠删库）；
- 管理页面解绑 UI 增加**删除提示**：「解除关联将同时删除该数据库的应用级 ER 设计文档」，见决策点 D7。

### 3.3 IDE 移除绑定/解绑入口（纯删除，无替代）

| 文件 | 删除内容 |
|---|---|
| `packages/editor-plugins/database-er/src/panels/DatabaseSidebarPanel.tsx` | 「引用资源」按钮（:1130-1140）、`handleOpenReferenceModal`（:678-685）、`loadReferenceableResources`（:415-457）、`handleSubmitReferenceSelection`（:898-957）、Unplug 解绑按钮（:1207-1217）、`handleUnbindLocodeResource`（:819-882）、`handleCreateLocodeResource`（:998-1030）、「加入待关联」viewActions（:1306-1315）、`handleToggleViewedResourceReferenceSelection`（:884-896）、编辑连接 Pencil 的去留见 D4 |
| `packages/editor-plugins/database-er/src/panels/DatabaseResourceReferenceModal.tsx` | 整文件删除 |
| `packages/editor-plugins/database-er/src/panels/database-resource-reference-items.ts`、`database-resource-reference-batch.ts` | 整文件删除（后者本就无生产调用） |
| `packages/editor-plugins/database-er/src/panels/DatabaseResourceCreateModal.tsx` | 整文件删除（新增资源入口随弹窗消失） |
| `apps/locode-shell/src/locode/admin-command-bindings.ts` | 命令注册：`locode.database.listReferenceableResources`（:2539-2543）、`createAndBindResource`（:2556-2561）、`bindResource`（:2562-2567）、`unbindResource`（:2574-2579）；`updateResource` 等按 D4 决定 |
| `apps/locode-shell/src/locode/database-resource-host.ts` | `listLocodeReferenceableDatabaseResources`（:2019-2043）、`bindLocodeDatabaseResource`（:3404-3445）、`createAndBindLocodeDatabaseResource`（:3447-3489）、`unbindLocodeDatabaseResource`（:3510-3539） |
| `apps/locode-shell/src/locode/database-resources.ts` | `bindLocodeDatabaseResource`（API，:2765-2782）、`unbindLocodeDatabaseResource`（API，:3095-3104）、`bindExistingLocodeDatabaseResourceWorkflow`（:4204-4252）、`createAndBindLocodeDatabaseResourceWorkflow`（:4139-4202）、`ensureLocodeDatabaseResourceModule`（:2784-2855）、`syncLocodeDatabaseResourceModules`（:2938-3015）、`deleteLocodeDatabaseResourceModule`（:3017-3039）、`deleteLocodeModuleTree`（:2901-2913）、`clearLocodeModuleTableDesign`（:2915-2936）、`getLocodeDatabaseResourceModuleId`（:1473-1478） |
| `apps/locode-shell/src/locode/application.ts` | `ensureLocodeInternalModules` 的 `resource` kind 与 `{appId}_db` spec（:396-431 中仅 resource 项；**`files` kind / `_files` 模块保留**，与本次无关） |

### 3.4 IDE 数据库面板文档列表化（目标 4 的核心改造）

**数据源**：`GET /app/document/list/{applicationId}?docType=tableDesign`（端点已存在，返回应用下全部 tableDesign 文档摘要——应用级 + 模块级，含 docId/docName/moduleId/docSummary/lastUpdator/lastUpdateTime）。

**列表形态**（推荐 A，见决策点 D4）：

```
数据库
├── 数据库设计（应用级）                ← moduleId === applicationId
│   ├── 订单库（H2）      2026-09-08   ← docName = 数据库名
│   └── 报表库（MySQL）   2026-09-07
├── 模块设计                            ← moduleId !== applicationId
│   ├── 订单模块（订单模块）            ← docName（模块名）
│   └── 营销模块（营销模块）
```

**打开与保存**（文档为中心的新链路，替代「资源→模块→文档」旧链路）：

| 场景 | 行为 |
|---|---|
| 打开文档 | `GET /app/document/{docId}` → docContent → 装配画布。`resourceId` 存在且在绑定列表中 → 解析出资源上下文（连接、扫描、物理库差异、发布均可用）；无 resourceId（模块级文档）→ 仅 ER 图编辑（tables/relations 布局），资源依赖操作禁用（见 D3） |
| 保存画布 | `PUT /app/document`（docId 寻址，body 含 docContent），替代现元组写 `writeLocodeDatabaseResourceTableDesign` |
| 打开应用级文档的草稿 | 沿用 `__db_resource__{serviceId}__context` + draft binding 机制（serviceId 取自 docContent.resourceId，机制不变）；模块级文档第一版不建 AI context 快照（无资源可扫） |
| 新建/删除/重命名文档 | 面板提供：`POST /app/document`（空白 ER 文档，可选关联某资源）、`DELETE /app/document/{docId}`、重命名走 docName 更新——均为**文档级**操作，属开发者设计职责，与资源绑定（管理员职责）正交，故保留在 IDE（见 D5） |

**store 键改造**（沿用 application-document-refactor-plan §11.3/11.4 的分析）：`useDatabaseErStore` 的文档键从 fileId（资源标识）演进为 **docId 主键**；`activeDatabaseId` 高亮从 `endsWith('_'+serviceId)` 后缀猜测改为 docId 精确匹配（删除模块后缀规则 `DatabaseSidebarPanel.tsx:112-130` 的第 4 条分支）。

**资源列表（绑定状态）在面板中的去留**：文档列表已完整反映绑定结果（每库一份应用级文档）；「编辑连接」「物理库扫描」等资源操作挂到对应应用级文档行尾（见 D4）。绑定/解绑本身不在 IDE 提供任何入口。

### 3.5 资源模块同步机制退役

§3.3 已列出删除清单。补充退役后的语义变化：
- IDE 打开时不再有任何模块创建/删除副作用（面板只读文档列表 + 打开文档）；
- 管理页面绑定/解绑即刻生效（后端事务内建/删文档），无需等 IDE 对账；
- `cleanupUnboundDatabaseDraftArtifacts`（database-resource-host.ts:1031-1060，本地已解绑资源的草稿清理）保留——仍依赖绑定列表判断，无害且必要；
- 存量「绑定但从未打开过 IDE」的应用：迁移 SQL 直接补齐文档（见 3.6 第 2 条），不再依赖 sync 补建。

### 3.6 存量数据迁移（`document/sql/p10_migrate_resource_module_documents.sql`）

```sql
-- 1. 资源模块下 tableDesign 文档 → 应用级（MODULE_ID=APPLICATION_ID，重算 DOC_ID，DOC_NAME=模块名即数据库名）
--    匹配条件：文档的 MODULE_ID 是 {appId}_db 的直接子模块（资源模块），docType='tableDesign'
--    DOC_ID = MD5(CONCAT_WS('/', APPLICATION_ID, APPLICATION_ID, 'tableDesign', DOC_NAME))
--    同应用同名数据库（罕见）：DOC_NAME 冲突时用 CONCAT(moduleName,'(',moduleId,')') 兜底
-- 2. 为「有绑定但无对应应用级 tableDesign 文档」的资源补建空文档
--    （resourceType='1' 的 f_application_resources 记录，resourceId 不在任何应用级文档 docContent 中）
--    docContent = '{"resourceId":"...","resourceName":"...","tables":[],...}'，DOC_NAME 取 f_data_service.service_name
-- 3. 删除资源模块树：F_MODULE_INFO 中 preModuleId = {appId}_db 的模块（资源模块无子模块，直接删）
-- 4. 删除 {appId}_db 父模块（仅当已无子模块）
```

演练检查清单：① 迁移前后各应用 tableDesign 文档数 = 资源模块数 + 补建绑定数；② 抽查 docContent 的 resourceId/resourceName/graph 与源文档一致；③ 模块树中不再有「内部资源模块（勿删）」；④ `F_MODULE_INFO` 删除前后计数差 = 资源模块数 + `{appId}_db` 数。

前端本地态影响：draft binding 按 serviceId 组织（不变，可继续命中）；`boundResourceList` 内存缓存随新版本自然失效；旧 `documentsByFileId`（fileId=资源标识键）中的文档重新打开即可。

### 3.7 不受影响的部分（明确边界）

| 部分 | 说明 |
|---|---|
| 发布链路 | 前端只用单表发布 `/res/table/publish/{tableId}`（database-resources.ts:3290）；后端 `publishModule/{moduleId}` 保留（业务模块仍可用）、`publishDatabase/{databaseId}` 保留。应用级文档对应的表发布走单表/按库，无模块依赖 |
| `POST /res/service/createH2/{applicationId}` | 接口不动；内部调 `configureApplicationResources` 自动获得建文档能力 |
| 管理页面三个操作 | UI 与 API 不动（仅解绑按钮按 D7 加提示文案） |
| 字典/规则/权限表达式资源（resourceType 2/3/4） | 完全不动 |
| `_files` 模块、workspace/applicationMap/testStats 文档 | 与资源模块机制无关，不动 |
| ontology 分支工作（DOC_TYPE_ONTOLOGY） | 模块级文档，本计划不触碰；仅注意面板列表过滤 `docType=tableDesign` 不会波及 |
| 业务模块的 tableDesign 文档 | 不迁移、不删除；仅被面板列出（目标 4） |

---

## 4. 改动清单（文件级汇总）

### 后端（locode-platform-core，4 文件 + 1 SQL + 1 测试）

| 文件 | 改动 |
|---|---|
| `application/service/impl/ApplicationResourcesManagerImpl.java` | `configureApplicationResources` 追加「resourceType=1 时确保应用级 tableDesign 文档存在」+ asDefault 补齐；`deleteApplicationResource` 追加「resourceType=1 时删对应应用级文档」；注入 `ApplicationDocumentManager` 与 `DataServiceDao`（或 MetaDataCache） |
| `application/service/ApplicationResourcesManager.java` | javadoc 同步（绑定/解绑的文档级联语义） |
| `resource/controller/DataServiceController.java` | 无代码改动；Swagger 描述可补充「同时创建 ER 设计文档」 |
| `application/controller/ApplicationController.java` | 无代码改动（DELETE 端点描述补充文档级联提示） |
| `document/sql/p10_migrate_resource_module_documents.sql` | 新增（§3.6） |
| `document/createTables.sql`、`locode-background-apis/src/test/resources/schema.sql` | 无表结构变化，不动 |
| `src/test/java/.../ApplicationResourcesManagerImplTest.java` | 新增用例：绑定建文档（幂等/同名后缀/asDefault）、解绑删文档（resourceType=2 不删）、resourceId 匹配删除 |

### 前端（locode-www，约 10 文件源码 + 5-6 测试）

| 文件 | 改动 |
|---|---|
| `packages/editor-plugins/database-er/src/panels/DatabaseSidebarPanel.tsx` | 删引用/解绑/新增资源入口（§3.3）；列表改文档列表（§3.4）；高亮改 docId |
| `packages/editor-plugins/database-er/src/panels/DatabaseResourceReferenceModal.tsx`、`database-resource-reference-items.ts`、`database-resource-reference-batch.ts`、`DatabaseResourceCreateModal.tsx` | 删除 |
| `packages/editor-plugins/database-er/src/store.ts` | 文档键 fileId → docId（§3.4） |
| `apps/locode-shell/src/locode/admin-command-bindings.ts` | 删 4 个命令注册（§3.3） |
| `apps/locode-shell/src/locode/database-resource-host.ts` | 删 4 个编排函数；`readSchemaBundleFromModuleTableDesign` 改造为按文档装配（docId 读 + docContent.resourceId 反查资源）；`persistLocodeDatabaseResourceTableDesign` 去除 `ensureResourceModule` 兜底；`listLocodeDatabaseResourceList` 去除 sync 调用 |
| `apps/locode-shell/src/locode/database-resources.ts` | 删 §3.3 列出的 10 个函数；`read/writeResourceTableDesign` 改 docId 寻址；新增 `listLocodeTableDesignDocuments`（list 端点） |
| `apps/locode-shell/src/locode/application.ts` | 删 `ensureLocodeInternalModules` 的 resource kind |
| `apps/locode-shell/src/locode/README.database-resource-loading.md` | 更新分层说明（文档为中心的加载链路） |
| 测试 | `database-resources.test.ts`（删 bind/unbind/sync/module 用例、读写 mock 改 docId）、`database-resource-host.test.ts`（删编排用例）、`useLocodePreviewHost.test.tsx`、DatabaseSidebarPanel 相关测试同步 |

**前后端同批发布**（沿用文档重构的既定原则）：旧「前端建模块」代码删除与后端「建文档」逻辑上线同一次提交窗口，无重叠期；迁移 SQL 先于前端发版执行。

---

## 5. 实施步骤

**阶段 0 — 后端收口（约 0.5-1 天）**
1. `ApplicationResourcesManagerImpl` 绑定建文档 + 解绑删文档 + asDefault 补齐；javadoc 同步；单测补齐。
2. 验证：`mvn test -DskipTests=false`（application 相关用例）。

**阶段 1 — 存量迁移（约 0.5 天，含演练）**
3. 编写 `p10_migrate_resource_module_documents.sql`（迁移 + 补建 + 删模块），测试库演练并按 §3.6 检查清单核对。

**阶段 2 — IDE 退役旧机制 + 面板文档化（约 2 天，前后端同批）**
4. 删除 §3.3 全部入口与函数；`database-resources.ts` 读写改 docId 寻址。
5. `DatabaseSidebarPanel` 改文档列表（应用级/模块级分组）、打开/保存/新建/删除/重命名交互、高亮改 docId；store 键改造。
6. `database-resource-host.ts` 打开链路改造（文档→resourceId→资源上下文；模块级文档降级为纯 ER 编辑）。
7. 测试同步：删过时用例、补文档列表/打开/保存用例；`pnpm lint && pnpm test`。

**阶段 3 — 收尾（约 0.5 天）**
8. `README.database-resource-loading.md` 更新；管理页面解绑提示文案（D7 通过后）。
9. 全量回归：后端 `mvn test -DskipTests=false`；前端 locode-shell / database-er / dictionary / admin 各包测试。

**总工作量评估：约 3-4 人日**（后端 1 + 前端 2 + 迁移演练 0.5-1）。

---

## 6. 决策点（待确认）

| # | 问题 | 推荐 | 备选 |
|---|---|---|---|
| D1 | 存量资源模块处置 | **迁移**：资源模块文档升级为应用级 + 删资源模块与 `{appId}_db`（模块树干净、语义统一） | 保留存量模块级文档（面板也能列出），仅新绑定走应用级——`{appId}_db` 永久残留 |
| D2 | 同名数据库的 DOC_NAME 冲突 | 绑定建文档时若 DOC_NAME 已被**其他 resourceId** 占用，自动用 `serviceName(serviceId)` 兜底；docContent.resourceId 为权威关联 | 直接报错要求管理员先改资源名 |
| D3 | 模块级文档在数据库面板的能力边界 | 仅 ER 图编辑（tables/relations/布局）；扫描物理库/差异对比/发布等资源依赖操作仅对应用级文档（有 resourceId 且在绑定列表）开放 | 为模块级文档引入「选库关联」能力（复杂度高，建议二期） |
| D4 | 面板形态 | **单列表按层级分组**（应用级=数据库设计 / 模块级=模块设计），资源操作（编辑连接、扫描）挂应用级行尾 | 双分组（资源组+文档组）；或纯文档列表不含任何资源操作（编辑连接完全归管理页面） |
| D5 | IDE 是否提供文档新建/删除/重命名 | 提供（`POST/DELETE /app/document` + docName 更新）——文档是开发者设计资产，与资源绑定（管理员职责）正交 | 不提供，文档只能由绑定/解绑产生（少了自由设计空间） |
| D6 | asDefault（默认库）语义 | 后端 `configureApplicationResources` 补齐：应用首个绑定的数据库资源 `asDefault='T'`（对齐原 IDE workflow；后端目前无消费方，但保持数据语义完整，成本一行） | 不补，字段自然全部为 'F'，未来需要时再说 |
| D7 | 管理页面解绑提示 | 增加：「解除关联将同时删除该数据库的应用级 ER 设计文档」（后端即将级联删文档，UI 需告知） | 不加提示（与现状 IDE 解绑行为一致，但管理页管理员可能不知情） |
| D8 | 文档 type 常量 `database-er-module-table-design` | 沿用（无读取判断逻辑，改名无收益有迁移成本） | 改为 `database-er-table-design`（名称更准确，需同步前端常量与存量 JSON） |

---

## 7. 风险与回归

| 风险 | 缓解 |
|---|---|
| 迁移 SQL 重算 DOC_ID 后，用户本地 draft binding / 打开的旧画布指向旧文档 | draft binding 按 serviceId 组织不受影响；文档按 docId 重新打开即可；发版说明提示 |
| 解绑级联删文档造成设计稿丢失 | D7 提示 + 表结构本体（TableStruct/已发布表）不动，仅丢 ER 画布布局与关系图；如需更强保障可先做「解绑前导出文档」—暂不建议 |
| IDE 正在编辑的文档被管理员解绑删除，保存时 404 | 前端保存失败统一提示「资源已被管理员解除关联」，画布转本地只读副本（小改动，阶段 2 一并做） |
| 删除 sync 机制后，绕过正常入口的脏数据（手工建的 `{appId}_{serviceId}` 模块）残留 | 迁移 SQL 第 3/4 条已清理 `{appId}_db` 体系；手工建的其他模块不属于清理范围 |
| 模块级文档打开的画布兼容性（无 resourceId 的 tableDesign 格式） | `buildSchemaBundleFromModuleTableDesign` 对缺失字段已有空白初始化路径；阶段 2 用真实模块文档回归 |
| 测试删改量大（database-resources.test.ts 中 bind/unbind/sync 相关） | 属预期删除（被测函数整体退役）；保留并改造读写/发布/扫描用例 |

---

## 8. 执行记录

### 2026-09-09 分析定稿，暂缓实施

- [x] 两处入口（管理页面 admin 插件 / IDE database-er 插件）绑定、解绑、创建本地数据库链路分析完成，一致性结论见 §1.4。
- [x] 重构方案（§3）、文件级改动清单（§4）、实施步骤（§5）、8 个决策点（§6）成稿。
- [ ] **暂缓实施**（用户决定）：资源绑定收口后端、IDE 入口退役、面板文档列表化、p10 存量迁移，待后续页面彻底重构时统一执行。实施前注意：行号基于 2026-09-09 HEAD（feature/ontology），需复核 §3.3/§4 的函数与行号是否漂移。
