# 应用/模块设计文档独立存储重构计划

> 状态：待确认（v3：选定方案 B，locodeIde 拆分 + WorkspaceSyncManagerImpl 重新设计）
> 日期：2026-09-07
> 范围：`requirementDesc`（应用+模块）、`tableDesignJson`（模块）从 `F_APPLICATION_INFO` / `F_MODULE_INFO` 迁移到独立的 `F_APPLICATION_DOCUMENT` 表

---

## 1. 合理性分析

### 结论：重构合理，建议执行

**支持理由：**

1. **大字段与主体表分离符合这两张表的实际访问模式。** `listModulesByApp`（模块树）、`listApplications` 等高频列表接口不需要设计文档；当前虽用 `@Basic(fetch = FetchType.LAZY)` 缓解，但导出、版本管理等路径仍会整行加载，且 LONGTEXT 字段与行存储在一起影响缓冲效率。
2. **扩展性收益真实存在。** 后续本体层文档、架构决策记录等只需新增 `DOC_TYPE`，不需要再改 `F_MODULE_INFO` 表结构。
3. **空值占比高。** 多数应用/模块没有需求描述和 ER 设计，独立表后空文档不产生任何行。

**需要修正的两个前提认知：**

1. **"运行阶段一般都不访问"不完全成立。** 表结构发布（`publishModuleTables`）在运行期会解析 `tableDesignJson` 提取 `tables`/`views`/`relations` 并同步元数据（`TableStructManagerImpl.java:660-700`）。这条路径必须在重构中保住。
2. **`tableDesignJson` 不只是"表结构设计"。** 该字段是两层内容的混合体：`tables`/`views`/`relations` 是 ER 设计本义；`locodeIde` 子树承载 IDE 工作状态——工作区同步状态（`workspaceSync` revision/receipts）、应用地图草稿与基线（`applicationMap`）、文件树（`fileTree`）。这是历史演变的结果：fileTree 最早存在 `moduleConfig.locodeIde`（前端 `application-swagger.ts:220` 仍保留该 legacy 回退），后迁入 `tableDesignJson.locodeIde`；前端 v1 同步路径直接把 fileTree 写进 tableDesign 报文（`synced-vfs.ts:1235`），后端 `updateModuleTableDesignJson` 为此专门做了 locodeIde 合并保护。普通模块只有 ER 层，`_files` 文件模块两层皆有（以 locodeIde 为主），且依赖 `SELECT ... FOR UPDATE` 行锁做并发合并。这是本次重构最大的风险点，处置方案见 4.7。

---

## 2. 现状引用关系全景

### 2.1 PO 层

| 位置 | 说明 |
|---|---|
| `application/po/ApplicationInfo.java:62-65` | `requirementDesc`（LAZY，`@JSONField(serialize=false, deserialize=false)`，不随 JSON 进出） |
| `application/po/ModuleInfo.java:66-76` | `requirementDesc`（LAZY）、`tableDesignJson`（LAZY, JSONObject） |
| `application/po/ModuleInfo.java:107-225` | `extraReferenceTables("TV")` / `extraReferenceRelations()` —— 解析 `tableDesignJson` 的 PO 内方法，被发布与版本导出调用 |

### 2.2 DAO 层

| 位置 | 说明 |
|---|---|
| `application/dao/ModuleInfoDao.java:37-47` | `updateModuleRequirementDesc` / `updateModuleTableDesignJson`（白名单更新） |
| `application/dao/ModuleInfoDao.java:53-82` | `getModuleRequirementDesc` / `getModuleTableDesignJson` / `getModuleTableDesignJsonForUpdate`（原生 SQL 标量查询，后者带 `for update` 行锁） |
| `application/dao/ApplicationInfoDao.java:62-72` | `getApplicationRequirementDesc` / `updateApplicationRequirementDesc` |
| `application/dao/ModuleInfoDao.java:131` | `listModulesWithDesignByApp` —— 导出专用，加载含 LAZY 大字段的整行 |

### 2.3 Service / Controller 层（你已列出的）

- `ApplicationController.java:358-380`：`GET/PUT /app/application/requirement/{applicationId}`
- `ModuleController.java:145-197`：`GET/PUT /app/module/requirement/{moduleId}`、`GET/PUT /app/module/tableDesign/{moduleId}`
- `ApplicationManager(Impl).java:412-422`、`ModuleManager(Impl).java:106-152`：上述接口的 service 实现
- `ExchangeManagerImpl.java:154-155`（导入应用 requirement）、`:213-219`（`updateModuleDesignDoc`，**已废弃**，见 `document/ai-prompt/workflow/deprecatedFunctions.md`，可一并删除）
- `resource/controller/TableDesignController.java:308-334`：`POST /res/table/publishModule/{moduleId}` → `publishModuleTables`

### 2.4 你清单之外的隐藏依赖（重点）

| 依赖点 | 位置 | 影响 |
|---|---|---|
| **工作区同步（v1/v2）** | `WorkspaceSyncManagerImpl.java:62,70,402,856-859`、`WorkspaceSyncController`（`/app/workspace/*`） | `_files` 模块的 `tableDesignJson.locodeIde.{fileTree,workspaceSync}` 是同步状态机载体，`getModuleTableDesignJsonForUpdate` 的行锁是并发正确性的根基 |
| **测试中心统计索引** | 前端 `packages/editor-plugins/test-center/src/storage.ts`（提交 `4f7313fcd` 引入） | `_files` 模块的 `tableDesignJson.locodeIde.testCenterStats`，同样用"读整 JSON → 前端合并 → 整体 PUT"，是 locodeIde 的第四个使用者 |
| **应用地图（applicationMap）** | `ModuleManagerImpl.java:155-280`（`getApplicationMap` / `updateApplicationMap` / `confirmApplicationMapBaseline` / `persistApplicationMap`） | 同样读写 `_files` 模块 `tableDesignJson.locodeIde.applicationMap`，乐观版本锁 + 行锁 |
| **表结构发布同步元数据** | `TableStructManagerImpl.java:660-700` | 调 `curModule.extraReferenceTables("TV")` / `extraReferenceRelations()`，发布路径必读设计 JSON |
| **Git 版本管理-导出** | `ApplicationVersionManagerImpl.java:154-200`（应用 `requirement.md`、`modules.json` 排除字段过滤器）、`:1609-1610`（每模块 `requirement.md` + `tableDesign.json`）、`:189`（`JSONExcludeFieldsFilters`） | 导出从 PO 属性取数，重构后要改从文档表取 |
| **Git 版本管理-导入** | `ApplicationVersionManagerImpl.java:1269-1278` → `ExchangeManagerImpl.importApplicationInfo` | 应用级 `requirement.md` 经 `appInfo.put("requirementDesc", ...)` 走 `updateApplicationRequirementDesc` 落库 |
| **Git 单对象版本** | `vo/GitObjectVersion.java:76-77`（D→`requirement.md`、T→`tableDesign.json` 路径映射）、`GitVersionServiceImpl.exportModuleLevelContent` | D/T 类型单独提交**当前返回 null（未实现）**，重构后可借文档表补上 |
| **模块/应用删除级联** | `ModuleManagerImpl.deleteModule:79-81`、`ApplicationManagerImpl.deleteApplication:261`（软删） | 需定义文档表的清理策略 |
| **模块导出加载** | `ExchangeManagerImpl.exportApplicationInfo:113-124` → `listModulesWithDesignByApp` | 导出不再需要"含设计字段的整行" |

### 2.5 前端（locode-www）

| 位置 | 调用 | 影响评估 |
|---|---|---|
| `apps/locode-shell/src/locode/database-resources.ts:2920,3042,3056` | `GET/PUT /app/module/tableDesign/{moduleId}`、删除模块前用 `PUT {}` 清空 tableDesign | **改调新文档 API**；清空操作改用 `DELETE` |
| `apps/locode-shell/src/locode/synced-vfs.ts` | 工作区同步（v2 经 `/app/workspace/*`；v1 经 tableDesign 报文读写 fileTree） | v2 路径不改；**v1 路径改调新的 fileTree 语义端点**（4.7.4），并删除报文合并与 legacy 回退代码 |
| `apps/applications/src/swagger/application-swagger.ts:209,220` | 读 `_files` 模块 tableDesign 与模块信息 | **改调新文档 API** |
| `packages/editor-plugins/database-er/src/components/ErCanvas.tsx`（persist 经 `locode.database.persistTableDesign` → `database-resource-host.ts`） | 最终落到 `database-resources.ts` | 无直接改动 |
| `packages/editor-plugins/application-map/src/scanner.ts:154` | 从模块列表项读 `requirementDesc` 作为菜单描述 fallback | PO 移除字段后改读 `requirementSummary`（后端列表 VO 新增） |
| 对应测试文件（`database-resources.test.ts`、`database-resource-host.test.ts`、`useLocodePreviewHost.test.tsx`、`App.test.tsx`、`application-swagger.test.ts`） | mock 上述 URL | **同步更新 mock 路径** |

> 注：`/app/application/requirement/*`、`/app/module/requirement/*` 在当前活跃前端 monorepo 中**没有直接调用方**（仅 legacy/外部工具使用），前端改动面很小。

### 2.6 SQL / 脚手架

- `document/createTables.sql:34,855-856`：`F_APPLICATION_INFO.REQUIREMENT_DESC`、`F_MODULE_INFO.REQUIREMENT_DESC/TABLE_DESIGN_JSON` 建表语句
- `locode-background-apis/src/test/resources/schema.sql:34,855-856`：测试库 schema 副本

---

## 3. 表结构设计（已确认的调整）

```sql
CREATE TABLE F_APPLICATION_DOCUMENT (
  DOC_ID           varchar(32)  NOT NULL COMMENT '文档ID',
  APPLICATION_ID   varchar(32)  NOT NULL COMMENT '业务系统ID',
  MODULE_ID        varchar(32)  NOT NULL COMMENT '业务模块ID，等于 APPLICATION_ID 时表示应用本身的文档',
  DOC_TYPE         varchar(16)  NOT NULL COMMENT '文档类型: requirement/tableDesign/workspace/applicationMap/testStats，后续扩展',
  DOC_NAME         varchar(100) DEFAULT NULL COMMENT '文档名称，可变更；单例类型为 NULL，未来同类型多文档时区分用',
  DOC_SUMMARY      varchar(200) DEFAULT NULL COMMENT '文档摘要',
  DOC_CONTENT      longtext     COMMENT '文档内容',
  LAST_UPDATOR     varchar(32)  DEFAULT NULL COMMENT '最后更新人',
  LAST_UPDATE_TIME datetime     DEFAULT NULL COMMENT '最后更新时间',
  PRIMARY KEY (DOC_ID),
  KEY ind_app_module (APPLICATION_ID, MODULE_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

设计要点：

1. **确定性主键**：`DOC_ID = MD5(APPLICATION_ID + '/' + MODULE_ID + '/' + DOC_TYPE + '/' + DOC_NAME)`（32 位十六进制，正好放下；`DOC_NAME` 为 NULL 按空串参与）。在**创建时**计算一次，之后不随 `DOC_NAME` 变更而改变。主键本身就是幂等键：并发首写、重试、重复提交撞主键冲突，捕获后转为"加锁读取 + 更新"（见 4.2）。迁移 SQL 用 MySQL `MD5()` 生成同一口径的 ID（见附录 A）。
2. **单例语义由确定性主键保证，不做代码强制（2026-09-07 修订）**：同 `(APPLICATION_ID, MODULE_ID, DOC_TYPE, DOC_NAME)` 映射到同一 `DOC_ID`，写即幂等更新，天然防重；`requirement`/`tableDesign` 允许按 `DOC_NAME` 区分的多文档（模块可有多份需求/设计文档），`workspace`/`applicationMap`/`testStats` 按惯例只用无名默认文档。`DOC_NAME` 可变更，不参与运行期定位（定位用 DOC_ID）。
3. **应用级文档的 `MODULE_ID` 用空串 `''`**：统一非空，查询条件简单，不会和真实模块 ID 撞车。
4. `DOC_SUMMARY` 由后端在保存时自动截取内容前 200 字符生成（纯 Markdown 可截首个非空行），供列表/扫描器使用，替代前端直接读 `requirementDesc`。

---

## 4. 关键设计决策

### 4.1 API 设计：通用文档 API，不与旧端点一一对应

旧 5 个端点（`/app/application/requirement/*`、`/app/module/requirement/*`、`/app/module/tableDesign/*`）**全部废弃删除**，由统一的文档控制器 `ApplicationDocumentController`（`/app/document`）替代。`docType` 是开放枚举：`requirement`、`tableDesign`，后续扩展本体层文档等无需再加端点。

| 端点 | 说明 |
|---|---|
| `GET /app/document/list/{applicationId}?moduleId=&docType=` | 文档摘要列表（不含 `docContent`），支持按模块/类型过滤 |
| `GET /app/document/{docId}` | 按 docId 读取，requirement 返回纯文本，JSON 型返回对象 |
| `GET /app/document/{applicationId}/{docType}?docName=` | 读应用级文档 |
| `GET /app/document/{applicationId}/{moduleId}/{docType}?docName=` | 读模块级文档，不存在返回 null |
| `POST /app/document` | 新增文档（body 为 ApplicationDocument，按元组身份算 docId，冲突报 409） |
| `PUT /app/document` | 修改文档（body 为 ApplicationDocument；docId 存在按 id 更新否则按元组 upsert） |
| `DELETE /app/document/{docId}` | 按 docId 删除 |

约定与取舍：

- 权限校验沿用现有模式：读取需开发者/租户成员，写入需开发者（`checkModuleAndPower` / `checkApplicationDeveloper`）。
- 内容类型：存储统一为字符串（LONGTEXT）；`tableDesign` 在 manager 层做 `JSONObject` ↔ `String` 转换，controller 按 docType 注册返回类型，避免前端改解析逻辑。
- **不是文档 CRUD 的语义端点保留不动**：`/app/workspace/*`（工作区同步，含 revision/幂等 receipt 语义）、`/app/module/applicationMap/{applicationId}`（草稿/基线/乐观锁）。URL 与报文格式不变，内部存储按 4.7 重新设计；另新增两个语义端点承载 v1 文件树读写，见 4.7.4。

### 4.2 并发锁策略（最大风险点）

现状：`getModuleTableDesignJsonForUpdate` 对 `F_MODULE_INFO` 行加 `FOR UPDATE` 锁，行必然存在，锁可靠。

问题：迁移后文档行可能不存在（空文档占多数），`SELECT ... FOR UPDATE` 锁不住不存在的行，会出现"读-合并-写"并发丢失；且没有唯一索引，两个并发首写会产生重复行。

方案：**确定性主键 + insert-or-lock-update**。`ApplicationDocumentManager.lockDocument(applicationId, moduleId, docType)` 的流程：

1. 按 4.1 的规则算出 `DOC_ID`，先尝试 `SELECT ... FOR UPDATE`——高频路径（文档已存在，如 workspace commit）一步拿到行锁；
2. 行不存在则尝试 `INSERT` 空行（确定性主键使并发 INSERT 必然只有一方成功）；
3. 捕获主键冲突（`DuplicateKeyException`）后重新 `SELECT ... FOR UPDATE`，返回已存在的行。

不需要唯一索引，也不需要锁父行。锁粒度按 docType 分离（`workspace`、`applicationMap`、`tableDesign` 各自一行），不同职责的写入互不阻塞。`WorkspaceSyncManagerImpl.lockWorkspace`（4.7.2）、`ApplicationMapManager`（4.7.3）、fileTree 语义端点（4.7.4）全部改走该通道；只读路径（getSnapshot/getChanges/文档内容读取）不加锁。

### 4.3 PO 解析方法迁移

`ModuleInfo.extraReferenceTables/extraReferenceRelations` 依赖 `tableDesignJson`，PO 不再持有该字段后：

- 将解析逻辑下沉为静态工具方法（如 `TableDesignJsonParser.extraReferenceTables(JSONObject, "TV")`，可放 `application/utils` 或留在 `ModuleInfo` 改为接收参数的静态方法）；
- 调用方（`TableStructManagerImpl.publishModuleTables`、`ApplicationVersionManagerImpl` 收集 tableIds）先经 document manager 取内容再解析。

### 4.4 数据迁移与旧列处置

1. 迁移脚本（完整 SQL 见**附录 A**，实施时落为 `document/sql/p9_create_f_application_document.sql`），用 MySQL 8 JSON 函数完成拆分，DOC_ID 用 `MD5()` 与 Java 侧同口径：
   - 应用级 `requirement`：来自 `F_APPLICATION_INFO.REQUIREMENT_DESC`（MODULE_ID=APPLICATION_ID）。
   - 模块级 `requirement`：来自 `F_MODULE_INFO.REQUIREMENT_DESC`。
   - 模块级 `tableDesign`：来自 `F_MODULE_INFO.TABLE_DESIGN_JSON`，用 `JSON_REMOVE(TABLE_DESIGN_JSON, '$.locodeIde')` 剥离 IDE 状态，剩余为空对象则不插入。
   - 应用级 `workspace`：来自 `_files` 模块的 `JSON_REMOVE(JSON_EXTRACT(TABLE_DESIGN_JSON, '$.locodeIde'), '$.applicationMap', '$.testCenterStats')`；若其中无 `fileTree`，再从同模块 `MODULE_CONFIG` 的 legacy `$.locodeIde.fileTree` 用 `JSON_EXTRACT` 补齐（`JSON_SET`）。
   - 应用级 `applicationMap`：来自 `_files` 模块的 `JSON_EXTRACT(TABLE_DESIGN_JSON, '$.locodeIde.applicationMap')`，为 NULL 则不插入。
   - 应用级 `testStats`：来自 `_files` 模块的 `JSON_EXTRACT(TABLE_DESIGN_JSON, '$.locodeIde.testCenterStats')`，为 NULL 则不插入。
   - `DOC_SUMMARY` 用 `LEFT(..., 200)` 截取；`LAST_UPDATOR/LAST_UPDATE_TIME` 继承源行。
2. 可选清理：迁移后 `UPDATE F_MODULE_INFO SET MODULE_CONFIG = JSON_REMOVE(MODULE_CONFIG, '$.locodeIde.fileTree')` 清掉 legacy 文件树（前端回退代码同步删除）。
3. **旧列保留一个版本周期**：代码先只读新表；确认稳定后再出脚本 `ALTER TABLE ... DROP COLUMN`。`document/createTables.sql` 与 `locode-background-apis/src/test/resources/schema.sql` 同步更新。

### 4.5 删除级联策略

- `ModuleManagerImpl.deleteModule`：物理删模块时同步删该模块全部文档行。
- `ApplicationManagerImpl.deleteApplication`：当前是软删且明确注释"暂未删除页面、api、工作流、模块"，文档表跟随现状**不清理**，待应用物理删除功能落地时一并处理。

### 4.6 导入导出与版本管理改造

- `exportApplicationInfo`：返回结构不变，但 modules 改为普通列表（`listModulesByApp`），`requirement`/`tableDesign` 内容在导出组装处（`ApplicationVersionManagerImpl.createApplicationVersion`、`exportModuleData`）按模块逐条从 document manager 取；`JSONExcludeFieldsFilters` 排除项随之删除（字段已不存在）。
- 导入：`importApplicationInfo` 中 `appInfo.getRequirementDesc()`、`updateModuleDesignDoc` 的字段白名单写入，改为解析 JSON 中的 `requirementDesc`/`tableDesignJson` 属性后写入文档表（保留旧导出包格式兼容——旧包里这两个字段在 `applicationInfo`/`modules` JSON 上，新代码读出来转存文档表即可，**导入格式不变**）。
- `GitVersionServiceImpl.exportModuleLevelContent`：D/T 类型从文档表取当前内容，**顺带补上此前未实现的单对象提交**（工作量小，收益直接）。
- **项目文档导入导出闭环（2026-09-07 补充决议）**：导出范围覆盖设计期文档类型 `requirement`/`tableDesign`/`applicationMap`；`workspace`（revision/回执是环境相关的同步状态）与 `testStats`（执行统计）**不随包迁移**。补充修复存量缺口：模块级 `requirement.md`/`tableDesign.json` 此前只导出不导入（`importModuleData` 只处理页面/接口/流程），本次补上导入闭环（按 `moduleIdMap` 重映射模块 ID）。
- **版本仓库目录结构调整（2026-09-07 补充决议）**：应用与模块下统一用 `documents/` 目录存放设计文档，按 `{docType}.md`（requirement）或 `{docType}.json`（JSON 型）命名，删除写死的顶层 `requirement.md` 与模块级 `requirement.md`/`tableDesign.json`：

```text
{repo}/
├── application.json
├── documents/
│   ├── requirement.md          - 应用总体需求描述
│   └── applicationMap.json     - 应用地图
├── modules/{moduleId}/
│   ├── documents/
│   │   ├── requirement.md      - 模块功能需求描述
│   │   └── tableDesign.json    - 表结构设计
│   ├── pages/  apis/  flows/
├── services.json  dictionaries/  checkRules.json  roleFormulas.json
```

**文档文件命名规则（2026-09-07 修订）**：默认（无名）文档 `documents/{docType}.{md|json}`；命名文档 `documents/{docType}.{docId}.{md|json}`——以 `docId` 为文件身份，改名不影响版本跟踪，更新按 docId 进行。跨环境导入时 docId 段若无法匹配目标库文档，则作为初始 `DOC_NAME` 重建（新 docId 按新环境 ID 重算）。`GitObjectVersion` 的 D/T 路径映射同步改为 `modules/{mid}/documents/requirement.md` 与 `modules/{mid}/documents/tableDesign.json`（对应默认文档）。

### 4.7 locodeIde 拆分与 WorkspaceSyncManagerImpl 重新设计（已选定方案 B）

#### 4.7.1 文档类型模型：按职责拆成四类

| DOC_TYPE | 级别 | 内容 | 说明 |
|---|---|---|---|
| `requirement` | 应用级或模块级 | Markdown 文本 | 需求描述 |
| `tableDesign` | 模块级 | `{tables, views, relations}` | **纯 ER 设计**，不再携带任何 IDE 状态 |
| `workspace` | **应用级**（MODULE_ID=APPLICATION_ID） | `{fileTree, workspaceSync: {protocolVersion, mode, revision, minRetainedRevision, changes[], recentOperations[], ...}, updatedAt, updatedBy}` | 工作区同步状态机 + 文件树清单，保持 locodeIde 原有嵌套形状（仅剥离 applicationMap/testCenterStats），代码迁移最小。fileTree 与 revision/changes/receipts 必须在一次提交内原子更新，故放同一文档行共用一把行锁 |
| `applicationMap` | **应用级**（MODULE_ID=APPLICATION_ID） | `{schemaVersion, revision, draft, baseline, updatedAt, updatedBy}` | 应用地图草稿/基线，自带乐观 revision，生命周期独立 |
| `testStats` | **应用级**（MODULE_ID=APPLICATION_ID） | `{version, updatedAt, statsByTargetId}` | 测试中心统计索引（前端 test-center 插件），原为 `locodeIde.testCenterStats` |

**为什么 `workspace`/`applicationMap` 提升为应用级文档**：两者本来就是应用范围的概念，目前寄生在 `_files` 模块行里只是历史权宜；`WorkspaceSyncController` 的权限校验本就用 `checkApplicationDeveloper`（应用级），`requireFileModule`/`assertApplicationMapModule` 这类"模块行必须存在"的隐式依赖可一并删除。`_files` 模块本身继续作为文件库模块存在，只是不再背负 IDE 状态。

#### 4.7.2 WorkspaceSyncManagerImpl 重新设计

现状 1319 行中约 700 行是 draft 内容读写与清单合并的业务逻辑（`applyDraftOperation`、`applyManifestOperation`、`validateManifest`、`mergeTombstone` 等），**这些保持不变**；重写的是存储通道与锁模型：

- `LockedWorkspace` record 从 `(moduleInfo, tableDesign, locodeIde, workspaceSync)` 简化为 `(ApplicationDocument doc, JSONObject syncDoc)`——直接锁定 `workspace` 文档行，不再绕道 `_files` 模块行。
- `lockWorkspace` 改调 `ApplicationDocumentManager.lockDocument(applicationId, "", "workspace")`：按 4.2 的 insert-or-lock-update 流程（确定性主键 + 主键冲突回退加锁）返回加锁内容。
- `getSnapshot`/`getChanges`/`commit`/`setMode` 全部读写该文档；`updateLockedModule` 替换为文档行写回（更新 `DOC_CONTENT`、`LAST_UPDATOR`、`LAST_UPDATE_TIME`）。
- `ModuleInfoDao.getModuleTableDesignJson(ForUpdate)` 等 SQL 方法全部删除。

#### 4.7.3 applicationMap 独立管理器

`ModuleManagerImpl` 中 `getApplicationMap`/`updateApplicationMap`/`confirmApplicationMapBaseline`/`persistApplicationMap` 及配套校验（约 130 行）抽到新的 `ApplicationMapManager(Impl)`，操作 `applicationMap` 文档行（同样的 lock-then-merge 通道，乐观 revision 语义不变）。`ModuleController` 的 `/app/module/applicationMap/*` URL 与报文不变，仅委托对象更换，权限从 `checkModuleAndPower(_files)` 改为 `checkApplicationDeveloper`。

#### 4.7.4 v1 文件树的语义端点（新增）

v1 模式下前端目前通过"读整个 tableDesign → 合并 fileTree → 整体 PUT 回写"维护文件树，合并责任在客户端，存在读写窗口。重新设计为两个语义端点：

- `GET /app/workspace/{applicationId}/fileTree`：返回 fileTree manifest（服务端从 workspace 文档提取）。
- `PUT /app/workspace/{applicationId}/fileTree`：body 为 manifest；服务端在锁内仅替换 `fileTree` 子树并维护 `updatedAt/updatedBy`，**客户端无法触碰** `mode/revision/changes/recentOperations`。

这把"合并"责任收回服务端，保持"同步状态只能由 commit/setMode 修改"的不变量，同时消除了 v1 的读-改-写丢失窗口。

#### 4.7.5 随之删除的代码

- `ModuleManagerImpl.updateModuleTableDesignJson` 中的 locodeIde 合并保护、fileTree 一致性守卫、v2 模式检查（约 40 行）——tableDesign 文档只剩纯 ER，写入就是覆盖 + 戳记。
- `WorkspaceSyncManagerImpl.requireFileModule`、`ModuleController.assertApplicationMapModule` 等 `_files` 模块行依赖。
- 前端 `synced-vfs.ts` 的 `createSharedFileTreeTableDesignContent`/`extractSharedFileTreeManifestFromTableDesign`/`sharedFileTreeTableDesignCacheByModuleId`（报文合并与缓存，约 80 行）和 legacy `moduleConfig` 回退（`extractLegacySharedFileTreeModuleState`/`cleanupLegacySharedFileTreeManifest`/`removeSharedFileTreeFromModuleConfig`，约 60 行，迁移脚本处理存量后即可删）。

### 4.8 前端配套

1. `database-resources.ts`：3 处调用改为新文档 API——读 `GET /app/document/{appId}/{moduleId}/tableDesign`、写 `PUT` 同路径、删模块前清空改为 `DELETE` 同路径（原 `PUT {}` 容错 try/catch 逻辑可简化为忽略 404）。
2. `synced-vfs.ts` v1 文件树路径：读 `GET /app/workspace/{appId}/fileTree`、写 `PUT` 同路径；删除报文合并/缓存与 legacy moduleConfig 回退代码（4.7.5）。v2 路径（snapshot/changes/commit/mode）不改。
3. `application-swagger.ts` 的 `readSharedFileTreeNodes`：改读 `GET /app/workspace/{appId}/fileTree`，删除 tableDesign/moduleConfig 双重回退。
4. `test-center/src/storage.ts`：`readTableDesign`/`writeTableDesign` 改调 `GET/PUT /app/document/{appId}/testStats`，删除 `buildTestCenterStatsPayload` 的 locodeIde 合并（合并责任收回服务端）。
5. `scanner.ts:154`：`requirementDesc` fallback 改读模块列表 VO 新增的 `requirementSummary`（后端由文档表摘要提供）。
6. 测试 mock 同步更新：`database-resources.test.ts`、`database-resource-host.test.ts`、`useLocodePreviewHost.test.tsx`、`synced-vfs.test.ts`、`synced-vfs-v2.test.ts`、`App.test.tsx`、`application-swagger.test.ts`、`scanner.test.ts`、`test-center/src/__tests__/storage.test.ts`。

ER 画布等上层组件经封装层间接受益，无直接改动。

---

## 5. 实施步骤（建议按序执行，每步可独立编译验证）

**阶段 0 — 基座（约 0.5 天）**

1. 新增 `document/sql/p9_create_f_application_document.sql`（建表 + 数据迁移 + 注释掉的 DROP COLUMN 备用语句）。
2. 新建 `application/po/ApplicationDocument.java`、`dao/ApplicationDocumentDao.java`、`service/ApplicationDocumentManager(.Impl).java`、`controller/ApplicationDocumentController.java`：通用文档 CRUD + `lockDocument`（确定性主键 insert-or-lock-update）+ 摘要自动生成 + 按 docType 的内容类型转换。

**阶段 1 — 存储改道与 WorkspaceSync 重新设计（约 1.5 天）**

3. `ApplicationController`/`ModuleController` 删除五个旧端点；前端 `database-resources.ts` 同步切到新文档 API（前后端同一次提交内完成，避免中间态不可用）。
4. `ApplicationManagerImpl`/`ModuleManagerImpl` 删除 `getXxxRequirementDesc`/`updateXxx`/`getModuleTableDesignJson` 等方法，DAO 对应专用 SQL 方法删除。
5. `WorkspaceSyncManagerImpl` 按 4.7.2 重写存储通道；新增 `GET/PUT /app/workspace/{applicationId}/fileTree` 端点；applicationMap 抽为 `ApplicationMapManager`（4.7.3）；前端 `synced-vfs.ts`、`application-swagger.ts` 同步切换——**此步需重点自测 v1/v2 两条同步路径与 409 冲突语义**。
6. `TableStructManagerImpl.publishModuleTables` + 解析方法迁移（4.3）。

**阶段 2 — 导入导出与版本（约 0.5-1 天）**

7. `ExchangeManagerImpl`（export/import）、`ApplicationVersionManagerImpl`（导出三处 + 导入）、`GitVersionServiceImpl.exportModuleLevelContent` 补实现；删除废弃的 `updateModuleDesignDoc`（已在阶段 1 完成）。
8. `ModuleManagerImpl.deleteModule` 增加文档级联删除（已在阶段 1 完成）。
9. 补充发现：git 版本导出里模块级 `requirement.md`/`tableDesign.json` 此前只导出不导入（`importModuleData` 只处理页面/接口/流程），本次顺带补上导入闭环（从文档表写回）。

**阶段 3 — 清理（约 0.5-1 天）**

9. PO 移除三个字段（`ApplicationInfo.requirementDesc`、`ModuleInfo.requirementDesc/tableDesignJson`），模块列表 VO 增加 `requirementSummary`，`scanner.ts` 适配。
10. 前端删除 legacy 回退与合并代码（4.7.5），测试 mock 更新（4.8 第 5 点），跑 `pnpm lint` / `pnpm test`。
11. `document/createTables.sql`、`schema.sql` 更新；`mvn clean compile -pl locode-platform-core -am` 验证。

---

## 6. 代价评估

| 维度 | 评估 |
|---|---|
| 后端改动文件 | 约 17 个（新增 6：ApplicationDocument 四层 + ApplicationMapManager；修改 11：2 PO、2 DAO、4 Service 接口+实现、3 Controller、TableStructManagerImpl、GitVersionServiceImpl、ExchangeManagerImpl、ApplicationVersionManagerImpl、WorkspaceSyncManagerImpl——最后者整体重写存储通道） |
| 前端改动文件 | 约 11 个（`database-resources.ts`、`synced-vfs.ts`、`application-swagger.ts`、`test-center/storage.ts`、`scanner.ts` 5 处源码 + 6-8 个测试 mock） |
| SQL | 1 个迁移脚本 + 2 个 schema 文件同步 |
| 总工作量 | **约 4-4.5 人日**（含自测；前后端需同批发布） |
| 主要风险 | ① `workspace` 文档行锁模型迁移后 v1/v2 并发语义回归（4.7.2/4.7.4，需重点自测 commit 幂等重放与冲突 409）；② 存量 `_files` 模块 JSON 的 SQL 拆分迁移正确性（4.4，建议先在测试库演练）；③ 旧导出包导入兼容（4.6） |
| 测试情况 | **后端实际有 JUnit 5 + Mockito 测试**（AGENTS.md 描述已过时）：`mvn test -DskipTests=false` 运行，默认排除 `middle-platform` 标签组；applicationMap 相关测试已随重构迁移并通过。前端有 Vitest，改动点有现成测试兜底 |

---

## 7. 已确认的决议（2026-09-07 确认）

1. `MODULE_ID` 应用级文档填 applicationId（即 MODULE_ID = APPLICATION_ID 表示应用本身的文档）。
2. locodeIde 混合内容处置：**方案 B**，本次拆分 `workspace`/`applicationMap`/`testStats` 独立文档类型。
3. 旧列处置：保留一个版本周期后删除。
4. `GitVersionServiceImpl` 的 D/T 单对象提交（当前未实现）顺带补上。
5. `updateModuleDesignDoc` 已列入 deprecatedFunctions.md，本次一并删除。
6. 前后端同批发布（旧端点删除 + 新 API 上线无重叠期）。

---

## 附录 A：建表与历史数据迁移 SQL（草稿，实施时落为 `document/sql/p9_create_f_application_document.sql`）

接口不做向前兼容，但历史数据必须完整迁移到新表。DOC_ID 与 Java 侧同口径：`MD5(CONCAT_WS('/', APPLICATION_ID, MODULE_ID, DOC_TYPE, ''))`（DOC_NAME 为 NULL 按空串）。

```sql
-- 1. 建表
CREATE TABLE IF NOT EXISTS F_APPLICATION_DOCUMENT (
  DOC_ID           varchar(32)  NOT NULL COMMENT '文档ID',
  APPLICATION_ID   varchar(32)  NOT NULL COMMENT '业务系统ID',
  MODULE_ID        varchar(32)  NOT NULL COMMENT '业务模块ID，等于 APPLICATION_ID 时表示应用本身的文档',
  DOC_TYPE         varchar(16)  NOT NULL COMMENT '文档类型: requirement/tableDesign/workspace/applicationMap/testStats，后续扩展',
  DOC_NAME         varchar(100) DEFAULT NULL COMMENT '文档名称，可变更；单例类型为 NULL',
  DOC_SUMMARY      varchar(200) DEFAULT NULL COMMENT '文档摘要',
  DOC_CONTENT      longtext     COMMENT '文档内容',
  LAST_UPDATOR     varchar(32)  DEFAULT NULL COMMENT '最后更新人',
  LAST_UPDATE_TIME datetime     DEFAULT NULL COMMENT '最后更新时间',
  PRIMARY KEY (DOC_ID),
  KEY ind_app_module (APPLICATION_ID, MODULE_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. 应用级需求文档（F_APPLICATION_INFO.REQUIREMENT_DESC → requirement）
INSERT INTO F_APPLICATION_DOCUMENT
  (DOC_ID, APPLICATION_ID, MODULE_ID, DOC_TYPE, DOC_NAME, DOC_SUMMARY, DOC_CONTENT, LAST_UPDATOR, LAST_UPDATE_TIME)
SELECT MD5(CONCAT_WS('/', APPLICATION_ID, APPLICATION_ID, 'requirement', '')),
       APPLICATION_ID, APPLICATION_ID, 'requirement', NULL,
       LEFT(REQUIREMENT_DESC, 200), REQUIREMENT_DESC, last_updator, LAST_UPDATE_TIME
  FROM F_APPLICATION_INFO
 WHERE REQUIREMENT_DESC IS NOT NULL AND REQUIREMENT_DESC <> '';

-- 3. 模块级需求文档（F_MODULE_INFO.REQUIREMENT_DESC → requirement）
INSERT INTO F_APPLICATION_DOCUMENT
  (DOC_ID, APPLICATION_ID, MODULE_ID, DOC_TYPE, DOC_NAME, DOC_SUMMARY, DOC_CONTENT, LAST_UPDATOR, LAST_UPDATE_TIME)
SELECT MD5(CONCAT_WS('/', APPLICATION_ID, MODULE_ID, 'requirement', '')),
       APPLICATION_ID, MODULE_ID, 'requirement', NULL,
       LEFT(REQUIREMENT_DESC, 200), REQUIREMENT_DESC, last_updator, LAST_UPDATE_TIME
  FROM F_MODULE_INFO
 WHERE REQUIREMENT_DESC IS NOT NULL AND REQUIREMENT_DESC <> '';

-- 4. 模块级 ER 设计（剥离 locodeIde 后非空才插入）
INSERT INTO F_APPLICATION_DOCUMENT
  (DOC_ID, APPLICATION_ID, MODULE_ID, DOC_TYPE, DOC_NAME, DOC_SUMMARY, DOC_CONTENT, LAST_UPDATOR, LAST_UPDATE_TIME)
SELECT MD5(CONCAT_WS('/', APPLICATION_ID, MODULE_ID, 'tableDesign', '')),
       APPLICATION_ID, MODULE_ID, 'tableDesign', NULL,
       NULL, JSON_REMOVE(TABLE_DESIGN_JSON, '$.locodeIde'), last_updator, LAST_UPDATE_TIME
  FROM F_MODULE_INFO
 WHERE TABLE_DESIGN_JSON IS NOT NULL AND TABLE_DESIGN_JSON <> ''
   AND JSON_REMOVE(TABLE_DESIGN_JSON, '$.locodeIde') <> JSON_OBJECT();

-- 5. 应用级工作区状态（_files 模块 locodeIde 剥离 applicationMap/testCenterStats → workspace）
--    若 locodeIde 中没有 fileTree，再从同模块 MODULE_CONFIG 的 legacy 位置补齐
INSERT INTO F_APPLICATION_DOCUMENT
  (DOC_ID, APPLICATION_ID, MODULE_ID, DOC_TYPE, DOC_NAME, DOC_SUMMARY, DOC_CONTENT, LAST_UPDATOR, LAST_UPDATE_TIME)
SELECT MD5(CONCAT_WS('/', APPLICATION_ID, APPLICATION_ID, 'workspace', '')),
       APPLICATION_ID, APPLICATION_ID, 'workspace', NULL,
       NULL,
       JSON_REMOVE(
         IF(JSON_CONTAINS_PATH(TABLE_DESIGN_JSON, 'one', '$.locodeIde.fileTree'),
            JSON_EXTRACT(TABLE_DESIGN_JSON, '$.locodeIde'),
            JSON_SET(IFNULL(JSON_EXTRACT(TABLE_DESIGN_JSON, '$.locodeIde'), JSON_OBJECT()),
                     '$.fileTree',
                     JSON_EXTRACT(MODULE_CONFIG, '$.locodeIde.fileTree'))),
         '$.applicationMap', '$.testCenterStats'),
       last_updator, LAST_UPDATE_TIME
  FROM F_MODULE_INFO
 WHERE MODULE_ID = CONCAT(APPLICATION_ID, '_files')
   AND JSON_CONTAINS_PATH(TABLE_DESIGN_JSON, 'one', '$.locodeIde');

-- 6. 应用级应用地图（_files 模块 locodeIde.applicationMap → applicationMap）
INSERT INTO F_APPLICATION_DOCUMENT
  (DOC_ID, APPLICATION_ID, MODULE_ID, DOC_TYPE, DOC_NAME, DOC_SUMMARY, DOC_CONTENT, LAST_UPDATOR, LAST_UPDATE_TIME)
SELECT MD5(CONCAT_WS('/', APPLICATION_ID, APPLICATION_ID, 'applicationMap', '')),
       APPLICATION_ID, APPLICATION_ID, 'applicationMap', NULL,
       NULL, JSON_EXTRACT(TABLE_DESIGN_JSON, '$.locodeIde.applicationMap'), last_updator, LAST_UPDATE_TIME
  FROM F_MODULE_INFO
 WHERE MODULE_ID = CONCAT(APPLICATION_ID, '_files')
   AND JSON_CONTAINS_PATH(TABLE_DESIGN_JSON, 'one', '$.locodeIde.applicationMap');

-- 7. 应用级测试中心统计索引（_files 模块 locodeIde.testCenterStats → testStats）
INSERT INTO F_APPLICATION_DOCUMENT
  (DOC_ID, APPLICATION_ID, MODULE_ID, DOC_TYPE, DOC_NAME, DOC_SUMMARY, DOC_CONTENT, LAST_UPDATOR, LAST_UPDATE_TIME)
SELECT MD5(CONCAT_WS('/', APPLICATION_ID, APPLICATION_ID, 'testStats', '')),
       APPLICATION_ID, APPLICATION_ID, 'testStats', NULL,
       NULL, JSON_EXTRACT(TABLE_DESIGN_JSON, '$.locodeIde.testCenterStats'), last_updator, LAST_UPDATE_TIME
  FROM F_MODULE_INFO
 WHERE MODULE_ID = CONCAT(APPLICATION_ID, '_files')
   AND JSON_CONTAINS_PATH(TABLE_DESIGN_JSON, 'one', '$.locodeIde.testCenterStats');

-- 7.1 约定修正：应用级文档由 MODULE_ID='' 改为 MODULE_ID=APPLICATION_ID。
--     已按旧约定迁移过的库执行下面语句修正（重算 DOC_ID）；全新迁移执行结果为 0 行，无副作用。
UPDATE F_APPLICATION_DOCUMENT
   SET DOC_ID = MD5(CONCAT_WS('/', APPLICATION_ID, APPLICATION_ID, DOC_TYPE, '')),
       MODULE_ID = APPLICATION_ID
 WHERE MODULE_ID = '';

-- 8. 可选：清理 _files 模块 MODULE_CONFIG 中的 legacy 文件树（前端回退代码删除后执行）
-- UPDATE F_MODULE_INFO
--    SET MODULE_CONFIG = JSON_REMOVE(MODULE_CONFIG, '$.locodeIde.fileTree')
--  WHERE MODULE_ID = CONCAT(APPLICATION_ID, '_files')
--    AND JSON_CONTAINS_PATH(MODULE_CONFIG, 'one', '$.locodeIde.fileTree');

-- 9. 旧列废弃（代码稳定运行一个版本周期后再执行）
-- ALTER TABLE F_APPLICATION_INFO DROP COLUMN REQUIREMENT_DESC;
-- ALTER TABLE F_MODULE_INFO DROP COLUMN REQUIREMENT_DESC, DROP COLUMN TABLE_DESIGN_JSON;
```

> 演练检查清单：① 迁移前后 `SELECT COUNT(*)` 对比各 docType 行数与源表非空行数；② 抽查 `workspace` 文档的 `fileTree`/`revision` 与源 JSON 一致；③ 存在重复 `(APPLICATION_ID, MODULE_ID)` 命名模块时 MD5 主键不会冲突（模块 ID 本身唯一）。

---

## 8. 执行记录

### 阶段 0 — 基座（已完成，2026-09-07）

- [x] 迁移脚本 `document/sql/p9_create_f_application_document.sql`（建表 + 5 类文档迁移 + 7.1 约定修正 UPDATE + 可选清理/旧列废弃备用语句），**已在开发库执行**（用户执行）。
- [x] 新增 `ApplicationDocument` PO / `ApplicationDocumentDao` / `ApplicationDocumentManager(Impl)` / `ApplicationDocumentController`（`/app/document` 六个端点）。
- [x] 约定变更：应用级文档 `MODULE_ID = APPLICATION_ID`（原空串方案废弃，SQL 含 7.1 修正语句）；`DOC_ID` 确定性主键 `Md5Encoder.encode(UTF-8)` 与 MySQL `MD5()` 同为小写 hex，口径一致。
- [x] 验证：`mvn -o -q -f locode-platform-core/pom.xml compile -DskipTests` 通过（exit=0）。
- 提交：`8b09615ba`（PO 新增）、`3ab096b74`（四层结构 + 约定变更）。

### 阶段 1 — 存储改道与 WorkspaceSync 重新设计（已完成，2026-09-07）

- [x] 后端：旧 5 端点删除；`WorkspaceSyncManagerImpl` 存储通道重写为 `workspace` 文档（LockedWorkspace 简化为文档行 + insert-or-lock-update）；新增 `GET/PUT /app/workspace/{appId}/fileTree` 语义端点；`ApplicationMapManager(Impl)` 抽离（applicationMap 文档行 + 乐观 revision）；`publishModuleTables` 改读 tableDesign 文档 + `TableDesignJsonUtils` 静态解析；模块删除级联清理文档；`WorkspaceSyncConflictException` 删除（冲突负载改放 `ObjectException.objectData`，HTTP 409 语义不变）；废弃 `updateModuleDesignDoc` 删除；ModuleInfoDao/ApplicationInfoDao 专用 SQL 删除。
- [x] 前端：`database-resources.ts` 三处切到 `/app/document/*`（清空改 DELETE）；`synced-vfs.ts` v1 路径切到 fileTree 端点并删除报文合并/legacy 回退/死代码约 300 行；`application-swagger.ts`、`test-center/storage.ts` 同步切换。
- [x] 追加：应用地图 schema v1 代码全量清除（数据库确认无 v1 存量），后端只留 v2 校验，前端删除 legacy 检测/重建视图/`replaceLegacy`。
- [x] 验证：`mvn test -DskipTests=false` 后端 applicationMap 13→11 用例通过；前端 locode-shell 413/413、applications 125/125、test-center storage 12/12、application-map 两包 18+99 通过（test-center workbench 16 个失败已用 HEAD 代码验证为存量问题，与本次无关）。
- 提交：`61f26c372`（后端）、`0a5dccc5d`（前端）、`1961240fb`（v1 清除）。

### 阶段 2 — 导入导出与版本（已完成，2026-09-08）

- [x] 文档寻址改为 docId：`GET/DELETE /app/document/id/{docId}`；`list` 端点支持 `moduleId`/`docType` 过滤；`PUT` 保留元组 upsert（服务端算 docId）。
- [x] `requirement`/`tableDesign` 支持 `DOC_NAME` 多文档；`workspace`/`applicationMap`/`testStats` 单例强制无名（manager 层归一）。
- [x] 版本仓库目录结构调整：应用/模块统一 `documents/` 目录，默认文档 `{docType}.{md|json}`，命名文档 `{docType}.{docId}.{md|json}`（docId 为文件身份，按 docId 更新）。
- [x] 导出覆盖 `requirement`/`tableDesign`/`applicationMap`（`workspace`/`testStats` 环境相关不迁移）；补齐模块级设计文档导入缺口 + 旧包 `requirement.md`/`tableDesign.json` 兼容。
- [x] `GitObjectVersion` D/T 路径迁移 `documents/`；`GitVersionServiceImpl.exportModuleLevelContent` 实现 D/T 单对象提交（此前未实现）。
- [x] `exportApplicationInfo` 改用 `listModulesByApp`（不再加载设计大字段）；删除 `listModulesWithDesignByApp`；跨环境导入时 docId 段作为初始 docName 重建。
- [x] 验证：platform-core / background-apis 编译通过；applicationMap 11 用例通过。
- 提交：`ea23a054a`。

### 阶段 3 — 清理（已完成，2026-09-08）

- [x] PO 移除三个字段：`ApplicationInfo.requirementDesc`、`ModuleInfo.requirementDesc/tableDesignJson` 及 `extraReferenceTables/extraReferenceRelations` 实例方法（解析逻辑在 `TableDesignJsonUtils`）。
- [x] 导入路径兼容：PO 字段删除后，导入改从原始 JSON 读 `requirementDesc`/`tableDesignJson` 转存文档表（导出包格式不变）；modules.json 导出移除字段排除过滤器。
- [x] 模块列表 VO 增加 `requirementSummary`（`ModuleManagerImpl.listModulesByApp` 关联文档表填充），前端 `scanner.ts` 改读新字段。
- [x] `document/createTables.sql`、`locode-background-apis/src/test/resources/schema.sql` 删除旧列并新增 `F_APPLICATION_DOCUMENT` 建表语句。
- [x] 验证：后端全量回归 **784 用例全部通过**；application-map 插件 99 用例通过。
- 提交：`dc593cc9a`。

**追加修正（2026-09-08）**：`ModuleInfo.requirementSummary` 瞬态字段已撤销——应用地图菜单节点描述改用模块行自带的 `moduleDesc`（列表接口必返、不依赖需求文档是否存在），scanner 回退链为 `moduleDesc → remark → description`；`ApplicationDocumentManager.mapModuleRequirementSummaries` 一并删除。提交：见下。

**遗留事项**：① 数据库旧列（`F_APPLICATION_INFO.REQUIREMENT_DESC`、`F_MODULE_INFO.REQUIREMENT_DESC/TABLE_DESIGN_JSON`）按决议保留一个版本周期后用 `p9` 脚本第 9 步 DROP；② test-center workbench 16 个测试失败为存量问题（已用 HEAD 代码验证），与本重构无关；③ vendor bridge/web-ui 等 dist 类型过期（`LocodeAgentPanel.tsx` 引用新版导出的类型错误），建议在有网络时对 vendor 链完整 `pnpm install && build`，不影响页面启动。

**白屏事故复盘（2026-09-08）**：preview 白屏根因是 v1 清理时把 `@shenbi/application-map` 的 `isLegacyApplicationMapState`/`validateApplicationMapGraphForVersion`/`ApplicationMapAnyGraph/AnyState` 一并删除，而 vendor `locode-mcp`（MCP 工件服务，随前端 bundle 加载）仍引用它们，浏览器端模块求值失败导致应用启动即崩溃。教训：**清理共享包导出前必须全库（含 vendor）扫描引用方**。处置：按"不需要 v1 只读兼容层"的决议，精确清除 vendor 侧 v1 依赖（守卫改 `schemaVersion !== APPLICATION_MAP_SCHEMA_VERSION`、Any 类型收敛为 v2 类型、删除 v1 分支与 v1 形态处理），locode-mcp 与 locode-bridge dist 已重建，页面恢复。提交：`e852118a8`。

---

## 9. 复盘（2026-09-08）

### 整改到位确认

1. **存储迁移无遗漏**：全库扫描确认 `requirementDesc`/`tableDesignJson` 在后端代码与前端源码中零残留（仅存于迁移 SQL 的源列引用和本计划文档）；`locodeIde` 仅保留在导入兼容解析处（旧包格式需要）。
2. **并发锁模型一致**：所有"读-合并-写"路径（workspace commit/setMode/fileTree、applicationMap 保存/基线）统一走 `lockDocument` 的 insert-or-lock-update 通道，锁粒度按 docType 分离；只读路径不加锁。
3. **接口语义统一**：读/删按 docId 寻址，写按元组 upsert（服务端算 docId），列举用 list + 过滤；权限模型与既有端点一致（读=租户成员，写=开发者）。
4. **导入导出闭环**：三类设计文档（requirement/tableDesign/applicationMap）在 JSON 导入导出与 Git 版本仓库（`documents/` 目录）双向闭环；环境相关的 workspace/testStats 明确不迁移；Git D/T 单对象提交从"未实现"补齐。
5. **验证充分**：后端全量回归 784 用例通过；前端 locode-shell 413、applications 125、test-center storage 12、application-map 两包 18+99 通过。

### 复查中修复的问题（保持简洁与一致性）

1. `ApplicationDocumentDao.getDocument` 元组查询方法在 docId 寻址落地后无人使用，已删除——DAO 只保留按主键与按应用的查询。
2. `listDocumentSummaries` 原先原地 `setDocContent(null)` 修改 DAO 返回实体，改为返回不含内容的副本，消除对持久化实体的隐式写。
3. 文档删除的操作日志与保存共用"保存设计文档"文案，已按 method 区分。
4. `exportApplicationInfo` 中遗留的未使用 `json` 局部变量（历史死代码）已删除。
5. i18n 废弃消息键已清理（2026-09-08 执行）：`workspace_module_not_found`、`workspace_sync_v2_required`、`application_map_schema_conflict`、`application_map_schema_version_unsupported`、`application_map_module_mismatch` 从中英文 properties 删除；`application_map_schema_version_invalid` 文案随只接受 v2 更新为"schemaVersion 必须是 2"。

### 可选的后续改进（不阻塞，按需进行）

1. **数据库旧列 DROP**：按决议保留一个版本周期后执行 `p9` 第 9 步。
2. **文档审计字段**：`F_APPLICATION_DOCUMENT` 只有 last_updator/last_update_time，若需要创建人/创建时间审计可补充（PO + DDL + 迁移脚本小改）。
3. **多文档前端**：`docName` 命名文档暂无前端页面，需要时按 `list + GET /id/{docId}` 模式接入，后端已就绪。

---

## 10. 多文档列表化演进（2026-09-08 起）

背景：`requirement`/`tableDesign` 从"模块一份默认文档"演进为"模块可多份命名文档"，前端以列表展示后按 docId 打开。

### 已完成（本步）

1. **迁移脚本命名**（`p9` 第 2-4 步重写 + 新增 7.2 幂等修正）：`requirement`/`tableDesign` 的 `DOC_NAME` 取属主名（模块文档→`MODULE_NAME`，应用文档→`APP_NAME`），`DOC_ID` 按含名口径 `MD5(app/module/type/name)` 计算；单例类型（workspace/applicationMap/testStats）保持 NULL。已按旧口径（DOC_NAME IS NULL）迁移的库执行 7.2 两条 UPDATE 修正。
2. **默认解析规则**（`ApplicationDocumentManagerImpl.resolveDocId`，过渡期保住现有前端不破）：docName 省略时——该类型仅一份文档则用之；多份时取无名默认文档；多份命名文档且无无名文档则报 400 歧义（提示用 docName/docId 指定）。
3. **发布语义**：`TableStructManagerImpl.publishModuleTables` 改为合并模块下**全部** tableDesign 文档的表与关联（改用 `ApplicationDocumentDao.listDocuments` 直查，不新增 manager 方法）。
4. **导入命名一致**：`importModuleDesignDocuments` 转存时 `DOC_NAME` 取模块名，应用需求文档取应用名（与迁移口径一致）。
5. 验证：platform-core 编译通过，applicationMap 11 用例通过。

### 待做（后续步骤）

1. **前端 tableDesign 列表化**：database-er/database-resources 从"模块=单设计"改为"列表（`GET /app/document/list/{appId}?moduleId=&docType=tableDesign`）+ 按 docId 打开（`GET /app/document/id/{docId}`）"；写/删同步改为 docId 寻址。
2. 已知边界：Git 单对象提交（D/T 类型）按默认文档路径 `documents/{docType}.{ext}` 读写，多命名文档场景的版本管理需后续按 docId 扩展。

---

## 11. tableDesign 列表 UI——信息收集（暂缓实施，供综合评估）

> 历史分析说明（2026-10-01）：本节的旧 REST 转发读写链已移除。现行表结构文件走普通 VFS，以 docId 寻址并使用版本/CAS 保护；扫描仅更新结构上下文与缓存。现行实现与验证见 [数据库设计代码梳理与简化记录](../../../metadata/process/20261001-database-design-simplification.md)，下文保留当时分析记录。

> 状态：仅收集信息与决策点，**暂不实施**，待统一评估后再定方案。

### 11.1 现状链路（前端，"模块=单设计"假设所在）

1. **入口与列表**：`database-er` 插件（`packages/editor-plugins/database-er`）在活动栏"数据库"挂主面板 `DatabaseSidebarPanel`（src/panels/DatabaseSidebarPanel.tsx），列出数据库资源（`DatabaseResourceListItem`，每个资源对应资源模块 `{appId}_{serviceId}`）。资源条目高亮逻辑在 `:112-128`（`activeDatabaseId === serviceId` 或 `endsWith('_'+serviceId)`）。
2. **画布状态**：`src/store.ts` 以 `fileId` 为键管理 ER 文档（`activeDatabaseId`、`documentsByFileId`、`setDocument/removeDocument`）——fileId 即资源标识，**隐含"一资源一文档"**。
3. **读写链路**：`ErCanvas.tsx` 保存布局 → 命令 `locode.database.persistTableDesign` → `apps/locode-shell/src/locode/database-resource-host.ts`（约 12 处调用 `api.readResourceTableDesign/writeResourceTableDesign`，绑定于 `database-resources.ts:4115-4116`）→ `readLocodeDatabaseResourceTableDesign`（GET 元组读）/`writeLocodeDatabaseResourceTableDesign`（PUT /app/document）。
4. **文档装配**：`database-resource-host.ts:1222 readSchemaBundleFromModuleTableDesign` 把 tableDesign 文档装配成 `schemaBundle + DatabaseERDocument`；每份设计文档自包含（resource 信息 + graph），**多份设计 = 同一数据库的多个 ER 视图**，不是多个数据库。
5. **资源模块同步**：`syncLocodeDatabaseResourceModules`（database-resources.ts）按资源清单自动建/删资源模块；删模块前 `clearLocodeModuleTableDesign`（已改为 list + 按 docId 删）。

### 11.2 已就绪的后端能力

- `GET /app/document/list/{appId}?moduleId=&docType=tableDesign`：模块设计文档摘要列表（docId/docName/docSummary/lastUpdator/lastUpdateTime，不含内容）。
- `GET /app/document/{docId}` / `PUT /app/document`（docId 更新）/ `DELETE /app/document/{docId}` / `POST /app/document`（新增命名文档，409 冲突）。
- 默认解析（`resolveDocId`）：单文档直取、多文档取无名、歧义报 400——过渡期老链路（元组读写）在"每模块一份"下行为不变。
- 发布合并：publishModuleTables 已按模块全部 tableDesign 文档取并集。
- 迁移/导入命名口径一致（DOC_NAME = 属主名）。

### 11.3 待决策问题

1. **列表挂载范围**：仅数据库资源下挂设计文档列表（改动集中在 DatabaseSidebarPanel + 读写链路），还是业务模块也要有设计文档入口（需要新的导航/页面）？
2. **默认打开行为**：进入资源时——单文档直接打开（现状）；多文档时展示列表？还是默认打开最近使用的一份（需要 per-resource 的"最近打开"记忆，存 localStorage 还是后端）？
3. **多文档的语义边界**：多份 tableDesign 是"同一数据库的不同 ER 视图/子集"（发布并集语义已按此实现），是否允许出现"同名表在不同文档中定义不同"的冲突？发布时是否需要冲突检测？
4. **store 键改造**：`useDatabaseErStore` 的 fileId 键如何从"资源 id"演进为"资源 id + docId"？activeDatabaseId 与资源条目高亮逻辑（`endsWith('_'+serviceId)`）如何兼容？
5. **新建/重命名/删除文档的交互**：列表内操作（重命名改 docName 走 PUT docId？注意 docName 变更不改变 docId 语义——当前 docId 创建时算定，改名不会换 id，与版本仓库 docId 文件身份一致）。
6. **Git 版本管理**：D/T 单对象提交目前按默认文档路径，多文档后是否需要"选择目标文档"或仅作用于默认文档？

### 11.4 初步步骤草案（未定稿）

1. `database-resources.ts`：新增 `listLocodeDatabaseResourceTableDesigns`（调 list 端点）与 docId 版 read/write/delete；保留元组读作兼容。
2. `database-resource-host.ts`：`readSchemaBundleFromModuleTableDesign` 等 12 处调用点按 docId 参数化；persist 命令携带 docId。
3. `DatabaseSidebarPanel`：资源条目下展开设计文档子列表（新建/重命名/删除操作），点击子项按 docId 打开画布。
4. `store.ts`：文档键从 fileId 演进为 fileId+docId（或 docId 主键、资源反向索引），高亮逻辑同步。
5. `ErCanvas.tsx`：persist 流程携带 docId；列表切换时画布重载。
6. 测试：database-resources.test.ts 增补多文档场景；SidebarPanel 列表交互测试。

### 接口收敛（2026-09-08 完成）

`ApplicationDocumentController` 写/删接口按决议重构：`POST /app/document` 新增（body 为 ApplicationDocument，元组身份冲突报 409）、`PUT /app/document` 修改（docId 存在按 id 更新否则按元组 upsert）、`DELETE /app/document/{docId}`；`GET /app/document/id/{docId}` 改为 `GET /app/document/{docId}`；旧两个 PUT 元组端点与两个 DELETE 元组端点删除。GET 面（list、两个元组读）保留。Manager 配套：`createDocument`（409 冲突）、`saveDocument`/`updateDocumentByDocId` 返回文档行。前端写路径同步切换（database-resources 写 ER 设计/删模块清空、test-center 写统计），读路径零改动。验证：后端编译通过，locode-shell 413/413、test-center storage 12/12 通过。
