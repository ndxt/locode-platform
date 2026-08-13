# 01 · 现状盘点：locode 数据范围权限运行时链路与局限

> 本文基于对当前代码库的实地核查（关键结论附 `文件:行号`），描述基于 `F_OPT_DATA_SCOPE` 的动态数据范围权限（手段 3）是如何运行的，并归纳其核心局限。
> 设计手段 1（设计期 API 绑定）、手段 2（业务分支）不在本文范围。

## 1. 运行时链路全景

```text
HTTP 请求 DDE API（RunOptApi）
  │
  ① 取当前用户在该 API 上的数据范围表达式
  │   DataScopePowerManagerImpl.listUserDataFiltersByApiId(topUnit, userCode, apiId)
  │     ├─ SecurityMetadata.getUserRolesByTopUnit()           取用户角色列表
  │     ├─ RolePowerDao.listRolePowerScopeByApiId()           查 F_ROLE_POWER.OPT_SCOPE_CODES
  │     └─ OptDataScopeDao.listDataScopeFilters(scopeCodes)   查 F_OPT_DATA_SCOPE.FILTER_CONDITION
  │   返回 List<String> filterCondition；null/空 == 无限制（全量）
  │
  ② 构造用户上下文过滤器
  │   DataScopePowerManagerImpl.createUserDataPowerFilter(userInfo, topUnit, applicationId)
  │     装载 sourceData：currentUser / topUnitCode / userUnits / userRanks / userStations / 用户应用设置
  │
  ③ 在数据算子中编译并注入
      DataPowerFilter.translateQueryFilter(tableAlias, filters)
        └─ ParamsDrivenSQL 把表达式编译为参数化 SQL where 片段（:name 命名参数）
      注入到：元数据查询的 extFilter，或参数驱动 SQL 的 {table alias} 锚点
```

### 关键类索引

| 角色 | 类 | 位置 |
| --- | --- | --- |
| 运行时匹配接口 | `DataScopePowerManager` | `dde/service/DataScopePowerManager.java` |
| 运行时匹配实现 | `DataScopePowerManagerImpl` | `dde/service/impl/DataScopePowerManagerImpl.java` |
| 过滤器（核心） | `DataPowerFilter` | `dde/model/DataPowerFilter.java` |
| 表达式词法/拼接 | `ParamsDrivenSQL`（外部依赖） | `centit-database` |
| CRUD 接口/实现 | `OptDataScopeManager(Impl)` | `dde/service/(impl/)` |
| DAO | `OptDataScopeDao`、`RolePowerDao` | `dde/dao/` |
| REST 入口 | `OptScopeController` | `dde/controller/OptScopeController.java` |
| PO | `OptDataScope`、`RolePower` | `dde/po/` |

## 2. filterCondition 表达式语法

`filterCondition` 是一段 **SQL where 片段**，扩展了两类占位符。权威文档见 `document/dde/docs-from-dde/doc.json` 的"数据范围权限""参数驱动SQL语句"节。

### 占位符

| 语法 | 含义 | 示例 |
| --- | --- | --- |
| `[tableLabel.column]` | 表字段引用；元数据组件中 tableLabel 必须为**表名** | `[product_info.userCode]` |
| `{variableExpr}` | session/上下文变量；支持属性路径；含 `(` 时为机构/人员表达式 | `{currentUser.userCode}`、`{allSubUnits.unitCode}` |

### 可用上下文变量（来自 `doc.json` + 代码注入）

| 变量 | 含义 | 来源 |
| --- | --- | --- |
| `currentUser` | 用户信息对象 | `DataScopePowerManagerImpl:65` |
| `topUnitCode` | 租户代码 | `:66` |
| `currentUnit` / `currentUnitCode` | 当前机构 | session |
| `userUnits` | 用户机构集合 | `:70-71`（**注：实现取 getUserCode，见局限 5**） |
| `userRanks` / `userStations` | 职务/岗位集合 | `:72-75` |
| `userRoles` | 用户角色 | session |
| `subUnits` / `allSubUnits` | 当前机构的下级 / 全部下级 | 机构表达式引擎 |
| `rankUnits` / `stationUnits` | 按职务/岗位分类的机构 | 机构表达式引擎 |

### 机构/人员表达式引擎（`{}` 内含 `(` 时触发）

- 首字母 `*` → 人员表达式，`SysUserFilterEngine.calcSystemOperators`（`DataPowerFilter.java:152`），支持 GW(岗位)/XZ(职务)/RO(角色) 类别；
- 否则 → 机构表达式，`SysUnitFilterEngine.calcSystemUnitsByExp`（`:156`），支持按层级/职务/岗位筛选机构集合。

> 这套机构表达式引擎是 locode 相对竞品的**核心优势**——它已经内置了部门下钻、按职务/岗位过滤机构的能力，只是没有作为"预设"暴露给业务人员。

### 表达式示例

```sql
-- 仅看本人创建
[product_info.userCode] = {currentUser.userCode}

-- 本机构或某固定机构
([T.unit_code] = {currentUnit.unitCode} or [T.unit_code] = 'x01')

-- 写权限行级校验（MetadataUpdate 逐行 checkObject）
[T.user_code] = {currentUser.userCode}
```

### 多范围合并语义（重要）

`DataPowerFilter.translateQuery(query, filters)` 默认 `isUnion=true`（`DataPowerFilter.java:221`），即一个锚点内多个表达式 **OR 并集**，多个锚点之间 AND 交集。
这与 `doc.json` 官方描述一致（"同一个锚点中的多个表达式会用 or 连接取并集"）。

> ⚠️ 但 `DataPowerFilter.java:214` 的方法注释写的是"权限查询，不同的条件取交集"——**注释与实现矛盾**，会误导维护者。见局限。

## 3. 角色与数据范围的绑定

- 关联表 `F_ROLE_POWER`（`RolePower.java`），复合主键 `(ROLE_CODE, OPT_API_ID)`；
- 字段 `OPT_SCOPE_CODES`（`RolePower.java:32-34`）：**逗号拼接的字符串**，"空 | all 表示全部"；
- 绑定粒度是 **角色 × API**：同一角色在不同 API 上可有不同数据范围；
- 运行时查找 `RolePowerDao.listRolePowerScopeByApiId`（`RolePowerDao.java:19-38`）按 `(roleCodes, apiId)` 查出 scopeCodes 集合；
- 角色分配入口 `RolePowerManagerImpl.saveRolePower`（`system/service/impl/RolePowerManagerImpl.java:91`）。

## 4. OptDataScope 的组织维度

- PO 字段 `moduleId`（`OptDataScope.java:31`），DB 列 `MODULE_ID varchar(16) NOT NULL`——每个数据范围**必须归属一个模块**；
- 按 moduleId 查询 `OptDataScopeManager.listOptDataScopesByModule`，REST `GET /dde/optScope/module/{moduleId}`；
- 写操作过 `checkOptModulePowerAndGetTopUnit` 鉴权（管理员/开发者）；
- 跨模块不直接共享记录；表达式层面可被任意角色×API 引用（只要 tableLabel 对得上）。

## 5. 数据范围真正生效的算子（实测核查）

| 算子 | 数据范围 | 注入方式 | 位置 |
| --- | --- | --- | --- |
| `MetadataQueryOperation` **list** | ✅ | 自动拼到 WHERE（extFilter，参数化），经 `DataScopePowerUtil.translateTableFilterWithDataScope` | `MetadataQueryOperation.java:130-149` |
| `MetadataQueryOperation` **get** | ✅(本次) | 取后 `checkObjectInDataScope` 校验，不在范围置 null（不泄漏存在性） | `:189-208` |
| `MetadataUpdateOperation` | ✅ 行级校验 | 逐行内存 `checkObject`（经 `resolveDataScopeFilter`），不匹配抛 `dde.707` | `MetadataUpdateOperation.java:105-124` |
| `QuerySqlOperation` | ⚠️ 条件支持 | 经 `translateSqlWithDataScope` 注入 `{table alias}` 锚点，**必须** SQL 含锚点 | `QuerySqlOperation.java:412-446` |
| `RunSqlOperation` | ✅(本次) | 经 `translateSqlWithDataScope`（non-batch）/ `translateSqlWithResolvedScope`（batch 快照复用）注入锚点 | — |
| `WriteSqlOperation` | ✅(本次) | 写前 `resolveDataScopeFilter` + 逐行 `checkObject`，不匹配抛 `dde.707` | — |

> 上表中 **✅(本次)** 三项为 P0 第一步新增接入，统一经 `DataScopePowerUtil`（`locode-platform-core/.../dde/utils/`）注入。

> ✅ P0 第一步已闭合此缺口：`RunSqlOperation`、`WriteSqlOperation`、`MetadataQueryOperation.get` 三处全部接入数据范围，统一经 `DataScopePowerUtil` 注入（`locode-platform-core/.../dde/utils/`），JDK17 编译通过。任务描述假设的"5 算子全覆盖"现已成立。

## 6. 核心局限清单（12 条）

| # | 局限 | 证据 | 影响 |
| --- | --- | --- | --- |
| 1 | **算子覆盖不全** | ~~RunSql/WriteSql 未接入；MetadataQuery.get 无过滤~~ ✅ 三处已接入（P0 第一步）；仅余"声明式自动覆盖"（P2） | 越权风险已大幅降低 |
| 2 | **原生 SQL 过滤依赖人工锚点** | QuerySqlOperation 必须手写 `{table alias}` | 漏写 = 静默不过滤（安全漏洞） |
| 3 | **写权限是内存逐行校验** | MetadataUpdate/WriteSql `checkObject` 每行求值 | 大数据量写入性能差（RunSql/WriteSql 写入现已纳入校验） |
| 4 | **无列级（字段级）权限** | filterCondition 只控行；字段级仅独立 desensitize | 无法表达"可见但薪资字段隐藏" |
| ~~5~~ | ~~`userUnits` 变量语义存疑（疑似 bug）~~ ✅ 已修复 | ~~`DataScopePowerManagerImpl:71`~~ 已由 `getUserCode` 改为 `getUnitCode`（与 `OptDataScope` @Schema、doc.json、`FlowOptUtils:407` 同名变量一致） | — |
| ~~6~~ | ~~多范围合并注释与实现矛盾~~ ✅ 已修复 | ~~`DataPowerFilter:214`~~ 注释已改为"取并集"，与 `isUnion=true` 实现一致 | — |
| 7 | **元数据查询不支持跨表 join 过滤** | `DataPowerFilter:131-136` 注释"只能用于仅有一个表的过滤中" | 主从表联动过滤缺失 |
| 8 | **非关系型数据源无支持** | ES/Redis/HTTP 等算子无钩子 | 数据范围只覆盖 RDBMS |
| 9 | **filterCondition 长度/非空约束** | `FILTER_CONDITION varchar(1024) NOT NULL`（现状如此，合理） | 复杂表达式超 1024 需拆分；预设 ALL（无表达式）场景需配合 P1 放宽为 NULL——当前 NOT NULL 要求每条数据范围必有过滤条件 |
| 10 | **表达式无配置期校验** | `DataPowerFilter:131-136` 注释"无法获取表元数据" | 字段名拼错运行时才报错 |
| 11 | **绑定粒度管理成本高** | `F_ROLE_POWER` 主键 (ROLE_CODE, OPT_API_ID)，OPT_SCOPE_CODES 逗号字符串 | 配置面过细、不利查询约束 |
| 12 | **默认开放（未配置 = 全权限）** | `DataScopePowerManagerImpl:45` null/空集 → return null（=无限制） | 与安全最佳实践相反，默认越权 |

## 7. 现有能力中"被低估"的优势

在分析差距之余，必须承认 locode 现有几项**优于多数竞品**的内核能力，方案应充分复用而非重造：

1. **参数驱动 SQL 表达式引擎**：条件片段 `[(cond)(params)|sql]` + 锚点 `{table alias}`，表达力强于多数低代码平台的"条件组"。
2. **机构/人员表达式引擎**：`SysUnitFilterEngine` / `SysUserFilterEngine` 已支持部门下钻（subUnits/allSubUnits）、按职务/岗位过滤——这正是国内低代码"本部门及以下"预设的底层所需，locode 已具备，只是未包装成预设。
3. **参数化注入**：变量走 `:name` 命名参数绑定（`DataPowerFilterTranslate.translateParam`），而非裸字符串拼接，**天然防 SQL 注入**。
4. **完整的元数据体系**：`MetaTable` / `MetaColumn` / `MetaRelation` 为列级权限、声明式注入、配置期校验提供了结构化基础。
5. **行级写校验**：`MetadataUpdateOperation` 已有"写了不在范围内数据即报错"的白名单语义（虽有性能代价），方向正确。

> 这些优势决定了方案的正确姿态是**增量增强**，而非重构替换。下一章对标竞品后将在 [03-recommended-design.md](03-recommended-design.md) 给出具体设计。
