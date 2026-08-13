# 03 · 推荐设计方案

> 本文是数据范围权限增强的详细设计。基于 [01 现状局限](01-current-state.md) 与 [02 竞品对标](02-competitor-benchmark.md)，
> 落到具体的表结构、类、方法与分阶段计划，供后端实现直接参照。
>
> 总览与核心决策见 [README.md](README.md)。

## 1. 设计目标与原则

**目标**：在**不推翻现有内核**的前提下，把 locode 的数据范围权限从"开发者手写表达式才能用"升级为"业务人员可自助配置 + 默认安全 + 全算子覆盖 + 可校验预览"的企业级能力。

**五项原则**：

1. **复用内核**：所有增强建立在 `DataPowerFilter` / `ParamsDrivenSQL` / 机构表达式引擎 / `MetaTable` / `MetaColumn` 之上，不另起炉灶。
2. **预设即编译**：业务人员看到的"本人/本部门/本部门及以下"预设，底层编译为现有 `filterCondition`，而非新执行路径。
3. **默认安全**：修正"未配置=全权限"，引入显式策略开关。
4. **三轴正交**：操作权限 × 字段权限 × 数据范围，互不耦合。
5. **可演进、可灰度**：每个阶段独立可用，旧路径保持兼容，开关控制切换。

### 1.1 三条设计边界（对齐"研发平台不约束表结构、不内置业务逻辑"）

本方案的全部设计受以下三条边界约束，它们是"locode 是研发平台、可在已有且不可改的表结构上设计"这一前提的直接推论：

1. **预设是"可选糖"，不是"义务"——约束的是业务语义前提，不是表结构。**
   - 预设（本人/本部门/本部门及以下…）底层编译为 `filterCondition`，**不要求表有特定名字的列**，只需在 `MetaTable` 元数据上声明一个映射（`ownerField`/`deptField` 指向表里**已存在的任意列**，哪怕叫 `crt_usr`、`org_id`）。表结构、列名、类型一行不改。
   - 但预设能编译的前提是：该表业务上**真的存在"归属人/归属部门"语义**。若控权依据是业务属性（项目类别、金额…），预设不适用——直接用**条件表达式**。
   - 两者**分层并存**：预设是常见场景的一键快捷方式，表达式是万能逃生口。**`ownerField`/`deptField` 未声明的表，UI 不暴露对应预设按钮**，平台不假定任何表必须有这些字段。

2. **列级权限只动"查询结果"，不动"表结构"——复用现成脱敏钩子做结果集后处理。**
   - 列级权限控制的是"返回结果中哪些列可见/脱敏"，与"表有哪些列"无关。`F_META_FIELD_POWER`（§3.2）只是一张**权限层声明表**（角色×表×列→策略），不改任何业务表。
   - 运行时复用 `MetadataQueryOperation` **已有的结果集后处理钩子**（`MetadataQueryOperation.java:158` list / `:197` get）：`HIDDEN` 删 key、`DESENSITIZE` 复用 `DesensitizeOptUtils`、`READONLY` 写时拦截。**不引入新执行路径，表结构零修改。**
   - 现状不足：该钩子当前是**算子级全局开关**（`desensitize=true` 对整表一视同仁），**不区分角色**。列级权限要补的就是"按角色分发策略"这一层。对标 Salesforce FLS / ServiceNow ACL / Apache Ranger——主流产品无一改表结构。

3. **平台权限的作用域 = "平台经手并理解语义的查询"，即元数据驱动算子。**
   - 自动行级/列级权限**只对元数据驱动的 `MetadataQuery` / `MetadataUpdate` 全自动生效**。
   - 原生 SQL 算子（`RunSqlOperation` / `QuerySqlOperation`）：P0 已接入**锚点模式**，但仍依赖开发者**手写 `{table alias}` 锚点**（行级）或 select 条件片段（列级）——平台不强制解析任意 SQL 语义。
   - 更复杂的控制（跨表 join、动态业务逻辑）走 **api 逻辑分支**由业务自负——与官方 `doc.json`"复杂控制只能使用 api 中的逻辑关系手动实现"完全一致。**这不是缺陷，是研发平台"不内置业务逻辑"的正确分工。**

> 三条边界贯穿后文：§3.2/§3.3 的变更均为**权限层/元数据层新增**（不改业务表）；§4.3 预设、§4.5 列级、§4.8 作用域分别展开。

## 2. 目标能力模型：三轴分离

```text
                          ┌─────────────────────────────┐
   一次数据访问请求  ─────▶ │  操作权限 (Action Power)     │  已有：RolePower(ROLE_CODE, OPT_API_ID)
                          │  能否调用此 API / 执行此操作  │  决定"能不能做"
                          └──────────────┬──────────────┘
                                         │ 通过
                          ┌──────────────▼──────────────┐
                          │  数据范围 (Row / Data Scope) │  本方案增强：OptDataScope + 预设
                          │  能看到/写入哪些行           │  决定"能看哪些行"  ← 行级
                          └──────────────┬──────────────┘
                                         │ 通过
                          ┌──────────────▼──────────────┐
                          │  字段权限 (Field / Column)    │  本方案新增：MetaFieldPower
                          │  返回结果中哪些列可见/脱敏    │  决定"能看哪些列"  ← 列级
                          └─────────────────────────────┘
```

三轴由"角色"串联：一个角色在一组数据对象上同时拥有操作权限、数据范围、字段权限，三者**AND**关系（ServiceNow 模型）。

## 3. 数据模型变更

### 3.1 `F_OPT_DATA_SCOPE` 增字段（兼容扩展）

```sql
ALTER TABLE F_OPT_DATA_SCOPE ADD SCOPE_TYPE   VARCHAR(16) DEFAULT 'EXPRESSION';  -- PRESET | EXPRESSION
ALTER TABLE F_OPT_DATA_SCOPE ADD SCOPE_PRESET VARCHAR(32);                       -- SELF|DEPT|DEPT_AND_SUB|UNITS|ALL|CUSTOM
ALTER TABLE F_OPT_DATA_SCOPE ADD SCOPE_PARAMS TEXT;                              -- JSON：预设参数，如 {"units":["D01","D02"],"ownerField":"createdBy"}
ALTER TABLE F_OPT_DATA_SCOPE ADD TARGET_TABLE  VARCHAR(128);                      -- 目标表名（声明式/列级关联）
ALTER TABLE F_OPT_DATA_SCOPE ALTER COLUMN FILTER_CONDITION VARCHAR(4096) NULL;   -- 现状 varchar(1024) NOT NULL（合理）；仅在引入预设(SCOPE_TYPE=PRESET 且 ALL 无表达式)时才需放宽为 4096+NULL，属 P1 配套，非必做
```

- `SCOPE_TYPE=PRESET` 时，运行时由"预设编译器"根据 `SCOPE_PRESET` + `SCOPE_PARAMS` 动态生成 filterCondition；
- `SCOPE_TYPE=EXPRESSION` 时，仍直接使用 `FILTER_CONDITION`（现状路径，完全兼容）。

### 3.2 新表 `F_META_FIELD_POWER`（列级权限）

```sql
CREATE TABLE F_META_FIELD_POWER (
    POWER_CODE      VARCHAR(32)  NOT NULL,   -- 主键
    ROLE_CODE       VARCHAR(32)  NOT NULL,   -- 角色
    TABLE_ID        VARCHAR(64)  NOT NULL,   -- MetaTable ID（或表名）
    COLUMN_NAME     VARCHAR(128) NOT NULL,   -- MetaColumn 列名；'*' 表示整表默认
    FIELD_POLICY    VARCHAR(16)  NOT NULL,   -- VISIBLE | HIDDEN | READONLY | DESENSITIZE
    MASK_TYPE       VARCHAR(32),             -- 脱敏类型：MASK_ALL|MASK_HEAD|MASK_TAIL|MASK_MIDDLE|HASH|DATE 等
    SCOPE_CODE      VARCHAR(32),             -- 可选：仅在某数据范围命中时生效（行×列联动）
    PRIMARY KEY (POWER_CODE),
    UNIQUE (ROLE_CODE, TABLE_ID, COLUMN_NAME, SCOPE_CODE)
);
```

字段策略四态对齐竞品（腾讯微搭无权/仅查看/可编辑 + Ranger 脱敏）。

### 3.3 `MetaTable` 元数据增字段（声明式 / owner）

在 `MetaTable` 的扩展属性（`extProps` 或正式字段）中增加：

- `ownerField`：数据拥有者字段名（如 `createdBy`），供"本人""本人参与"预设自动使用；
- `dataScopePolicy`：`OFF | OPTIONAL | REQUIRED`（默认安全开关，也可在 API 级覆盖）。

### 3.4 绑定模型演进（P2，可选）

- 新增粗粒度关联 `F_ROLE_TABLE_SCOPE (ROLE_CODE, TABLE_ID, SCOPE_CODE)`，支持"角色 × 表"声明式绑定；
- `F_ROLE_POWER.OPT_SCOPE_CODES` 逗号字符串 → 新增细粒度关联表 `F_ROLE_API_SCOPE (ROLE_CODE, OPT_API_ID, SCOPE_CODE)`；
- 保留旧字段读取以兼容，写入逐步切到关联表。

## 4. 运行时架构改造

### 4.1 总览（改造点标注 ★）

```text
请求 → RunOptApi
  → DataScopePowerManager.listUserDataFiltersByApiId()   ★ 增 policy 判断（默认安全）
      ├─ 角色×API 绑定（现状）
      └─ 角色×表 绑定（P2 声明式，新增）
  → createUserDataPowerFilter()                          ★ 修 userUnits 映射 bug
  → 预设编译器 PresetScopeCompiler.compile()             ★ 新增：PRESET→filterCondition
  → DataPowerFilter.translateQueryFilter()               （复用，不改）
  → 数据算子注入
      ├─ MetadataQueryOperation.list                     （现状，复用）
      ├─ MetadataQueryOperation.get                      ★ 新增单对象过滤
      ├─ MetadataUpdateOperation                         （现状行级校验，复用）
      ├─ QuerySqlOperation                               （现状锚点，复用）
      ├─ RunSqlOperation                                 ★ 新增接入
      ├─ WriteSqlOperation                               ★ 新增接入
      └─ FieldPowerEnforcer.enforce()                    ★ 新增：列级裁剪/脱敏（list/get 返回后）
```

### 4.2 默认安全（决策 4）

改造 `DataScopePowerManagerImpl.listUserDataFiltersByApiId`（`:42-47`）：

```java
// 伪代码
List<String> filters = optDataScopeDao.listDataScopeFilters(scopeCodes);
DataScopePolicy policy = resolvePolicy(apiId);          // OFF / OPTIONAL / REQUIRED
if (policy == OFF) return null;                          // 不启用
if ((filters == null || filters.isEmpty())) {
    if (policy == REQUIRED) return List.of("1=0");       // 默认拒绝：空集
    return null;                                         // OPTIONAL：现状，全量
}
return filters;
```

- 策略来源优先级：API 级配置 > MetaTable 级 > 默认 `OPTIONAL`（保持兼容）；
- `REQUIRED` 是 breaking 语义，必须显式开启，不作为默认。

### 4.3 预设编译器（决策 2）

新增 `PresetScopeCompiler`，将预设 + 参数 + 目标表编译为 filterCondition：

| 预设 | 编译结果（`T` = 目标表名/别名） | 依赖 |
| --- | --- | --- |
| `SELF` | `[T.{ownerField}] = {currentUser.userCode}` | ownerField（默认 createdBy） |
| `DEPT` | `[T.unit_code] in ({userUnits.unitCode})` | 修 userUnits bug |
| `DEPT_AND_SUB` | `[T.unit_code] in ({allSubUnits.unitCode})` | 机构引擎（已有） |
| `UNITS` | `[T.unit_code] in (:{scopeParams.units})` | scopeParams.units |
| `ALL` | （无过滤） | — |
| `CUSTOM` | 用户提供的 filterCondition | — |

- 编译结果仍走 `DataPowerFilter.translateQueryFilter`，**执行路径不变**；
- 编译在配置保存时做一次（结果缓存到 `FILTER_CONDITION`），运行时直接取用，零额外开销；
- `ownerField` 缺省时退化为 `createdBy`；表无该字段时配置期校验报错（见 4.6）。

> 定位重申（§1.1 边界1）：预设是**可选糖**——`ownerField`/`deptField` 未声明的表不暴露预设按钮，直接走 `EXPRESSION`；有声明才提供一键预设。预设与表达式**分层并存**，平台不约束表结构，只读表、不改表。

### 4.4 算子接入（决策 5）

| 算子 | 改造 | 状态 |
| --- | --- | --- |
| `MetadataQueryOperation.get` | 取出单对象后 `checkObjectInDataScope` 校验，不匹配 → 视为不存在（置 null，避免泄漏存在性） | ✅ 本次 |
| `RunSqlOperation` | 经 `translateSqlWithDataScope`（non-batch）/ `translateSqlWithResolvedScope`（batch：循环外解析一次、循环内快照式复用，避免变量累积与重复 DB 查询）注入 `{table alias}` 锚点 | ✅ 本次 |
| `WriteSqlOperation` | 写前 `resolveDataScopeFilter` + 逐行 `checkObject`，不匹配抛 `dde.707`（与 MetadataUpdateOperation 一致） | ✅ 本次 |
| `QuerySqlOperation` / `MetadataQuery.list` / `MetadataUpdate` | 改用 `DataScopePowerUtil`（消除内联样板，行为不变） | ✅ 本次重构 |
| 声明式（P2） | 基于 `MetaTable` 自动注入：`select ... from T` → `select ... from T where <compiled filter>`，配合 `sqlAnalyze` 识别查询的主表 | ⏳ P2 |

**`DataScopePowerUtil` API**（`locode-platform-core/.../dde/utils/`，JDK17 编译通过）：

| 方法 | 模式 | 用途 |
| --- | --- | --- |
| `resolveDataScopeFilter(manager, sourceData, ctx)` | 解析 | 返回 `ResolvedDataScope(filter, filters)`，供需引用 filters（如错误消息）或批量复用的场景；无数据范围返回 null |
| `translateSqlWithDataScope(manager, sql, params, ctx)` | 锚点 | 把过滤条件注入 `{table alias}` 锚点；QuerySql / RunSql(non-batch) |
| `translateSqlWithResolvedScope(scope, sql, rowParams)` | 锚点+复用 | 批量逐行：快照式注入（备份→addSourceData→翻译→还原），避免变量累积；RunSql(batch) |
| `translateTableFilterWithDataScope(manager, table, params, ctx)` | extFilter | 编译为独立 where 片段；MetadataQuery.list |
| `checkObjectInDataScope(manager, obj, table, params, ctx)` | 对象校验 | 单条数据是否在范围内；MetadataQuery.get |

> 声明式注入是消除"锚点静默失效"（局限 #2）的根本手段：只要 SQL 命中了受保护的 MetaTable，就一定有过滤，不再依赖开发者记得写 `{}`。

### 4.5 列级权限（决策 3）

**复用现状**（§1.1 边界2）：`MetadataQueryOperation` 已有结果集后处理钩子（`:158` list / `:197` get）：

```java
if (desensitize) {
    DesensitizeOptUtils.desensitize(jsonArray, table.fetchDesensitizeOpt());  // 规则来自 MetaTable 元数据，非表结构
}
```

规则配在 **`MetaTable` 元数据**（`fetchDesensitizeOpt()`），由 centit `DesensitizeOptUtils` 按列执行——**已是"结果集后处理"，不动表结构**。唯一不足：它是**算子级全局开关**（`desensitize=true`），不区分角色。列级权限在此之上把"全局开关"升级为"按角色分发策略"——新增 `FieldPowerEnforcer`，在 `MetadataQueryOperation` 返回结果后执行：

```text
取当前用户在 (roleCode, tableId) 上的字段策略集合
  → 对每条记录：
      HIDDEN 字段 → 移除 key
      DESENSITIZE 字段 → 按 MASK_TYPE 脱敏（复用现有 desensitize 实现）
      READONLY 字段 → 查询阶段不区分（仅写入阶段拦截 update）
  → 返回裁剪后的结果集
```

- 与现有 `MetadataQueryOperation` 的 `desensitize`（`:168-171`）**合并**，统一走 FieldPowerEnforcer，避免两套机制；
- `READONLY` 在 `MetadataUpdateOperation` 写入时校验：若字段被改为 READONLY 列的值 → 拒绝；
- list 与 get 均生效，补齐 get 无保护的漏洞。

### 4.6 配置期校验（决策 6）

表达式/预设保存时校验（新增 `OptScopeValidator`）：

- 字段引用 `[T.col]` 中的 `col` 必须存在于 `TARGET_TABLE` 的 `MetaColumn`（解决局限 #10）；
- 预设 `SELF` 要求 `ownerField` 存在于表结构；
- `SCOPE_PARAMS` JSON 符合预设 schema（如 `UNITS` 需非空部门列表）；
- 表达式长度、括号配对、占位符语法（`[]`/`{}`）静态检查。

### 4.7 模拟测试（决策 6）

新增只读 API（借鉴 Appian）：

```
POST /dde/optScope/simulate
body: { scopeCode | (preset+params+tableId), userCode }
resp: {
  compiledFilter: "[T.unit_code] in (:p1)",
  sqlPreview:     "select ... where ... and T.unit_code in ('D01','D02')",
  matchedCount:   42,
  sampleRows:     [ ... 前 N 条命中记录 ... ]
}
```

前端配置面板据此实现"选用户 → 预览可见数据"，大幅降低配错概率。

### 4.8 权限作用域边界（§1.1 边界3 的运行时落点）

| 算子类别 | 自动权限生效情况 | 说明 |
| --- | --- | --- |
| 元数据驱动：`MetadataQuery` / `MetadataUpdate` | **全自动**（行级注入 + 列级裁剪/脱敏） | 平台理解其语义，是权限的"主战场" |
| 原生 SQL：`RunSqlOperation` / `QuerySqlOperation` | **半自动**（P0 已接入锚点模式） | 行级需开发者手写 `{table alias}` 锚点；列级需手写 select 条件片段。平台不解析任意 SQL 语义 |
| 跨表 join / 动态业务逻辑 | **不自动** | 走 api 逻辑分支，业务自负（与 `doc.json` 官方表述一致） |

> 这条边界是"不约束表结构、不内置业务逻辑"的必然代价，也是正确分工：平台管"用平台元数据建模的数据"，业务原生 SQL/复杂逻辑是业务的责任。预设、列级、声明式注入等所有增强，都优先服务于元数据驱动这条主线。

## 5. 前端配套（提醒）

依据项目约定（后端契约变更须同步前端），以下前端工作需纳入同一交付：

- 数据范围配置面板：预设选择器（本人/本部门/...）+ 表达式编辑器（自定义逃生口）+ 模拟预览面板；
- 角色权限配置页：增加"数据范围""字段权限"两个维度的配置入口；
- MetaTable 设计器：`ownerField` / `dataScopePolicy` 字段配置。

> 前端属业务页面/编辑器侧，按平台边界纳入对应插件（gateway / database-er）。

## 6. 分阶段路线图

### P0 — 补漏与安全修复（低风险，优先）

| 任务 | 改造点 | 性质 | 状态 |
| --- | --- | --- | --- |
| 修 `userUnits` 映射 bug | `DataScopePowerManagerImpl:70-71` 改 `UserUnit::getUnitCode` | bug 修复（注意核实是否有调用方依赖现状） | ⏳ 待办 |
| 修注释/实现矛盾 | `DataPowerFilter:214` 注释改为"并集"或调整实现 | 文档一致性 | ⏳ 待办 |
| `MetadataQueryOperation.get` 接入单对象过滤 | `:189-208`，经 `checkObjectInDataScope` | 安全补齐 | ✅ 已完成 |
| `RunSqlOperation` / `WriteSqlOperation` 接入 | 经 `DataScopePowerUtil`（锚点 + 写前 checkObject） | 安全补齐 | ✅ 已完成 |
| 抽出统一注入工具 | `DataScopePowerUtil`（5 算子共用，含 batch 快照复用） | 可维护性 | ✅ 已完成 |
| 新增 `dataScopePolicy` 开关（默认 OPTIONAL） | `DataScopePowerManagerImpl` + 配置 | 兼容，可选开启 REQUIRED | ⏸️ **暂缓**：待方案讨论（配置粒度 API/MetaTable 级、默认值、REQUIRED 迁移策略）后再实施 |
| ~~`FILTER_CONDITION` 放宽长度 + 允许空~~ | DDL | 兼容 | ⏳ 移至 P1（现状 varchar(1024) NOT NULL 合理；仅预设 ALL 场景需放宽，属 P1 配套） |

**本次验收**：`locode-platform-core` JDK17 编译通过；3 处缺口算子（get/RunSql/WriteSql）已接入；现有 3 算子（QuerySql/list/MetadataUpdate）改用 Util、行为不变；错误语义与既有 `dde.707` 一致。
**剩余 P0**（userUnits bug、注释矛盾、default-deny 开关、DDL）待后续步骤处理。

### P1 — 业务化（业务人员可用）

| 任务 | 改造点 |
| --- | --- |
| 预设编译器 `PresetScopeCompiler` + `SCOPE_TYPE/PRESET/PARAMS` | 新增 |
| 配置期校验 `OptScopeValidator` | 新增 |
| 列级权限 `F_META_FIELD_POWER` + `FieldPowerEnforcer`（合并 desensitize） | 新增 |
| 模拟测试 API `/dde/optScope/simulate` | 新增 |
| 前端配置面板（预设选择 + 表达式 + 预览） | 前端配套 |

**验收**：业务人员无需写 SQL 即可配置"本部门及以下"；字段级隐藏在 API 返回中生效；模拟预览数据正确。

### P2 — 声明式与管理优化（自动覆盖）

| 任务 | 改造点 |
| --- | --- |
| `MetaTable.ownerField` 声明 | 元数据扩展 |
| MetaTable 声明式自动注入（角色×表绑定，免锚点） | 新增运行时钩子 + `sqlAnalyze` |
| `F_ROLE_TABLE_SCOPE` 粗粒度绑定 | 新表 |
| `F_ROLE_POWER.OPT_SCOPE_CODES` → `F_ROLE_API_SCOPE` 关联表（兼容迁移） | 演进 |
| 主从表权限继承（借鉴 Appian） | 可选 |

**验收**：受保护表的任意查询自动过滤，漏写锚点不再导致越权；角色×表绑定可用。

## 7. 风险与取舍（重申）

1. **default-deny breaking**：REQUIRED 模式改变"未配置"语义。**用开关控制、默认 OPTIONAL**，敏感场景逐个迁移，不做全局一刀切。
2. **声明式注入性能**：自动追加 where 需评估分页/复杂查询影响，配合 `sqlAnalyze` 做下推校验，关键路径加监控。
3. **列级裁剪破坏下游契约**：字段被 HIDDEN 后，下游 DDE 节点引用该字段会失败。**需在 DDE 编译/校验期提示字段可见性依赖**，避免运行时 NPE。
4. **预设边界**：预设无法覆盖矩阵式管理、跨组织授权等场景，**必须保留 CUSTOM 表达式逃生口**（这正是 locode 内核优势）。
5. **userUnits bug 修复的兼容性**：改 `getUnitCode` 前需 grep 全仓确认无调用方依赖错误的 `getUserCode` 语义。

## 8. 与现有内核的复用映射（总览）

| 方案新增能力 | 复用的现有内核 | 是否新增执行路径 |
| --- | --- | --- |
| 预设范围 | `DataPowerFilter` + 机构引擎 + `ParamsDrivenSQL` | 否（编译为 filterCondition） |
| 列级权限 | 现有 `desensitize` 钩子（`:158/:197`）+ `DesensitizeOptUtils` | 否（结果集后处理，不改表结构） |
| 默认安全 | `listUserDataFiltersByApiId` | 否（增策略判断） |
| 声明式注入 | `sqlAnalyze` + `DataPowerFilter` | 是（新增自动注入钩子） |
| 算子接入 | 各算子现有 `createUserDataPowerFilter` 调用模式 | 否（复制现有模式） |
| 模拟测试 | `DataPowerFilter.translateQueryFilter` | 否（只读复用） |

> 全方案**唯一新增的执行路径**是 P2 的声明式自动注入钩子，其余皆是对现有内核的"包装与暴露"。这正是本方案低成本、低风险的根基。
