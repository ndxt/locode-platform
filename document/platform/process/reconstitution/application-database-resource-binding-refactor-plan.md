# 应用-数据库资源绑定逻辑重构计划

> 后续实现说明（2026-10-01）：本历史记录中的三层寻址、旧 REST 包装及兼容兜底不再描述现行代码。有效存量文档继续读取，设计文件使用普通 VFS 的 docId 读写与版本/CAS 保护；结构缓存更新不再保存布局文件。旧包装已直接删除，现行依据见 [数据库设计代码梳理与简化记录](../../../metadata/process/20261001-database-design-simplification.md)。

> 状态：**已实施完毕**（2026-09-11 在 master 上落地，含用户验收后的两点修正：所有 tableDesign 文档可打开、存量迁移撤销；执行记录与实际偏差见 §8）
> 日期：2026-09-09 定稿 / 2026-09-11 实施
> 前置：[application-document-refactor-plan.md](./application-document-refactor-plan.md)（`F_APPLICATION_DOCUMENT` 已落地，tableDesign 文档已支持 DOC_NAME 多文档与 docId 寻址）
> 范围：应用与数据库资源（DataService）的绑定/解绑链路收口 + IDE 数据库面板文档列表化 + 资源模块机制退役（**存量不迁移，新旧关联方式并存**）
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

**打开与保存**（文档为中心的新链路，替代「资源→模块→文档」旧链路；实际实现按用户验收要求**所有文档都可打开**，行为与重构前一致）：

| 场景 | 实际实现 |
|---|---|
| 打开有资源关联的文档 | 走资源链路 `locode.database.openResourceDraft`（连接、扫描、物理库差异、发布均可用）；资源关联对应用级与存量模块级文档都成立（resolve 三层兼容，见下） |
| 打开无资源关联的文档（模块级/空白设计） | 新命令 `locode.database.openTableDesignDocument({docId})`：以 **docId 为草稿定位键**（伪 resource `{serviceId: docId}`），AI context 文件、draft binding、保存回写均按 docId 寻址；画布完整可编辑，仅无物理库可扫描 |
| 保存画布 | `PUT /app/document`（docId 寻址，body 含 docContent）；`resolveApplicationTableDesignDocId` 三层匹配：**应用级 resourceId（新默认）→ 模块级 resourceId（存量旧关联兜底）→ docId 直配**；resolve 不到时按应用级元组 upsert 兜底（防保存丢失） |
| 打开资源文档的草稿 | 沿用 `__db_resource__{serviceId}__context` + draft binding 机制（serviceId 取自 docContent.resourceId，机制不变）；无资源文档同样建 AI context 快照，键为 `__db_resource__{docId}__context` |
| 新建/删除文档 | 面板提供：`POST /app/document`（应用级空白 ER 文档，初始内容含 `format:'unified'` 可直接打开）、`DELETE /app/document/{docId}`；**重命名未实现**（后端 PUT 仅更新 content，且改名破坏 resourceId 反查线索，见 D5 裁剪） |

**store 键未改造**（实际实现）：`useDatabaseErStore` 的文档键仍为 fileId（AI context 草稿文件）；高亮判定在原有 `endsWith('_'+serviceId)` 基础上增加 docId 精确匹配分支（`isTableDesignDocumentActive`）。docId 主键化留待后续画布重构。

**资源列表（绑定状态）在面板中的去留**：文档列表已完整反映绑定结果（有资源关联的文档行带资源上下文）；「编辑连接」等资源操作挂到对应文档行尾（见 D4）。绑定/解绑本身不在 IDE 提供任何入口。

### 3.5 资源模块同步机制退役

§3.3 已列出删除清单。补充退役后的语义变化：
- IDE 打开时不再有任何模块创建/删除副作用（面板只读文档列表 + 打开文档）；
- 管理页面绑定/解绑即刻生效（后端事务内建/删文档），无需等 IDE 对账；
- `cleanupUnboundDatabaseDraftArtifacts`（database-resource-host.ts，本地已解绑资源的草稿清理）保留——仍依赖绑定列表判断，并**保留以 docId 为键的文档草稿**（无资源文档画布不属于绑定资源，不能当孤儿清理）；
- 存量「绑定但从未打开过 IDE」的应用：无需迁移（D1 改为不迁移），首次保存时 write 兜底 upsert 自动建应用级文档。

### 3.6 存量数据迁移（`document/sql/p10_migrate_resource_module_documents.sql`）

> **⚠ 已撤销（2026-09-11，用户决定）**：新关联方式（应用级文档）与旧关联方式（资源模块下文档）
> 并存不冲突，存量数据无需迁移，本节 SQL 已删除。读取侧 `resolveApplicationTableDesignDocId`
> 做了三层兼容（应用级 resourceId 优先 → 模块级 resourceId 兜底 → docId 直配），
> 旧文档继续作为对应资源的设计文档生效。以下为历史方案存档。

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

## 4. 改动清单（实际落地）

### 后端（locode-platform-core，5 文件）

| 文件 | 改动 |
|---|---|
| `application/service/impl/ApplicationResourcesManagerImpl.java` | `configureApplicationResources` 追加「resourceType=1 时确保应用级 tableDesign 文档存在」+ asDefault 补齐；`deleteApplicationResource` 追加「resourceType=1 时删对应应用级文档」；注入 `ApplicationDocumentManager` 与 `DataServiceDao` |
| `application/service/ApplicationResourcesManager.java` | javadoc 同步（绑定/解绑的文档级联语义） |
| `application/po/ApplicationResources.java` | 补 `RES_TYPE_DATA_SERVICE = "1"` 常量 |
| `resource/service/impl/DataSchemaServiceImpl.java` | 顺手修复 `mapToFieldType` 单参重载缺失 |
| `src/test/java/.../ApplicationResourcesManagerImplTest.java` | 新增 9 用例：绑定建文档（幂等/同名后缀/asDefault）、解绑删文档（resourceType=2 不删）、resourceId 匹配删除 |

~~`document/sql/p10_migrate_resource_module_documents.sql`~~：实施后按用户决定**撤销**（存量不迁移，新旧关联方式并存，见 §3.6）。

### 前端（locode-www，实际 13 文件源码 + 5 测试 + 文档）

| 文件 | 改动 |
|---|---|
| `packages/editor-plugins/database-er/src/panels/DatabaseSidebarPanel.tsx` | 删引用/解绑/新增资源入口（§3.3）；列表改文档列表（应用级/模块级分组）；所有文档可打开（资源链路 / docId 命令）；高亮支持 docId 键 |
| `packages/editor-plugins/database-er/src/panels/DatabaseResourceReferenceModal.tsx` 及 items/batch/display/transfer 5 文件 + 各自测试 | 删除 |
| `packages/editor-plugins/database-er/src/panels/DatabaseResourceCreateModal.tsx` | **保留**（D4：编辑连接挂文档行尾，mode="edit" 实例在用；仅删新建/查看两个实例） |
| `packages/editor-plugins/database-er/src/types.ts` | 新增 `DatabaseTableDesignDocumentItem/ListResult`；删引用弹窗相关类型；`locodeResource.moduleId` 改可选 @deprecated |
| `packages/editor-plugins/database-er/src/document.ts` | `normalizeLocodeResourceRef` 放宽 moduleId 可选 |
| `packages/editor-plugins/database-er/src/styles/er.css` | 新增 `database-sidebar__group-label` |
| `apps/locode-shell/src/locode/admin-command-bindings.ts` | 删 4 个命令注册；新增 `listTableDesignDocuments / createTableDesignDocument / deleteTableDesignDocument / openTableDesignDocument` 4 个命令注册 |
| `apps/locode-shell/src/locode/database-resource-host.ts` | 删 4 个编排函数与资源模块编排；`read/writeResourceTableDesign` 走 docId 解析；新增 `listLocodeTableDesignDocumentList / create/deleteLocodeTableDesignDocumentEntry / openLocodeTableDesignDocumentDraft`；孤儿草稿清理保留 docId 键 |
| `apps/locode-shell/src/locode/database-resources.ts` | 删 §3.3 列出的资源模块函数与 bind/unbind workflow；`read/writeResourceTableDesign` 改 docId 三层寻址；新增 `listLocodeTableDesignDocuments / read/writeLocodeTableDesignDocument / create/deleteLocodeTableDesignDocument` 与 docId 缓存 |
| `apps/locode-shell/src/locode/application.ts` | 删 `ensureLocodeInternalModules` 的 resource kind；`getLocodeResourceModuleId` @deprecated 保留（backend-vfs 存量模块隐藏判断在用） |
| `apps/locode-shell/src/locode/README.database-resource-loading.md` | 更新：§1 新旧关联方式并存边界、§3.3 三层寻址时序图、§3.4 按文档打开 |
| `packages/editor-plugins/admin/src/components/AdminApplicationView.tsx` | D7：数据库解绑 Popconfirm 加「解除关联将同时删除该数据库的应用级 ER 设计文档」 |
| 测试 | `database-resources.test.ts` / `database-resource-host.test.ts` / `application.test.ts` 删退役用例、按新端点重写并补三层 resolve/docId 打开用例；`DatabaseSidebarPanel.test.tsx` 重写为文档列表语义（11 用例） |

**store 未改造**：`useDatabaseErStore` 文档键仍为 fileId（AI context 草稿），docId 主键化留待画布重构（§3.4）。

---

## 5. 实施步骤（实际执行情况）

**阶段 0 — 后端收口** ✅
1. `ApplicationResourcesManagerImpl` 绑定建文档 + 解绑删文档 + asDefault 补齐；javadoc 同步；单测 9 用例。
2. 验证：`mvn -pl locode-platform-core test` 791 全过。

**阶段 1 — 存量迁移** ❌ **已撤销**（用户决定：新旧关联方式并存不冲突，存量不迁移；曾编写 p10 SQL 后删除）

**阶段 2 — IDE 退役旧机制 + 面板文档化** ✅
4. 删除 §3.3 全部入口与函数；`database-resources.ts` 读写改 docId 寻址（三层兼容：应用级 resourceId → 模块级 resourceId → docId 直配）。
5. `DatabaseSidebarPanel` 改文档列表（应用级/模块级分组）、打开/新建/删除交互、高亮支持 docId；**store 键未改造**（fileId 保留）；**重命名未实现**（D5 裁剪）。
6. `database-resource-host.ts` 打开链路改造；**模块级/无资源文档同样可打开**（`openTableDesignDocumentDraft`，docId 草稿定位键——用户验收修正，非降级为只读）。
7. 测试同步：删过时用例、补文档列表/打开/保存/docId 用例；lint + vitest 全绿。

**阶段 3 — 收尾** ✅
8. `README.database-resource-loading.md` 更新；管理页面解绑提示文案（D7）。
9. 全量回归：后端 791 / 前端 shell 405 + database-er 188 全过。

---

## 6. 决策点（最终采纳情况）

| # | 问题 | 最终采纳 |
|---|---|---|
| D1 | 存量资源模块处置 | **备选方案**：保留存量模块级文档不迁移，仅新绑定走应用级（用户验收后推翻原推荐；读取侧三层兼容使旧文档继续生效） |
| D2 | 同名数据库的 DOC_NAME 冲突 | 按推荐：DOC_NAME 冲突时 `serviceName(serviceId)` 兜底；docContent.resourceId 为权威关联 |
| D3 | 模块级文档在数据库面板的能力边界 | **修正**：模块级/无资源文档全功能打开（docId 画布），非降级只读；扫描等资源依赖操作因无资源上下文自然不可用 |
| D4 | 面板形态 | 按推荐：单列表按层级分组（数据库设计/模块设计），编辑连接挂有资源关联的文档行尾 |
| D5 | IDE 是否提供文档新建/删除/重命名 | 部分采纳：新建+删除实现；**重命名未做**（后端 PUT 仅更新 content，且改名破坏 resourceId 反查线索） |
| D6 | asDefault（默认库）语义 | 按推荐：后端补齐，应用首个绑定资源 `asDefault='T'` |
| D7 | 管理页面解绑提示 | 按推荐：Popconfirm 加「解除关联将同时删除该数据库的应用级 ER 设计文档」 |
| D8 | 文档 type 常量 `database-er-module-table-design` | 按推荐：沿用 |

---

## 7. 风险与回归（实际处置）

| 风险 | 实际处置 |
|---|---|
| ~~迁移 SQL 重算 DOC_ID 后旧画布指向旧文档~~ | 已随 p10 撤销不存在（存量不迁移） |
| 解绑级联删文档造成设计稿丢失 | D7 提示已加；表结构本体（TableStruct/已发布表）不动；**注意：级联删除仅针对应用级文档，存量模块级文档解绑时保留** |
| IDE 正在编辑的文档被管理员解绑删除，保存时 404 | 未做「画布转本地只读副本」：write 侧元组 upsert 兜底使保存自动重建应用级文档，数据不丢 |
| 删除 sync 机制后脏数据残留 | 不清理（D1 改为不迁移）：存量 `{appId}_{serviceId}` 模块与文档原地保留并继续可用；新绑定不再产生资源模块 |
| 模块级文档打开的画布兼容性（无 resourceId 格式） | parse 已放宽（resourceId/resourceName/scannedAt 可空）+ docId 画布链路实测回归 |
| 测试删改量大 | 已完成：删退役用例、按新端点重写，shell 405 / database-er 188 全过 |

---

## 8. 执行记录

### 2026-09-09 分析定稿（原定暂缓，后于 09-11 实施）

- [x] 两处入口（管理页面 admin 插件 / IDE database-er 插件）绑定、解绑、创建本地数据库链路分析完成，一致性结论见 §1.4。
- [x] 重构方案（§3）、文件级改动清单（§4）、实施步骤（§5）、8 个决策点（§6）成稿。
- [x] **2026-09-11 已在 master 上全部实施**（见下方执行记录）。

### 2026-09-11 在 master 上执行完毕（阶段 0-3 全部落地）

**阶段 0：后端绑定/解绑收口**

- `ApplicationResourcesManagerImpl.configureApplicationResources` 绑定时自动建应用级 tableDesign 文档（`MODULE_ID=APPLICATION_ID`、`DOC_NAME=serviceName`、`docContent.resourceId` 为权威关联，DOC_ID 按确定性 MD5 元组生成）；解绑时级联删除对应文档；`asDefault` 语义保留。
- `ApplicationResourcesManager` javadoc 同步；`ApplicationResources.PO` 补 `RES_TYPE_DATA_SERVICE="1"` 常量。
- 顺手修复 `DataSchemaServiceImpl.mapToFieldType` 单参重载缺失。
- 新增 `ApplicationResourcesManagerImplTest` 9 用例（绑定建文档/重复绑定幂等/解绑删文档/解绑保留其他资源文档/asDefault 等）。

**阶段 1：p10 存量迁移 SQL**（~~`document/sql/p10_migrate_resource_module_documents.sql`~~——当日稍后按用户决定撤销删除，见下方修正节）

- 0 节预检查（资源模块清单/文档数/DOC_NAME 冲突/同名模块/挂页面 API）→ 1 节 UPDATE 升级存量文档（MODULE_ID 归一应用级、DOC_NAME=MODULE_NAME、JSON_SET 补 resourceId、重算 DOC_ID）→ 2 节 INSERT 补建绑定但无文档的资源 → 3/4 节删除 `{appId}_{serviceId}` 资源模块与空 `{appId}_db` → 演练检查清单。

**阶段 2a：IDE 入口退役与资源模块机制删除**

- 删除 IDE 命令链：`locode.database.bindResource / unbindResource / createAndBindResource / listReferenceableResources`（admin-command-bindings、database-resource-host 编排函数、database-resources API 成员与实现全链删除）。
- 删除 `ensureLocodeResourceModule` / `syncLocodeDatabaseResourceModules` / `deleteLocodeDatabaseResourceModule` / `listLocodeAllDatabaseResources` 等资源模块函数；`application.ts` 内部模块仅剩 file/flow。
- 删除 DatabaseResourceReferenceModal 及 5 个配套文件（items/batch/display/transfer + 测试）。
- `locodeResource.moduleId` 改可选 @deprecated；draft binding（serviceId 组织）不动。

**阶段 2b：文档读写 docId 化**

- `read/writeLocodeDatabaseResourceTableDesign` 接口签名不变，内部走 `resolveApplicationTableDesignDocId`（列表摘要 → 应用级逐份 GET 匹配 `docContent.resourceId` → `Map<{appId}::{resourceId}, docId>` 缓存）；write resolve 不到时按应用级元组 upsert 兜底（命名与后端一致，防保存丢失）。
- 新增 `listTableDesignDocuments / readTableDesignDocument / createTableDesignDocument / deleteTableDesignDocument` API 与命令 `locode.database.listTableDesignDocuments / createTableDesignDocument / deleteTableDesignDocument`。
- 命令返回类型定义在插件 `types.ts`（依赖方向 locode-shell → 插件）。

**阶段 2c：面板文档列表化（D4 单列表按层级分组）**

- `DatabaseSidebarPanel` locode 模式渲染文档列表：「数据库设计」（应用级）+「模块设计」（模块级）两组；应用级行点击有 resource 时打开资源画布，行尾保留编辑连接（CreateModal mode="edit" 实例保留）+ 删除文档；~~模块级 v1 只列举，点击提示暂不支持打开~~（该裁剪当日被用户否决，已改为 docId 全功能打开，见下方修正节）。
- 头部「引用资源」按钮退役，Plus 按钮改为「新建设计文档」（D5：新建=应用级无 resourceId 空白文档；不做重命名）。
- er.css 新增 `database-sidebar__group-label`。

**阶段 3：收尾**

- D7：admin 插件数据库解绑 Popconfirm 增加 description「解除关联将同时删除该数据库的应用级 ER 设计文档」（字典解绑不加）。
- `README.database-resource-loading.md`：§1 固定边界补文档/资源关联权威说明；新增 §3.3「tableDesign 文档寻址（docId 化）」时序图与兜底语义。
- 测试修复与新增：application.test / database-resources.test / database-resource-host.test 删除退役用例并按新端点重写 read/write/兜底 upsert 断言；DatabaseSidebarPanel.test.tsx 重写为文档列表语义（11 用例：分组渲染/打开/模块级提示/加载去重/失败恢复/高亮/新建/删除/取消删除）。

**回归结果**

- 后端：`mvn -pl locode-platform-core test` 791 全过（含新增 9 用例）。
- 前端：locode-shell vitest 399 全过；database-er vitest 188 全过；admin 插件 tsc 干净。
- lint：改动文件 0 错误（`security.ts`/`admin-host-adapter.ts`/`admin-validation.ts` 存量问题与本次无关，未动）。

**执行中的裁剪与偏差**

- §3.3 原计划「整删 DatabaseResourceCreateModal.tsx」，按 D4（编辑连接保留挂应用级行尾）保留该文件，仅删除新建（mode 默认）与查看（mode="view"）两个实例。
- §7 风险表「IDE 正在编辑的文档被管理员解绑删除 → 画布转本地只读副本」未实现：write 侧已有元组 upsert 兜底（保存自动重建文档），提示语待后续真实场景验证后再补。
- ~~模块级文档打开（需 binding 泛化 + store docId 化）推迟，属画布重构范围~~（当日被用户否决，已实现 docId 全功能打开，见下方修正节；store fileId 键保留未改属画布重构范围）。

### 2026-09-11 用户反馈修正：所有 tableDesign 文档可打开 + p10 迁移撤销

用户验收后两点修正，均已落地：

1. **所有 tableDesign 文档均可打开画布**（此前模块级文档点击提示「暂不支持在 IDE 打开」，与预期不符）：
   - 打开行为保持与重构前一致，变更的只是文档与应用的关联方式；
   - 新增命令 `locode.database.openTableDesignDocument({docId})`（host `openLocodeTableDesignDocumentDraft`）：
     模块级文档、无资源关联的空白设计文档以 **docId 为草稿定位键**打开（伪 resource
     `{serviceId: docId}`，AI context / draft binding / 保存回写均按 docId 寻址）；
   - `resolveApplicationTableDesignDocId` 改为三层匹配：**应用级 resourceId（新默认）→
     模块级 resourceId（存量旧关联）→ docId 直配**；同一资源新旧文档并存时应用级优先；
   - parse 放宽：`resourceId/resourceName/scannedAt` 允许为空（模块级/空白文档无资源身份）；
     新建空白文档初始内容补 `format:'unified'` + `scannedAt`，天然可解析；
   - 资源画布的孤儿 binding 清理保留以 docId 为键的草稿（探测与文档列表两条链路都带保留集）；
   - 面板：应用级/模块级行统一渲染，有 resource 走资源链路（含编辑连接），无 resource 走 docId 命令；
     高亮判定支持 docId 键。

2. **p10 存量迁移 SQL 撤销**（`document/sql/p10_migrate_resource_module_documents.sql` 已删除）：
   新关联方式（应用级文档）与旧关联方式（`{appId}_{serviceId}` 模块下文档）**并存不冲突**，
   存量数据原地保留、无需迁移；resolve 的模块级兜底使旧文档继续作为对应资源的设计文档生效。

回归：shell vitest 405 全过（+6：三层 resolve/parse 放宽/docId 回写/docId 打开/保存回写/模块级点击）、
database-er vitest 188 全过（模块级打开用例改写）、tsc 与 lint 干净。
