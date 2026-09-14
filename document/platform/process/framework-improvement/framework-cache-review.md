# LoCode 框架缓存体系分析报告

> 分析对象：`SecurityMetadata`（权限缓存）与 `CodeRepositoryCache`（组织架构 / 数据字典缓存）
> 分析日期：2026-06-24
> 分析范围：`locode-platform-core` / `locode-background-apis` / `locode-platform-adaptor` 及底层 `centit-utils` 缓存实现

---

## 〇、结论速览（TL;DR）

| 维度 | 总体评价 | 核心问题 |
| --- | --- | --- |
| 缓存必要性 | ✅ **合理且必要** | 登录鉴权、数据权限范围计算、字典翻译是高频读路径，无缓存将击穿数据库 |
| 设计质量 | 🟡 **整体可用，细节有瑕疵** | 租户隔离 + 统一封装 + 惰性加载做得好；但并发去重不完整、内存可见性缺 volatile、文档与实现不符 |
| 数据一致性 | 🔴 **存在高危缺口** | 至少 5 类写操作漏刷缓存，其中 `deleteRole`、`deleteApplication` 会导致**权限回收延迟 15 分钟**（鉴权仍放行） |
| 性能 | 🟡 **热点路径受益明显，但可优化** | 大租户全量加载、缓存击穿窗口、`listAllUsersByTenant` 的 IN 子查询 |
| 内存安全 | 🔴 **存在真实泄漏** | `SecurityMetadata.userPowersRepo` 外层 Map 条目永不回收 |

**最高优先级待修复（P0）**：`deleteRole` 与 `deleteApplication` 的权限缓存漏刷（安全问题）；`userPowersRepo` 内存泄漏。

---

## 一、缓存体系总览

### 1.1 涉及的类与职责

系统在框架层维护了**两套独立的缓存**，均为 `public static` 全局状态：

| 缓存类 | 路径 | 职责 |
| --- | --- | --- |
| `CodeRepositoryCache` | `framework/dictionary/CodeRepositoryCache.java` | 组织架构（用户/机构/用户-机构关系）、角色-用户、数据字典 |
| `SecurityMetadata` | `framework/certification/SecurityMetadata.java` | API 鉴权（API→角色）、用户权限（用户→角色/应用/工作组角色） |

两者都通过 `CachedDataSupplier` 接口从数据库加载数据，底层都复用 `centit-utils` 的 `CachedMap`。

### 1.2 底层缓存机制（`CachedMap`）

源码位于 `centit-commons/centit-utils/src/main/java/com/centit/support/common/`。理解它，是评估一切的前提。

**(1) 核心常量（`ICachedObject.java`，单位均为秒）**

| 常量 | 值 | 含义 |
| --- | --- | --- |
| `DEFAULT_REFRESH_PERIOD` | **900** | 默认刷新周期 = **15 分钟** |
| `KEEP_FRESH_PERIOD` | 60 | 快速刷新 = 1 分钟 |
| `NOT_REFRESH_PERIOD` | 2592000 | ≈30 天，几乎不自动刷新 |

> ⚠️ **文档与实现不符**：`CodeRepositoryCache.java:23` 注释写"框架所有数据缓存的地方 缓存时间默认为半小时"，但实际是 **15 分钟**。

**(2) 刷新模型：读时检查 TTL，无后台线程**

```java
// AbstractCachedObject.java
boolean isTargetOutOfDate(long freshPeriod) {
    return this.evicted ||
        System.currentTimeMillis() > refreshTime.getTime() + freshPeriod * 1000L;
}
```

- **不是定时主动刷新**，而是每次 `getCachedValue(key)` 时检查：`evicted==true` 或超过 TTL 才重新查库。
- 惰性加载：首次访问才触发 `refresher.apply(key)`，启动时不预热。

**(3) 两种驱逐方式的本质区别（关键）**

| 方法 | 行为 | map 条目 | 下次访问 |
| --- | --- | --- | --- |
| `evictIdentifiedCache(key)` | 置 `evicted=true`（软驱逐） | **保留** | 命中旧条目，因 `evicted` 立即触发刷新 |
| `evictCache()` | `targetMap.clear()`（硬驱逐） | **物理删除** | 当作冷启动，新建容器 |

**(4) 加载失败容错（设计较好）**

```java
// AbstractCachedObject.setRefreshDataAndState(..., delayIfNull=true)
// refresher 返回 null 时：不清空旧缓存，而是把 refreshTime 设为「现在 - TTL + 最多5秒」
// → 旧值保留继续返回，~5秒后再次过期重试。避免缓存击穿返回 null。
```

**(5) 并发模型（存在瑕疵，详见第四节）**：每个 key 的值容器 `CachedIdentifiedObject` 自带一把 `ReentrantLock`，过期刷新时串行化；但 `isLocked()` 预检与 `lock()` 非原子，且冷启动路径无 `computeIfAbsent` 保护。

### 1.3 数据来源（`CachedDataSupplier`）

接口 `system/service/CachedDataSupplier.java` 共 8 个方法，实现类 `CachedDataSupplierImpl.java`（`@Service("cachedDataSupplier")`、`@Transactional`）是**纯粹的 DAO 单行代理，无内层缓存、无 N+1**。加载成本分布：

| 加载方法 | SQL 形态 | 成本量级 |
| --- | --- | --- |
| `listAllUsersByTenant` | `F_USER_INFO WHERE USER_CODE IN (SELECT ... FROM f_user_unit WHERE TOP_UNIT=?)`（关联子查询） | **重**，作者标 TODO，全租户用户 |
| `listAllUnitsByTenant` | `F_UNIT_INFO WHERE TOP_UNIT=?` + 内存 `sortAsTree` 建树 | 重，全租户机构 |
| `listUserUnitsByTenant` | `F_USER_UNIT WHERE TOP_UNIT=?` | **最重**，整租户所有用户-机构关系 |
| `listDataDictionaries` | `WHERE CATALOG_CODE=?` | 轻，按目录隔离 |
| `listRoleUsersByTenant` | `F_USER_ROLE WHERE TOP_UNIT=? AND ROLE_CODE=?` | 轻 |
| `listUserRolesByTenant` | JOIN 查询（窄，按 user+tenant） | 轻 |
| `listUserGroupsByTenant` | `WHERE TOP_UNIT=? AND USER_CODE=?` | 轻 |
| `listRoleCodesByApiId` | `SELECT ROLE_CODE FROM F_ROLE_POWER WHERE OPT_API_ID=?` | 轻 |

**结论**：三个"全租户"加载器（用户/机构/用户机构关系）是缓存存在的主要理由——它们每次都是宽扫描，必须有缓存兜底。

---

## 二、缓存设计合理性评估

### 2.1 缓存是否必要？—— ✅ 必要

缓存的读路径都是**高频、高扇出**的：

- **API 鉴权**（`DoApiController.judgePower` → `apiRolesRepo` + `userPowersRepo`）：每个动态 API 请求都会触发。
- **数据权限范围计算**（`SystemUserUnitFilterCalcContext`、`DataScopePowerManagerImpl`）：数据列表的**每一行**都会调用 `getUserRolesByTopUnit` + `listUserUnits`。若无缓存，单次列表查询可能放大成几十次全租户扫描。
- **字典/用户名/机构名翻译**（`CodeRepositoryUtil.getValue`/`getUserName` 等）：遍布工作流、文件、日志、DDE 等模块。

若移除缓存，`F_USER_UNIT` / `F_USER_INFO` 会被打成热点表，系统不可用。**缓存设计有明确必要性。**

### 2.2 设计优点

1. **租户隔离**：`userInfoRepo`/`unitInfoRepo`/`userUnitsMap`/`roleUsersRepo` 都以 `topUnit` 为 key，天然支持多租户，且不同租户缓存互不影响。
2. **统一封装入口**：业务代码几乎全部通过 `CodeRepositoryUtil` 间接访问 `CodeRepositoryCache`（grep 确认 5 个 `*Repo` 字段仅被 `CodeRepositoryUtil` 直接引用），隔离良好。
3. **惰性加载 + 读时 TTL**：启动快，不浪费不活跃租户的内存。
4. **不可变视图**：缓存值经 `CollectionsOpt.unmodifiableObject` 包装，防止调用方误改缓存内容。
5. **null 容错**：加载返回 null 时保留旧值并延时重试，避免短暂故障穿透。
6. **读写分离的两套缓存**：组织数据与权限数据职责清晰，失效时可独立 evict。

### 2.3 设计缺陷

| # | 缺陷 | 位置 | 影响 |
| --- | --- | --- | --- |
| D1 | **全局可变静态状态**：`public static` 字段 + `volatile cachedDataSupplier` | 两类整体 | 难测试、难监控、集群多节点各自缓存（无分布式一致性） |
| D2 | **字段过度暴露**：5 个 `*Repo` 为 `public static`，绕过 `CodeRepositoryUtil` 直连成为可能 | `CodeRepositoryCache` | 当前仅 `CodeRepositoryUtil` 用，但无访问约束 |
| D3 | **双层嵌套 CachedMap**：`roleUsersRepo`（外层 30 天 + 内层 15 分钟）语义复杂，易误判 | `CodeRepositoryCache.java:193-197` | 维护成本高，文档缺失 |
| D4 | **文档与实现不符**：注释"半小时"实为 15 分钟 | `CodeRepositoryCache.java:23` | 误导排障 |
| D5 | **死代码**：`evictAllCache()` 与 `setAllCacheFreshPeriod()` 全仓库零调用 | `CodeRepositoryCache.java:98,155` | 增加认知负担 |
| D6 | **内存可见性**：`AbstractCachedObject` 的 `target/evicted/refreshTime` 非 `volatile`，`evictCache()`/`setFreshData()` 不经锁 | `centit-utils` | `evicted=true` 对其他线程不保证立即可见，evict 后可能短暂仍读旧值 |
| D7 | **并发去重不完整**：见第四节 P-A | `CachedMap.refreshData` / 冷启动路径 | 同一 key 可能被并发重复加载（缓存击穿） |
| D8 | **无监控指标**：命中率、加载耗时、缓存大小均不可观测 | — | 无法量化收益、无法及时发现异常 |

---

## 三、数据一致性分析（重点）

### 3.1 刷新机制概述

系统采用**「读时 TTL（15 分钟）+ 写操作主动 evict」**双保险：

- **被动**：缓存条目 15 分钟后自动过期，下次读取重新查库（最终一致，延迟上限 15 分钟）。
- **主动**：增删改服务方法里显式调用 `CodeRepositoryCache.evictCache(...)` / `SecurityMetadata.evictUserPowerInfo(...)` / `evictRolePowerCache(...)`，保证变更后立即可见。

问题全部出在**主动 evict 的覆盖盲区**——只要某个写操作漏调 evict，就会出现最长 15 分钟的"缓存与数据库不一致"窗口。

### 3.2 刷新覆盖良好的部分（确认正确）

以下写操作均正确调用了 evict，可作为既有规范参考：

- 用户/机构/用户机构关系的增删改：`UserInfoManagerImpl.createUser/deleteUser`、`OrganizeManagerImpl.saveUnit/updateUnit/deleteUnit/saveUserUnit/updateUserUnit/deleteUserUnit`、`acceptUserApplyJoinTenant`、`replyTenantInvite/exitTenant`
- 用户角色/工作组角色：`RolePowerManagerImpl.saveUserRole/deleteUserRole`、`WorkGroupManagerImpl` 各方法
- API-角色关联：`RolePowerManagerImpl.saveRolePower/deleteRolePower` → `evictRolePowerCache`
- 数据字典：`DictionaryManagerImpl.updateDataCatalog/updateDataDictionaryPiece/deleteDataDictionary`

### 3.3 数据不一致缺口（逐项核实，按严重度分级）

#### 🔴 P0-1：`deleteRole` 漏刷鉴权缓存 → 删除角色后权限回收延迟 15 分钟

**位置**：`RolePowerManagerImpl.java:53-64`

```java
public void deleteRole(String roleCode) {
    RoleInfo roleInfo = roleInfoDao.getObjectById(roleCode);
    if(roleInfo==null) return;
    rolePowerDao.deleteRolePowersByRole(roleCode);   // 删除「角色R → 所有API」映射
    userRoleDao.deleteUserRoleByRoleCode(roleCode);   // 删除「所有用户 → 角色R」关系
    roleInfoDao.deleteObjectById(roleCode);
    CodeRepositoryCache.evictCache("RoleUser", roleInfo.getTopUnit()); // ⚠️ 只刷了 RoleUser
    // ⚠️ 没有 evictRolePowerCache(各受影响 optApiId)
    // ⚠️ 没有 evictUserPowerInfo(各受影响 userCode)
}
```

**问题推演**（这是本次分析最关键的发现）：

API 鉴权 `judgePower` 取 **needRoles（API 需要的角色）∩ userRoles（用户拥有的角色）** 做交集判断。删除角色 R 后：
- `apiRolesRepo[API]` 仍缓存 `[R, ...]`（needRoles 未刷）
- `userPowersRepo[用户U]` 仍缓存 `[..., R, ...]`（userRoles 未刷）
- → 交集**仍命中 R** → **鉴权放行！**

也就是说，被删除的角色 R，在 15 分钟内对"原本依赖 R 的 API + 原本拥有 R 的用户"组合**仍然有效**。而代码刷的 `"RoleUser"`（`roleUsersRepo`，角色→用户列表）在 `judgePower` 鉴权链路里**根本用不到**，刷了等于没刷。

**结论**：权限回收存在最长 15 分钟的窗口期，属于**安全风险**。正确做法是删除前查出受影响的 `optApiId` 列表和 `userCode` 列表，逐个 evict。

#### 🔴 P0-2：`deleteApplication` 批量删角色/权限/用户角色，零 evict

**位置**：`ApplicationManagerImpl.java:255-277`

```java
for (RoleInfo role : roles){
    rolePowerDao.deleteRolePowersByRole(role.getRoleCode());   // 删 API-角色
    userRoleDao.deleteUserRoleByRoleCode(role.getRoleCode());  // 删 用户-角色
    roleInfoDao.deleteObjectById(role.getRoleCode());
}
rolePowerDao.deleteRolePowersByApp(applicationId);
// ⚠️ 全程无任何 SecurityMetadata.evict* / CodeRepositoryCache.evict*
```

删除应用时连带清理大量 `RolePower` 和 `UserRole`，但既不刷 `apiRolesRepo`、也不刷受影响用户的 `userPowersRepo`。后果同 P0-1，且因批量删除影响面更大。

#### 🔴 P0-3：`userPowersRepo` 外层 Map 内存泄漏

**位置**：`SecurityMetadata.java:37-50`

```java
private final static ConcurrentMap<String, CachedMap<String, UserPowerInfo>> userPowersRepo = new ConcurrentHashMap<>();

public static CachedMap<String, UserPowerInfo> fetchUserPowerInfo(String userCode) {
    return userPowersRepo.computeIfAbsent(userCode, uc -> ...);  // 只增不减
}

public static void evictUserPowerInfo(String userCode) {
    if(userPowersRepo.containsKey(userCode)) {
        userPowersRepo.get(userCode).evictCache();  // ⚠️ 只 evict 内层，外层 key 永不 remove
    }
}
```

**已核实**：全仓库 `userPowersRepo` 仅 4 处引用（定义、`computeIfAbsent`、`containsKey`、`get+evictCache`），**没有任何 `.remove()` 或 `.clear()`**。

`evictUserPowerInfo` 只清空内层 `CachedMap` 的条目，**外层 `ConcurrentMap` 的 `userCode` 条目永久驻留**。后果：任何曾被鉴权过的用户（哪怕只查过一次权限、哪怕后来被删除/注销/长期不登录）都会在外层 Map 留下一个 `CachedMap` 对象。长期运行 + 用户量大 + 用户频繁增删时，外层 Map **单调增长**，构成真实内存泄漏。

#### 🟠 P1-1：`createTenant` 建租户不刷组织/字典缓存

**位置**：`TenantManagerImpl.java:181-233`

```java
SecurityMetadata.evictUserPowerInfo(tenantInfo.getOwnUser());   // 行229：只刷了 owner 权限
UnitInfo unitInfo = saveUnitInfoByTenantInfo(tenantInfo);       // 行230：写机构 → 未刷 UnitInfo
saveUserUnitByTenantAndUnit(tenantInfo.getOwnUser(), unitInfo); // 行231：写用户机构 → 未刷 UserUnit
initTenantDictionary(tenantInfo.getTopUnit(), tenantInfo.getOwnUser()); // 行232：写5个字典 → 未刷 DataDictionary
```

新建租户后，owner 立即用 `isTenantUser`（走 `userUnitsMap`）鉴权会查不到关系；新字典 15 分钟内翻译不到。`PersonalSettingManagerImpl.createUserTenant`（行128-136）委托该方法，同样有此问题。

> 注：若该租户此前从未被访问过（缓存为空），首次读取会触发加载得到正确数据，问题不显现；但若缓存中已存在该 `topUnit` 的条目（例如先访问后建、或测试残留），则需等 15 分钟。

#### 🟠 P1-2：`deleteUser` 自注册/多租户分支提前 return，跳过 evict

**位置**：`UserInfoManagerImpl.java:290-319`

```java
if(USER_TYPE_SELF_REGISTER.equals(userInfo.getUserType())){
    userUnitDao.deleteUserUnitByUser(...); workGroupDao.deleteUserFromTenant(...);
    userRoleDao.deleteUserRoleByUserCode(...); return;   // ⚠️ 行295 return，无 evict
}
List<String> allTenants = userUnitDao.listUserTenantCodes(userCode);
if(allTenants==null || allTenants.size()>1 || !allTenants.contains(topUnit)){
    userUnitDao.deleteUserUnitByUser(...); ... return;   // ⚠️ 行303 return，无 evict
}
// 只有 force=true / 软删除 分支才走到行315-319 的 evict
CodeRepositoryCache.evictCache("UserInfo", topUnit); ...
SecurityMetadata.evictUserPowerInfo(userCode);
```

被移出本租户的用户（自注册或多租户场景），在该租户下的角色/机构缓存不刷新，15 分钟内仍可能通过本租户 API 鉴权。同时（结合 P0-3）该 userCode 的 `userPowersRepo` 外层条目也不会被 remove。

#### 🟠 P1-3：LDAP/企业目录同步写 `UserRole`，零 evict

**位置**：`EnterpriseUserManagerImpl.java:222, 475`

```java
UserRole role = new UserRole(userInfo.getUserCode(), directory.getDefaultUserRole(), topUnit);
userRoleDao.saveNewObject(role);   // ⚠️ 整个类无任何 SecurityMetadata.evict 调用
```

LDAP 批量同步新增用户角色后，`userPowersRepo` 不刷新，新角色权限 15 分钟内不生效。因 LDAP 通常批量影响大量用户，缓存滞后影响面较大。

#### 🟠 P1-4：`UserInfoManagerImpl` 多个用户字段更新无 evict

**位置**：`UserInfoManagerImpl.java`

| 方法 | 行号 | 问题 |
| --- | --- | --- |
| `updateUserInfo` | 160 | 仅 `userInfoDao.updateUserInfo`，无 evict（Controller 层 `UserManagerController:89` 补了，但 service 自身没有，"绕过 controller 直调 service" 时不一致） |
| `changeLoginName` | 165 | 无 evict（loginName 会经 `userInfo.*` catalog 翻译） |
| `changePhoneNumber` | 178 | 无 evict |
| `changeEmailId` | 190 | 无 evict |
| `changeUserStatus` | 233 | 无 evict（`userStatus` 影响 `getLabelValueMap`/`getValue` 的有效性过滤） |
| `blankOut` | 145 | 注销用户，无 evict |
| `registerUser` | 75 | 自注册，无 evict（影响较小） |

#### 🟡 P2：次要缺口

| 位置 | 问题 | 影响 |
| --- | --- | --- |
| `OptApiInfoManagerImpl`（全类） | 发布/删除 API 不 evict `apiRolesRepo` | 删除的 API 角色条目残留（内存占用）；新 API 首次鉴权前未预热（影响小） |
| `DictionaryManagerImpl.saveNewDataCatalog:50-68` | evict 被包在 `if(dictionaries!=null)` 内 | 新建空 catalog 不刷缓存（一般无字典数据，影响小） |
| `RolePowerManagerImpl.saveRole/updateRole` | 角色元数据不进 CodeRepositoryCache，无需刷 | 影响小（角色名变更不影响鉴权缓存内容） |

### 3.4 一致性缺口汇总表

| 优先级 | 缺口 | 类型 | 后果 | 修复要点 |
| --- | --- | --- | --- | --- |
| 🔴 P0 | `deleteRole` 漏刷 | 安全 | 角色删除后鉴权仍放行 15 分钟 | 删前查受影响 optApiId/userCode，逐个 evict |
| 🔴 P0 | `deleteApplication` 漏刷 | 安全 | 批量权限回收延迟 | 同上，批量 evict |
| 🔴 P0 | `userPowersRepo` 泄漏 | 内存 | 外层 Map 无限增长 | evict 时 `remove` 外层 key / LRU / 弱引用 |
| 🟠 P1 | `createTenant` 漏刷 | 功能 | 新租户鉴权/字典翻译延迟 | 写完后 evict UnitInfo/UserUnit/DataDictionary |
| 🟠 P1 | `deleteUser` 多租户分支 | 安全 | 移出用户仍可鉴权 15 分钟 | 两个 return 前补 evict |
| 🟠 P1 | LDAP 同步漏刷 | 功能 | 同步角色 15 分钟不生效 | 写 UserRole 后 evictUserPowerInfo |
| 🟠 P1 | UserInfo 字段更新漏刷 | 功能 | 用户名/状态翻译延迟 | 各方法末尾补 evict |
| 🟡 P2 | API 发布/删除漏刷 | 内存/功能 | 残留 + 不预热 | 发布/删除时 evict apiRolesRepo |

---

## 四、性能分析与优化建议

### 4.1 当前性能特征

**受益最大的热点路径**：
- 数据权限范围计算（`DataScopePowerManagerImpl` + `SystemUserUnitFilterCalcContext`）：列表查询逐行命中 `UserPowerInfo` + `UserUnitCache`，缓存使其从"N 次 SQL"降为"内存查找"。
- API 鉴权：每请求命中 `apiRolesRepo` + `userPowersRepo`。

**潜在性能问题**：
1. **缓存击穿窗口**：冷启动时同一 key 可被多线程重复加载（见 4.2-A）。
2. **缓存雪崩**：同时写入的 key 在同一时刻批量过期，无 jitter，可能瞬间压数据库。
3. **大租户加载开销**：`listAllUsersByTenant`（IN 子查询）、`listUserUnitsByTenant`（整租户关系表）每 15 分钟全量重拉，大租户刷新时单次耗时与内存占用都高。
4. **重复加载浪费**：`refreshData` 的 `isLocked()` 预检与 `lock()` 非原子，过期刷新时可能两个线程各加载一次。

### 4.2 优化建议

#### A. 修复冷启动缓存击穿（P0，centit-utils 层）

`CachedMap.getCachedValue` 的冷启动路径无 `computeIfAbsent`，N 个线程会各 `new` 一个 `CachedIdentifiedObject` 并各加载一次：

```java
// 现状（CachedMap.java:104-116）
identifiedObject = new CachedIdentifiedObject(key);
T target = identifiedObject.getFreshTarget();   // 每个线程独立加载
if (target != null) targetMap.put(key, identifiedObject);

// 建议：用 computeIfAbsent 保证「一个 key 只有一个容器、只加载一次」
CachedIdentifiedObject identifiedObject = targetMap.computeIfAbsent(key, CachedIdentifiedObject::new);
return identifiedObject.getCachedTarget();
```

同时修复 `refreshData` 中 `isLocked()` 与 `lock()` 的非原子问题：加锁后 double-check 是否已被其他线程刷新，避免重复加载。

#### B. 内存可见性：关键字段加 `volatile`（P1，centit-utils 层）

`AbstractCachedObject` 的 `target`/`evicted`/`refreshTime` 加 `volatile`，或让 `evictCache()`/`setFreshData()` 也走锁，保证 evict 后对读线程立即可见。否则可能出现"已 evict 但读线程短暂仍返回旧值"。

#### C. `userPowersRepo` 内存治理（P0）

三选一或组合：
- **最小改动**：`evictUserPowerInfo` 在用户被删除时改为 `userPowersRepo.remove(userCode)`（需在 `UserInfoManagerImpl.deleteUser` 中对真正删除的用户调用）。
- **结构化**：改用 Caffeine（`maximumSize` + `expireAfterAccess`）替换裸 `ConcurrentMap`，自动淘汰不活跃用户。
- **兜底**：对 `evictUserPowerInfo` 增加"按 topUnit 清理"或定期清理不活跃条目的机制。

#### D. 雪崩防护：TTL 加随机抖动（P2，centit-utils 层）

`setRefreshDataAndState` 成功刷新时给 `freshPeriod` 叠加一个小随机量（如 ±10%），避免同时创建的 key 同时过期、同时回源。

#### E. 大租户加载优化（P1）

- **`listAllUsersByTenant`**：当前用 `USER_CODE IN (SELECT ... FROM f_user_unit WHERE TOP_UNIT=?)` 关联子查询（`UserInfoDao.getFilterField`），作者已标 TODO。建议：
  - 确保 `f_user_unit(TOP_UNIT, USER_CODE)` 有联合索引；
  - 或改为 `JOIN` 写法 + `DISTINCT`，让优化器选 hash join。
- **`listUserUnitsByTenant`**：整租户 `F_USER_UNIT` 全量拉取，是内存与带宽最重的缓存。大租户可考虑：增量刷新（按 `last_update_time` 只拉变更）、或对 `UserUnitCache` 的双向 Map 用更紧凑结构。

#### F. 异步刷新选项（P2）

对**容忍脏读、高频读**的缓存（如字典、用户名翻译），可借鉴 `AsyncCachedObject`：过期时异步刷新、立即返回旧值，避免读线程阻塞在 `refreshData` 上。注意 `AsyncCachedObject` 当前裸 `new Thread()` 无线程池，需先改成线程池。

#### G. 可观测性（P2）

为缓存增加指标：命中率、加载次数、加载耗时、当前条目数。便于量化收益、定位击穿/雪崩、设置合理的 `maximumSize`。

#### H. 清理死代码与修正文档（P3）

- 删除从未被调用的 `evictAllCache()` / `setAllCacheFreshPeriod()`（或补上调用点）。
- 修正 `CodeRepositoryCache.java:23` 注释：15 分钟，非半小时。
- 补充 `roleUsersRepo` 双层嵌套的设计说明。

---

## 五、改进优先级与实施建议

| 优先级 | 改进项 | 工作量 | 建议落地顺序 |
| --- | --- | --- | --- |
| 🔴 P0 | `deleteRole` 删除前查受影响 optApiId/userCode 并逐个 evict `apiRolesRepo` + `userPowersRepo` | 小 | 1 |
| 🔴 P0 | `deleteApplication` 批量 evict（遍历被删角色关联的 API 与用户） | 小 | 1 |
| 🔴 P0 | `userPowersRepo` 用户删除时 `remove` 外层 key（或换 Caffeine） | 小～中 | 2 |
| 🟠 P1 | `createTenant` 末尾补 evict UnitInfo/UserUnit/DataDictionary | 小 | 2 |
| 🟠 P1 | `deleteUser` 自注册/多租户 return 前补 evict | 小 | 2 |
| 🟠 P1 | LDAP 同步、UserInfo 字段更新补 evict | 小 | 3 |
| 🟡 P2 | centit-utils：`computeIfAbsent` 防击穿 + `volatile` 可见性 + TTL jitter | 中（跨仓库） | 4 |
| 🟡 P2 | `listAllUsersByTenant` SQL 优化 + 索引核对 | 中 | 4 |
| 🟢 P3 | 死代码清理 + 文档修正 + 可观测性 | 小 | 5 |

**实施建议**：
1. P0/P1 的 evict 补全**风险低、收益高**，且都在业务层（无需改 centit-utils），建议优先一次性补齐，并辅以"写操作后断言缓存已失效"的回归测试。
2. P2 涉及 `centit-utils` 缓存内核修改，需配套并发测试，建议独立分支、单独评审。
3. 长期看，建议用 **Caffeine** 统一替换裸 `CachedMap`/`ConcurrentMap`，一次性获得 `maximumSize`/`expireAfterWrite`/`recordStats`/线程安全等能力，并消除 D6/D7/P0-3 一类问题。

---

## 附录：关键文件清单

**缓存类**
- `locode-platform-core/.../framework/dictionary/CodeRepositoryCache.java`
- `locode-platform-core/.../framework/certification/SecurityMetadata.java`
- `locode-platform-core/.../framework/certification/UserPowerInfo.java`
- `locode-platform-core/.../framework/dictionary/CodeRepositoryUtil.java`（唯一封装入口）

**底层实现（centit-utils）**
- `centit-commons/.../common/CachedMap.java`、`AbstractCachedObject.java`、`ICachedObject.java`、`CachedIdentifiedObject`（内部类）

**数据供应**
- `locode-platform-core/.../system/service/CachedDataSupplier.java`
- `locode-platform-core/.../system/service/impl/CachedDataSupplierImpl.java`

**鉴权调用方**
- `locode-platform-core/.../dde/controller/DoApiController.java`（`judgePower`，行 64）
- `locode-platform-core/.../framework/.../CertificateFilterAspect.java`（`@CertificateFilter` 切面）

**存在缺口的服务实现**
- `RolePowerManagerImpl.java:53-64`（deleteRole，P0-1）
- `ApplicationManagerImpl.java:255-277`（deleteApplication，P0-2）
- `SecurityMetadata.java:37-50`（userPowersRepo 泄漏，P0-3）
- `TenantManagerImpl.java:181-233`（createTenant，P1-1）
- `UserInfoManagerImpl.java:145/160/165/178/190/233/290-319`（字段更新与 deleteUser 分支，P1-2/P1-4）
- `EnterpriseUserManagerImpl.java:222,475`（LDAP 同步，P1-3）
- `OptApiInfoManagerImpl.java`（API 发布/删除，P2）

**初始化**
- `locode-background-apis/.../config/ServiceBeanPostProcessor.java:83-84`
- `locode-timed-task-agent/.../agent/config/ServiceBeanPostProcessor.java:52-53`
