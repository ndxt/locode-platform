# 数据库资源加载读侧维护说明

这份文档覆盖数据库资源在前端的**读侧链路**，重点说明：

- UI 如何打开数据库资源
- host command 如何组织 shallow / authoritative 读取
- 三层快照如何标准化
- 当前 `ER` 画布到底按哪两层数据上色
- 数据预览和“同步到元数据”按钮分别依赖什么

不展开资源创建/绑定/解绑等流程，只在必要处提到和读侧直接相关的接口。

关联实现：

- host 命令与缓存编排：[database-resource-host.ts](./database-resource-host.ts)
- 接口请求与 DTO 归一化：[database-resources.ts](./database-resources.ts)
- 主 compare 与显示投影：[compare.ts](../../../../packages/editor-plugins/database-er/src/compare.ts)
- schema bundle 同步到 `.db` 文档：[adapters.ts](../../../../packages/editor-plugins/database-er/src/adapters.ts)
- 画布加载、Diff、数据预览、同步按钮：[ErCanvas.tsx](../../../../packages/editor-plugins/database-er/src/components/ErCanvas.tsx)
- 表抽屉：[TableManager.tsx](../../../../packages/editor-plugins/database-er/src/panels/TableManager.tsx)

## 1. 当前固定边界

当前实现有几个固定约束，改逻辑前先确认是不是要动这些边界：

- UI 不直接调用后端接口，只通过 host command。
- host 层负责：
  - 打开隐藏 `.db` 草稿文件
  - 复用 shallow / authoritative 缓存
  - 发起后台权威扫描
  - 暴露数据预览和 `syncTables` 命令
- adapter 层负责把后端返回体归一成三层快照：
  - `DraftDatabaseSnapshot`
  - `MetadataDatabaseSnapshot`
  - `PhysicalDatabaseSnapshot`
- 主 compare 已固定为：`physical vs metadata`
- `draft` 不再决定主 compare 状态，只保留辅助信息：
  - `publishStatus`
  - `hasDraftTable`
  - `.db` 里本地视口、分组、节点位置等编辑器私有状态
- 画布节点基线固定优先级：
  - 先用 `metadata`
  - 没有元数据时退到 `physical`
  - 两者都没有时才退到 `draft`

因此现在页面主色语义是：

- 蓝色：真实库和元数据一致
- 橙色：真实库和元数据都存在，但结构不同
- 灰色：只存在于一边，未对齐

草稿是否存在，不再把节点变成绿色。

## 2. 加载入口与职责分层

| 层级              | 入口/文件                                                                                                                                                                       | 当前职责                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| UI 入口           | `DatabaseSidebarPanel`、`ErCanvas`                                                                                                                                              | 打开资源、触发首开 hydration、触发手动 Diff、消费 compare 结果 |
| host command      | `locode.database.openResourceDraft`、`locode.database.enqueueDiffScan`、`locode.database.readCachedSchemaBundle`、`locode.database.readTableData`、`locode.database.syncTables` | 隔离 UI 与后端调用                                             |
| host 编排         | `database-resource-host.ts`                                                                                                                                                     | 资源解析、隐藏 `.db` 草稿复用、缓存、后台任务、去重            |
| adapter / request | `database-resources.ts`                                                                                                                                                         | 发真实请求、归一化三层快照、计算 `physicalDrift`               |
| compare / UI 模型 | `compare.ts`、`types.ts`                                                                                                                                                        | 计算主 compare、生成画布展示节点和抽屉状态                     |

## 3. 请求顺序与时序图

### 3.1 首开轻量链路

用途：尽快打开资源 tab，不把首屏卡在完整扫描上。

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

- shallow 阶段只读取真实表列表，不逐表读取真实列详情。
- shallow bundle 里：
  - `physical` 有数据
  - `metadata` 为空
  - `draft` 为空
  - `physicalDrift` 全部表现为 `physical_only`
- 即使浅读失败，也仍然打开隐藏 `.db` 草稿，只是返回 `scanError`。

### 3.2 后台权威链路

用途：首开后自动触发，或者用户点击 `Diff` 时触发；读取完整三层数据并刷新 compare。

```mermaid
sequenceDiagram
  participant UI as ErCanvas
  participant Host as enqueueDiffScan
  participant Task as BackgroundTaskStore
  participant API as scanLocodeDatabaseSchemaBundle
  participant Cache as authoritative cache

  UI->>Host: locode.database.enqueueDiffScan(fileId, force?)
  Host->>Host: serviceId 级别去重 / 命中成功缓存直接返回
  Host->>Task: upsertTask(status=running)
  Host->>API: scanSchemaBundle(resource, concurrency=4, refreshMetadata=force)
  API->>API: GET /res/meta/database/{databaseId}
  API->>API: GET /res/meta/database/{databaseId}/{tableName} (逐表并发)
  API->>API: GET /res/table/list/{databaseId}
  API->>API: GET /res/table/{tableId} (逐表并发)
  API->>API: GET /res/meta/tables/{databaseId}
  API->>API: GET /res/meta/table/{tableId}
  API->>API: GET /res/meta/columns/{tableId}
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
- 同一 `serviceId` 的扫描任务在运行中只允许一个。
- 普通 Diff 运行中收到 `force=true` 时，强制扫描会等待当前扫描结束后重新排队，不复用旧结果。
- `refreshSchemaBundle=true` 或 `force=true` 时，会按 `resourceId` 清除元数据表清单与字段 schema 缓存，确保外部 MCP 发布/同步后重新读取后端权威状态。
- 任一阶段失败，整次 authoritative scan 失败，不用半成品覆盖旧缓存。

## 4. 请求目录

### 4.1 真实数据库 physical

| 请求                                              | 触发阶段               | 用途                 | 是否逐表循环 |
| ------------------------------------------------- | ---------------------- | -------------------- | ------------ |
| `GET /res/meta/database/{databaseId}`             | shallow、authoritative | 读取真实表列表       | 否           |
| `GET /res/meta/database/{databaseId}/{tableName}` | authoritative          | 读取真实表详情与字段 | 是           |

当前 physical 层约束：

- physical 没有业务 `tableId`，只能按 `tableName` 对齐。
- `PhysicalTableSnapshot.id` 只是前端内部 ID：`${serviceId}:${tableName}`。

### 4.2 表设计草稿 draft

| 请求                                                     | 触发阶段      | 用途                                                 | 是否逐表循环 |
| -------------------------------------------------------- | ------------- | ---------------------------------------------------- | ------------ |
| `GET /res/table/list/{databaseId}?pageNo=1&pageSize=500` | authoritative | 读取草稿表列表，拿 `tableId/tableName/publishStatus` | 否           |
| `GET /res/table/{tableId}`                               | authoritative | 读取单表设计详情                                     | 是           |

草稿层当前用途：

- 不参与主 compare 的颜色判定。
- 只保留为辅助信息：
  - `publishStatus`
  - 是否存在对应草稿表
  - 本地编辑器私有状态的基底来源之一

### 4.3 已发布元数据 metadata

| 请求                                                                      | 触发阶段      | 用途               | 是否逐表循环 |
| ------------------------------------------------------------------------- | ------------- | ------------------ | ------------ |
| `GET /res/meta/tables/{databaseId}?pageNo=1&pageSize=500`                 | authoritative | 读取元数据表列表   | 否           |
| `GET /res/meta/table/{tableId}`                                           | authoritative | 读取单表元数据详情 | 是           |
| `GET /res/meta/columns/{tableId}?tableId={tableId}&pageNo=1&pageSize=500` | authoritative | 读取元数据列详情   | 是           |

metadata 层当前用途：

- 是画布主显示的优先基线。
- 是数据预览唯一允许的读取来源，因为 `/res/data/{tableId}/list` 只能接受元数据 `tableId`。

### 4.4 数据预览

| 请求                                             | 触发阶段                                 | 用途           | 前提                   |
| ------------------------------------------------ | ---------------------------------------- | -------------- | ---------------------- |
| `GET /res/data/{tableId}/list?pageNo=&pageSize=` | 选中蓝色/橙色表且存在元数据 `tableId` 时 | 读取表数据预览 | 必须有元数据 `tableId` |

当前约束：

- 只要选中表没有元数据 `tableId`，不读数据预览。
- `physical_only` 灰表和 `metadata_only` 灰表都不会进入“数据”页签。

### 4.5 同步到元数据

| 请求                        | 触发阶段                           | 用途                             | 前提                             |
| --------------------------- | ---------------------------------- | -------------------------------- | -------------------------------- |
| `POST /res/meta/syncTables` | 选中存在真实库表的节点后点击“同步” | 反向工程指定表，更新或新建元数据 | 需要 `databaseId + tableNames[]` |

当前前端约束：

- 只对 `schemaStatus in ('synced', 'different', 'physical_only')` 的表开放同步入口。
- `metadata_only` 表不能调用这个接口。
- 同步成功后会强制重新扫描 schema bundle，再刷新 compare。

## 5. 三层模型与 compare 语义

### 5.1 三层语义

| 业务概念     | 标准化模型                 | 当前说明                         |
| ------------ | -------------------------- | -------------------------------- |
| 真实表结构   | `PhysicalDatabaseSnapshot` | 真实数据库当前物理状态           |
| 已发布元数据 | `MetadataDatabaseSnapshot` | 平台当前生效的表与字段定义       |
| 表设计草稿   | `DraftDatabaseSnapshot`    | 表结构设计层数据，只保留辅助语义 |

### 5.2 当前主 compare

当前主 compare 固定为：

- `local = physical`
- `remote = metadata`
- `draft = 仅辅助，不再决定主 compare`

因此：

- `SchemaStatus`
  - `synced`
  - `different`
  - `physical_only`
  - `metadata_only`
- `DisplaySchemaStatus`
  - `synced`
  - `different`
  - `out_of_sync`

映射关系：

| 主状态          | 显示状态      | 颜色 |
| --------------- | ------------- | ---- |
| `synced`        | `synced`      | 蓝色 |
| `different`     | `different`   | 橙色 |
| `physical_only` | `out_of_sync` | 灰色 |
| `metadata_only` | `out_of_sync` | 灰色 |

### 5.3 当前画布节点来源

`syncDocumentWithSchemaBundle()` 当前固定优先级：

1. `metadata.tables`
2. `physical.tables`
3. `draft.tables`

这意味着：

- 只要有元数据，就用元数据表来落 `.db` 文档基线
- 没有元数据但有真实表，就用真实表
- 只有在前两者都没有时，才用草稿表兜底

`buildDisplayNodes()` 当前规则：

- 现有文档节点按 `draft(/res/table/{tableId}) vs metadata(/res/meta/columns/{tableId})`
  的 compare 状态着色
- Diff 扫描会继续叠加 `metadata vs physical` 的字段级变化，用于展示物理库新增、
  修改、删除字段
- 仅 metadata 存在的表，投影成只读节点
- 仅 physical 存在、draft/metadata 都不存在的表，投影成只读节点
- 仅 draft 存在的表会参与主 compare，不再被 physical 差异覆盖

### 5.4 草稿现在还保留什么

草稿层当前仍然保留以下能力：

- `publishStatus`
- `hasDraftTable`
- `.db` 文档里本地分组、位置、视口等编辑器状态

草稿层会参与：

- 主节点黄色差异
- 主 Diff 统计
- 主筛选条件

## 6. 表抽屉与按钮规则

### 6.1 表抽屉

| 表状态          | 结构页       | 数据页                       | 建表语句 | 添加字段 | 同步按钮 |
| --------------- | ------------ | ---------------------------- | -------- | -------- | -------- |
| `synced`        | 有           | 有，前提是有元数据 `tableId` | 有       | 有       | 有       |
| `different`     | 有           | 有，前提是有元数据 `tableId` | 有       | 有       | 有       |
| `physical_only` | 只有结构视图 | 无                           | 无       | 无       | 有       |
| `metadata_only` | 只有结构视图 | 无                           | 无       | 无       | 无       |

### 6.2 同步按钮

按钮位置分两种：

- `physical_only`：单页结构抽屉右上角直接显示“同步”
- `synced / different`：仍然允许“同步元数据”，但作为次级操作，不进入 `syncOnlyMode`

### 6.3 数据预览

当前数据预览逻辑：

- `ErCanvas` 先从 `selectedCompareTable.metadataTableId` 取元数据 `tableId`
- 再通过 host command `locode.database.readTableData`
- host 层最终调用 `GET /res/data/{tableId}/list`

如果 `metadataTableId` 缺失：

- 不读数据
- 不展示数据页签

## 7. 字段归一化与类型比较

### 7.1 三层字段归一化

#### `DraftColumnSnapshot`

来源：`/res/table/{tableId}` 的 `metadataJson.columns`，若没有则回退详情其它字段

| 标准字段        | 读取规则                                                                      |
| --------------- | ----------------------------------------------------------------------------- |
| `name`          | `columnName -> name`                                                          |
| `type`          | 优先直接使用 `columnType`；没有 `columnType` 时回退 `formatColumnType(value)` |
| `isPrimaryKey`  | `primaryKey -> isPrimaryKey`                                                  |
| `isForeignKey`  | `foreignKey -> isForeignKey`                                                  |
| `comment`       | `columnComment -> fieldLabelName -> comment`                                  |
| `notNull`       | `mandatory -> notNull -> isNotNull`                                           |
| `autoIncrement` | `autoIncrement -> isAutoIncrement`                                            |
| `defaultValue`  | `defaultValue`                                                                |

#### `MetadataColumnSnapshot`

来源：`/res/meta/columns/{tableId}`

| 标准字段        | 读取规则                                                                      |
| --------------- | ----------------------------------------------------------------------------- |
| `name`          | `columnName -> name`                                                          |
| `type`          | 优先直接使用 `columnType`；没有 `columnType` 时回退 `formatColumnType(value)` |
| `isPrimaryKey`  | `primaryKey -> isPrimaryKey`                                                  |
| `isForeignKey`  | `foreignKey -> isForeignKey`                                                  |
| `comment`       | `columnComment -> fieldLabelName -> comment`                                  |
| `notNull`       | `mandatory -> notNull -> isNotNull`                                           |
| `autoIncrement` | `autoIncrement -> isAutoIncrement`                                            |
| `defaultValue`  | `defaultValue`                                                                |

#### `PhysicalColumnSnapshot`

来源：`/res/meta/database/{databaseId}/{tableName}`

| 标准字段         | 读取规则                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------- |
| `name`           | `columnName -> propertyName -> name`                                                         |
| `type`           | `formatColumnType(value, { preferFieldType: true })`，优先 `fieldType -> type -> columnType` |
| `fieldType`      | `fieldType -> type`                                                                          |
| `columnType`     | `columnType`                                                                                 |
| `maxLength`      | `maxLength -> columnLength -> column_length`                                                 |
| `scale`          | `scale`                                                                                      |
| `columnComment`  | `columnComment -> comment`                                                                   |
| `fieldLabelName` | `fieldLabelName`                                                                             |
| `propertyName`   | `propertyName`                                                                               |
| `lazyFetch`      | `lazyFetch -> isLazyFetch`                                                                   |
| `comment`        | `fieldLabelName -> columnComment -> comment`                                                 |
| `isPrimaryKey`   | `primaryKey -> isPrimaryKey`                                                                 |
| `notNull`        | `mandatory -> notNull -> isNotNull`                                                          |
| `defaultValue`   | `defaultValue`                                                                               |

### 7.2 `formatColumnType()` 当前规则

`formatColumnType()` 现在不再直接返回原始类型，而是先做一次类型别名归一化。

规则如下：

1. 先取显式类型字符串
   - draft / metadata：调用方若拿到 `columnType`，直接以接口返回的 `columnType` 为准
   - draft / metadata 无 `columnType` 时：`fieldType -> type`
   - physical：`fieldType -> type -> columnType`
2. 先做类型别名标准化
   - `string -> VARCHAR`
   - `varchar2 -> VARCHAR`
   - `integer -> INT`
   - `long -> BIGINT`
   - `bool -> BOOLEAN`
   - `clob -> TEXT`
3. 如果显式类型已经带 `(`，直接返回标准化后的结果
4. 否则再拼长度和精度
   - `maxLength -> columnLength -> column_length`
   - `scale`
5. `scale > 0` 时返回 `TYPE(length,scale)`
6. 否则返回 `TYPE(length)`

因此现在这类值会尽量收敛到同一写法：

- `string(100)` -> `VARCHAR(100)`
- `integer(32)` -> `INT(32)`

### 7.3 compare 的类型比较

`compare.ts` 里当前不会再直接拿 `type` 原字符串做严格比较，而是会再走一层可比较类型规范化。

这样做的目标是：

- `string(100)` 和 `VARCHAR(100)` 不再误判
- `integer(32)` 和 `INT(32)` 不再误判
- 真实结构确实不同的情况仍然会落到 `different`

### 7.4 当前 compare 比较字段

主 compare `physical vs metadata` 和 `physicalDrift` 当前比较同一组字段：

- `name`
- `type`
- `isPrimaryKey`
- `isForeignKey`
- `notNull`
- `autoIncrement`
- `defaultValue`
- `comment`

## 8. 修改指北

| 修改目标                                          | 主要文件                                                                                        | 什么时候改这里                               |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 改打开资源顺序、隐藏 `.db` 草稿复用、shallow 逻辑 | [database-resource-host.ts](./database-resource-host.ts)                                        | 打开/缓存/后台任务行为变了                   |
| 改真实请求、并发、失败策略、字段归一化            | [database-resources.ts](./database-resources.ts)                                                | 后端接口字段或 DTO 变了                      |
| 改主 compare 语义、状态映射、字段判等             | [compare.ts](../../../../packages/editor-plugins/database-er/src/compare.ts)                    | 节点颜色、灰蓝橙规则、类型误判要修           |
| 改 `.db` 文档基线同步优先级                       | [adapters.ts](../../../../packages/editor-plugins/database-er/src/adapters.ts)                  | metadata / physical / draft 谁优先要变       |
| 改自动 Diff、缓存 bundle 刷新、数据预览、同步按钮 | [ErCanvas.tsx](../../../../packages/editor-plugins/database-er/src/components/ErCanvas.tsx)     | 画布何时刷新、何时拉数据、何时允许同步       |
| 改表抽屉页签与只读策略                            | [TableManager.tsx](../../../../packages/editor-plugins/database-er/src/panels/TableManager.tsx) | 单边表是否显示页签、按钮位置、字段是否可编辑 |

排查建议：

1. 先确认问题属于哪一层：`physical / metadata / draft / compare / UI`
2. 如果颜色不对，先查：
   - `database-resources.ts` 的类型归一化
   - `compare.ts` 的 `SchemaStatus -> DisplaySchemaStatus` 映射
3. 如果数据页签没出来，先看 `selectedCompareTable.metadataTableId` 有没有值
4. 如果点“同步”后节点没刷新，先看：
   - `locode.database.syncTables`
   - `enqueueDiffScan(force=true)`
   - authoritative 缓存有没有被更新

## 9. 当前默认行为与限制

- 首开资源时，先做 shallow physical 读取，再后台全量 authoritative 扫描
- 同一 `serviceId` 的 Diff 任务会去重
- authoritative 成功后覆盖 shallow 成功缓存
- authoritative 任一阶段失败时，不用半成品覆盖旧 bundle
- 隐藏 `.db` 文件仍然存在，但它不是业务真相来源
- 业务真相当前以后端三层快照为准：
  - 主结构对齐：`physical vs metadata`
  - 草稿：只做辅助信息
