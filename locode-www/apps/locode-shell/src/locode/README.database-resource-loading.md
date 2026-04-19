# 数据库资源加载读侧维护说明

这份文档只覆盖数据库资源的**加载读侧**，不覆盖资源创建/绑定/解绑、表编辑/发布等写链路。

目标是把当前实现讲清楚：从 UI 触发，到 host command，到真实请求，到标准化模型，到 compare 与画布消费。后续改接口、改类型、改 Diff 逻辑时，先看这份文档。

关联实现：

- host 命令与缓存编排：[database-resource-host.ts](./database-resource-host.ts)
- 接口请求与 DTO 归一化：[database-resources.ts](./database-resources.ts)
- 主 compare 与状态计算：[compare.ts](../../../../packages/editor-plugins/database-er/src/compare.ts)
- 画布加载与后台 Diff 触发：[ErCanvas.tsx](../../../../packages/editor-plugins/database-er/src/components/ErCanvas.tsx)
- 资源侧边栏加载入口：[DatabaseSidebarPanel.tsx](../../../../packages/editor-plugins/database-er/src/panels/DatabaseSidebarPanel.tsx)

## 1. 加载入口与职责分层

| 层级 | 入口/文件 | 当前职责 |
| --- | --- | --- |
| UI 入口 | `DatabaseSidebarPanel`、`ErCanvas` | 打开资源、触发首开 hydration、触发手动 Diff、消费 compare 结果 |
| host command | `locode.database.openResourceDraft`、`locode.database.enqueueDiffScan`、`locode.database.readCachedSchemaBundle` | 把 UI 和宿主读链路隔离开，不让插件直接碰 `LocodeApiClient` |
| host 编排 | `database-resource-host.ts` | 资源解析、内部 `.db` 草稿复用、shallow/authoritative 缓存、后台任务、去重、防抖 |
| adapter / request | `database-resources.ts` | 发真实请求、把后端返回体归一到三层快照、计算物理漂移 |
| compare / UI 模型 | `compare.ts`、`types.ts` | 计算主 Diff、生成画布可消费状态、区分草稿差异和真实库漂移 |

当前固定边界：

- UI 只通过 host command 取数据，不直接调用后端接口。
- host 层负责“打开草稿”和“后台慢扫描”的编排。
- adapter 层负责“原始接口返回体 -> 标准化快照”，compare 不直接吃接口 DTO。
- 主 compare 固定为 `draft vs metadata`。
- 真实数据库 `physical` 只参与 `PhysicalDriftResult`，不混进主 compare 计数。

## 2. 请求顺序与时序图

### 2.1 首开轻量链路

用途：尽快打开资源 tab，不把首屏卡在慢扫描上。

```mermaid
sequenceDiagram
  participant UI as DatabaseSidebarPanel / ErCanvas
  participant Host as openResourceDraft
  participant Draft as 内部.db草稿
  participant API as database-resources

  UI->>Host: locode.database.openResourceDraft(fileId/resource, openTab?)
  Host->>Host: resolveResourceForDraft()
  Host->>Draft: ensureLocodeDatabaseResourceDraft()
  Host->>API: readShallowSchemaBundleOnce()
  API->>API: GET /res/meta/database/{databaseId}
  API-->>Host: shallow PhysicalDatabaseSnapshot
  Host->>Host: createShallowSchemaBundle()
  Host-->>UI: { document, schemaBundle?, schemaBundleSource, scanError? }
  UI->>UI: syncDocumentWithSchemaBundle()
  UI->>UI: compareDatabaseSchemas(document, metadata, { draftSnapshot, physicalDrift })
```

首开轻量链路的关键点：

- 只读真实表列表，不逐表拉真实列详情。
- `schemaBundle` 来自 shallow 缓存时，`draft` 和 `metadata` 都是空快照，`physicalDrift` 是 `physical_only` 投影。
- 如果浅读失败，仍然会打开内部 `.db` 草稿，但返回 `scanError`，画布不建立 compare 结果。

### 2.2 后台权威链路

用途：首开后自动启动，或者用户手动点 `Diff` 时启动；读取完整三层数据并刷新 compare。

```mermaid
sequenceDiagram
  participant UI as ErCanvas
  participant Host as enqueueDiffScan
  participant Task as BackgroundTaskStore
  participant API as scanLocodeDatabaseSchemaBundle
  participant Cache as authoritative cache

  UI->>Host: locode.database.enqueueDiffScan(fileId, force?)
  Host->>Host: serviceId 级别去重 / 命中成功缓存直接返回
  Host->>Task: upsertTask(status=running, message=读取真实表)
  Host->>API: scanSchemaBundle(resource, concurrency=4)
  API->>API: GET /res/meta/database/{databaseId}
  API->>API: GET /res/meta/database/{databaseId}/{tableName} (逐表并发)
  API->>API: GET /res/table/list/{databaseId}
  API->>API: GET /res/table/{tableId} (逐表并发)
  API->>API: GET /res/meta/tables/{databaseId}
  API->>API: GET /res/meta/table/{tableId} + GET /res/meta/columns/{tableId} (逐表并发)
  API->>API: createDatabaseSchemaBundle() + computePhysicalDrift()
  API-->>Host: DatabaseSchemaBundle
  Host->>Cache: authoritativeSchemaSuccessReads.set()
  Host->>Task: upsertTask(status=success)
  UI->>Host: locode.database.readCachedSchemaBundle(fileId)
  Host-->>UI: authoritative DatabaseSchemaBundle
  UI->>UI: syncDocumentWithSchemaBundle()
  UI->>UI: compareDatabaseSchemas(document, metadata, { draftSnapshot, physicalDrift })
```

后台权威链路的关键点：

- 三层都读取完整表级详情。
- 并发数固定为 `4`。
- 同一 `serviceId` 在运行中只允许一个任务；重复触发直接复用同一个 Promise。
- 任一阶段有失败，整次 authoritative scan 记为失败，不用半成品覆盖旧缓存。

## 3. 请求目录

### 3.1 真实数据库 physical

| 请求 | 触发阶段 | 用途 | 是否逐表循环 | 失败后的行为 |
| --- | --- | --- | --- | --- |
| `GET /res/meta/database/{databaseId}` | 首开 shallow、后台 authoritative | 读取真实表列表；shallow 阶段只用它建只读投影 | 否 | 首开返回 `scanError`；后台任务标记 error |
| `GET /res/meta/database/{databaseId}/{tableName}` | 仅 authoritative | 读取真实表详情和真实列 | 是 | 整次 authoritative scan 失败，不覆盖旧 bundle |

当前 physical 层约束：

- physical 没有业务 `tableId`，只能按 `tableName` 对齐。
- `PhysicalTableSnapshot.id` 只是前端内部生成的 `${serviceId}:${tableName}`，不能拿它当后端业务 ID。

### 3.2 表设计草稿 draft

| 请求 | 触发阶段 | 用途 | 是否逐表循环 | 失败后的行为 |
| --- | --- | --- | --- | --- |
| `GET /res/table/list/{databaseId}?pageNo=1&pageSize=500` | authoritative | 读取草稿表列表，拿 `tableId/tableName/publishStatus` | 否 | 整次 authoritative scan 失败 |
| `GET /res/table/{tableId}` | authoritative | 读取单表设计详情；列主要从 `metadataJson.columns` 提取 | 是 | 整次 authoritative scan 失败 |

草稿层的特殊点：

- `publishStatus` 来源于列表项，详情没有时会回退列表值。
- `metadataJson.columns` 里没有 `columnName` 的占位行会在归一化时被忽略。

### 3.3 已发布元数据 metadata

| 请求 | 触发阶段 | 用途 | 是否逐表循环 | 失败后的行为 |
| --- | --- | --- | --- | --- |
| `GET /res/meta/tables/{databaseId}?pageNo=1&pageSize=500` | authoritative | 读取元数据表列表，拿 `tableId/tableName` | 否 | 整次 authoritative scan 失败 |
| `GET /res/meta/table/{tableId}` | authoritative | 读取单表元数据详情，例如表名、标题、位置 | 是 | 整次 authoritative scan 失败 |
| `GET /res/meta/columns/{tableId}?tableId={tableId}&pageNo=1&pageSize=500` | authoritative | 读取已发布元数据列详情 | 是 | 整次 authoritative scan 失败 |

metadata 层的特殊点：

- 表对齐优先按 `tableId`，找不到时才按 `UPPER(tableName)` 回退。
- 列对齐固定按 `UPPER(columnName)`。

## 4. 实体与字段词典

### 4.1 三层语义对照

| 业务概念 | 标准化模型 | 当前说明 |
| --- | --- | --- |
| 真实表结构 | `PhysicalDatabaseSnapshot` | 真实数据库当前物理状态 |
| 已发布元数据 | `MetadataDatabaseSnapshot` | 已同步到平台、已生效的表与字段定义 |
| 表设计草稿 | `DraftDatabaseSnapshot` | 表结构设计层/待发布数据 |

主 compare 语义固定为：

- `local = draft`
- `remote/metadata = 已发布元数据`
- `physical = 真实库漂移，不参与主 compare 计数`

因此 `ColumnCompareState.localColumn` 虽然叫 `local`，实际承载的是 **draft 列**，不是 `.db` 文件里的任意本地字段。

### 4.2 核心实体

| 实体 | 来源层 | 关键字段 | 当前用途 | 是否直接参与主 compare |
| --- | --- | --- | --- | --- |
| `DatabaseResourceSummary` | 资源列表接口/绑定记录 | `serviceId/serviceName/dbtype/serviceUrl/serviceDesc/asDefault` | 标识资源、打开草稿、发起扫描 | 否 |
| `DraftTableSnapshot` | `/res/table/list` + `/res/table/{id}` | `id/tableName/tableLabelName/position/columns/publishStatus` | 主 compare 左侧基线 | 是 |
| `MetadataTableSnapshot` | `/res/meta/tables` + `/res/meta/table` + `/res/meta/columns` | `id/tableName/tableLabelName/position/columns` | 主 compare 右侧基线 | 是 |
| `PhysicalTableSnapshot` | `/res/meta/database` + `/res/meta/database/{id}/{tableName}` | `tableName/tableLabelName/tableComment/tableType/columns` | 真实库投影与漂移计算 | 否 |
| `DatabaseSchemaBundle` | host authoritative/shallow 缓存 | `scannedAt/draft/metadata/physical/physicalDrift` | 读侧总包，UI 与 compare 的输入 | 间接 |
| `PhysicalDriftResult` | `metadata vs physical` 计算结果 | `tables/matchedCount/driftedTableCount/driftedColumnCount` | 真实库漂移展示 | 否 |
| `DatabaseCompareResult` | `compareDatabaseSchemas()` | `draftSnapshot/metadataSnapshot/physicalDrift/tables` | 画布颜色、Diff Drawer、摘要计数 | 是 |

### 4.3 容易混淆的字段

| 字段 | 来源 | 含义 | 当前用途 | 是否参与主 compare |
| --- | --- | --- | --- | --- |
| `publishStatus` | 草稿列表/详情 | 草稿发布状态：`S` 已发布、`W` 待发布、`N` 未发布 | 画布徽标、调试判断 | 否 |
| `schemaStatus` | compare 结果映射到显示节点 | 表/列在主 compare 里的结构状态：`synced/local_only/remote_only/different` | 控制节点颜色和操作入口 | 是，属于 compare 输出 |
| `displayStatus` | compare + 删除意图二次计算 | UI 展示态，可能把 `remote_only` 细分成 `remote_missing/deleted_intent` | 控制文案和样式 | 否，属于 compare 输出 |
| `physicalDriftStatus` | `PhysicalDriftResult` | `metadata vs physical` 的表级漂移状态 | 真实库漂移徽标 | 否 |
| `tableId` | draft/metadata 后端接口 | 业务主键；draft 与 metadata 优先按它对齐 | 精确表对齐 | 是，用于 draft vs metadata 表匹配 |
| `tableName` | 三层都有 | 业务表名；physical 只能靠它对齐 | 表匹配、画布标题、API 详情请求 | 是 |
| `type` | 三层标准化字段 | 归一后的列类型字符串，例如 `integer(32)` | 主 compare 和物理漂移都直接比较它 | 是 |
| `fieldType` | physical 原始字段 | 平台标准字段类型，如 `string/integer/datetime` | physical `type` 组装优先源 | 否，只有归一前使用 |
| `columnType` | 原始接口字段 | 数据库原始类型，如 `VARCHAR/DATETIME` | draft/metadata/physical 的 `type` 组装源之一 | 否，只有归一前使用 |
| `mandatory/notNull` | 原始接口字段 / 标准化字段 | 是否必填/非空 | compare 比较约束差异 | 是，归一后比较 `notNull` |
| `fieldLabelName/columnComment/comment` | 原始接口字段 / 标准化字段 | 列中文名/注释/最终 compare 注释字段 | compare 比较 `comment` | 是，归一后比较 `comment` |

### 4.4 字段归一化映射表

#### `DraftColumnSnapshot`（表设计草稿）

来源：`/res/table/{tableId}` 的 `metadataJson.columns`，若没有则回退 `tableInfo.columns`，再回退 `value.columns`

| 标准字段 | 读取规则 |
| --- | --- |
| `name` | `columnName -> name` |
| `type` | `formatColumnType(value)`，优先 `columnType -> fieldType -> type` |
| `isPrimaryKey` | `primaryKey -> isPrimaryKey` |
| `isForeignKey` | `foreignKey -> isForeignKey` |
| `comment` | `columnComment -> fieldLabelName -> comment` |
| `notNull` | `mandatory -> notNull -> isNotNull` |
| `autoIncrement` | `autoIncrement -> isAutoIncrement` |
| `defaultValue` | `defaultValue` |

#### `MetadataColumnSnapshot`（已发布元数据）

来源：`/res/meta/columns/{tableId}`

| 标准字段 | 读取规则 |
| --- | --- |
| `name` | `columnName -> name` |
| `type` | `formatColumnType(value)`，优先 `columnType -> fieldType -> type` |
| `isPrimaryKey` | `primaryKey -> isPrimaryKey` |
| `isForeignKey` | `foreignKey -> isForeignKey` |
| `comment` | `columnComment -> fieldLabelName -> comment` |
| `notNull` | `mandatory -> notNull -> isNotNull` |
| `autoIncrement` | `autoIncrement -> isAutoIncrement` |
| `defaultValue` | `defaultValue` |

#### `PhysicalColumnSnapshot`（真实数据库）

来源：`/res/meta/database/{databaseId}/{tableName}`

| 标准字段 | 读取规则 |
| --- | --- |
| `name` | `columnName -> propertyName -> name` |
| `type` | `formatColumnType(value, { preferFieldType: true })`，优先 `fieldType -> type -> columnType` |
| `fieldType` | `fieldType -> type` |
| `columnType` | `columnType` |
| `maxLength` | `maxLength -> columnLength -> column_length` |
| `scale` | `scale` |
| `columnComment` | `columnComment -> comment` |
| `fieldLabelName` | `fieldLabelName` |
| `propertyName` | `propertyName` |
| `lazyFetch` | `lazyFetch -> isLazyFetch` |
| `comment` | `fieldLabelName -> columnComment -> comment` |
| `isPrimaryKey` | `primaryKey -> isPrimaryKey` |
| `notNull` | `mandatory -> notNull -> isNotNull` |
| `defaultValue` | `defaultValue` |

#### `formatColumnType()` 规则

`formatColumnType()` 是当前最容易改坏 compare 的地方，规则固定如下：

1. 先取显式类型字符串。
   - draft / metadata：`columnType -> fieldType -> type`
   - physical：`fieldType -> type -> columnType`
2. 如果显式类型已经包含 `(`，直接原样返回。
3. 否则尝试读取长度和精度：
   - `maxLength -> columnLength -> column_length`
   - `scale`
4. `maxLength` 无值或小于等于 0 时，返回裸类型。
5. `scale > 0` 时，拼成 `type(maxLength,scale)`。
6. 否则拼成 `type(maxLength)`。

这意味着：

- 同一列若一边是 `integer(32,1)`、另一边是 `integer(32)`，主 compare 会判 `type` 不同。
- physical 层更偏向平台标准类型；draft/metadata 更偏向原始数据库类型。

### 4.5 compare 实际比较哪些字段

#### 主 compare：`draft vs metadata`

`compare.ts` 当前逐列比较以下字段：

- `name`
- `type`
- `isPrimaryKey`
- `isForeignKey`
- `notNull`
- `autoIncrement`
- `defaultValue`
- `comment`

#### 真实库漂移：`metadata vs physical`

物理漂移比较字段与主 compare 保持同一组：

- `name`
- `type`
- `isPrimaryKey`
- `isForeignKey`
- `notNull`
- `autoIncrement`
- `defaultValue`
- `comment`

## 5. 修改指北

| 修改目标 | 主要文件 | 什么时候改这里 |
| --- | --- | --- |
| 改打开资源顺序、内部 `.db` 草稿复用、首开 shallow 逻辑 | [database-resource-host.ts](./database-resource-host.ts) | UI 命令入口没变，但打开/缓存/任务行为要变 |
| 改真实请求、并发、失败策略、字段归一化 | [database-resources.ts](./database-resources.ts) | 后端接口字段变了，或要新增/修正 DTO 映射 |
| 改主 Diff 语义、黄色/灰色状态、字段判等 | [compare.ts](../../../../packages/editor-plugins/database-er/src/compare.ts) | 已发布为什么还是黄、哪些字段算不同、physical drift 怎么算 |
| 改画布首开自动 Diff、读取缓存 bundle、UI 刷新时机 | [ErCanvas.tsx](../../../../packages/editor-plugins/database-er/src/components/ErCanvas.tsx) | 背景任务完成后怎么刷新画布、何时自动触发 Diff |
| 改资源打开入口、侧边栏联动 | [DatabaseSidebarPanel.tsx](../../../../packages/editor-plugins/database-er/src/panels/DatabaseSidebarPanel.tsx) | 从列表打开资源时需要调整 hydration/compare 行为 |

排查建议：

1. 先判断问题属于哪一层：`draft / metadata / physical / compare / UI`
2. 如果控制台里看到“已发布但仍有差异”，先查 `compare.ts` 的字段比较，再回看 `database-resources.ts` 的归一化
3. 如果页面一进来请求次数异常，先查 `database-resource-host.ts` 的缓存和 inflight 去重
4. 如果 tab 打开了但画布没刷新，先查 `ErCanvas.tsx` 里 `hydrateResourceDraft()` 与 `enqueueResourceDiffScan()`

## 6. 当前默认行为与限制

- 首开资源时，先做 shallow physical 读取，再后台全量 authoritative 扫描。
- 同一 `serviceId` 的 Diff 任务会去重，运行中重复触发直接复用。
- authoritative 成功后会覆盖 shallow 成功缓存。
- authoritative 任一阶段失败时，不用半成品覆盖旧 bundle。
- 真接口模式当前禁写：新建表、保存编辑、同步、发布等入口仅保留只读语义或提示。
- 内部 `.db` 文件仍然存在，但只承载编辑器私有稿：
  - 文件名与资源绑定
  - 画布位置、分组、视口等本地状态
  - 当前显示基线同步结果
- `.db` 文件不是业务真相来源；业务真相以后端三层快照为准。

