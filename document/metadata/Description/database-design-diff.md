# 数据库表结构设计页面 Diff：三方结构比对机制

> 适用范围：编辑器数据库 ER 视图（`locode-www/packages/editor-plugins/database-er`）的 Diff 按钮及全部状态展示链路。
> 分析基准日期：2026-10-01（基于当时代码行号，后续重构请以方法名为准）。
> 面向读者：表结构设计者、平台前端/后端维护者（人 + AI 双读者）。

## 1. 概述

表结构设计页面左上方工具栏的 **Diff 按钮**（第一个按钮，位于"新建表/反向工程/撤销变更/发布"之前）
用于**强制对三方做一次表结构比对，刷新画布上每张表的状态结论**：

| 参与方 | 存储 | 内容 |
|---|---|---|
| ① 物理真实库 | 目标数据库（如 H2 TestOnt01、MySQL） | 实际存在的表/列/索引/默认值 |
| ② 设计草稿 | `F_TABLE_STRUCT`（画布文档保存后的服务端草稿） | 设计中的表结构 |
| ③ 已发布元数据 | `F_META_TABLE` / `F_META_COLUMN` | 上次发布定型的正式基线 |

它是页面**所有状态显示的数据源头**：画布节点颜色、工具栏角标计数、发布/反向工程/撤销变更
面板的行状态列，全部由这一次比对的结果驱动。

## 2. 触发入口

| 入口 | force | 说明 |
|---|---|---|
| 打开设计文件 | 否 | 自动跑一次（`autoDiffFileIdsRef` 保证每文件只自动一次，ErCanvas.tsx:1492） |
| **Diff 按钮** | **是** | `runDiff(undefined, { forceRemoteScan: true })`（ErCanvas.tsx:3773、1572） |
| 发布/反向工程面板 `read()` | 否 | 命中缓存直接返回，不发请求 |
| 发布完成后刷新 | 否 | 同上；失败时提示"操作已成功，但刷新失败"或"数据库状态读取失败" |
| 单表操作后 | 可带 tableName | 只聚焦该表的差异刷新 |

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
  → writeSchemaBundlePersistence 结果持久化
  → 'locode.database.readCachedSchemaBundle' 取回
  → 前端 compareDatabaseSchemas(设计文档, metadata, {draftSnapshot, physicalDrift})
                                                            database-er compare.ts:1609
  → setCompareResult 存储，驱动全部状态 UI
```

扫描以后台任务形式运行（右下角任务栏"数据库 Diff · {资源名}"，带 current/total 进度）。
多数据库资源的设计文档按 resource 分组分别扫描、分别比对后汇总（compare.ts:1621-1674）。

## 4. 缓存与 force 语义

- **不点 Diff 时**：打开文件自动扫一次后，结果留在 `authoritativeSchemaSuccessReads`
  内存缓存中；后续面板刷新命中缓存直接返回"数据库 Diff 完成 N/N"，**不发网络请求**。
- **点 Diff 按钮**：`force=true` 会删掉该资源的内存缓存与元数据表清单缓存，
  并带 `refreshMetadata: true` 强制重扫——即"绕过一切缓存，以真实库当前状态为准"。
- **并发去重**：已有进行中的扫描时，非 force 请求直接等待复用该结果；force 请求等它结束后再发起一轮。
- **版本失效**：扫描期间若发生结构变更（schema version 变化），旧结果作废（"数据库 Diff 结果已失效"）。

**适用场景**：怀疑画布状态过期、有人用数据库工具直接改过库、发布后面板刷新被打断后手动补齐状态。

## 5. 比对结果的消费方

| 消费方 | 依据 |
|---|---|
| 画布节点颜色（图例五档：已一致/草稿新增/有差异/未对齐/删除缺失） | `STATUS_LEGEND_ITEMS`（ErCanvas.tsx:167） |
| 工具栏角标 `发布 (N)`、`反向工程 (N)` | `buildTableOperationRows(result, op).filter(eligible)`（ErCanvas.tsx:3735-3742） |
| **发布/反向工程/撤销变更面板的行状态列**（未发布/待发布更新/物理结构有变化/已发布/仅物理表/待重建） | `buildTableOperationRows`（database-er table-operations.ts:40） |
| 行级 eligible / reason 判定（"没有待发布变更""请先处理物理表与元数据差异"等） | `canPublishTable` / `canSyncMetadata`（database-er compare-kind.ts） |

## 6. compareKind 与显示状态映射

每张表得到一个 `compareKind`（结构位置）+ `publishStatus`（草稿发布态 N/W/S）+ `physicalDriftStatus`
（元数据↔物理 matched/different）的组合，前端据此渲染状态：

| 显示状态 | 判定 | 含义 |
|---|---|---|
| 已一致 | compareKind=synced | 三方对齐 |
| 草稿新增 | draft_only | 仅草稿存在，待发布 |
| 有差异 | different | 表或字段结构存在差异 |
| 未发布 | publishStatus=N | 草稿从未发布过 |
| 待发布更新 | publishStatus=W | 已发布过，草稿又有修改 |
| 已发布 | publishStatus=S | 草稿与基线一致 |
| 物理结构有变化 | physicalDriftStatus=different | 物理库被人改过，与元数据漂移 |
| 仅物理表 | physical_only | 只在物理库存在，无草稿/元数据 |
| 物理表缺失 / 待重建 | physical_missing | 物理表被删，须先反向工程标记重建（草稿回 N）再发布 |

## 7. 与后端 PUBLISH_STATUS 的关系及已知差异

- **面板状态列来自前端比对，不直接读 `F_TABLE_STRUCT.PUBLISH_STATUS` 字段**。
  比对输入虽来自后端只读接口，但"是否一致"的结论是前端 `compareDatabaseSchemas` 算的。
- **已知口径差异（截至 2026-10-01）**：后端发布链路已做默认值语义归一
  （`TableDdlDefaults.normalizeDefaultValue`，处理 H2 非 ASCII 默认值回读为 `U&'\XXXX'`
  转义形态等不对称），**前端比对未做同样归一**——此类表后端可判一致并收敛 S，
  前端 diff 仍可能显示"有差异/待发布更新"。以发布预览（previewPublish 0 条 SQL）为准，
  后续可考虑把归一规则下沉到前端比对对齐。

## 8. 依赖与故障表现（排障速查）

Diff 链路全部为**登录态只读 GET** 请求：

- **Redis 宕机**：session 存 Redis，Spring Session 解析登录态即失败——Diff 也会失败
  （页面基本不可用，不只是 Diff）；
- **限流 429**：曾有 GET 只读被固定窗口限流误伤（密集逐表只读请求触发
  "请求过于频繁"），2026-10-01 已修（`RateLimitFilter` 放行 GET/HEAD/OPTIONS，只统计写请求）；
- 面板顶部"数据库状态读取失败，请稍后刷新重试" = 打开操作面板时的 `read()`（即本链路）失败；
- "操作已成功，但刷新失败：xxx" = 发布成功后的自动刷新（本链路）失败，此时点一次 Diff 按钮即可补齐状态。

排障权威记录：`document/metadata/process/20260930-h2-publish-troubleshooting.md`（第六节为本文档的过程版）。
