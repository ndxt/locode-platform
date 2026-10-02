# H2 测试库（TestOnt01）表结构发布状态不收敛：排障记录

日期：2026-09-28 ～ 2026-10-01
现象：19 张 H2 测试表反复发布后状态无法收敛为"已发布 S"，形态包括
"内部错误"、"DDL 已提交但回读核验未完成"、"待确认 仅发布元数据"、
"待确认 1-2 条 SQL"，以及批量确认发布后部分表"跳过：编辑会话有未保存修改，已跳过"。

## 一、发布链路速查

```
前端（编辑器 数据库ER视图 / preview 管理页）
  TableOperationPanel 确认发布（逐表 previewTableSql 拿 fingerprint）
  → executeTableOperation → service.write
  → database-resource-host.publishLocodeDatabaseDraftTable / publishDatabaseTables
  → protectDatabaseTarget / withDatabaseProtection（前端拦截层）
后端（locode-platform-core）
  TableStructManagerImpl.publishReviewed（NOT_SUPPORTED + TransactionTemplate）
  → lockById → previewPublish 重算指纹比对
  → publishTable：normalizeIdentifiersToUppercase + normalizeFieldTypes
     → makeAlterTableSqlList（DDLUtils 差异比对）
     → beginPublishAttempt（REQUIRES_NEW 写回执，id=指纹前32位）
     → runDdlSql → syncDb 回读 → savePendingToMeta（tableState 置 S）
  → TableBatchManagerImpl.status()：无待发布 DDL 且元数据一致 = S
```

核心语义：**指纹** = hash(草稿全文 + 元数据快照)，用于乐观锁（预览-确认竞态）
与回执防重放；**回执**（f_table_publish_log，PUBLISH_ID=指纹前 32 位）记录每次尝试。
状态不收敛的根源全部在**比对不对称**（草稿形态 vs 物理回读形态），指纹只是报告者。

## 二、已定位并修复的根因（按发现顺序）

### 1. 标识符大小写不对称（前置会话修复）
存量草稿小写表名/列名 vs H2 未加引号标识符按大写存储，大小写敏感比对永不等。
修复：发布/保存路径统一 `normalizeIdentifiersToUppercase()`。

### 2. datetime ↔ timestamp 别名不等价
草稿 "datetime"，H2 回读 "timestamp"，每次发布都判差异。
修复：`FieldType.normalizeFieldType` 折叠 DATETIME→TIMESTAMP；比对用 `sameFieldType`（语义等价）。

### 3. 定长类型精度不对称
整数/日期/布尔等定长类型，驱动报告的 COLUMN_SIZE 与设计侧缺省长度不一致。
修复：`FieldType.precisionMatters` 限定只有 string/number/money/enum 参与长度标度比对
（centit-persistence DDLUtils.java 同步修改）。

### 4. 草稿 fieldType 为原生类型名（"VARCHAR"/"DATETIME"）
导入/历史草稿存数据库原生类型名，与回读的语义类型（"string"）判不等 → 每次发布重建列。
修复：`FieldType.normalizeFieldType` 先经 `mapToFieldType` 折叠到语义类型。

### 5. 带精度后缀形态（"DECIMAL(14,2)"）
导入草稿的真实形态，不拆解则全字段比对永不等。
修复：`TableStruct.normalizeFieldTypes()` 正则拆解为语义类型 + maxLength + scale
（已显式填写的长度/标度不覆盖）；saveTableStruct / updateTableStruct / publishTable 三处调用。

### 6. 物理主键被历史列重建弄丢
rename→add→drop 旧主键列时约束随之删除，物理表无主键但草稿声明有 → 比对永不等。
修复：`TableDdlDefaults.appendPrimaryKeySql` 补建主键（只增不删；元数据已有主键但
与草稿不一致时不隐式替换，交由反向工程处理）。

### 7. columnOrder 参与比对
meta 列序（字母序）vs 草稿设计序，顺序差异被误判为待发布变更。
修复：`TableStructureState.COLUMN_FIELDS` 剔除 columnOrder（物理列序建表后不可变更）。

### 8. 回执死锁（同指纹已完结回执一律拒绝）
失败后表状态不变 → 指纹不变 → 同指纹重试永远被 L379 的回执检查拒绝，只能手工清表。
修复：`beginPublishAttempt` 只拒 running 占位；已完结回执（failed/unverified/unknown）
允许人工重试并 mergeObject 覆盖。重放安全由 DDL 差异比对保证（结构一致时重试是 0 DDL 幂等）。

### 9. rebuild 盲区（create table 撞已存在的表）
上次发布建表成功但死在 savePendingToMeta 前：meta 卡 W，makeAlterTableSqlList 见 W 即生成
create table → 重试撞 "Table already exists [42101-232]"。
修复：rebuild 判定加 `!tableExists(...)` 物理存在性检查，物理存在走比对路径。

### 10. 批量发布"失败即中断"
一张表失败，后续全部不执行。
修复：`publishDatabaseTables` catch ObjectException 跳过继续，返回 successTables /
remainingTables；前端提示"失败表可修复后单独重试"（database-admin-host.ts）。

### 11. 前端"编辑会话有未保存修改"拦截发布（用户实际痛点）
**现象**：批量确认发布时 8 张表被标"跳过：编辑会话有未保存修改，已跳过"，
后端无任何报错——因为请求根本没发出。
**链路**：useWorkspaceHost 注册的对账保护回调报告 dirty 会话（含**无 tab 的孤儿会话**，
用户不可见、保存按钮灰、无解除入口）→ synced-vfs.withDatabaseDesignProtection 生成
表级 blocked → protectDatabaseTarget 抛 DATABASE_TARGET_PROTECTED → 行标"跳过"。
**定性**：该保护的本意是对账/修复**防覆盖**（覆盖本地文件会丢未保存内容），但发布读的是
服务器已保存草稿、不碰本地会话——拦截无保护效果，只有死锁。
**修复**：
- editor-core `workspace-maintenance.ts` 导出 `EDITOR_UNSAVED_REASONS` +
  `isEditorUnsavedReason()`；
- useWorkspaceHost 两处文案改用常量；
- synced-vfs `withDatabaseDesignProtection` 剔除该类条目；其余保护
  （表结构正在保存、同步冲突、未同步操作、本地草稿不稳定、通配 '*'）全部保留。

### 12. 完全一致仍挂"待发布"（用户提出）
三者（草稿/元数据/物理）已一致、0 条 DDL 的表，状态仍是历史遗留 W，
要求用户空跑一次发布才能翻 S。
**2026-09-30 当时修复**：预览曾直接修正 PUBLISH_STATUS。
**2026-10-02 当前行为**：项目写入门禁要求预览只读，已移除 `selfHeal` 参数及预览中的
DAO 更新。0 条 DDL 且结构一致时预览报告一致，但保留原 W；用户明确确认发布后，
实际共享项目代数和资源 scope 保护下才写 S。索引证据陈旧仍保持 W。
对应当前测试为 `consistentTablePreviewIsReadOnlyAndExplicitPublishChangesStatus`。

## 三、测试基线

- centit-persistence（jdk17 分支）：centit-database 27/27，已 `mvn install`；
- locode resource 包：122/122（新增 consistentTableSelfHealsToPublishedOnPreview、
  retryAfterInterruptedPublishDoesNotRecreateExistingTable、lostPrimaryKeyIsRestoredOnPublish
  等用例）；
- 前端：editor-core 310/310、editor-ui useWorkspaceHost 54/54、
  locode-shell synced-vfs-v2 30/30（新增"unsaved 不阻断、其他 reason 仍阻断"用例）。

## 四、遗留问题（2026-09-30 用户反馈"问题依然如旧"）

修复 11/12 落地后用户重启验证，反馈现象未变。**最可能原因：前端访问的是 dist
构建产物，而本次改动未重新构建**（修复 11 在 editor-core/editor-ui/locode-shell 三层）。
后续排查建议：

1. 确认用户访问的前端服务形态（vite dev / dist 产物），dist 必须重新构建部署；
2. 若重建后仍被跳过：浏览器 DevTools → Application → Local Storage，查
   `locode-maintenance:{scope}:source:*` 键的 files 内容，确认 dirty 条目的 key 与
   reason，再沿 useWorkspaceHost 回调定位 dirty 会话来源（孤儿会话的产生路径未根治，
   tab.close 正常会 removeSession，来源疑似发布刷新设计文档等旁路写入）；
3. 跳过原因文案若非"未保存修改"类（如"有待同步、冲突或结果未确认的操作"），属
   outbox/冲突保护，需先在工作区同步面板处理未确认操作；
4. 按 2026-10-02 当前合同，点开预览不会改 PUBLISH_STATUS；确认发布后再核实 S。
   确认写请求必须带初次资源读取时冻结的 `X-Project-Generations`，发送时不得获取新代数。

## 五、涉及文件清单

后端（locode）：
- resource/po/TableStruct.java（normalizeFieldTypes）
- resource/service/impl/TableStructManagerImpl.java（三处归一调用、回执放宽、
  批量跳过继续、当前纯只读 previewPublish 与共享写门禁）
- resource/service/impl/TableBatchManagerImpl.java（rebuild 判定加 tableExists）
- resource/utils/TableDdlDefaults.java（appendPrimaryKeySql）
- resource/utils/TableStructureState.java（COLUMN_FIELDS 剔除 columnOrder）
- i18n 资源与测试（MetadataLayersH2Test / TableIndexPublishTest / MetadataPublishReceiptTest）

后端（centit-persistence jdk17）：
- centit-database FieldType.java（normalizeFieldType 经 mapToFieldType 折叠、
  precisionMatters 收敛）
- centit-database DDLUtils.java（sameFieldType 语义等价 + 定长类型不比精度）

前端（locode-www）：
- packages/editor-core/src/workspace-maintenance.ts（EDITOR_UNSAVED_REASONS）
- packages/editor-ui/src/hooks/useWorkspaceHost.ts（文案改常量）
- apps/locode-shell/src/locode/synced-vfs.ts（withDatabaseDesignProtection 过滤）
- apps/preview/src/features/admin/database-admin-host.ts（批量发布提示文案）
- 相关测试：synced-vfs-v2.test.ts、useWorkspaceHost.test.tsx

## 六、附：表结构设计页面 Diff 按钮机制（2026-10-01 梳理）

**作用**：强制对"物理真实库 / 设计草稿（F_TABLE_STRUCT）/ 已发布元数据（F_META_TABLE、
F_META_COLUMN）"三方做一次结构比对，刷新画布上每张表的状态结论。它是页面所有状态显示的数据源头。

**链路**：

```
Diff 按钮（ErCanvas.tsx:3773，runDiff(undefined, {forceRemoteScan: true})）
  → enqueueResourceDiffScan({force: true})                     ErCanvas.tsx:1384
  → host 命令 enqueueLocodeDatabaseDiffScan                    locode-shell database-resource-host.ts:2531
      force=true：清内存缓存（authoritativeSchemaSuccessReads + 元数据表清单缓存）
  → scanSchemaBundle 并发 4 三方只读扫描（后台任务"数据库 Diff · 资源名"带进度条）
  → 结果持久化 → readCachedSchemaBundle 取回
  → 前端 compareDatabaseSchemas 计算 → setCompareResult
```

**比对结果的消费方**：
- 画布节点颜色：图例五档"已一致/草稿新增/有差异/未对齐/删除缺失"（STATUS_LEGEND_ITEMS）；
- 工具栏角标：发布 (N)、反向工程 (N) = `buildTableOperationRows(...).filter(eligible)`（ErCanvas.tsx:3735）；
- **发布/反向工程面板的行状态列**（未发布/待发布更新/物理结构有变化/已发布/仅物理表/待重建）
  ——来自这次前端比对，**不是直接读 PUBLISH_STATUS 字段**；
- 行级 eligible/reason 判定（"没有待发布变更""请先处理物理表与元数据差异"等）。

**force 语义**：打开设计文件时自动跑一次（每文件一次）；之后面板刷新（如发布完成后 read()）
命中 authoritativeSchemaSuccessReads 缓存直接返回、不发请求；点 Diff 按钮 = 绕过缓存强制重扫
（并带 refreshMetadata: true）。适用场景：状态疑似过期、有人用数据库工具直接改过库、
发布后面板刷新被打断后手动补齐状态。

**与本次排障的关联**："数据库状态读取失败，请稍后刷新重试""操作已成功，但刷新失败：请求过于频繁"
都是这条链路被打断的表现——前者是 openTableOperation 的 read()（即 diff 扫描）失败，
后者是限流 429（该误伤 2026-10-01 已修：RateLimitFilter 放行 GET/HEAD/OPTIONS，只统计写请求）。

## 七、附：Redis 宕机影响（2026-10-01）

本地 application.yaml 已把 cache-redis / session-redis 都指向 127.0.0.1:6379，且
RedisSessionPersistenceConfig 的 @ConditionalOnProperty 被注释（session-redis 强制启用）。
Redis 起不来时页面基本不可用，不只是 Diff：

1. **session 读写全挂**（session 存 db4）——Spring Session 解析登录态就要连 Redis，
   几乎所有带会话的请求（含 Diff 的只读 GET）都会失败；
2. **写请求（POST，含发布/保存）** 还会先撞限流过滤器 redisTemplate.execute 抛连接异常 → 500
   （GET/HEAD/OPTIONS 放行只解决"不碰限流 Redis"，救不了 session）；
3. 恢复优先 `brew services start redis`（配置无密码，起来即用）；短期确实起不了可恢复
   @ConditionalOnProperty 并设 `framework.session-redis.enabled: false` 走容器内存 session
   （仅适合单机调试，无跨进程共享 session）。
