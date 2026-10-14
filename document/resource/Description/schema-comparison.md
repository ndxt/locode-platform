# 数据库三方结构比对

所属领域：resource。状态：当前机制；代码核对2026-10-14。

> 适用范围：编辑器数据库 ER 视图（`locode-www/packages/editor-plugins/database-er`）的 Diff 按钮及全部状态展示链路。
> 分析基准日期：2026-10-01（基于当时代码行号，后续重构请以方法名为准）。
> 面向读者：表结构设计者、平台前端/后端维护者（人 + AI 双读者）。

## 1. 概述

表结构设计页面左上方工具栏的 **Diff 按钮**（第一个按钮，位于"新建表/反向工程/撤销变更/发布"之前）
用于**强制对三方做一次表结构比对，刷新画布上每张表的状态结论**：

| 参与方       | 存储                                     | 内容                                           |
| ------------ | ---------------------------------------- | ---------------------------------------------- |
| ① 物理真实库 | 目标数据库（如 H2 TestOnt01、MySQL）     | 实际存在的表/列/索引/默认值                    |
| ② 设计草稿   | `F_TABLE_STRUCT`（同库同表唯一共享草稿） | 设计中的表结构，独立于文件布局保存             |
| ③ 正式元数据 | `F_META_TABLE` / `F_META_COLUMN`         | 平台使用的正式结构与业务配置，反向工程也可更新 |

它是页面**所有状态显示的数据源头**：画布节点颜色、工具栏角标计数、发布/反向工程/撤销变更
面板的行状态列，全部由这一次比对的结果驱动。

## 2. 触发入口

| 入口                       | force          | 说明                                                                       |
| -------------------------- | -------------- | -------------------------------------------------------------------------- |
| 打开/重新激活设计文件      | 是             | 每次激活重新读取共享草稿并自动比对，未保存编辑受保护                       |
| **Diff 按钮**              | **是**         | `runDiff(undefined, { forceRemoteScan: true })`（ErCanvas.tsx:3773、1572） |
| 发布/反向工程面板 `read()` | 否             | 命中缓存直接返回，不发请求                                                 |
| 发布完成后刷新             | 否             | 同上；失败时提示"操作已成功，但刷新失败"或"数据库状态读取失败"             |
| 单表操作后                 | 可带 tableName | 只聚焦该表的差异刷新                                                       |

## 3. 调用链路

```
Diff 按钮 runDiff(forceRemoteScan: true)
  → enqueueResourceDiffScan({ force: true })                ErCanvas.tsx:1384
  → 插件 host 命令 'locode.database.enqueueDiffScan'        locode-shell admin-command-bindings.ts:2688
  → enqueueLocodeDatabaseDiffScan                            locode-shell database-resource-host.ts:2531
      force=true：清内存缓存（authoritativeSchemaSuccessReads + 元数据表清单缓存）
  → scanSchemaBundle 并发 4 三方只读扫描（database-resources.ts:4211）
      physical：readLocodeDatabasePhysicalSchema（/res/table 系列只读接口）
      draft    ：readLocodeDatabaseDraftSchema（/res/table 系列只读接口）
      metadata ：readLocodeDatabaseMetadataSchema（/res/meta 系列只读接口，refreshMetadata=true 时强制刷新）
      physicalDrift = computePhysicalDrift(metadata, physical)   —— ③↔① 的物理漂移
  → writeSchemaBundleContext 更新结构上下文及缓存（不保存设计文件）
  → 'locode.database.readCachedSchemaBundle' 取回
  → 前端 compareDatabaseSchemas(设计文档, metadata, {draftSnapshot, physicalDrift})
                                                            database-er compare.ts:1609
  → setCompareResult 存储，驱动全部状态 UI
```

扫描以后台任务形式运行（右下角任务栏"数据库 Diff · {资源名}"，带 current/total 进度）。
多数据库资源的设计文档按 resource 分组分别扫描、分别比对后汇总（compare.ts:1621-1674）。

设计文件通过普通 VFS 保存与回读，以 docId 寻址，并沿用版本/CAS 保护。
结构扫描只更新上下文，不构造或覆盖文件布局；表与字段代码的匹配共用
`normalizeDatabaseIdentifier`（去除首尾空格并转大写），业务属性名、默认值及表达式保持原值。

## 4. 缓存与 force 语义

- **不点 Diff 时**：打开/激活文件强制扫描后，结果留在 `authoritativeSchemaSuccessReads`
  内存缓存中；同一次激活内后续面板读取可复用结果，再次激活重新读取共享草稿。
- **点 Diff 按钮**：`force=true` 会删掉该资源的内存缓存与元数据表清单缓存，
  并带 `refreshMetadata: true` 强制重扫——即"绕过一切缓存，以真实库当前状态为准"。
- **并发去重**：已有进行中的扫描时，非 force 请求直接等待复用该结果；force 请求等它结束后再发起一轮。
- **版本失效**：扫描期间若发生结构变更（schema version 变化），旧结果作废（"数据库 Diff 结果已失效"）；物理/草稿读取和异步上下文写入的等待边界都核对版本，旧任务不能覆盖新缓存或移除新任务。

**适用场景**：怀疑画布状态过期、有人用数据库工具直接改过库、发布后面板刷新被打断后手动补齐状态。

## 5. 比对结果的消费方

| 消费方                                                                                              | 依据                                                                             |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 画布节点颜色（图例五档：已一致/草稿新增/有差异/未对齐/删除缺失）                                    | `STATUS_LEGEND_ITEMS`（ErCanvas.tsx:167）                                        |
| 工具栏角标 `发布 (N)`、`反向工程 (N)`                                                               | `buildTableOperationRows(result, op).filter(eligible)`（ErCanvas.tsx:3735-3742） |
| **发布/反向工程/撤销变更面板的行状态列**（未发布/待发布更新/物理结构有变化/已发布/仅物理表/待重建） | `buildTableOperationRows`（database-er table-operations.ts:40）                  |
| 行级 eligible / reason 判定（"没有待发布变更""请先处理物理表与元数据差异"等）                       | `canPublishTable` / `canSyncMetadata`（database-er compare-kind.ts）             |

## 6. compareKind 与显示状态映射

每张表得到一个 `compareKind`（结构位置）+ `publishStatus`（草稿发布态 N/W/S）+ `physicalDriftStatus`
（元数据↔物理 matched/different）的组合，前端据此渲染状态：

| 显示状态            | 判定                          | 含义                                                         |
| ------------------- | ----------------------------- | ------------------------------------------------------------ |
| 已一致              | compareKind=synced            | 三方对齐                                                     |
| 草稿新增            | draft_only                    | 仅草稿存在，待发布                                           |
| 有差异              | different                     | 表或字段结构存在差异                                         |
| 未发布 / 待重建     | publishStatus=N               | 新建草稿，或物理缺表后待重建；不能据此解除已发布表的身份锁定 |
| 待发布更新          | publishStatus=W               | 已发布过，草稿又有修改                                       |
| 已发布              | publishStatus=S               | 草稿与基线一致                                               |
| 物理结构有变化      | physicalDriftStatus=different | 物理库被人改过，与元数据漂移                                 |
| 仅物理表            | physical_only                 | 只在物理库存在，无草稿/元数据                                |
| 物理表缺失 / 待重建 | physical_missing              | 物理表被删，须先反向工程标记重建（草稿回 N）再发布           |

## 7. 与后端 PUBLISH_STATUS 的关系及统一判据

- **面板状态列来自前端比对，不直接读 `F_TABLE_STRUCT.PUBLISH_STATUS` 字段**。
  比对输入虽来自后端只读接口，但"是否一致"的结论是前端 `compareDatabaseSchemas` 算的。
- Shell 扫描与 ER 页面共用 `database-er/compare.ts` 的 `computePhysicalDrift`，
  不再在 Shell 中维护另一套物理结构比较。大小写不敏感的表名/字段名、SQL 类型别名、
  缺省长度与默认值语义均使用同一前端判据。物理比较不包含字段中文名、说明、生成规则、
  校验规则等业务配置；反向工程保留这些业务配置，不能用物理库的缺省值判定它们漂移。
- 默认值归一与后端 `TableDdlDefaults.normalizeDefaultValue` 保持一致：区分无默认值、
  SQL 字面量和表达式；`''` 不等于无默认值，`'CURRENT_TIMESTAMP'` 不等于表达式。
  字面量解码 H2 `U&'\XXXX'` 和 SQL 转义引号；只有已知 MySQL 物理字符字段的 JDBC
  裸值按字面量处理，其他来源的裸表达式不会被随意合并。原始 SQL 不被改写。
- 草稿与元数据比较同时包含表中文名、描述及逻辑删除、版本字段、全文检索、操作日志配置，
  复用属性编辑器的 `toTablePropertyValues`；只有表属性变化时仍标记有差异，字段保持一致。
  分组成员、节点位置属于文档布局，不构成结构差异。
- 后端发布预览与执行通过 `TableStructureState.physical` 检查物理列结构与正式元数据，
  包含列存续、类型及有效长度/标度、必填、主键和默认值；存在差异时先反向工程，
  不能直接用草稿覆盖已被外部修改的物理结构。表不存在且元数据 `tableState=W` 是重建例外：
  反向工程保留业务配置与草稿正文，将草稿置为 N，发布按草稿完整定义建表并清除 W。
- 表代码与字段代码在设计输入、保存和后端判重前统一大写，回读按相同规则匹配。
  中文名、属性名、默认值和表达式保持原文。表代码与关联数据库仅在首次发布前可改；
  已有正式元数据身份的表，即使缺表后草稿回到 N，也保持只读。
- 设计、批量字段及 Agent 使用同一组 18 种通用类型；`decimal` 对应 Java `NUMBER`，
  自动增长使用 `identity`，不支持 `list` 或独立可编辑自增开关。草稿与正式元数据保留逻辑
  `fieldType`，`columnType` 保存物理类型；DDL 与物理比较复用已有方言投影。反向工程在物理
  定义未变时保留金额、布尔、JSON 等逻辑语义，实际外部类型变化则采用 JDBC 新定义。
  ER 与管理页面不再自行拼接 SQL 或在后端失败时返回假预览，统一使用后端发布预览。
- 普通共享草稿保存需要编辑开始时的 `draftFingerprint`，以 `expectedFingerprint` 提交，
  后端表锁内拒绝过期编辑。文件 VFS 版本保护与共享草稿版本保护各自对应保存对象，
  不以保存前最新读取替换编辑起点；冲突保留输入，不自动重试覆盖。
- 草稿索引和视图 SQL 与物理详情实时比较，索引沿用已有新增/变更能力，未声明索引不自动删除；
  视图只归一外围空白和末尾分号。发布预览指纹包含实时索引/视图与预览 SQL，
  确认后发生变化会拒绝执行；不新增索引/视图历史基线表。
- 字段业务属性保存同步到既有共享草稿的对应列，保留尚未发布的结构及未提交配置；
  表结构发布不写回关联集合。同库关联由独立发布入口保存，避免被旧草稿清除；
  关联快照差异不参与表结构发布状态或撤销差异，画布连线由独立关联比较管理。

## 8. 依赖与故障表现（排障速查）

Diff 链路全部为**登录态只读 GET** 请求：

- **Redis 宕机**：session 存 Redis，Spring Session 解析登录态即失败——Diff 也会失败
  （页面基本不可用，不只是 Diff）；
- **限流 429**：曾有 GET 只读被固定窗口限流误伤（密集逐表只读请求触发
  "请求过于频繁"），2026-10-01 已修（`RateLimitFilter` 放行 GET/HEAD/OPTIONS，只统计写请求）；
- 面板顶部"数据库状态读取失败，请稍后刷新重试" = 打开操作面板时的 `read()`（即本链路）失败；
- "操作已成功，但刷新失败：xxx" = 发布成功后的自动刷新（本链路）失败，此时点一次 Diff 按钮即可补齐状态。

排障见 [运行监控与故障定位](../../operations/Description/monitoring.md)；历史失败与修复来源可由Git b9177d40d原metadata/process目录恢复。
