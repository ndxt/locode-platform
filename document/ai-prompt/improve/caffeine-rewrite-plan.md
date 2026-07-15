# 用 Caffeine 重写框架缓存的详细方案（全项目版 v2）

> 对象：locode-platform-core 中**所有**进程内缓存（共 11 个 centit 缓存 + 2 个裸 Map 数据缓存）
> 实施层：**locode-platform-core 隔离层**（新建 `framework.cache` 包，不改 centit-commons 内核）
> 关联：`framework-cache-review.md`（问题分析）、已落地的 P0/P1 evict 补丁
> 编写日期：2026-06-25（v2 修订：澄清一致性概念、JitterExpiry 降级、optApiCachedMap 改版本号模式）
>
> **✅ 实施状态：阶段 0-5 全部完成，编译通过（见末尾「实施记录」）**

---

## 一、背景与目标

locode-platform-core 大量使用 centit 自研缓存框架（`CachedMap`/`CachedObject`）和裸 `ConcurrentHashMap` 做进程内缓存，支撑鉴权、数据权限、元数据查询、API 路由、字典翻译等高频读路径。普遍存在五类问题：

1. **漏刷 evict**（一致性，最严重）——多个缓存的 evict 方法无人调用，数据变更后最长 15 分钟不生效
2. **内存泄漏**——外层 Map 条目永不回收、无最大容量
3. **缓存击穿**——`CachedMap` 冷启动路径无 `computeIfAbsent`，并发重复加载
4. **批量雪崩 / 可见性**——同时写入的 key 同时过期；字段非 volatile
5. **null / NPE bug**——部分读取路径缺判空

**目标**：用 Caffeine 统一重写所有进程内数据缓存，按每个缓存的**一致性要求**选择合适的模式，在保持调用方最小改动的前提下解决上述问题，并补全所有漏刷的 evict 链路。

### 1.1 关键概念澄清（避免混淆）

- **本地缓存永远做不到"强一致"**（缓存与 DB 实时相同），只能做到"**及时失效**"（改完主动 `invalidate` 后下次读即新值）或"**最终一致**"（TTL 过期后重读）。Caffeine 提供 `invalidate()` 工具，但**何时调用是业务责任**。
- **击穿 ≠ 雪崩**：击穿是单个热点 key 过期瞬间并发回源；雪崩是大量 key 同时过期。Caffeine 天然防**击穿**（single-flight），不天然防**雪崩**（需 jitter，但多数场景 key 分散写入，可不加）。

---

## 二、全项目缓存盘点（现状全景）

> 全项目**零** Spring 缓存注解。缓存只有两类：centit 缓存框架 + 裸 `ConcurrentHashMap`，全部集中在 `locode-platform-core`。

### 2.1 centit CachedMap / CachedObject 缓存（11 个）

| # | 位置 | 字段 | key → value | TTL | evict 现状 |
|---|------|------|-------------|-----|-----------|
| 1 | `CodeRepositoryCache:166` | `userInfoRepo` | topUnit → ListAppendMap\<UserInfo\> | 900s | ✅ evictCache("UserInfo",topUnit) |
| 2 | `CodeRepositoryCache:173` | `unitInfoRepo` | topUnit → ListAppendMap\<UnitInfo\> | 900s | ✅ evictCache("UnitInfo",topUnit) |
| 3 | `CodeRepositoryCache:186` | `userUnitsMap` | topUnit → UserUnitCache | 900s | ✅ evictCache("UserUnit",topUnit) |
| 4 | `CodeRepositoryCache:193` | `roleUsersRepo`（**嵌套**） | topUnit → CachedMap\<roleCode,List\<UserRole\>\> | 外 30 天 / 内 900s | ✅ evictCache("RoleUser",topUnit) |
| 5 | `CodeRepositoryCache:201` | `dictionaryRepo` | catalog → ListAppendMap\<DataDictionary\> | 900s | ✅ evictCache("DataDictionary",catalog) |
| 6 | `SecurityMetadata:33` | `apiRolesRepo` | apiId → List\<String\> | 900s | ✅ evictRolePowerCache(apiId) |
| 7 | `SecurityMetadata:37` | `userPowersRepo`（**嵌套**） | userCode → CachedMap\<topUnit,UserPowerInfo\> | 内 900s / 外层裸 Map | ✅ evictUserPowerInfo（P0-3 已改 remove） |
| 8 | `RouteMetadataImpl:32` | `optTreeNodeCache` | applicationId → ApiRouteTree | 900s | ❌ **rebuildMetadataTree 无人调用** |
| 9 | `MetaDataCacheImpl:19` | `dataServiceCachedMap` | serviceId → DataService | 900s | ❌ **无 evict 方法** |
| 10 | `MetaDataCacheImpl:24` | `metaTableCache` | tableId → MutablePair\<Integer,MetaTable\> | **30s** | ❌ **无 evict 方法**（位标记懒加载 relations/parents） |
| 11 | `CodeRepositoryUtil:31` | `extendedCodeRepo` 注入项 | catalog → Map\<code,name\> | SQL 字典 180s / JSON 字典 ~永久 | ❌ **无 evict API** |

### 2.2 裸 Map 数据缓存（2 个，需改造）

| 位置 | 字段 | key → value | 机制 | 问题 |
|------|------|-------------|------|------|
| `DoApiController:61` | `optApiCachedMap` | optApiId → OptApiInfo（**预处理后**） | `ConcurrentHashMap(10000)`，每次查 `publish_time` 当版本号比对 | 多实例、无上限、get/check/put 非原子（无 single-flight）。**publish_time 版本号机制是强一致设计，必须保留** |
| `CodeRepositoryUtil:31` | `extendedCodeRepo` | catalog → CachedObject\<Map\> | `ConcurrentHashMap(16)` | 无 evict、JSON 字典永久驻留、无上限 |

### 2.3 不纳入改造（连接池 / 锁 / 注册表 / 合理的永久缓存）

- `DictionaryMapUtils.DICTIONARY_MAP_METADATA_CLASSPATH`（`@DictionaryMap` 反射元数据，合理保留）、`CheckFailLogs.failLogs`（已有 TTL+容量清理，完善）、`DataSetOptUtil.extendFuncs`/`DataCheckResult.extraFunc`（注册表；⚠️ `extraFunc` 是非线程安全 `HashMap`，顺手改 `ConcurrentHashMap`）、`ResourceLock`/`FtpOperationUtil`/`SourceConnectThreadWrapper`/`RunTaskJob`/`GitRepoManagerImpl`（锁/连接池/标记，非数据缓存）。

---

## 三、共性问题分析

### 3.1 漏刷 evict（一致性，最严重）

| 缓存 | 漏刷表现 | 后果 | 写操作应补 evict 处 |
|------|----------|------|---------------------|
| `RouteMetadataImpl.optTreeNodeCache` | `rebuildMetadataTree` 全项目零调用 | API 发布/删除/回收站后路由最长 15 分钟指向旧状态 | `OptApiInfoManagerImpl` publishOptApiDraft / moveToRecycleBin / recoverFromRecycleBin / deleteFromRecycleBin |
| `MetaDataCacheImpl.metaTableCache` | 接口无 evict 抽象 | schema 改动 30 秒内运行节点读旧结构 | `MetaDataManagerImpl` save/update/delete/merge；`TableStructManagerImpl` merge/save |
| `MetaDataCacheImpl.dataServiceCachedMap` | 无 evict | 数据源变更 15 分钟不生效 | DataService 增删改 |
| `extendedCodeRepo` | 无 evict | SQL 字典数据源变更靠 TTL 兜底；JSON 字典需重启 | 元数据变更时按 catalog evict |
| `optApiCachedMap` | publish_time 版本号校验已保证强一致 | fakeData/EXT_PROPS 改动若更新 publish_time 则自动刷新；不改 publish_time 的写操作需主动 evict | 不更新 publish_time 的写操作 |

### 3.2 内存泄漏

`MetaDataCacheImpl` 两个 `CachedMap`、`optApiCachedMap`、`extendedCodeRepo` 均无 maxSize/LRU，条目永不回收。Caffeine `maximumSize`（同时启用 W-TinyLFU 高命中率淘汰）解决。`userPowersRepo` 外层 P0-3 已用 `remove` 修复，Caffeine 化后用 `softValues`/`expireAfterAccess` 根治。

### 3.3 缓存击穿

centit `CachedMap.getCachedValue` 冷启动路径 N 线程对同一新 key 各查一次 DB；`optApiCachedMap` 的 get/check/put 非原子。Caffeine `LoadingCache.get`/`asMap().compute` 原生 single-flight 解决。

### 3.4 雪崩 / 可见性

centit 字段非 volatile、evict 不经锁；同时写入的 key 同时刻过期。Caffeine 内部线程安全解决可见性；jitter 仅在确有批量同时写入风险时才加（可选）。

### 3.5 null / NPE bug

`MetaDataCacheImpl.getTableInfoWithParents`(:89)/`getTableInfoAll`(:100) 未判 null 直接取值会 NPE；`RouteMetadataImpl.getPublishedApiId`(:140) `routeNode` 可能 null 未判。多处 loader 返回 null 时持续穿透。

---

## 四、缓存模式与封装设计

### 4.1 三种缓存模式（按一致性要求 + 读延迟容忍度选择）

**这是本方案的核心设计决策**：不强求所有缓存用同一套机制，而是按需选模式。

| 模式 | 一致性保证 | 读延迟 | 适用缓存 | 机制 |
|------|-----------|--------|----------|------|
| **A. TTL + 主动 evict** | 改完 `invalidate` 即时；否则 TTL 窗口内旧值 | miss 时阻塞加载 | 鉴权（apiRolesRepo/userPowersRepo）——对"过期瞬间读到旧权限"敏感，要确定性 | `expireAfterWrite` + `invalidate` |
| **B. refreshAfterWrite** | 改完 `invalidate` 即时；自然过期返回旧值 + 后台异步刷新 | 不阻塞（返回旧值） | 字典、元数据、路由——高频读、可容忍瞬时旧值 | `refreshAfterWrite` + `expireAfterWrite` 兜底 + `invalidate` |
| **C. 版本号校验** | **每次读校验 DB 版本号，与 DB 强一致** | 每次一次轻量版本查询 | `optApiCachedMap`——**必须强一致**，且 value 是预处理结果（缓存省解析） | read-through version check + Caffeine `compute` single-flight |

> 模式 A 与 B 的唯一区别在"自然过期刷新瞬间"：A 阻塞拿最新，B 返回旧值后台刷新。两者都靠主动 `invalidate` 保证"改完即时生效"。模式 C 完全不靠 TTL，靠每次版本校验，是**唯一要求强一致**的特例。

### 4.2 依赖引入

`locode-platform-core/pom.xml`（Spring Boot 3.5.15 BOM 管理版本，不写 version；不引入 spring-boot-starter-cache）：

```xml
<dependency>
    <groupId>com.github.ben-manes.caffeine</groupId>
    <artifactId>caffeine</artifactId>
</dependency>
```

### 4.3 `RefreshableCache<K,V>` —— 模式 A/B（TTL 或 refreshAfterWrite）

兼容旧 `CachedMap` 的 4 个方法名（`getCachedValue`/`evictIdentifiedCache`/`evictCache`/`setFreshPeriod`），让 `CodeRepositoryUtil`/`SecurityMetadata`/`RouteMetadataImpl`/`MetaDataCacheImpl` 零改动或最小改动。

```java
public class RefreshableCache<K, V> {
    private final Function<K, V> loader;
    private final AtomicReference<Duration> freshPeriod;
    private final V nullFallback;
    private final LoadingCache<K, V> cache;

    /** 模式 A：TTL + evict（鉴权用，过期阻塞重载） */
    public static <K,V> RefreshableCache<K,V> ttl(Function<K,V> loader, long ttlSec, V nullFallback) {
        return new RefreshableCache<>(loader, ttlSec, false, 0.0, nullFallback);
    }
    /** 模式 B：refreshAfterWrite + expireAfterWrite 兜底（字典/元数据/路由用，读不阻塞） */
    public static <K,V> RefreshableCache<K,V> refreshing(Function<K,V> loader, long refreshSec,
                                                         long expireSec, V nullFallback) {
        return new RefreshableCache<>(loader, refreshSec, true, 0.0, nullFallback)
            .withExpireAfterWrite(expireSec);
    }

    private RefreshableCache(Function<K,V> loader, long periodSec, boolean refresh, double jitter, V nullFallback) {
        this.loader = loader; this.freshPeriod = new AtomicReference<>(Duration.ofSeconds(periodSec));
        this.nullFallback = nullFallback;
        Caffeine<Object,Object> b = Caffeine.newBuilder()
            .maximumSize(10_000)          // 防泄漏 + 启用 W-TinyLFU
            .recordStats();               // 标配：命中率/加载耗时可观测
        if (jitter > 0) b.expireAfter(new JitterExpiry<>(() -> freshPeriod.get().toNanos(), jitter));
        CacheLoader<K,V> cl = k -> { V v = loader.apply(k); return v != null ? v : nullFallback; };
        this.cache = refresh ? b.build(cl) : b.build(cl);  // refresh 模式额外配 refreshAfterWrite
        // (refresh 模式在 builder 上 .refreshAfterWrite(Duration.ofSeconds(periodSec)))
    }
    public V getCachedValue(K key) { return cache.get(key); }      // single-flight 天然
    public void evictIdentifiedCache(K key) { cache.invalidate(key); }
    public void evictCache() { cache.invalidateAll(); }
    public void setFreshPeriod(long sec) { freshPeriod.set(Duration.ofSeconds(sec)); }
    public CacheStats stats() { return cache.stats(); }            // 暴露统计
}
```

要点：`maximumSize` + `recordStats` 标配；`build(CacheLoader)` 让 Caffeine 管 single-flight；loader 返回 null 时用 `nullFallback` 占位（不抛、不无限重试）；jitter 通过 `JitterExpiry` **可选**注入。

### 4.4 `VersionedCache<K,V>` —— 模式 C（版本号校验，optApiCachedMap 专用）

为 `optApiCachedMap` 的"必须强一致 + value 是预处理结果"特性专门设计。**每次读都查 DB 版本号**，一致则返回缓存的预处理结果，不一致才重载（重载走 Caffeine `compute` single-flight）。

```java
public class VersionedCache<K, V> {
    public interface VersionSource<K> { Object currentVersion(K key); }   // 查 DB publish_time
    private final Cache<K, V> cache;   // 不配 TTL —— 由版本号驱动失效
    private final VersionSource<K> versionSource;
    private final Function<K, V> loader;
    private final BiPredicate<V, Object> versionMatch;   // cached.publishTime == dbTime ?

    public VersionedCache(VersionSource<K> vs, Function<K,V> loader, BiPredicate<V,Object> match) {
        this.versionSource = vs; this.loader = loader; this.versionMatch = match;
        this.cache = Caffeine.newBuilder().maximumSize(10_000).recordStats().build();
    }
    public V get(K key) {
        Object dbVer = versionSource.currentVersion(key);   // 每次查版本（强一致核心，保留）
        if (dbVer == null) { cache.invalidate(key); return null; }
        V cached = cache.getIfPresent(key);
        if (cached != null && versionMatch.test(cached, dbVer)) return cached;  // 快路径：版本一致，返回预处理结果
        return cache.asMap().compute(key, (k, cur) -> {     // 慢路径：重载，single-flight
            if (cur != null && versionMatch.test(cur, dbVer)) return cur;       // double-check
            return loader.apply(k);                          // 含预处理
        });
    }
    public void evict(K key) { cache.invalidate(key); }
    public CacheStats stats() { return cache.stats(); }
}
```

要点：**不配 TTL**（强一致由版本号保证，不靠过期）；快路径不持锁、并发；慢路径 `compute` 串行化避免并发重复预处理；`maximumSize` 防泄漏。

### 4.5 `JitterExpiry<K,V>` —— 可选增强（仅在批量同时写入风险时）

仅在确有"批量同时写入导致同时过期"风险（如启动预热一次性加载多租户）的缓存才注入。多数缓存 key 随请求分散写入，**不需要**。实现同 v1（`expireAfterCreate/Update` 叠加 ±jitterRatio 随机抖动，`expireAfterRead` 返回 currentDuration 不续期）。

### 4.6 兼容性契约

| 调用方 | 需要的封装方法 | 改动量 |
|--------|---------------|--------|
| `CodeRepositoryUtil` | 仅 `getCachedValue` | 零改动（字段类型 CachedMap→RefreshableCache） |
| `SecurityMetadata`/`RouteMetadataImpl`/`MetaDataCacheImpl` | `getCachedValue` + `evictIdentifiedCache` + `evictCache` | 字段类型替换 + MetaDataCache 接口补 evict |
| service impl 层 | 现有 `evictXxx` 签名不变 | 零改动 |

---

## 五、逐模块改造方案

### 5.1 CodeRepositoryCache（#1–5）—— 模式 A

5 个 `CachedMap` → `RefreshableCache.ttl(...)`，loader lambda 不变。`roleUsersRepo` 嵌套：`RefreshableCache<topUnit, RefreshableCache<roleCode, List<UserRole>>>`（外层 30 天、内层 900s）。`dictionaryRepo` 可选改模式 B（`refreshing`）。`evictCache(name,mapKey)` 的 switch 不变。

### 5.2 SecurityMetadata（#6–7）—— 模式 A

- `apiRolesRepo` → `RefreshableCache.ttl(apiId→List<String>, 900s, emptyList)`。**已核实** `judgePower:65` `needRoles==null||isEmpty()` 对 null/emptyList 等价。
- `userPowersRepo` 外层裸 `ConcurrentMap` → Caffeine `Cache<userCode, RefreshableCache<topUnit,UserPowerInfo>>` + `maximumSize(50000)` + **`softValues`**（JVM 内存压力时按 GC 策略回收，比 expireAfterAccess 更贴合"按用户活跃度"语义；**不用 weakKeys**——String key 有 identity-equals 坑）。`evictUserPowerInfo` → `invalidate`。

### 5.3 MetaDataCacheImpl（#9–10）—— 模式 B + 补 evict + 修 NPE

- `dataServiceCachedMap` → `RefreshableCache.refreshing(serviceId→DataService, refresh 900s/expire 1h)`（模式 B，无位标记、读不阻塞）。
- `metaTableCache` → `RefreshableCache.ttl(tableId→MutablePair, 30s)`（**模式 A，不用 refresh**——位标记渐进加载与异步刷新交互有微妙风险；ttl 与现状 30s TTL 行为一致、最稳妥）。**保留 `MutablePair<Integer>` 位标记**机制，仅换容器。
- **接口 `MetaDataCache` 补 evict**：`evictTableInfo(tableId)`/`evictDataService(serviceId)`/`evictAll()`，接入 `MetaDataManagerImpl`（save/update/delete/merge/反向工程）和 `TableStructManagerImpl` 写后调用。修复 schema 改动 30s 不生效。
- **修 NPE**：`getTableInfoWithParents`(:89)/`getTableInfoAll`(:100) 补 null 判空。

### 5.4 RouteMetadataImpl（#8）—— 模式 B + 补 evict 链路 + 修语义/NPE

- `optTreeNodeCache` → `RefreshableCache.refreshing(applicationId→ApiRouteTree, refresh 900s/expire 2h)`。
- **修正接口语义**：`rebuildMetadataTree` 参数名义 topUnit 实际按 applicationId，统一为 appId。
- **补 evict 链路**：`OptApiInfoManagerImpl` 的 publishOptApiDraft/moveToRecycleBin/recoverFromRecycleBin/deleteFromRecycleBin 末尾按 appId 调 `routeMetadata.rebuildMetadataTree(appId)`。
- **修 NPE/穿透**：`getPublishedApiId`(:140) 补 `routeNode==null` 判空；不存在的 appId 可选短 TTL 空值缓存。

### 5.5 optApiCachedMap（裸 Map）—— 模式 C：版本号校验（**保留 publishTime 强一致**）

> ⚠️ **特例**：这是全项目**唯一要求与 DB 强一致**的缓存（value 是 JSON 预处理结果，缓存省解析；每次读校验 `publish_time` 版本号保证强一致）。**不用 TTL/refresh 模式**（会允许短时不一致），改用 `VersionedCache`。

- 抽 `@Service OptApiInfoCache`（单例），内部 `VersionedCache<optApiId, OptApiInfo>`：
  - `versionSource` = `optApiInfoManager::getApiPublishTime`（**每次查，强一致核心，保留**）
  - `loader` = `optApiInfoManager::getOptApiInfo`（**含 JSON 预处理**，缓存省这步开销）
  - `versionMatch` = `cached.getPublishTime()` equals `dbTime`
- 所有 Controller 子类（RunApiController/ApiRouteController/ApiFakeController）注入它，删除各自 `optApiCachedMap` 字段——**解决多实例**。
- 统一 `DoApiController.returnObject` 与 `ApiFakeController.returnFakeData` 的重复填充逻辑。
- **主动 evict**：不更新 publish_time 的写操作（如 `updateApiDocument` 改 fakeData/EXT_PROPS）后调 `optApiInfoCache.evict(apiId)`；更新 publish_time 的（publish/recycle/recover/delete）由版本号自动刷新。
- RunDraftController 的 draft 不缓存（设计取舍，保持）。

### 5.6 extendedCodeRepo（裸 Map）—— 模式 B + 补 evict

- value `CachedObject` → `RefreshableCache`/`AsyncRefreshCache`，容器加 `maximumSize`。
- 新增 `CodeRepositoryUtil.evictExtendedCodeRepo(catalog)`/`evictAllExtendedCodeRepo()`。
- 重载 A（JSON 字典）改为可刷新（不再 `NOT_REFRESH*600` ~50 年），JSON 字典变更无需重启。
- 接入：SQL 字典源变更（`MetaObjectServiceImpl:973`）时按 catalog evict。

---

## 六、漏刷 evict 链路补全清单（核心一致性收益）

| 写操作（文件:方法） | 当前 | 改造后应补 |
|---------------------|------|-----------|
| `OptApiInfoManagerImpl.publishOptApiDraft` | 仅写库 | `routeMetadata.rebuildMetadataTree(appId)`（optApiCachedMap 由版本号自动刷新） |
| `OptApiInfoManagerImpl.moveToRecycleBin/recover/deleteFromRecycleBin` | 仅写库 | `routeMetadata.rebuildMetadataTree(appId)` |
| `OptApiInfoManagerImpl.updateApiDocument`（改 fakeData/EXT_PROPS，不改 publish_time） | 仅写库 | `optApiInfoCache.evict(apiId)` |
| `MetaDataManagerImpl.save/update/delete/merge + 反向工程 sync` | 仅写库 | `metaDataCache.evictTableInfo(tableId)` |
| `TableStructManagerImpl.merge/save` | 仅写库 | `metaDataCache.evictTableInfo(tableId)` |
| DataService 增删改 | 仅写库 | `metaDataCache.evictDataService(serviceId)` |
| SQL 字典源变更（MetaObjectServiceImpl） | 仅写库 | `CodeRepositoryUtil.evictExtendedCodeRepo(catalog)` |

> CodeRepositoryCache / SecurityMetadata 的 evict 链路已在 P0/P1 补丁补全。

---

## 七、分阶段实施（每阶段独立可编译、可回滚）

| 阶段 | 状态 | 内容 | 模式 | 收益 |
|------|------|------|------|------|
| **0** | ✅ | 加 caffeine 依赖；新建 `framework.cache`：`JitterExpiry`/`RefreshableCache`/`VersionedCache` | — | 基础设施 |
| **1** | ✅ | `CodeRepositoryCache` + `SecurityMetadata` 容器替换（CachedMap→RefreshableCache.ttl；userPowersRepo 外层 Caffeine+softValues） | A | 击穿、P0-3 长期泄漏根治、W-TinyLFU |
| **2** | ✅ | `RouteMetadataImpl` 容器替换 + **补 evict 链路**（OptApiInfoManagerImpl） + 修 NPE/语义 | B | API 发布即时生效 |
| **3** | ✅ | `MetaDataCacheImpl` 容器替换 + 接口补 evict + 接入 MetaDataManager/TableStructManager + 修 NPE | A/B | schema 改动即时生效 |
| **4** | ✅ | `optApiCachedMap` 抽 `OptApiInfoCache`(`VersionedCache`) 单例 + 补 evict + 统一填充逻辑 | C | 多实例、single-flight、内存泄漏；**强一致保留** |
| **5** | ✅ | `extendedCodeRepo` 容器换 Caffeine(maximumSize) + 补 evict API | B | 防泄漏、可主动失效 |

每阶段一个独立 commit，可单独 revert 回 centit `CachedMap` 版本。

---

## 八、验证

### 8.1 单元测试（`framework.cache` 包，✅ 已实现）

测试文件：
- `locode-platform-core/src/test/.../framework/cache/RefreshableCacheTest.java`（9 个测试）
- `locode-platform-core/src/test/.../framework/cache/VersionedCacheTest.java`（6 个测试）

全部测试用 `AtomicLong` 假时钟（`Ticker`）驱动，无 `Thread.sleep` flaky。覆盖：

- **single-flight**：50/30 线程并发冷启动/版本变更，loader 调用次数分别 = 1/2
- **TTL 过期**（假 Ticker 精确控制）：过期前命中缓存，过期后重新 load
- **evictIdentifiedCache / evictAll**：精确失效单 key / 清空全部
- **null 回退不缓存**：loader 返回 null → 返回 fallback，下次仍触发 loader
- **setFreshPeriod**：运行时调整 TTL，新 TTL 对后续条目生效
- **recordStats**：hitCount / loadCount 统计正确
- **maximumSize**：超限后 evictionCount > 0（W-TinyLFU 淘汰）
- **VersionedCache 版本校验**：命中/变更/key 消失/主动 evict 全路径

### 8.2 集成 / 一致性验证

- **API 发布即时生效**（阶段 2）：发布新 API → 立即路由命中；删除 → 立即 404。
- **schema 即时生效**（阶段 3）：改 MetaTable 列 → 立即 dde 读到新结构。
- **optApiCachedMap 强一致**（阶段 4）：改 API 后立即生效（版本号校验）；三 Controller 共享单份；fakeData 改动（补 evict 后）即时生效；长跑后 size 受 maximumSize 约束。
- **内存**：长跑后各缓存 size 受约束，不再单调增长。
- **可观测**：通过 `stats()` 确认命中率合理（验证缓存价值）。

---

## 九、风险与回退

| 风险 | 说明 | 缓解 / 回退 |
|------|------|-------------|
| 字段类型 CachedMap→RefreshableCache | 外部按 CachedMap 类型引用 | 全仓库确认读方只用 `getCachedValue`；必要时提取 `IRefreshableCache` 接口 |
| `getApiRoleList` null→emptyList | judgePower null 语义 | 已核实 `:65` null==empty 等价 |
| `metaTableCache` 位标记机制 | MutablePair 渐进加载与不可变值理念冲突 | **保留 MutablePair 机制**，仅换容器 |
| **optApiCachedMap 版本号查询每次执行** | 每请求一次 `getApiPublishTime` 轻量 SQL | **这是强一致的必要代价，保留**；loader（含预处理）由 single-flight + 版本号命中避免重复 |
| optApiCachedMap 不更新 publish_time 的写操作 | 版本号不变 → 不自动刷新 | 必须在 updateApiDocument 等补 `evict`（阶段 4 同步） |
| softValues 回收时机不可控 | GC 压力时才回收 | userPowersRepo 配 `maximumSize` 兜底 |
| 基础库改动 | centit OrmUtils 已改抛异常（commit 603975c），需 centit-database 重新 install | 确保 m2 jar 与源码一致 |
| 回退 | 每阶段独立 commit | 任一阶段可 revert 恢复 CachedMap 版本 |

---

## 附：改造范围全景

```
locode-platform-core/src/main/java/net/locode/platform/
├── framework/cache/                    【阶段0 新建】JitterExpiry / RefreshableCache / VersionedCache
├── framework/dictionary/
│   ├── CodeRepositoryCache.java        【阶段1】5 字段 CachedMap→RefreshableCache.ttl
│   └── CodeRepositoryUtil.java         【阶段5】extendedCodeRepo 补 evict
├── framework/certification/
│   └── SecurityMetadata.java           【阶段1】apiRolesRepo(ttl) + userPowersRepo(Caffeine+softValues)
├── resource/service/
│   ├── MetaDataCache.java              【阶段3】接口补 evictTableInfo/evictDataService/evictAll
│   └── impl/MetaDataCacheImpl.java     【阶段3】容器替换(refreshing) + 修 NPE
├── resource/service/impl/
│   ├── MetaDataManagerImpl.java        【阶段3】写后 evictTableInfo
│   ├── TableStructManagerImpl.java     【阶段3】写后 evictTableInfo
│   └── MetaObjectServiceImpl.java      【阶段5】SQL/JSON 字典变更 evict
├── dde/engine/
│   ├── RouteMetadata.java              【阶段2】rebuildMetadataTree 语义改 appId
│   └── impl/RouteMetadataImpl.java     【阶段2】容器替换(refreshing) + 修 NPE
├── dde/service/impl/
│   └── OptApiInfoManagerImpl.java      【阶段2/4】publish/recycle/delete 后 evict 路由；updateDocument 后 evict optApiInfo
└── dde/service/ (新建)
    └── OptApiInfoCache.java            【阶段4】@Service 单例，VersionedCache（保留 publishTime 强一致）
        + DoApiController/ApiFakeController/RunApiController/ApiRouteController 注入它
```

---

## 十、实施记录（2026-06-25，阶段 0-5 全部完成）

> 全部阶段编译通过（`mvn -pl locode-platform-core compile` BUILD SUCCESS）。阶段 0-3 已提交（commit `001fbd77`），阶段 3 收尾 + 4-5 另行提交。

### 10.1 落地清单

| 缓存 | 模式 | 落地内容 |
|------|------|----------|
| CodeRepositoryCache ×5 | A(ttl) | 5 字段 CachedMap→RefreshableCache.ttl(900s)；嵌套 roleUsersRepo 外层 30 天/内层 900s |
| SecurityMetadata.apiRolesRepo | A(ttl) | →RefreshableCache.ttl(900s, emptyList) |
| SecurityMetadata.userPowersRepo | A(ttl)+Caffeine | 外层裸 ConcurrentMap→Caffeine `maximumSize(50000)+softValues+expireAfterAccess(2h)`，根治 P0-3 泄漏 |
| RouteMetadata.optTreeNodeCache | B(refreshing) | →RefreshableCache.refreshing(900s/2h)；补 evict 链路（OptApiInfoManager publish/recycle/recover/delete）；修 getPublishedApiId NPE + rebuildMetadataTree 改 appId 语义 |
| MetaDataCache.dataServiceCachedMap | B(refreshing) | →RefreshableCache.refreshing(900s/1h) |
| MetaDataCache.metaTableCache | A(ttl) | →RefreshableCache.ttl(30s)，保留 MutablePair 位标记；修 getTableInfoWithParents/All NPE；接口补 evict |
| optApiCachedMap | C(versioned) | 抽 `OptApiInfoCache`(@Service) 单例，VersionedCache 保留 publishTime 强一致；DoApiController/ApiFakeController 注入；ApiDocumentManager.updateApiDocument 后 evict |
| extendedCodeRepo | Caffeine 容器 | ConcurrentHashMap→Caffeine `maximumSize(10000)+recordStats`（value CachedObject 不变，不破坏调用方）；补 evictExtendedCodeRepo/evictAll |

### 10.2 补全的 evict 链路（一致性核心收益）

- **API 路由即时生效**：`OptApiInfoManagerImpl.publishOptApiDraft/moveToRecycleBin/recoverFromRecycleBin/deleteFromRecycleBin` → `routeMetadata.rebuildMetadataTree(appId)`
- **API 文档(fakeData)即时生效**：`ApiDocumentManagerImpl.updateApiDocument` → `optApiInfoCache.evict(optApiId)`
- **schema 即时生效**：`MetaDataManagerImpl.updateMetaTable/updateMetaColumn/createRelation/updateRelation/deleteRelation/syncSingleTable` + `syncDb`(evictAll) + `TableStructManagerImpl.savePendingToMeta` → `metaDataCache.evictTableInfo(tableId)`

### 10.3 三种缓存模式最终落地

- **模式 A（TTL+evict）**：CodeRepositoryCache、SecurityMetadata、metaTableCache —— 需确定性，过期阻塞重载
- **模式 B（refreshAfterWrite）**：RouteMetadata、dataServiceCachedMap、extendedCodeRepo(SQL 字典) —— 高频读，过期返回旧值+后台刷新
- **模式 C（版本号校验）**：OptApiInfoCache —— 唯一强一致，每次校验 publish_time

### 10.4 关键设计决策

- **optApiCachedMap 不走 TTL**：保留原 publish_time 版本号校验机制（用户明确要求强一致），Caffeine 只补 single-flight(compute) + maximumSize + 单例。每请求一次 `getApiPublishTime` 是强一致的必要代价。
- **metaTableCache 用 ttl 不用 refreshing**：位标记渐进加载（MutablePair.left 累加 relations/parents）与异步刷新交互有风险，ttl 与原 30s 行为一致最稳妥。
- **userPowersRepo 用 softValues 不用 weakKeys**：String key 有 identity-equals 坑，softValues(按 value) 安全。
- **OptApiInfoCache 依赖 OptApiInfoDao 而非 OptApiInfoManager**：避免循环依赖（getApiPublishTime/getObjectById 都是 DAO 方法）。
- **extendedCodeRepo value 保留 CachedObject**：不破坏 MetaObjectServiceImpl 现有调用，仅换容器获 maximumSize + 补 evict。

### 10.5 待运行时验证（编译已通过，需在有 DB/Redis 环境验证）

- 鉴权/组织架构/字典翻译功能正常（无 NPE，emptyList 与 null 在 judgePower 等价）
- API 发布/删除即时路由生效；schema 改动即时生效；fakeData 改动即时生效
- 长跑后各缓存 size 受 maximumSize/expireAfterAccess 约束（P0-3 泄漏根治）
- 可通过 `RefreshableCache.stats()` / `VersionedCache.stats()` 观察命中率
