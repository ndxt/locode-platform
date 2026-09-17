# Resource 模块元数据反向工程（syncDb）优化改进方案

> 状态：**部分执行**。第一阶段（修 P0-1/P1-1 bug + tableId 确定性生成，2026-06-22）已落地并编译通过，见第八节执行进度；分布式锁、唯一索引（DBA 侧）及 P2 清理项未执行。
> 涉及代码：`locode-platform-core/src/main/java/net/locode/platform/resource/`
> 核心方法：`MetaDataManagerImpl.syncDb()`（`MetaDataManagerImpl.java:78-106`）
> 创建日期：2026-06-22

---

## 一、背景与问题概述

`MetaDataManagerImpl.syncDb()` 负责**反向工程**：读取关系数据库（MySQL/Oracle 等）的物理表结构，同步到平台元数据表（`f_meta_table` / `f_meta_column` / `f_meta_relation`），实现"物理库 → 元数据"的单向同步。

对外暴露两个 REST 接口（`MetaDataController`）：
- `POST /res/meta/syncTables`：同步指定表（`MetaDataController.java:178-203`）
- `POST /res/meta/syncDatabase/{databaseId}`：反向全库（`MetaDataController.java:206-221`）

### 用户反馈的核心问题（重放/并发）

> 当多个用户同时调用针对某个数据库进行反向工程，或一个用户连续多次发送反向工程同一个数据库的元数据时，就会导致**同一张表被添加多次**。

用户提出两个解决方向：
1. **检测冲突任务**（加锁 / 任务排他）
2. **修改 tableId 生成策略**（不能是现在这样随机的），保证相同表生成的 id 一致

经分析，**这两个方向都需要，但单独都不够，需要组合多重防线**。下面是详细分析。

---

## 二、反向工程流程梳理（现状）

### 2.1 syncDb 主流程（`MetaDataManagerImpl.java:78-106`）

```
syncDb(databaseCode, recorder, tableNames)
  │
  ├─① getJdbcMetadata(databaseCode, ...)          // 连物理库读 schema（L126-141）
  │     └─ AbstractDBConnectPools.getDbcpConnect() // HikariCP 连接池
  │     └─ JdbcMetadata.listTables()               // JDBC DatabaseMetaData
  │
  ├─② metaTableDao.listMetaTableByNames(...)       // 读现有元数据【快照】（L84/L87）
  │
  ├─③ compareMetaBetweenDbTables(metaTables, dbTables, ...)  // 内存归并比对（L90-92, L297-341）
  │     └─ 返回 Triple<insertList, updatePairs, delList>
  │
  ├─④ addSyncData(insertList)      → addSyncSingleTable() → metaTableDao.saveNewObject()  // 新增（L93-95, L385-389）
  ├─⑤ deleteSyncData(delList)      → metaTableDao.deleteObjectById()                      // 删除（L96-98, L409-416）
  └─⑥ updateSyncData(updatePairs)  → 列级 add/delete/update                               // 更新（L99-101, L418-460）
```

### 2.2 关键数据结构

| PO | 表名 | 主键 | 生成策略 |
|---|---|---|---|
| `MetaTable` | `f_meta_table` | `tableId`（单主键） | `UUID22` 随机（`MetaTable.java:31`） |
| `MetaColumn` | `f_meta_column` | `(tableId, columnName)`（**复合主键**） | 无独立生成，`tableId` 取自父 `MetaTable` |
| `MetaRelation` | `f_meta_relation` | `relationId`（单主键） | `UUID22` 随机 |
| `TableStruct` | `F_TABLE_STRUCT`（草稿） | `tableId` | `UUID22` 随机，**与 MetaTable 共用同一 tableId** |

- `UUID22` = `UUID.randomUUID()`（纯随机 122 位）的 Base64URLSafe 编码，22 字符（`UuidOpt.getUuidAsString22()`）。
- 业务键：`MetaTable(serviceId, tableName)`，其中 `serviceId` 即 `databaseCode`。

### 2.3 现有 DAO 能力

- `MetaTableDao.getMetaTableByName(serviceId, tableName)`（`MetaTableDao.java:19-22`）—— 按业务键查询单条。
- `MetaTableDao.isTableNameExist(serviceId, tableName)`（`MetaTableDao.java:57-61`）—— `SELECT COUNT(1) ... WHERE TABLE_NAME=? AND SERVICE_ID=?`，**正确的存在性检查，但 syncDb 没有调用它**。

---

## 三、发现的问题清单

按严重程度分级。**P0 = 直接导致重复表问题**。

### 🔴 P0-1：`addSyncSingleTable` 防重检查的查询 key 写错（防重形同虚设）

**位置**：`MetaDataManagerImpl.java:343-350`

```java
private void addSyncSingleTable(String databaseCode, String recorder, SimpleTableInfo insertNewTable, String tableId) {
    // 检查表是否已存在，避免重复同步导致重复记录
    List<MetaTable> existingTables = metaTableDao.listObjectsByProperties(
            CollectionsOpt.createHashMap("databaseCode", databaseCode, "tableName_eq", insertNewTable.getTableName()));
    //                              ^^^^^^^^^^^^^^^^ BUG：MetaTable 没有 databaseCode 字段，应为 "serviceId"
    if (existingTables != null && !existingTables.isEmpty()) {
        logger.warn("表 {} 已存在于数据库 {} 中，跳过重复添加", ...);
        return;
    }
    ...
}
```

**问题**：`MetaTable` PO 的字段是 `serviceId`（列 `service_id`，`MetaTable.java:38-40`），**根本没有 `databaseCode` 字段**。`listObjectsByProperties` 按属性名匹配，传入不存在的属性 `databaseCode` 会被框架忽略或导致查询异常，防重检查**实际不生效**（或只按 `tableName_eq` 跨库匹配，更糟）。

**影响**：这是应用层唯一的防重防线，它失效了。应该改用现成的 `metaTableDao.isTableNameExist(serviceId, tableName)` 或 `getMetaTableByName`。

---

### 🔴 P0-2：`syncDb` 主流程存在 TOCTOU 并发竞态窗口

**位置**：`MetaDataManagerImpl.java:82-101` + `compareMetaBetweenDbTables`（`L297-341`）

**机制**：
1. 请求 A 和 B 几乎同时进入 `syncDb`。
2. 各自在 ② 读取元数据**快照**——此时两个快照都不包含将要新增的表 T。
3. 各自的 ③ `compareMetaBetweenDbTables` 都把 T 放入 `insertList`。
4. 各自执行 ④ `addSyncData` → `saveNewObject`。
5. 结果：表 T 被**插入两次**（且因为 tableId 随机，两条记录 tableId 不同，连主键都拦不住）。

**影响**：这是"多用户同时反向"和"单用户连续多次反向"重复插入的**根因窗口**。即便修好 P0-1 的防重检查，`先查后插` 之间仍有时间差，并发下仍可双写（典型的 check-then-act 竞态）。

---

### 🔴 P0-3：数据库层无 `(service_id, table_name)` 唯一约束（最后防线缺失）

**位置**：`MetaTable.java:21-22`（无 `@UniqueConstraint`），仓库内无建表 DDL（`document/sql/` 仅含 initData 与 cleanup 脚本）。

**问题**：`f_meta_table` 对业务键 `(service_id, table_name)` 没有唯一索引。即便应用层检查全部失效，数据库也不会阻止重复行——这是本应作为"最终防线"的兜底机制缺失。

---

### 🔴 P0-4：tableId 随机生成，相同表每次反向得到不同 ID

**位置**：`MetaTable.java:31`（`@ValueGenerator(UUID22)`）；`MetaDataManagerImpl.java:361, 371`（手动 `UuidOpt.getUuidAsString22()`）

**问题**：随机 UUID22 使得"同一张物理表"每次反向工程生成的 `tableId` 都不同。后果：
- 即使 P0-1/P0-2 的竞态发生、表被插入了两次，两条记录 `tableId` 不同，**主键约束拦不住**，重复数据无法通过 ID 识别和去重。
- 下游所有依赖 `tableId` 的关联（`f_meta_column.table_id`、`f_meta_relation`、`TableStruct`、`OptApiInfo`、页面引用等）面对同一张表会有多份不一致的引用。

这正是用户指出的"修改 tableId 生成策略"的必要性。

---

### 🟠 P1-1：`addSyncSingleTable` 中 tableId 赋值逻辑混乱、存在覆盖 bug

**位置**：`MetaDataManagerImpl.java:358-372`

```java
if (tableId != null) {
    metaTable.setTableId(tableId);                       // ① 外部传入（发布视图时 struct.getTableId()）
} else if (StringUtils.isBlank(metaTable.getTableId())) {
    metaTable.setTableId(UuidOpt.getUuidAsString22());   // ② 手动随机生成
}
...
TableStruct tableStruct = tableStructDao.getTableByName(metaTable.getServiceId(), metaTable.getTableName());
if (tableStruct != null) {
    metaTable.setTableId(tableStruct.getTableId());      // ③ 覆盖为草稿ID
} else {
    metaTable.setTableId(UuidOpt.getUuidAsString22());   // ④ 又随机生成一次，【覆盖了①和②！】
}
```

**问题**：第 367-372 行的 `if/else` **无条件执行**。当 `tableStruct == null` 时，第 371 行重新生成的随机 UUID 会**覆盖**前面 ① 外部传入的 `tableId`，导致 `syncSingleTable` 在新增场景下传入的 `tableId`（草稿 ID）失效。逻辑存在三处赋值、相互覆盖，可读性差且行为不可预期。

---

### 🟠 P1-2：无分布式锁，单机锁也未被反向工程调用

**现状**：
- 项目**没有**任何分布式锁（无 Redisson / 无 `setIfAbsent` 封装；全仓库 grep `RedisLock`/`RLock`/`lock4j` = 0 命中）。
- `ResourceLock`（`framework/utils/ResourceLock.java`）是**单机内存锁**（`ConcurrentHashMap`，120s 超时），仅被 `ResourceBaseController` 使用。
- `MetaDataController` **不继承** `ResourceBaseController`，`syncTables`/`syncDatabase` 全程不调用任何锁。

**影响**：多节点部署（生产环境常见）下，任何应用层检查都会被跨节点并发穿透。单机锁在本场景完全无效。

> 注：项目已具备 `StringRedisTemplate`（Spring Boot 自动配置，`RateLimitFilter` 已使用），实现基于 Redis 的分布式锁**无需引入新依赖**。

---

### 🟠 P1-3：`@Transactional` 不能解决本问题

`MetaDataManagerImpl` 类级 `@Transactional`（`MetaDataManagerImpl.java:38`）。Spring 默认 `REQUIRED` + 数据库默认隔离级别（通常 READ_COMMITTED）。事务只保证原子提交，**不提供"同一 databaseCode 互斥"**，两个并发事务都能读到"表不存在"然后各自插入。`@Transactional` 不是此问题的解法。

---

### 🟡 P2-1：`getJdbcMetadata` 事务范围过大、连接使用不规范

**位置**：`MetaDataManagerImpl.java:126-141`

- `syncDb` 整体在 `@Transactional` 中，但 ① `getJdbcMetadata` 连接的是**目标业务库**（与元数据库不同），却包在写元数据的事务里，事务持续时间被外部 JDBC 元数据读取（可能很慢）拉长，占用元数据库连接。
- 获取的 `Connection` 用 try-with-resources 关闭，但 `setAutoCommit(false)`（在 `AbstractDBConnectPools` 中）后未显式 commit/rollback（依赖 Hikari 关闭时的行为，潜在风险）。

---

### 🟡 P2-2：`updateSyncData` 变量命名混乱（可读性 bug）

**位置**：`MetaDataManagerImpl.java:418-424`

```java
MetaTable oldTable = pair.getLeft();
...
MetaTable metaTable = oldTable.convertFromDbTable(newTable);  // convertFromDbTable 返回 this，即 oldTable
oldTable = metaTableDao.fetchObjectReferences(oldTable);       // oldTable 被 reassign，语义混乱
```

`convertFromDbTable` 返回 `this`（`MetaTable.java:307`），`oldTable` 与 `metaTable` 实为同一对象，后续 `metaTable.setColumns(...)` 与 `oldTable.getColumns()` 混用，可读性差，易引入误改。

---

### 🟡 P2-3：`compareMetaBetweenDbTables` 大小写处理不一致

**位置**：`MetaDataManagerImpl.java:91-92`，比对用 `toUpperCase()`；但 `TableStructDao.isTableNameExist` 用 `LOWER()`（`TableStructDao.java:46-50`），`MetaTableDao.isTableNameExist` 用精确匹配（无大小写处理）。

不同入口对表名大小写的处理不统一，跨数据库（MySQL 默认大小写敏感与 OS 相关、Oracle 全大写）时可能造成"同表被判为不同表"或反之。

---

### 🟡 P2-4：缺少批量/级联清理能力，重复数据难修正

`MetaColumnDao` 只有按联合主键查的方法（`MetaColumnDao.java:12-14`），没有"按 tableId 批量删除列"的便捷方法。一旦发生重复表，手工清理成本高（`document/sql/cleanup_metadata_by_table_id.sql` 的存在侧面印证了重复数据问题已经发生过）。

---

## 四、改进方案设计

### 方案选型：**组合防线（推荐）**

针对用户提出的两个方向，我的结论是：**两者都需要，且需补充数据库唯一约束**。任一单点都不足以根治。

```
┌─────────────────────────────────────────────────────────────────┐
│  防线 1：分布式锁（按 databaseCode）   ← 用户思路①"检测冲突任务"  │
│    作用：串行化同一数据库的反向工程，消除并发竞态窗口           │
├─────────────────────────────────────────────────────────────────┤
│  防线 2：幂等 upsert + tableId 复用    ← 用户思路②"相同表ID一致"  │
│    作用：查优先，已存在则复用 tableId 走更新，保证相同表 ID 一致 │
├─────────────────────────────────────────────────────────────────┤
│  防线 3：数据库唯一约束 (service_id, table_name)  ← 兜底         │
│    作用：即便前两层失效，数据库拒绝重复行，捕获冲突降级为更新    │
└─────────────────────────────────────────────────────────────────┘
```

下面分别展开。

---

### 方案 1：检测冲突任务 —— 基于 Redis 的分布式锁（对应用户思路①）

**目标**：同一 `databaseCode` 的反向工程全局串行化，从源头消除并发窗口。

**实现**：用项目已有的 `StringRedisTemplate`，`SET key value NX EX timeout` 原子加锁，`try/finally` 释放。

**锁粒度**：`lock:syncdb:{databaseCode}`（全库反向与按表反向都按 databaseCode 互斥，避免同一库的表级反向互相干扰；按表反向的多个表名共享一把库级锁，实现简单且足够）。

**接口语义**：
- 方案 1A（**拒绝**，推荐）：获取不到锁立即返回"反向工程任务进行中，请稍后重试"（友好提示 + 操作日志可见），让前端轮询/提示用户。
- 方案 1B（**阻塞等待**）：自旋或带超时等待锁释放。实现复杂、占用请求线程，不推荐。

**新增文件**：
- `locode-platform-core/.../framework/utils/DistributedLock.java`（或 `RedisLockUtils`）：封装 `tryLock(key, value, timeout)` / `unlock(key, value)`，用 Lua 脚本保证释放安全（value 校验防误删）。

**改动点**：
- `MetaDataManagerImpl.syncDb()` 入口加锁；`syncSingleTable()`（发布视图时调用）共享同一把锁。
- `MetaDataController` 捕获锁冲突异常，返回 702 错误码 + 国际化提示。

**权衡**：
- ✅ 直接消除 P0-2 竞态窗口，效果立竿见影。
- ✅ 无需新依赖（已有 StringRedisTemplate）。
- ⚠️ 单 Redis 故障时锁失效 → 需配合防线 3（唯一约束）兜底。
- ⚠️ 锁超时时间需合理设置（反向全库可能耗时较长，建议 300s，并配合锁续期或按"任务心跳"）。

---

### 方案 2：幂等 upsert + tableId 复用（对应用户思路②）

**目标**：保证"相同表（serviceId + tableName）反向工程后 tableId 一致、记录唯一"。

关于"tableId 确定性生成策略"，有两种实现路线，**需用户决策**：

#### 路线 2A（推荐）：保留 UUID22，改为"查优先的幂等 upsert"

**做法**：`addSyncSingleTable` 改为：
1. 先 `metaTableDao.getMetaTableByName(serviceId, tableName)` 查询。
2. **已存在** → 复用其 `tableId`，走列级合并更新（即复用现有 `updateSyncData` 的单表逻辑）。
3. **不存在** → `saveNewObject`（保留 UUID22 随机）。

**效果**：
- 第一次反向生成随机 ID；**后续重复反向复用第一次的 ID**，天然实现"相同表 ID 一致"。
- 不改变 ID 生成算法，**不破坏 `TableStruct` 与 `MetaTable` 共用 tableId 的现有设计**（发布流程 `savePendingToMeta` 用 `struct.tableId`，不受影响）。

**优点**：改动小、风险低、与现有设计一致。

#### 路线 2B（可选）：确定性 tableId（基于名字的 UUID）

**做法**：tableId 改为基于 `(serviceId, tableName)` 的确定性生成，例如：
```java
// Type 3 UUID（基于名字），相同输入永远产生相同 UUID
String tableId = UuidOpt.uuidToBase64String(
    UUID.nameUUIDFromBytes((serviceId + ":" + tableName).getBytes(StandardCharsets.UTF_8)));
```

**优点**：即便数据库被清空重建，同一张表的 ID 仍稳定；天然配合数据库主键约束防重。

**⚠️ 风险（需重点评估）**：
1. **破坏草稿/正式共用 ID 设计**：`TableStruct.tableId` 仍是随机 UUID，发布时 `savePendingToMeta` 用 `struct.tableId` 写入 `MetaTable`。若 `MetaTable` 改用确定性 ID，则"先设计后反向"与"先反向后设计"两条路径产生的 tableId 不一致，可能导致同一张表出现两条 MetaTable（一条确定性 ID 来自反向，一条随机 ID 来自发布）。
2. **历史数据兼容**：已存在的 MetaTable 用的是随机 ID，改策略后新反向的确定性 ID 与旧 ID 不一致，需要数据迁移或"查优先"过渡。
3. **表名/schema 变更**：若物理表改名，确定性 ID 随之改变，丢失关联。

> **建议**：优先采用路线 2A（幂等 upsert）。路线 2B 仅在用户明确需要"跨环境 ID 稳定"时采用，且需同时改造 `TableStruct` 的 ID 策略并做数据迁移——成本显著更高。

---

### 方案 3：数据库唯一约束兜底

**目标**：为 `f_meta_table(service_id, table_name)` 添加唯一索引，作为最后一道防线。

**DDL**（需在部署/运维侧执行，仓库内无建表脚本，建议新增迁移 SQL）：
```sql
-- 若已存在重复数据，需先去重（参考 document/sql/cleanup_metadata_by_table_id.sql）
ALTER TABLE f_meta_table ADD UNIQUE INDEX uk_service_table (service_id, table_name);
```

**配套代码**：`addSyncSingleTable` 的 `saveNewObject` 捕获唯一约束冲突异常（`DuplicateKeyException` / SQLState 23000），降级为"查询已有记录 → 复用 tableId → 走更新"。

**作用**：即便分布式锁与查优先逻辑都失效（如 Redis 故障、多节点极端并发），数据库拒绝重复插入，保证数据最终一致。

---

### 方案 4：修复已识别的代码 Bug（P0-1 / P1-1 / P2-*）

无论上述方案如何取舍，以下 bug 都应修复：

1. **P0-1**：`addSyncSingleTable`（L346）查询 key `"databaseCode"` → 改用 `metaTableDao.getMetaTableByName(serviceId, tableName)`。
2. **P1-1**：重写 `addSyncSingleTable` 的 tableId 赋值逻辑，消除三处覆盖（见下方计划）。
3. **P2-2**：`updateSyncData` 变量命名整理。
4. **P2-3**：统一表名大小写比对策略（建议统一 `toLowerCase`，与 `TableStructDao` 一致）。
5. **P2-1**：`getJdbcMetadata` 移出写事务范围（`@Transactional` 拆分或 `Propagation.REQUIRES_NEW`/独立方法），避免长事务。

---

## 五、改进计划（分阶段，待确认后执行）

### 阶段一：修复现有 Bug + 数据库兜底（必做，风险最低）

| # | 文件 / 方法 | 改动 |
|---|---|---|
| 1.1 | `MetaDataManagerImpl.java:343-383` `addSyncSingleTable` | **修复 P0-1**：防重查询改用 `metaTableDao.getMetaTableByName(serviceId, tableName)`；**修复 P1-1**：重写 tableId 赋值（查优先：已存在复用其 ID 走更新；不存在且无外部传入 ID 才生成新 UUID22；外部传入 ID 优先） |
| 1.2 | `MetaDataManagerImpl.java:418-460` `updateSyncData` | **修复 P2-2**：整理 `oldTable`/`metaTable` 命名与引用 |
| 1.3 | 新增 `document/sql/meta_table_unique_index.sql` | **防线 3**：添加 `uk_service_table` 唯一索引（附去重预处理说明） |
| 1.4 | `addSyncSingleTable` `saveNewObject` | 捕获唯一约束冲突，降级为查询+更新（配合 1.3） |

### 阶段二：幂等 upsert 改造（对应用户思路②）

| # | 文件 / 方法 | 改动 |
|---|---|---|
| 2.1 | `MetaDataManagerImpl.java:343-383` `addSyncSingleTable` | 按路线 2A 改造：查优先，已存在复用 tableId 走列合并更新；保证相同表 ID 一致 |
| 2.2 | `MetaDataManagerImpl.java:78-106` `syncDb` | 复核 `addSyncData` 路径，确保新增走改造后的幂等逻辑 |
| 2.3 | （可选）`MetaColumnDao` | 新增 `deleteColumnsByTableId(tableId)` 便捷方法，支持幂等更新时的列清理（P2-4） |

### 阶段三：分布式锁（对应用户思路①）

| # | 文件 / 方法 | 改动 |
|---|---|---|
| 3.1 | 新增 `framework/utils/DistributedLock.java` | 基于 `StringRedisTemplate` 的 `tryLock`/`unlock`（Lua 脚本安全释放），锁超时 300s |
| 3.2 | `MetaDataManagerImpl.java:78` `syncDb` | 入口加锁 `lock:syncdb:{databaseCode}`；`syncSingleTable` 共享同一把锁 |
| 3.3 | `MetaDataController.java:178, 206` | 捕获锁冲突，返回 702 + 国际化消息（"反向工程任务进行中，请稍后"） |
| 3.4 | `messages.properties` / `messages_zh_CN.properties` | 新增 `error.702.syncdb_task_conflict` 文案 |

### 阶段四：大小写与事务规范化（增强）

| # | 文件 / 方法 | 改动 |
|---|---|---|
| 4.1 | `compareMetaBetweenDbTables` 调用处（L91-92, L275-276） | **P2-3**：统一 `toUpperCase`/`toLowerCase` 比对策略 |
| 4.2 | `getJdbcMetadata`（L126-141）与 `syncDb` | **P2-1**：将物理库元数据读取移出写事务，避免长事务 |

---

## 六、需用户确认的决策点

**请逐项确认后我再开始执行：**

1. **整体方案**：是否采纳"组合防线"（分布式锁 + 幂等 upsert + 唯一约束 + bug 修复）？还是只做其中部分？

2. **tableId 策略（关键）**：
   - [ ] 路线 2A：保留 UUID22 + 查优先幂等 upsert（**推荐**，改动小、不破坏现有设计）
   - [ ] 路线 2B：确定性 tableId（基于 serviceId+tableName 哈希，需同步改造 TableStruct 并做数据迁移）
   - [ ] 两者结合

3. **分布式锁的冲突策略**：
   - [ ] 方案 1A：获取不到锁立即拒绝并返回提示（**推荐**）
   - [ ] 方案 1B：阻塞等待锁

4. **数据库唯一约束**：是否允许新增 `uk_service_table` 唯一索引？（若现有数据已有重复，需先执行去重脚本，我会在 SQL 中提供）

5. **执行范围**：四个阶段是否全部执行，还是先做阶段一/二（修 bug + 幂等），阶段三（锁）后续再评估？

---

## 七、风险与权衡小结

| 方案 | 优点 | 风险/成本 |
|---|---|---|
| 幂等 upsert（2A） | 改动小、兼容现有设计、保证 ID 一致 | 依赖查询，并发下仍需锁/约束兜底 |
| 确定性 ID（2B） | ID 跨环境稳定、天然防重 | 破坏草稿/正式共用 ID 设计，需迁移历史数据 |
| 分布式锁 | 消除并发窗口、无新依赖 | Redis 故障时锁失效（有唯一约束兜底）；需合理设超时 |
| 唯一约束 | 最终防线、实现简单 | 现有脏数据需先去重；改动数据库 schema |

---

## 附：关键代码位置索引

| 关注点 | 文件:行号 |
|---|---|
| syncDb 主入口 | `MetaDataManagerImpl.java:78-106` |
| syncSingleTable | `MetaDataManagerImpl.java:108-124` |
| addSyncSingleTable（bug 集中地） | `MetaDataManagerImpl.java:343-383` |
| addSyncSingleTableColumn | `MetaDataManagerImpl.java:391-407` |
| updateSyncData | `MetaDataManagerImpl.java:418-460` |
| compareMetaBetweenDbTables | `MetaDataManagerImpl.java:297-341` |
| getJdbcMetadata | `MetaDataManagerImpl.java:126-141` |
| MetaTable PO（tableId 生成、无唯一约束） | `MetaTable.java:28-32` |
| MetaTableDao.isTableNameExist（未复用） | `MetaTableDao.java:57-61` |
| ResourceLock（单机锁，未被调用） | `framework/utils/ResourceLock.java` |
| Controller syncDb 接口 | `MetaDataController.java:178-221` |
| 发布视图调用 syncSingleTable | `TableStructManagerImpl.java:630` |

---

---

## 八、执行进度

### ✅ 第一步已完成（2026-06-22）：修复 bug + 改 tableId 生成策略为确定性 ID

**用户确认的范围**：仅做"修 bug + 改 ID 策略"。数据库唯一索引交 DBA 处理；分布式锁、并发优雅降级留到后续步骤。

**已确认的两个决策点**：
- tableId 生成时物理表名**归一化为大写**（`toUpperCase(Locale.ROOT)`），与 `compareMetaBetweenDbTables`（L91-92）的大小写不敏感比对策略一致。
- 极端并发下第二个请求**报错即可**（确定性 ID + 主键约束保证不产生脏数据，不优雅降级）。

**改动 1：`MetaTable.java` 新增确定性 tableId 生成方法**
- 新增 `public static String deterministicTableId(String serviceId, String tableName)`：
  - 算法：`MD5(serviceId + ":" + tableName.toUpperCase(Locale.ROOT))` → 16 字节 → `Base64.encodeBase64URLSafe` 取前 22 字符。
  - 编码方式与 `UuidOpt.uuidToBase64String` 完全一致，与现有 UUID22 格式/长度兼容，数据库字段无需调整。
- 复用现有工具（无新依赖）：`com.centit.support.security.Md5Encoder.rawEncode`、`org.apache.commons.codec.binary.Base64.encodeBase64URLSafe`。
- 新增 import：`Md5Encoder`、`Base64`、`StandardCharsets`。

**改动 2：`MetaDataManagerImpl.addSyncSingleTable` 重写（修复 P0-1 / P1-1）**
- **修复 P0-1**：防重检查从错误的 `"databaseCode"` key 改为 `metaTableDao.getMetaTableByName(databaseCode, tableName)`（正确的业务键）。
- **修复 P1-1**：清理原 tableId 三处赋值相互覆盖的混乱。
- **查优先幂等**：已存在则复用其 tableId 走 `updateSyncData`，保证重复反向不产生重复记录、ID 一致。
- **新增时 tableId 优先级**：外部传入（发布视图场景）> 已存在草稿 `TableStruct` 的 ID（保持草稿/正式共用 ID 设计）> 确定性 ID（`MetaTable.deterministicTableId`）。
- 移除不再使用的 `import com.centit.support.algorithm.UuidOpt;`。

**验证**：`mvn -pl locode-platform-core -am clean compile -DskipTests` → BUILD SUCCESS。

**第一步对并发场景的效果**：
- 单用户连续多次反向同一库 → 查优先命中走更新，**不重复**，tableId 一致。
- 极端并发（两请求同时查到不存在）→ 确定性 tableId 相同 → 第二个 `saveNewObject` 主键冲突抛异常 → 本次失败但**不产生脏数据**。

### ⏭️ 后续待办（未执行）
- **阶段二**：幂等 upsert 配套（如 `MetaColumnDao.deleteColumnsByTableId` 便捷方法）——大部分已被第一步的"查优先"覆盖，可按需补做。
- **阶段三**：基于 Redis（`StringRedisTemplate`）的分布式锁 + 并发主键冲突优雅降级（`REQUIRES_NEW`）。
- **DBA 侧**：`f_meta_table` 添加 `uk_service_table (service_id, table_name)` 唯一索引（附去重预处理）。
- **阶段四**：`updateSyncData` 变量命名整理（P2-2）、`getJdbcMetadata` 事务拆分（P2-1）、大小写比对统一（P2-3）。

---

> 说明：本文档前七节为初始分析与方案设计；第八节为实际执行进度。第一步代码改动已落地并编译通过。
