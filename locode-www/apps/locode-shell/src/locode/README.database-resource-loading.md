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

数据库资源列表、上下文和草稿初始读取显式设置 `captureDatabaseGeneration`。首个读取先等待当前 VFS 的工作区同步初始化，再冻结活动编辑器原代数；并发首读共享同一次等待，项目切换或工作区替换使迟到结果失效。原生 `LocodeApiClient` 随后通过 `/res/service/{serviceId}/write-state` 冻结实际关联项目的 `expectedGenerations`，并核对活动项目与其编辑器原代数相同。普通重复读取不更新已建立的 map；写入口缺基线即拒绝，不在发送时读取新代数。

表/元数据写入统一携带 `X-Project-Generations`。原生表归属与关系两端来自先前读取；改属包含原服务及新服务，关系更新包含原两端及新两端，跨服务批次合并每个服务的原 map。原生身份未知或同一项目有不同代数时拒绝。成功的项目工作区替换完成缓存 CAS 和旧资源标签关闭后，宿主轮换原生客户端及工作区上下文。已开始任务保留旧客户端的原 map，后续重新打开资源通过新客户端建立新代数。

当前实现有几个固定约束，改逻辑前先确认是不是要动这些边界：

- UI 不直接调用后端接口，只通过 host command。
- Agent 文件检索返回的后台文档 ID 可能与 VFS 节点 ID 不同。数据库 host 命令先通过
  当前 DB 文件选项的 `rawValue` / `remoteId` / `runtimeId` 解析本地节点，再读取文档并
  校验当前应用的资源绑定；同一标识映射多个节点时明确报错，不按名称猜测资源。
- ER 设计文档采用 V2：`resources[]`、每表 `resourceId`、独立节点/草稿/元数据 ID。按明确 `docId` 经 VFS 打开和保存，允许多个文件引用同一数据库。
- 旧 V1 由纯迁移器读入 V2，保存时校验本地版本并记录迁移进度；不批量覆盖未保存内容。
- 数据库资源上下文使用 `readResourceSchemaSnapshot`；它不选择任何设计文档。画布打开只读取文档成员表。
- Shell 专用 host 负责三层数据读取、写入保护、缓存代次、反向工程、撤销、发布与批量操作。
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
| UI 入口           | `DatabaseResourceEditorHost`、`ErCanvas`                                                                                                                                        | 打开资源、触发首开 hydration、触发手动 Diff、消费 compare 结果 |
| host command      | `locode.database.openResourceDraft`、`locode.database.enqueueDiffScan`、`locode.database.readCachedSchemaBundle`、`locode.database.readTableData`、`locode.database.syncTables` | 隔离 UI 与后端调用                                             |
| host 编排         | `database-resource-host.ts`                                                                                                                                                     | 资源解析、隐藏 `.db` 草稿复用、缓存、后台任务、去重            |
| adapter / request | `database-resources.ts`                                                                                                                                                         | 发真实请求、归一化三层快照、计算 `physicalDrift`               |
| compare / UI 模型 | `compare.ts`、`types.ts`                                                                                                                                                        | 计算主 compare、生成画布展示节点和抽屉状态                     |

## 3. 请求顺序与时序图

### 3.1 首开轻量链路

用途：尽快打开资源 tab，不把首屏卡在完整扫描上。

```mermaid
sequenceDiagram
  participant UI as DatabaseResourceEditorHost / ErCanvas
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

### 3.3 按文档寻址与共享草稿

`openTableDesignDocument({docId})` 在 VFS 元数据中解析节点 ID，读取该文件及其本地版本。仅逐表读取文档成员的共享草稿/元数据；不可用资源保留原布局并显示不可用。普通打开不扫描所有设计文件，也不按 resourceId 任取文件。

草稿身份阶段与每资源成员详情阶段分别采用最多 8 张表的有界并发，结果按原文档顺序合并；切换工作区后停止派发新读取，迟到结果不得更新图形或结构缓存。当前 V2 设计文件打开仍等待成员读取与比较完成。3.1 的 shallow 首屏用于资源上下文链路，不代表设计文件已经实现“文件快照先绘制、后台按表刷新”；后台全库扫描仍使用 3.2 的并发数 4。

`persistResourceTableDesign` 经 `writeDesignFile` 做 CAS 保存，只修改该文件的包含表集合、资源、布局、关系与来源快照。表草稿保存使用独立接口。非活动标签通过相同 V2 序列化器保存，不落盘 renderer 临时数据。旧文档保存前写 prepared 迁移记录，成功后写 complete；中断后读取有效 V2 只补记完成，不重放写入。

资源扫描的快照只用于共享表数据与按数据库组织的 AI 上下文。扫描不创建、覆盖或自动选取布局文件。设计文档增删使用 VFS 和标签生命周期，不删除数据库资源、共享表草稿或物理表。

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

打开表数据面板时先调用只读 `locode.database.resolveTableDataSource({resourceId, tableName})`：强制刷新该资源的完整元数据表目录（`pageSize=-1`），按唯一的规范化表名找到真实 ID，然后仅获取目标表和字段。它返回 `MetadataTableSnapshot | null`，不会读物理结构、草稿、保存设计文档或执行同步；无匹配返回 null，重复身份、网络和权限错误抛出。此步骤避免把旧设计文档/内存 bundle 中缺失的 ID 当成服务端未同步。

数据面板通过 `locode.database.readTableData/createTableData/updateTableData/deleteTableData` 调用 host，UI 不直接访问后端。读请求兼容原 `tableId` 参数；携带 `resourceId`、`tableName` 时，host 校验应用绑定资源及当前单表元数据。写请求必须携带这三项身份信息，并重新读取正式元数据，校验字段与完整主键；无主键的表可以查询和新增，禁止修改、删除。仅物理表、缺失或不匹配的元数据不会自动同步或作为草稿表 ID 写入数据。

CRUD 复用 `GET /res/data/{tableId}/list`、`POST/PUT/DELETE /res/data/{tableId}`。字段采用元数据 `propertyName`：新增 JSON 可省略默认/生成字段，更新只传变更字段与原主键，删除只传完整主键查询参数，不使用批量或级联接口。`undefined` 省略、`null` 写入 NULL、空字符串保持原值；大整数和精确小数输入保持文本，不安全的数字主键拒绝写入。查询条件支持字段等值、`字段_lk` 的 SQL LIKE 模式（`%`/`_` 为通配符）及 `字段_nv/字段_nn` 的 NULL 判断，分页最多 500 条。

后端按资源权限鉴权并执行元数据校验与字段生成规则。当前 PUT/DELETE 不返回受影响行数，也未提供此入口的版本检查；前端不会声称具备并发冲突检测，网络异常时不自动重放写请求。若服务端已将大整数序列化为不安全的 JSON number，前端无法还原精度，相关主键操作会被阻止。

| 请求                                             | 触发阶段                                 | 用途           | 前提                   |
| ------------------------------------------------ | ---------------------------------------- | -------------- | ---------------------- |
| `GET /res/data/{tableId}/list?pageNo=&pageSize=` | 选中蓝色/橙色表且存在元数据 `tableId` 时 | 读取表数据预览 | 必须有元数据 `tableId` |

当前约束：

- 只要选中表没有元数据 `tableId`，不读数据预览。
- `physical_only` 灰表和 `metadata_only` 灰表都不会进入“数据”页签。

### 4.5 反向工程、撤销与发布

| 请求                        | 触发阶段                     | 用途                               | 前提                             |
| --------------------------- | ---------------------------- | ---------------------------------- | -------------------------------- |
| `POST /res/meta/syncTables` | 选择冻结范围后点击“反向工程” | 更新元数据与正式基线，保留草稿正文 | 需要 `databaseId + tableNames[]` |

当前前端约束：

- 只对 `schemaStatus in ('synced', 'different', 'physical_only')` 的表开放同步入口。
- `metadata_only` 表不能调用这个接口。
- 反向工程后仅刷新实际执行的表；受保护目标返回跳过原因。确认写入后刷新失败保留成功语义。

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
3. 远端表始终提供数据页签；无法读取时检查 `resolveTableDataSource` 查询的当前资源元数据目录及真实表 ID，不以旧 `selectedCompareTable.metadataTableId` 决定入口是否存在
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

### 隐藏 AI 上下文的存在性

隐藏 DB 上下文属于本地缓存，文件选择器可以不列出它。资源列表及草稿重开应按绑定目标的实际可读性判断文件是否存在，不能因 `queryFileOptions('db')` 没有列出它而删除绑定。仅在资源确已解绑或绑定目标确实不可读时沿用原清理逻辑。`database-resource-host.test.ts` 覆盖隐藏于选择器后的列表刷新、重开和建表链路。

宿主读取文件前会解析身份，因此 VFS 对内部 DB 上下文的本地节点 ID 读取也必须独立于可见文件树。
此解析不提供远端或运行时身份，不解除恢复区、别名冲突或归档限制；内部缓存缺少正文时不能向远端业务文档回退。
`synced-vfs-v2.test.ts` 使用真实 IndexedDB 适配器和宿主的身份解析桥，覆盖打开、扫描、缓存读取及绑定保留。

### VPN 与慢请求的等待时间

普通 LocodeApiClient 后台请求默认等待 120 秒（包括资源解析、文档回读和 SQL 预览），表结构发布至少等待 180 秒。可通过 VITE_LOCODE_REQUEST_TIMEOUT_MS 配置普通请求超时；非法值回退 120 秒，发布取配置值与 180 秒的较大值。显式传入 timeoutMs 的调用保留自己的设置，用户主动取消仍立即生效。流式接口的独立等待策略保持原值。更改环境配置需要按原有方式重新启动 Vite，源码默认值更新只需加载新前端。

前端超时不代表后台事务已回滚，发布或草稿写入不自动重试。超时后先读取原表 ID 的草稿、发布状态与元数据，再决定恢复步骤；连接存在、TCP 建连成功均不能证明数据库查询正常。

## V2 写入与编辑保护

顶部使用新建、反向工程、撤销变更、发布；批量属性显式提交字段补丁，增删字段只修改草稿。撤销与发布必须先预览并提交指纹。正式基线独立存储，普通元数据列表及 Gateway 查询不读取基线正文。

工作区专用 `DatabaseEditSessions` 保留非活动标签的结构/数据编辑缓冲，真实关闭释放。未保存、生成、保存中目标加入同源保护集合；维护锁包含文件及数据库/表身份，保存中的请求持有临时保护。切换工作区使旧请求失效。跨机器的内存编辑不在本地保护集合内，执行仍受服务端身份、权限与指纹校验约束。

完整接口、共享草稿及验证范围见 `document/resource/Description/contracts.md`、`schema-comparison.md` 和 `testing.md`（仓库根目录）。
