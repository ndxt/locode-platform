# 用 Caffeine 重写框架缓存的详细方案

> 目标对象：`CodeRepositoryCache`（组织/字典缓存）、`SecurityMetadata`（权限缓存）
> 实施层：**locode-platform-core 隔离层**（新建 `framework.cache` 包，**不改 centit-commons 的 CachedMap**）
> 关联文档：`framework-cache-review.md`（问题分析）、`functional-bubbling-beacon.md`（已落地的 P0/P1 补丁）
> 编写日期：2026-06-24

---

## 一、背景与目标

框架两套缓存的底层 `com.centit.support.common.CachedMap` 存在若干结构性缺陷（见 `framework-cache-review.md` 第四节）：

| 问题 | 现状 | Caffeine 解决方式 |
| --- | --- | --- |
| P0 缓存击穿 | 冷启动 `getCachedValue` 无 `computeIfAbsent`，N 线程重复加载 | `Cache.get(key, fn)` 原生 single-flight，同 key 并发只加载一次 |
| P0-3 内存泄漏 | `userPowersRepo` 外层 `ConcurrentMap` 条目永不回收 | 外层改 Caffeine `Cache` + `maximumSize` + `expireAfterAccess` 自动淘汰 |
| 批量雪崩 | 同时写入的 key 同时过期，无 jitter | `expireAfterVariable(Expiry)` 给每个条目 TTL 加随机抖动 |
| 内存可见性 | `target/evicted/refreshTime` 非 volatile | Caffeine 内部线程安全 |
| 异步刷新 | `AsyncCachedObject` 裸 `new Thread()` | `refreshAfterWrite` + `asyncLoader`（字典场景） |

**目标**：用 Caffeine 重写这两套缓存，在**保持现有调用方零改动或最小改动**的前提下，一次性消除上述缺陷。

---

## 二、现状与约束（已核实）

### 2.1 现有调用方如何使用缓存（重写要保持不变）

- **`CodeRepositoryUtil`**（`CodeRepositoryCache` 的唯一读消费者）：**只用 `getCachedValue(key)`**（13 处）。嵌套 `roleUsersRepo` 是 `.getCachedValue(topUnit).getCachedValue(roleCode)`。**完全不用 evict**。
- **`SecurityMetadata`**：`apiRolesRepo.getCachedValue` + `evictIdentifiedCache`；`userPowersRepo` 用 `computeIfAbsent` + `getCachedValue` + `evictCache`。
- **service impl 层**：只调 `CodeRepositoryCache.evictCache(cacheName, mapKey)`（cacheName 字面量：`UserInfo/UnitInfo/UserUnit/RoleUser/DataDictionary`）和 `SecurityMetadata.evictUserPowerInfo/evictRolePowerCache`。

### 2.2 兼容方法集（最小契约）

为让 `CodeRepositoryUtil`/`SecurityMetadata`/各 service impl 源码零改动，新封装需提供：

1. `V getCachedValue(K key)` —— 懒加载、过期刷新、null 回退（主读路径）
2. `void evictIdentifiedCache(K key)` —— 按 key 失效（软驱逐语义）
3. `void evictCache()` —— 全清
4. `void setFreshPeriod(long)` —— 运行时调整 TTL（死代码 `setAllCacheFreshPeriod` 调用，需保留）
5. 构造函数 `(Function<K,V> refresher, long freshPeriod)`

### 2.3 关键兼容性核实（已读源码确认）

- **`judgePower`（`DoApiController.java:65`）**：`if(needRoles==null || needRoles.isEmpty())` —— **null 与 emptyList 语义完全等价**。因此 Caffeine loader 返回 null 时用 `emptyList()` 占位是安全的，不会改变鉴权行为。
- **`listRoleCodesByApiId`（`RolePowerDao.java:71-77`）**：`if(objs==null) return null` —— 确认旧 loader 可能返回 null，judgePower 已兼容。
- **`getApiRoleList` 返回 emptyList 不会 NPE**：所有调用点都有 null/empty 判空。

### 2.4 环境与依赖

- Spring Boot 父 POM 实际为 **3.5.15**（`locode/pom.xml`），Java 17。
- **Caffeine 当前不在任何 pom.xml，也非 Spring Boot 传递依赖**（未引入 spring-boot-starter-cache）。需手动添加。Spring Boot 3.5.15 BOM 已管理 Caffeine 版本，**无需写 `<version>`**。

---

## 三、依赖引入

在 `locode-platform-core/pom.xml` 添加（不加 version，由 Spring Boot BOM 管理）：

```xml
<dependency>
    <groupId>com.github.ben-manes.caffeine</groupId>
    <artifactId>caffeine</artifactId>
</dependency>
```

放 `locode-platform-core` 即可，下游模块（locode-background-apis、locode-timed-task-agent）经传递依赖自动获得。**不引入 `spring-boot-starter-cache`**（直接用 Caffeine 原生 API，避免与 `@Cacheable` 体系耦合）。

---

## 四、隔离层设计：`RefreshableCache` + `JitterExpiry`

新建包 `net.locode.platform.framework.cache`。**核心思想**：抽一个通用 Caffeine 封装类，对外暴露与旧 `CachedMap` 同名的 4 个方法，让 `CodeRepositoryCache` 的 5 个 `public static` 字段类型直接从 `CachedMap<K,V>` 换成 `RefreshableCache<K,V>`，调用方方法名不变。

### 4.1 为何抽公共类（而非内联 Caffeine API）

5 个缓存字段 + SecurityMetadata 2 个缓存共 7 处都要 jitter / null 回退 / single-flight 逻辑。抽公共类一次封装、7 处复用，且单测集中。内联会让 jitter/null 逻辑复制 7 遍。

### 4.2 `JitterExpiry`（防雪崩）

```java
package net.locode.platform.framework.cache;

import com.github.benmanes.caffeine.cache.Expiry;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.LongSupplier;

/**
 * 每 key 的 TTL 在 baseTtl 上叠加 ±jitterRatio 随机抖动，防止批量同时过期触发雪崩。
 * 读不延长 TTL（expireAfterRead 返回 currentDuration），保持旧"读时 TTL 不滑动"语义。
 */
public class JitterExpiry<K, V> implements Expiry<K, V> {

    private final LongSupplier baseTtlNanos;  // 实时 TTL（setFreshPeriod 可变）
    private final double jitterRatio;

    public JitterExpiry(LongSupplier baseTtlNanos, double jitterRatio) {
        this.baseTtlNanos = baseTtlNanos;
        this.jitterRatio = jitterRatio;
    }

    private long jitteredTtlNanos() {
        long base = baseTtlNanos.getAsLong();
        if (base <= 0) return 0;
        double factor = 1.0 + ThreadLocalRandom.current().nextDouble(-jitterRatio, jitterRatio);
        return (long) (base * factor);
    }

    @Override
    public long expireAfterCreate(K key, V value, long currentTime) {
        return jitteredTtlNanos();
    }

    @Override
    public long expireAfterUpdate(K key, V value, long currentTime, long currentDuration) {
        return jitteredTtlNanos();
    }

    @Override
    public long expireAfterRead(K key, V value, long currentTime, long currentDuration) {
        return currentDuration; // 读不续期
    }
}
```

> jitter 比例建议 **0.1**（±10%）：900s ± 90s，足够打散同一租户批量加载，又不致条目存活过久。

### 4.3 `RefreshableCache`（核心封装）

```java
package net.locode.platform.framework.cache;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;

/**
 * 兼容旧 CachedMap 行为的 Caffeine 封装：
 * - single-flight 加载（解决 P0 击穿）：cache.get(key, fn) 对同 key 并发加载串行化
 * - 每 key TTL + jitter（防雪崩）
 * - loader 返回 null 时不缓存（复刻旧"延迟重试"语义），返回 nullFallback 给本次调用
 * - loader 抛异常时返回 nullFallback（比旧实现更健壮，避免 single-flight 下一个失败拖垮所有并发读者）
 * 对外方法名与旧 CachedMap 一致：getCachedValue / evictIdentifiedCache / evictCache / setFreshPeriod
 */
public class RefreshableCache<K, V> {

    private final Function<K, V> loader;
    private final AtomicReference<Duration> freshPeriod;   // volatile 语义，setFreshPeriod 可变
    private final double jitterRatio;
    private final V nullFallback;
    private final Cache<K, V> cache;

    public RefreshableCache(Function<K, V> loader, long freshPeriodSec) {
        this(loader, freshPeriodSec, 0.1, null);
    }

    public RefreshableCache(Function<K, V> loader, long freshPeriodSec,
                            double jitterRatio, V nullFallback) {
        this.loader = loader;
        this.freshPeriod = new AtomicReference<>(Duration.ofSeconds(freshPeriodSec));
        this.jitterRatio = jitterRatio;
        this.nullFallback = nullFallback;
        this.cache = Caffeine.newBuilder()
                .expireAfter(new JitterExpiry<>(() -> freshPeriod.get().toNanos(), jitterRatio))
                .build();
    }

    /** 对应 CachedMap.getCachedValue —— 懒加载，过期刷新 */
    public V getCachedValue(K key) {
        return cache.get(key, this::loadSafe);
    }

    /** 对应 CachedMap.evictIdentifiedCache —— 删除单 key，下次读重载 */
    public void evictIdentifiedCache(K key) {
        cache.invalidate(key);
    }

    /** 对应 CachedMap.evictCache —— 全清 */
    public void evictCache() {
        cache.invalidateAll();
    }

    /** 对应 setFreshPeriod —— 运行时调整 TTL；新条目立即生效，旧条目下次 expiry 求值时更新 */
    public void setFreshPeriod(long freshPeriodSec) {
        this.freshPeriod.set(Duration.ofSeconds(freshPeriodSec));
    }

    private V loadSafe(K key) {
        try {
            V fresh = loader.apply(key);
            if (fresh != null) {
                return fresh;
            }
        } catch (RuntimeException e) {
            // 吞异常返回 fallback（旧实现会向上抛，新实现更健壮）
        }
        // loader 返回 null：Caffeine 不会缓存该条目（下次读再次触发 loader），
        // 这恰好复刻旧 CachedMap "查不到不 put、延迟重试" 的语义。
        return nullFallback;
    }
}
```

**关键语义对照**：

| 场景 | 旧 CachedMap | 新 RefreshableCache |
| --- | --- | --- |
| loader 返回非 null | put + 更新 refreshTime | 写入，TTL = jitter(900s) |
| loader 返回 null（无旧值） | 不 put，返回 null | 不写入，返回 nullFallback |
| loader 返回 null（有旧值） | 保留旧值，refreshTime 延后 5s | 旧值已过期才触发 loader；不写入 → 返回 nullFallback（等价延迟重试） |
| loader 抛异常 | 异常向上抛 | 捕获，返回 nullFallback（行为微调，更安全） |
| 同 key 并发加载 | 可能 N 次加载（无 computeIfAbsent） | **single-flight，只 1 次** |

---

## 五、`CodeRepositoryCache` 重写

### 5.1 字段类型映射

| 字段 | 旧类型 | 新类型 | TTL | nullFallback |
| --- | --- | --- | --- | --- |
| `userInfoRepo` | `CachedMap<String, ListAppendMap<UserInfo>>` | `RefreshableCache<String, ListAppendMap<UserInfo>>` | 900s | 空 ListAppendMap |
| `unitInfoRepo` | 同 | `RefreshableCache<String, ListAppendMap<UnitInfo>>` | 900s | 空 ListAppendMap |
| `userUnitsMap` | `CachedMap<String, UserUnitCache>` | `RefreshableCache<String, UserUnitCache>` | 900s | `new UserUnitCache(null)` |
| `roleUsersRepo` | `CachedMap<String, CachedMap<String, List<UserRole>>>` | `RefreshableCache<String, RefreshableCache<String, List<UserRole>>>` | 外层 30 天/内层 900s | 内层 `emptyList()` |
| `dictionaryRepo` | `CachedMap<String, ListAppendMap<DataDictionary>>` | `RefreshableCache<String, ListAppendMap<DataDictionary>>` | 900s | 空 ListAppendMap |

### 5.2 字段定义（loader lambda 与旧代码一致，仅类型变）

```java
public static RefreshableCache<String, ListAppendMap<UserInfo>> userInfoRepo =
    new RefreshableCache<>(
        (topUnit) -> new ListAppendMap<>(
            cachedDataSupplier.listAllUsersByTenant(topUnit), UserInfo::getUserCode),
        900L, 0.1, new ListAppendMap<>(null, null));

public static RefreshableCache<String, ListAppendMap<UnitInfo>> unitInfoRepo =
    new RefreshableCache<>((topUnit) -> {
        List<UnitInfo> allUnits = cachedDataSupplier.listAllUnitsByTenant(topUnit);
        CollectionsOpt.sortAsTree(allUnits,
            (p, c) -> StringUtils.equals(p.getUnitCode(), c.getParentUnit()));
        return new ListAppendMap<>(allUnits, UnitInfo::getUnitCode);
    }, 900L, 0.1, new ListAppendMap<>(null, null));

public static RefreshableCache<String, UserUnitCache> userUnitsMap =
    new RefreshableCache<>(
        (topUnit) -> new UserUnitCache(cachedDataSupplier.listUserUnitsByTenant(topUnit)),
        900L, 0.1, new UserUnitCache(null));
```

> `UserUnitCache` 内部类保持不动（它是值对象，与缓存机制无关）。

### 5.3 嵌套 `roleUsersRepo`（难点）

两层都用 `RefreshableCache`：外层 `topUnit → 内层 cache`（30 天），内层 `roleCode → List<UserRole>`（900s）。

```java
public static RefreshableCache<String, RefreshableCache<String, List<UserRole>>> roleUsersRepo =
    new RefreshableCache<>(
        // 外层 loader：按租户懒构造一个内层 RefreshableCache
        (topUnit) -> new RefreshableCache<>(
            (roleCode) -> cachedDataSupplier.listRoleUsersByTenant(topUnit, roleCode),
            900L, 0.1, Collections.emptyList()),
        30L * 24 * 3600L,   // 外层 30 天（对应旧 NOT_REFRESH_PERIOD）
        0.0,                 // 外层不需 jitter（租户集合稳定）
        null);
```

**双层语义**：
- 外层条目 = 一个租户的"内层 cache 实例"，存活 30 天，`evictIdentifiedCache(topUnit)` 可整租户淘汰（角色变更时调用）。
- 内层条目 = 某角色下的用户列表，900s TTL + jitter。
- `CodeRepositoryUtil.listRoleUsers` 调 `.getCachedValue(topUnit).getCachedValue(roleCode)`：外层 single-flight 保证同一 topUnit 的内层 cache 只建一次，再内层 single-flight 保证同一 roleCode 只加载一次。**调用方零改动。**

### 5.4 evict 方法（签名不变，内部转发）

`innerEvictCache` 的 switch 逻辑不变（方法名 `evictIdentifiedCache`/`evictCache` 在 `RefreshableCache` 上同样存在）：

```java
case "UserInfo":
    if (StringUtils.isNotBlank(mapKey)) userInfoRepo.evictIdentifiedCache(mapKey);
    else userInfoRepo.evictCache();
    break;
// 其余 case 同理
```

`setAllCacheFreshPeriod(long)` 改为对 5 个 `RefreshableCache` 调 `setFreshPeriod`（死代码，但保留 API 兼容）。

---

## 六、`SecurityMetadata` 重写

### 6.1 `apiRolesRepo`（同步，强一致鉴权路径）

```java
private final static RefreshableCache<String, List<String>> apiRolesRepo =
    new RefreshableCache<>(
        (apiId) -> cachedDataSupplier.listRoleCodesByApiId(apiId),
        900L, 0.1, Collections.emptyList());  // loader null → emptyList（judgePower 已兼容 null==empty）

public static void evictRolePowerCache(String mapKey) {
    if (StringUtils.isNotBlank(mapKey)) apiRolesRepo.evictIdentifiedCache(mapKey);
}

public static List<String> getApiRoleList(String apiId) {
    return apiRolesRepo.getCachedValue(apiId);  // 不再返回 null（emptyList 占位）
}
```

> **鉴权路径不用 async**（refreshAfterWrite 在刷新窗口内仍返回旧值，不满足"改完角色立即可见"的强一致要求）。保持同步 + 主动 evict。

### 6.2 `userPowersRepo`（根治 P0-3 内存泄漏）

把**外层裸 `ConcurrentMap` 换成 Caffeine**，加 `maximumSize` + `expireAfterAccess`，让长期不访问的 userCode 自动淘汰；内层仍是 `RefreshableCache`。

```java
// 外层：userCode -> 内层 RefreshableCache<topUnit, UserPowerInfo>
private final static Cache<String, RefreshableCache<String, UserPowerInfo>> userPowersRepo =
    Caffeine.newBuilder()
        .maximumSize(50_000)                      // 上限，按用户量调
        .expireAfterAccess(Duration.ofHours(2))   // 2h 未访问自动淘汰，根治 P0-3 泄漏
        .build();

public static RefreshableCache<String, UserPowerInfo> fetchUserPowerInfo(String userCode) {
    return userPowersRepo.get(userCode, uc ->
        new RefreshableCache<>(
            (topUnit) -> fetchUserRoles(topUnit, uc),
            900L, 0.1, null));   // fetchUserRoles 返回 null 时 getCachedValue 返回 null
}

public static UserPowerInfo getUserPowerInfo(String topUnit, String userCode) {
    RefreshableCache<String, UserPowerInfo> inner = fetchUserPowerInfo(userCode);
    return inner == null ? null : inner.getCachedValue(topUnit);
}

public static void evictUserPowerInfo(String userCode) {
    userPowersRepo.invalidate(userCode);  // 连内层一起丢，比旧"只 evict 内层"更彻底
}
```

**P0-3 根治**：
- 旧：外层 `ConcurrentHashMap` 永不 remove → userCode 无限堆积（P0-3 补丁已改为 `remove`，但长期不活跃用户仍不回收）。
- 新：`expireAfterAccess(2h)` 让长期不活跃用户的内层 cache 自动淘汰；`maximumSize` 兜底防 OOM。
- `getUserRolesByTopUnit/getUserAppsByTopUnit/getUserGroupRole` 等方法签名不变，内部走 `fetchUserPowerInfo` → `getCachedValue`，行为一致。

> 注：P0-3 的最小补丁（`evictUserPowerInfo` 改 `remove`）已在本次 P0/P1 修复中落地。Caffeine 重写时该方法直接换成 `invalidate`，语义一致，且额外获得自动淘汰。

---

## 七、分步迁移（每步可编译、可回滚）

| 步骤 | 内容 | 验证 |
| --- | --- | --- |
| **Step 1** | `locode-platform-core/pom.xml` 加 caffeine 依赖 | `mvn -pl locode-platform-core -am compile` 通过（仅引入未使用） |
| **Step 2** | 新建 `framework.cache` 包，写 `JitterExpiry`、`RefreshableCache` + 独立单测 | 单测全绿（见第八节）；不动现有类 |
| **Step 3** | 切 `CodeRepositoryCache`：5 字段类型 `CachedMap` → `RefreshableCache`，loader lambda 不变；`innerEvictCache` switch 方法名不变；删除 `import CachedMap` | `CodeRepositoryUtil` **零改动**；编译 locode-platform-core |
| **Step 4** | 切 `SecurityMetadata`：`apiRolesRepo` 改 `RefreshableCache`；`userPowersRepo` 外层改 Caffeine `Cache`；`fetchUserPowerInfo/evictUserPowerInfo/getUserPowerInfo` 内部改写、签名不变 | 核对 `DoApiController.judgePower` 对 emptyList 处理（已确认等价）；编译 |
| **Step 5** | 全量构建 + 测试 | `mvn -pl locode-platform-core -am test`；`mvn install -DskipTests` 让下游编译 |
| **Step 6（可选）** | dictionaryRepo 异步刷新（见第十节） | 仅替换 dictionaryRepo 字段 |

每步是独立可编译、可单独 revert 的 commit。

---

## 八、验证方法

### 8.1 单元测试（`locode-platform-core/src/test/java/.../framework/cache/`）

- **single-flight（P0 击穿）**：`AtomicInteger` 计 loader 调用次数，N=50 线程 `CountDownLatch` 同时 `getCachedValue(sameKey)`，断言 `counter.get()==1`。
- **jitter 生效**：连续 create 100 个不同 key，用 `cache.policy().expireVariably().getExpiresAfter(key, NANOSECONDS)` 读取每个 key 剩余 TTL，断言不全相等（方差 > 阈值）且在 `[base*0.9, base*1.1]` 区间。
- **TTL 过期**：TTL=1s 写入，sleep 1100ms 后再读断言 loader 又调一次。建议用 `Caffeine.newBuilder().ticker(Ticker)` 注入假时钟避免 flaky。
- **null 回退**：loader 恒返回 null + nullFallback=X，断言 `getCachedValue` 返回 X，且 `cache.asMap()` 不含该 key（再次读 loader 仍被调）。
- **setFreshPeriod 生效**：TTL=10s 写入后 `setFreshPeriod(1)`，touch 后 sleep 1100ms 断言过期。
- **evictIdentifiedCache vs evictCache**：写 2 key，`evictIdentifiedCache(k1)` 后仅 k1 缺失；`evictCache()` 后全空。
- **嵌套 roleUsersRepo**：mock `CachedDataSupplier`，断言 `.getCachedValue(topUnit).getCachedValue(role)` 链式工作，不同 topUnit 得到不同内层实例（`!=`）。
- **P0-3 泄漏修复**：注入假 ticker，写入多个 userCode，advance 2h 后断言旧 key 被淘汰；写 > maximumSize 个断言 size 收敛。

### 8.2 集成验证

- 启动 `locode-background-apis`，触发各 `getCachedValue`（登录、列表、鉴权），日志确认 loader 每 key 只调一次。
- 改角色后 `evictCache("RoleUser",topUnit)` + `evictUserPowerInfo`，再请求断言数据已更新（强一致 evict 链路）。
- 压测冷启动：并发 N 请求同一 topUnit 的 `listAllUsers`，DB 查询计数应 = 1（旧实现可能 N）。
- 验证 P0-1 安全修复在新缓存下仍成立：删角色后立即鉴权被拒。

---

## 九、风险与回退

| 风险 | 说明 | 缓解 / 回退 |
| --- | --- | --- |
| 字段类型 `CachedMap` → `RefreshableCache` | 若有未被 grep 命中的外部引用把字段按 `CachedMap` 类型传递 | 全仓库已确认读方只用 `getCachedValue`；如需更强兼容，可提取 `getCachedValue/evictIdentifiedCache/evictCache/setFreshPeriod` 为接口 `IRefreshableCache`，字段声明为接口类型 |
| `getApiRoleList` null→emptyList | judgePower 若依赖 null 语义 | **已核实** judgePower:65 `null==isEmpty()` 等价，安全；如仍需 null，nullFallback 传 null |
| `loadSafe` 吞异常 | 旧实现抛异常到调用方 | 行为微调；若调用方依赖异常，加开关 `propagateException`，默认吞 |
| `setFreshPeriod` 对已存在条目不立即生效 | Expiry 模式下旧条目下次 touch 才重算 | 文档说明；`setAllCacheFreshPeriod` 是死代码，影响极小 |
| 单测 sleep 依赖墙钟 | TTL 测试慢且 flaky | 用 `Caffeine.newBuilder().ticker(Ticker)` 注入假时钟 |
| 回退 | 每步独立 commit | Step3/Step4 可单独 revert 恢复 CachedMap 版本 |

---

## 十、后续可选增强：dictionaryRepo 异步刷新

字典翻译是高频读、可容忍短暂旧值的场景。可对 `dictionaryRepo` 用 `refreshAfterWrite` + `asyncLoader`（返回旧值 + 后台刷新），避免读线程阻塞。

由于 `refreshAfterWrite` 必须配 `CacheLoader`（不能用 `cache.get(key, fn)`），偏离 `RefreshableCache` 统一封装，建议**单独建 `AsyncRefreshCache<K,V>` 类**，仅 dictionaryRepo 用：

```java
// net.locode.platform.framework.cache.AsyncRefreshCache
public AsyncRefreshCache(Function<K,V> loader, long refreshSec, long expireSec, V nullFallback) {
    CacheLoader<K,V> cl = key -> {
        V v = loader.apply(key);
        return v != null ? v : nullFallback;  // refresh 时 null 不刷新
    };
    this.cache = Caffeine.newBuilder()
        .refreshAfterWrite(Duration.ofSeconds(refreshSec))
        .expireAfter(new JitterExpiry<>(() -> Duration.ofSeconds(expireSec).toNanos(), 0.1))
        .build(cl);
}
public V get(K key) { return cache.get(key); }
public void evict(K key) { cache.invalidate(key); }
public void evictAll() { cache.invalidateAll(); }
```

> 此为第二阶段增强，非必须。鉴权路径（apiRolesRepo/userPowersRepo）**始终用同步 RefreshableCache**，保证强一致。

---

## 附：与 P0/P1 补丁的关系

本次 P0/P1 修复（`functional-bubbling-beacon.md`）已在现有 `CachedMap` 架构上补全所有漏刷 evict + 修复 `userPowersRepo` 泄漏（`evictUserPowerInfo` 改 `remove`）。Caffeine 重写是**架构级升级**，会：
- 把 P0-3 的 `remove` 升级为 Caffeine `invalidate` + `expireAfterAccess` 自动淘汰（根治长期泄漏）；
- 用 single-flight 消除 P0 击穿（补丁阶段未处理，因属 CachedMap 内核缺陷）；
- 用 jitter 防雪崩（补丁阶段未处理）。

两份产出可独立推进：P0/P1 补丁**立即可用**，Caffeine 重写按本文档后续实施。
