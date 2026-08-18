# 01 · 现状核实：运行链路、已生效能力与安全缺口

> 状态：**v0.4 历史存档（2026-08-16 核实稿）**——本文描述的是**增强实施前**的现状与风险，作为问题追溯依据保留。其中 R01～R07、R09 已在第一阶段修复（2026-08-17，见 [04-development-plan.md](04-development-plan.md) §0.1）；R10 的配置校验部分已由第二阶段保存时编译校验覆盖（2026-08-18）。当前权威契约见 [08-data-scope-config-spec.md](08-data-scope-config-spec.md)。
> 核实日期：2026-08-16
> 口径：以 Locode 当前代码和 `/Users/codefan/projects/centit/centit-persistence/centit-database` 当前代码为准。本文区分“算子已调用数据范围工具”和“访问控制已经安全闭环”，二者不能等同。

## 1. 在平台架构中的位置

Locode 是元数据驱动的低代码平台，DDE API 的执行链是：

```text
HTTP / 调试 / 定时任务 / 内部调用
  → RunOptApiImpl
  → BizOptFlowImpl
  → MetadataQuery / MetadataUpdate / QuerySql / RunSql / WriteSql 等算子
  → 业务数据源
```

数据范围权限位于“操作权限已经允许调用 API”之后、具体数据算子访问数据源之前。当前实现的边界是：

- 操作授权由 `F_ROLE_POWER`、认证切面和业务断言处理；
- 行级范围由 `F_OPT_DATA_SCOPE.FILTER_CONDITION` 和 `DataPowerFilter` 处理；
- 元数据自身还有表、字段的全局访问类型和脱敏规则；
- 当前没有统一的、按角色生效的字段权限决策层。

SQL 表达式的底层解析和注入并不完全位于 Locode 仓库中。Locode 通过
`com.centit.support:centit-database:JDK21-SNAPSHOT` 使用
`centit-database/src/main/java/com/centit/support/database/utils/ParamsDrivenSQL.java`；
该依赖由 `locode-platform-adaptor` 直接引入，并通过 datasource/persistence 组件进入 core。
因此原生 SQL 的安全闭环必须作为跨仓契约设计，不能只修改 `DataPowerFilter` 的上层调用。

因此本专题不是替换现有 RBAC，而是在其后补齐“某次已获准的操作可以读取或修改哪些行、哪些字段”。

## 2. 当前数据模型

### 2.1 范围定义

`OptDataScope` 映射 `F_OPT_DATA_SCOPE`，现有核心字段为：

| 字段 | 现状 | 限制 |
| --- | --- | --- |
| `OPT_SCOPE_CODE` | 范围代码，主键 | 与角色绑定时按字符串引用 |
| `SCOPE_NAME` | 名称 | — |
| `MODULE_ID` | 必填，范围归属模块 | 不是明确的目标表或资源 |
| `FILTER_CONDITION` | `varchar(1024) NOT NULL` | 只能保存表达式，无法表达显式 FULL、动作或策略性质 |
| `SCOPE_MEMO` | 说明 | — |

管理入口是 `OptScopeController` 的 `/dde/optScope`，当前只提供按模块 CRUD，没有目标表、动作、变量和类型的配置期校验。

### 2.2 角色与 API 绑定

`RolePower` 映射 `F_ROLE_POWER`，主键是 `(ROLE_CODE, OPT_API_ID)`。`OPT_SCOPE_CODES` 用逗号保存多个范围代码，PO 注释约定“空或 `all` 表示全部”。

运行时实际查询却是：

```sql
select OPT_SCOPE_CODES
from F_ROLE_POWER
where OPT_API_ID = :apiId
  and ROLE_CODE in (:roleCodes)
  and OPT_SCOPE_CODES is not null
```

`RolePowerDao.listRolePowerScopeByApiId(...)` 随后跳过空字符串，只返回拆分后的非空范围代码。结果是“没有绑定”“显式全量”和“绑定记录为空”在运行时被压缩成相同的空集合，无法可靠合并多个角色。

## 3. 当前运行链路

### 3.1 解析范围

`DataScopePowerManagerImpl.listUserDataFiltersByApiId(...)`：

1. 按 `topUnit + userCode` 取得用户角色；
2. 按 `roleCodes + apiId` 读取 `OPT_SCOPE_CODES`；
3. 按范围代码读取 `FILTER_CONDITION`；
4. 无范围代码时返回 `null`。

`DataScopePowerUtil.resolveDataScopeFilter(...)` 进一步规定：当前用户为空、过滤表达式为空时均返回 `null`。调用方把 `null` 解释为“不限制”。

这意味着当前决策结果只有两种隐式状态：

```text
有表达式 → FILTERED
其余情况 → 不过滤
```

它尚不能区分 `FULL`、`DENY`、策略不适用、策略编译失败和功能关闭。

### 3.2 构造变量上下文

`DataScopePowerManagerImpl.createUserDataPowerFilter(...)` 当前注入：

| 变量 | 实际类型/值 |
| --- | --- |
| `currentUser` | `UserInfo` |
| `topUnitCode` | `String` |
| `userUnits` | `Set<String>`，内容为用户所有任职机构代码 |
| `userRanks` | `Set<String>` |
| `userStations` | `Set<String>` |
| 用户应用设置 | 直接合并到 `sourceData` |

因此下面这种旧方案示例不符合真实类型：

```text
{userUnits.unitCode}
```

`userUnits` 已经是字符串集合，不是 `UserUnit` 对象集合。代码也没有直接注入名为 `allSubUnits` 的集合；带括号的表达式会转交 `SysUnitFilterEngine` / `SysUserFilterEngine` 计算，但其语法和普通变量不能混写成未经验证的示例。

### 3.3 编译与对象校验

`DataPowerFilter` 有两条路径：

- SQL 路径：`ParamsDrivenSQL` 把 `[表.列]`、`{变量}` 翻译成 SQL 和命名参数；同一锚点的多个过滤表达式默认用 `OR`；
- 对象路径：`checkObject(...)` 将对象字段和上下文变量代入表达式，在内存中计算真假。

SQL 路径目前只有 `QueryAndNamedParams`（SQL + 参数）结果，没有过滤条件级和锚点级诊断：

- `ParamsDrivenSQL.translateQueryFilter(String, ...)` 在列无法映射、变量不存在或格式不合法等情况下直接返回 `null`，调用方无法区分“不适用”和“无效”；
- `translateQueryFilter(Collection, ...)` 会跳过返回 `null` 的单条表达式，只要还有一条成功就继续执行；
- `{required ...}` 只在整个锚点一条表达式都没有成功时追加 `and 0=1`，不能发现“许可表达式成功、强制表达式失败”这类部分编译；
- 参数通过 `QueryAndNamedParams.addAllParams()` 的 `putAll` 合并，同名参数可能覆盖；表引用使用 `Map<table, alias>`，同一物理表自连接会丢失前一个别名。

所以现有 `required` 是有价值的挂载点，但它本身还不是可审计、失败关闭的严格注入协议。

对象路径使用三值结果：匹配 `1`、不匹配 `-1`、不适用 `0`。当前 `checkObject(...)` 的最终逻辑是：只要一个条件匹配就允许；若没有明确不匹配项，即使所有条件都不适用也允许。`DataPowerFilter.java:338-348` 的行为等价于：

```text
TRUE   → 允许
FALSE  → 继续检查
全部 N/A → 允许
```

目标表不匹配、字段无法取得等情况可能走到 `N/A`，这是明确的失败开放路径。

## 4. 各执行面的真实覆盖

| 执行面 | 当前接入 | 实际语义 | 主要缺口 |
| --- | --- | --- | --- |
| `MetadataQuery.list` | 已接入 | 将范围编译为目标表 `extFilter` 后下推查询 | 无适用条件/编译异常的统一决策缺失 |
| `MetadataQuery.get` | 已接入 | 数据及关系加载完成后，只校验根对象；失败返回 `null` | 子表先被加载且未逐表过滤；只保护根对象 |
| `MetadataUpdate` | 已接入 | 在写操作前对请求对象逐行 `checkObject` | 未读取数据库旧行；所有写动作共用同一语义；级联子对象未逐表校验 |
| `QuerySql` | 已接入 | 仅在手写 `{table:alias}` 锚点处注入 | 漏写锚点时静默不注入 |
| `RunSql` | 已接入 | 对任意执行 SQL 走同一锚点翻译 | INSERT/UPDATE/DELETE 的旧行、新行语义无法由通用锚点完整表达 |
| `WriteSql` | 已接入 | 对输入对象做内存校验，再按 `fieldMap` 写入 | 校验发生在字段映射前；UPDATE/MERGE 不读取旧行 |
| ES / Redis / HTTP 等 | 未接入 | 无统一行权限适配 | 不在首期关系型闭环范围内 |

“五类算子已接入”是当前实现成果；但写入可靠性、级联边界和错误语义仍需先修复。

## 5. 已核实的高风险问题

### R01 · 更新和删除没有可信的旧行校验（高）

`MetadataUpdateOperation.java:105-119` 在取得表元数据及执行保存前，直接对客户端提交的 `objectMap` 校验。以“部门字段等于当前用户部门”为例，攻击者可以提交范围内部门值，同时携带范围外记录主键；当前校验本身无法证明主键对应的数据库旧记录也在权限范围。

`WriteSqlOperation.java:224-236` 同样校验输入对象，而且发生在 `fieldMap` 转换前。如果外部字段名与数据库列名不同，权限表达式所需字段可能缺失并落入“不适用”。

正确语义至少需要区分：

- UPDATE/DELETE 的旧记录能否被定位：`USING`；
- INSERT/UPDATE 后的新记录是否允许存在：`WITH CHECK`。

### R02 · FULL 与多角色授权合并错误（高）

PO 约定空/`all` 为全量，但 DAO 只汇集非空字符串。用户同时具有“全量角色”和“受限角色”时，解析器看不到显式全量授权，只会得到受限范围；而完全没有范围代码时又会按全量处理。同一个空值承担两个相反含义，无法建立稳定真值表。

### R03 · 不适用、无效和部分编译可能失败开放（高）

`DataPowerFilter.checkObject(...)` 在所有表达式均返回 `N/A` 时允许。SQL 翻译侧，无法映射目标表或变量的条件既缺少统一的“不可编译即拒绝”决策对象，又会在多表达式集合中被静默跳过。若普通许可条件编译成功而强制租户/机构条件失败，现有 required 锚点仍会执行剩余条件。该行为在写操作、`get` 的取后校验和原生 SQL 中尤其危险。

### R04 · 级联只保护根表（高）

`MetaObjectServiceImpl` 通过 `listObjectsByProperties(...)` 递归加载子表，没有数据范围参数；`MetadataQuery.get` 完成加载后只校验根对象。级联更新、删除同样只在进入 `MetaObjectServiceImpl` 前解析一次根表范围。

因此不能默认“父记录可见”就意味着其所有子记录都可见，也不能默认父权限自动继承给子表。两者都必须成为显式策略。

### R05 · 非普通用户主体可能绕过（高）

`DataScopePowerUtil` 在 `context.getCurrentUser()` 为 `null` 时直接跳过。内部直接调用、匿名调用、API Client 和任务调用的身份来源并不相同；定时任务目前还会构造代码为 `taskAgent` 的临时 `UserInfo`。仅以“是否有普通用户对象”决定是否启用范围，会把认证形态与授权结果混为一谈。

### R06 · 原生 SQL 依赖人工锚点，底层没有覆盖报告（高）

`QuerySqlOperation`、`RunSqlOperation` 在 SQL 中没有锚点时照常执行。现有 `ParamsDrivenSQL` 已支持：

```sql
{required table_name:alias}
```

其中 `required` 在整个过滤集合没有任何成功结果时生成 `0=1`，`SqlStatementAnalyzer` 也能识别 `isRequired()`。这是可以复用的安全门禁，但存在两层缺口：

1. 当前发布流程尚未强制受保护 SQL 使用它；
2. `ParamsDrivenSQL` 只返回最终 SQL 和参数，不返回每条 filter 的成功/失败原因、每个锚点覆盖了哪些策略、FULL 的来源和参数重命名信息，无法证明 required 锚点得到了完整而非部分决策。

另外，空集合经 `buildInStatement(...)` 展开为空串、未闭合锚点没有稳定错误结果、重复表名由 Map 覆盖，均需要在新的严格 API 中定义确定语义。不能通过直接改变所有 legacy 方法来修复，因为该类被大量非安全参数驱动 SQL 调用；应新增并行严格接口，让 Locode 的受保护路径显式选择。

### R07 · 缓存没有稳定的权限版本（中高）

`RunOptApiImpl.callOptApi(...)` 对允许缓存的 API 使用调用栈参数生成键。键通常可包含会话相关数据，但没有显式的主体指纹、角色/组织版本或策略版本。撤销角色、修改策略或调整组织关系后，旧缓存可能在 TTL 内继续返回。

### R08 · 字段安全只有全局上限，没有按角色决策（中高）

`MetaColumn` 已有：

- `ACCESS_TYPE`：`H` 隐藏、`R` 只读、`C` 只能创建不能修改、`N` 可读写；
- `SENSITIVE_TYPE`：全局脱敏规则。

`MetaTable` 也有表级 `ACCESS_TYPE`。这些是平台元数据的全局安全上限，应继续生效；但当前脱敏是否执行还由 `MetadataQueryOperation` 节点参数 `desensitize` 控制，并不是不可绕过的全局强制。新增字段权限后，角色决策和全局敏感规则必须强制执行，节点开关只能额外收紧，不能关闭安全脱敏。当前缺少的是在这些上限之内，按角色、表和列计算 READ/CREATE/UPDATE 的策略。

### R09 · 现代前端预设尚未接通（中高）

`locode-www/packages/editor-plugins/permission` 已展示“全部数据、本机构、本机构及下级、仅本人、自定义机构”。但 `encodeDataScope()` 当前只是：

```text
all              → 空字符串
org/self/...     → 直接写模式名
custom           → 直接写机构 ID 列表
```

后端会把这些值当作真实 `OPT_SCOPE_CODE` 查询，而并不存在对应范围记录。`OptApiInfoManagerImpl` 返回模块范围时也只带范围摘要，角色 API 数据范围的完整回读契约尚未形成。UI 当前呈现的是未完成能力，不能作为已经可用的安全配置入口。

### R10 · 配置、解释和审计信息不足（中）

当前 CRUD 不验证目标表、列、变量类型和动作；运行时只得到表达式列表，无法说明“哪个角色、哪条绑定、哪个表级约束”产生最终决策。审计也没有稳定记录主体类型、策略版本、决策结果和拒绝原因。

## 6. 值得保留的基础

本轮核查不支持推倒重做，原因是现有内核已经具备以下高价值能力：

1. `ParamsDrivenSQL` 使用命名参数且已具备锚点语法，不需要重写整套模板引擎；但安全路径需要在 `centit-database` 增加兼容并行的严格结果 API，不能把 legacy 的 `null`/跳过语义直接当作 v2 契约；
2. `DataPowerFilter` 已有通用表达式、机构和人员表达式接口，能覆盖项目类型、金额、区域等非组织条件；
3. `MetaTable`、`MetaColumn`、`MetaRelation` 足以承担目标校验、字段上限和关系策略元数据；
4. `{required ...}` 已能表达原生 SQL 的安全挂载点，无需自动重写任意 SQL；解析器、分析器和运行时注入器应共享同一份有序锚点模型；
5. `DataScopePowerUtil` 已把五类关系型算子的公共入口集中起来，适合演进为统一决策结果，而不是在每个算子重新实现。

## 7. 现状结论

当前能力可定义为“**表达式行过滤 v1，兼容开放，部分写入和级联语义不完备**”。它适合作为 v2 的迁移来源，不适合作为最终安全契约。

优先级应是：先修复 R01–R07 的安全基线，再规范策略模型和预设，随后加入角色字段权限。竞品依据见 [02-competitor-benchmark.md](02-competitor-benchmark.md)，目标设计见 [03-recommended-design.md](03-recommended-design.md)。
