# 08 · 数据范围权限配置存储格式规范

> 状态：**v1.1，与第一阶段简化实现（2026-08-17）逐条对码；2026-08-18 放开跨表表达式约束（v1.1 变更见 3.1/3.4/5.2/5.3/6.4）**
> 读者：**人类开发者 + AI agent**。本文档是配置数据格式的权威规范——AI agent 可以直接依据本文档生成、校验 `F_OPT_DATA_SCOPE` 与 `F_ROLE_POWER` 的配置代码和数据，不需要再阅读 Java 实现。
> 前提约定：数据范围权限是 **opt-in** 能力。完全未配置 = 放开访问；已配置但无法编译/校验 = 拒绝执行（fail-close）。
> 表结构：**零 DDL**，全部复用现有两张表，无 JSON 列、无嵌套结构。

## 0. 锚点书写规则（重要，已与实现对码核实）

SQL 文本中的锚点 `{表名:别名}` / `{required 表名:别名}` 是**整体替换**的占位符，替换时**自动添加 `and` 连接词**（`ParamsDrivenSQL.translateQueryStrict` 注入 ` and (条件)`；回退路径注入 ` and 0=1 `）。锚点可以声明**多张表**，写成逗号分隔：`{required 表1:别名1, 表2:别名2}`——用于配合跨表表达式（见 3.4）。因此书写 SQL 模板时必须遵守：

1. **锚点前面不要写多余的 `and`**——注入时会自动补 `and (...)`，手写会得到 `and and (...)`，语法错误。
2. **锚点去掉后要保证语句还是合法的**——锚点前的部分必须已经是完整成立的条件，锚点移除（或替换）后 SQL 语法不断：
   - ✅ `where <已有条件> {required 表:别名}` —— 如 `where o.state = :state {required dde_orders:o}`
   - ✅ `where 1=1 {required 表:别名} and <其他条件>` —— `1=1` 占位真值，推荐写法
   - ❌ `where <条件> and {required 表:别名}` —— 多余 `and`
   - ❌ `where {required 表:别名}` —— 裸 `where` 接锚点：注入后 `where and (...)` 非法

锚点的运行时处理（第一阶段实现）：

| 调用主体的数据范围 | 锚点写法 | 运行时处理 |
| --- | --- | --- |
| 已启用（解析出过滤条件） | `{required 表:别名}` | 替换为 `and (条件)`，自动带 `and`；多条按并集 `or` 拼接 |
| 已启用，但所有条件都不适用该表 | `{required 表:别名}` | 拒绝执行（REQUIRED_ANCHOR_UNCOVERED，fail-close） |
| **未启用**（无过滤条件 / 无主体） | `{required 表:别名}` | **替换为 `and 0=1`，查询空集**（不是移除、不是放开） |
| 未启用 | `{表:别名}`（无 `required`） | 锚点干净移除，语句原样执行 |

> **`required` 的语义提醒**：SQL 中写 `{required 表:别名}` 即声明"此表必须受数据范围过滤"。调用主体未配置任何数据范围时结果是**查空**，不是放开全量。前提约定中的"完全未配置 = 放开"仅适用于 SQL 中**没有** required 锚点的语句和元数据驱动算子。

---

## 1. 涉及的存储与读取链路

```text
F_OPT_DATA_SCOPE（数据范围定义，开发者按模块维护）
        ↑ OPT_SCOPE_CODE
F_ROLE_POWER.OPT_SCOPE_CODES（角色 × API 的授权，逗号分隔引用）
        ↓ 运行时按主体角色解析
DataPowerFilter（变量装载 + 表达式注入/对象校验）
```

- 开发者（或 AI agent）在 `F_OPT_DATA_SCOPE` 中定义"一个数据范围是什么"（一条过滤表达式）。
- 管理员（或前端授权界面）在 `F_ROLE_POWER.OPT_SCOPE_CODES` 中定义"哪个角色在哪个 API 上启用哪些数据范围"。
- 运行时按调用主体（登录用户 / API Client / 匿名）解析出表达式列表，注入 SQL 或校验对象。

## 2. F_OPT_DATA_SCOPE（数据范围定义表）

| 列 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `OPT_SCOPE_CODE` | varchar(16) | 是 | 主键。系统自动生成（UUID22），业务上不可读、不可改 |
| `SCOPE_NAME` | varchar(64) | 否 | 展示名，供授权界面多选时显示 |
| `MODULE_ID` | varchar(16) | 是 | 所属业务模块。接口按 `/dde/optScope/module/{moduleId}` 维护时校验模块权限 |
| `FILTER_CONDITION` | varchar(1024) | 是 | **过滤表达式**，SQL where 片段，语法见第 3 节 |
| `SCOPE_MEMO` | varchar(1024) | 否 | 说明文字 |
| `last_updator` / `last_update_time` | — | 否 | 审计字段 |

REST 接口（`/dde/optScope`，均为 admin/developer 权限）：

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| POST | `/dde/optScope` | 新增（body 为 OptDataScope JSON） |
| PUT | `/dde/optScope` | 修改 |
| DELETE | `/dde/optScope/{optScopeCode}` | 删除 |
| GET | `/dde/optScope/module/{moduleId}` | 按模块列出 |
| GET | `/dde/optScope/application/{applicationId}` | 按应用列出（角色授权界面的多选项数据源） |

POST/PUT 保存时自动校验 FILTER_CONDITION（非空/长度、括号配平、列引用格式与元数据字段存在性、变量与机构表达式语法、整体 dry-run 编译），失败即拒并返回国际化原因（`dde.611.datascope_*`，中/英）；元数据外的物理表列引用放行。

## 3. FILTER_CONDITION 表达式语法

表达式是 **SQL where 片段**：除占位符外的所有字符原样进入 SQL。占位符有两种。

### 3.1 列引用 `[表名.字段]`

```text
[dde_orders.unit_code] = {topUnitCode}
 ^^^^ 表名     ^^^ 字段
```

- 方括号内必须是 `表名.字段`（含点号）。只有字段没有表名（`[unit_code]`）**非法**。
- 表名写**业务表的物理表名**（如 `dde_orders`）。与 SQL 锚点声明的表名 / 元数据对象的目标表匹配时**忽略大小写**，且兼容 **PO 类名驼峰互转**（锚点写 `DdeOrders`、表达式写 `dde_orders`，或反过来，均可命中；`ParamsDrivenSQL.resolveTableAlias`）。
- **表名决定适用范围（三分法）**：一条表达式内所有列引用的表构成它的"目标表集合"，与当前语句/对象的表比对：

| 目标表集合 vs 当前表 | 判定 | 运行时行为 |
| --- | --- | --- |
| 全部命中（含单表表达式） | 适用 | 正常注入 / 求值 |
| 全部不命中 | 不适用 | **跳过**（"表A全量、表B过滤"的实现机制，见 5.2） |
| **部分命中（跨表引用）** | 无法单表求值 | **拒绝执行**（fail-close，见 5.2/5.3）；SQL 场景配**多表锚点**后变为全部命中（见 3.4） |

### 3.2 变量 `{变量名}`

运行时替换为命名参数（自动改名加 `__rs_` 前缀，不会与业务参数冲突；与业务参数同名不同值时拒绝执行）。可用变量由调用主体决定：

| 变量 | 类型 | 登录用户 | API Client / 匿名 | 说明 |
| --- | --- | --- | --- | --- |
| `topUnitCode` | String | ✔ | ✔ | 租户代码。**唯一对所有主体可用的变量** |
| `currentUser` | UserInfo 对象 | ✔ | ✘ | 可用属性引用：`{currentUser.userCode}`、`{currentUser.loginName}` 等 |
| `userUnits` | Set\<String\> | ✔ | ✘ | 用户所有任职机构代码；写在 `in ({userUnits})` 中自动展开为列表参数 |
| `userRanks` | Set\<String\> | ✔ | ✘ | 用户行政层级 |
| `userStations` | Set\<String\> | ✔ | ✘ | 用户岗位 |
| 用户应用设置 | 任意 | ✔ | ✘ | `F_USER_APP_SET_UP` 中的自定义键值，按 key 直接 `{keyName}` 引用 |

**取值规则（fail-close）**：变量取不到值、或字符串值为空白 → 该表达式**编译失败**，整个请求被拒绝（不是跳过）。集合变量展开为 `in (...)` 时集合为空 → 注入 `0=1`（查出空集，而不是放开）。

> 注意：`userUnits` 已经是字符串集合，写 `{userUnits.unitCode}` 是**错误**的（没有这个属性路径）。直接写 `{userUnits}`。

### 3.3 机构 / 人员表达式（进阶）

支持两类写法：

**写法一（推荐）：集合变量名 + 层级后缀**。占位符写成 `变量名后缀`（无括号），判定条件是该变量在上下文能取到集合值，自动按机构表达式求值：

```text
[dde_orders.unit_code] in ({userUnits++})    -- 用户所有机构的全部下级（不含本机构）
[dde_orders.unit_code] in ({D(userUnits,userUnits++):myUnits})    -- 本机构及全部下级
```

| 后缀 | 语义 |
| --- | --- |
| `++` | 全部下级机构（**不含自身**） |
| `+N` | 向下 N 层（如 `userUnits+2`） |
| `--` | 全部上级机构 |
| `-N` | 向上 N 层 |
| `**` | 同一系列（同条线）全部机构 |

"本机构及下级"没有单一后缀（`++` 不含自身），用 D 内逗号并集表达：`D(userUnits,userUnits++)`。

**写法二（完整 DSL）：函数式表达式**。占位符内含 `(` 时按表达式解析：以 `*` 开头 → 用户表达式，交给 `SysUserFilterEngine.calcSystemOperators`；否则 → 机构表达式，交给 `SysUnitFilterEngine.calcSystemUnitsByExp`。**必须带 `:别名`**（如 `{D(userUnits,userUnits++):myUnits}`、`{*U(C):x}`）——裸写 `{D(userUnits++)}` 会被参数解析器按老式预处理语法拆碎，无法到达表达式引擎。

完整 DSL（`D(...)` / `DT(...)` / `GW(...)` 等）与变量语法独立，见 `document/ai-prompt/prompt/roleFormula.md`。DataPowerFilter 为表达式引擎提供 `U/P/F/N/L` 之外的自定义变量解析（`userUnits` 等会作为机构集合变量传入）。

**集合展开约定（两类写法与普通集合变量通用）**：

- 占位符**必须写在 `in` 的圆括号内**：`[表.字段] in ({…})`。求值结果是集合（Set/List/数组）时自动展开为 in 列表参数（`in (:a_0,:a_1,…)`），不再单参数绑定整个集合；
- 集合为空 → SQL 注入 `0=1`（查出空集），对象校验判 `false`——不会放开权限；
- 变量名本身含 `-`/`+`/`*` 等符号且取不到集合值时，仍按普通变量名处理（取不到值走 fail-close 拒绝）。

机构/人员表达式求值与集合展开已纳入自动化测试基准（`DataPowerFilterStrictTest`）。

### 3.4 组合、多表达式与跨表表达式

- 一条 FILTER_CONDITION 内部就是普通 SQL 布尔语法（`=`,`in`,`like`,`and`,`or` …），无需学习新 DSL。
- 同一 API 启用**多个**数据范围时，多个表达式之间取**并集（OR）**——命中任意一条即放行该行。
- **跨表表达式（2026-08-18 放开）**：一条表达式可以引用**多张表**的列，如 `[dde_orders.unit_code] in ({userUnits}) and [dde_customers.state] = 'S1'`。约束与适用范围：
  - 保存校验按合并锚点 dry-run，表达式引用几张表都合法；
  - **只能作用于带多表锚点的 SQL 类算子**（querySql / sqlRun / sqlWrite）：SQL 中写 `{required dde_orders:o, dde_customers:c}`，锚点必须声明表达式引用的**全部**表，缺一张即拒绝执行；
  - 作用于元数据算子（list/get/update/insert）时属"部分命中"（见 3.1 三分法）→ **拒绝执行**，不会静默放开——请勿把跨表表达式授权给元数据驱动的 API。

## 4. F_ROLE_POWER.OPT_SCOPE_CODES（授权契约）

`F_ROLE_POWER` 主键为 `ROLE_CODE + OPT_API_ID`，一行表示"某角色在某 API 上的数据范围授权"。`OPT_SCOPE_CODES` 取值只有三种形态：

| 存储值 | 语义 | 运行时行为 |
| --- | --- | --- |
| `null` / 空串 | **未启用**数据范围 | 放开，不注入任何过滤 |
| `all` | **显式全量** | 放开（与上一行运行时等价，语义上明示"看过并决定全给"） |
| `code1,code2,…` | **启用**指定数据范围 | 逗号分隔 `OPT_SCOPE_CODE` 列表，逐个解析为 FILTER_CONDITION 并注入 |

规则：

1. **多角色取并集**：用户拥有角色 A（`scope1`）与角色 B（`scope2,scope3`）→ 生效 4 条中 roles 解析出的并集。
2. **任一角色为 `all` → 整体放开**（OR 语义下的短路）。
3. 逗号分隔列表中的每一项都必须是 `F_OPT_DATA_SCOPE` 中已存在的 `OPT_SCOPE_CODE`——保存时后端逐项校验，未定义的 code 拒绝保存（`接口 {apiId} 引用了未定义的数据范围：{code}`）。
4. 前端授权界面（permission 插件）三态与此一一对应：`all` = "全部数据"、逗号列表 = "指定数据范围"多选、空 = "不启用"。

写入通道：原子同步 REST `PUT /sys/power/rolePower/{roleCode}/application/{applicationId}`，body 为 `{ managedApiIds, powers: [{optApiId, optScopeCodes}], expectedFingerprint }`（fingerprint 乐观锁）。

## 5. 运行时决策与注入规则

### 5.1 两态决策（没有五态状态机）

```text
解析主体角色 → 汇总该 API 的 scope codes → FILTER_CONDITION 列表 filters
filters 为空        → 不注入（放开）
filters 非空        → strict 注入（见 5.2）/ 对象校验（见 5.3）
```

主体角色来源：

| 调用形态 | 角色来源 |
| --- | --- |
| 登录用户（会话） | 用户在租户内的全部角色 |
| API Client | Client 绑定的角色（`DataOptContext.dataScopeRoleCodes` 显式传入） |
| 匿名 | 内置 `anonymous` 角色 |
| 定时任务 | 不填显式角色、无 UserInfo → 视为未启用（放开） |

**无用户 ≠ 跳过**：匿名和 API Client 也会走角色解析链路，可以（且通常应该）配置 `anonymous` 角色的数据范围。

### 5.2 SQL 注入（strict，fail-close）

SQL 类算子（querySql / sqlRun / sqlWrite）在 filters 非空时进入严格注入：

| 语句类型 | 锚点要求 | 行为 |
| --- | --- | --- |
| SELECT / UPDATE / DELETE / WITH | **必须**含 `{required 表名:别名}` 锚点 | 无锚点 → 拒绝（REQUIRED_ANCHOR_MISSING）；锚点存在但无适用 filter → 拒绝（REQUIRED_ANCHOR_UNCOVERED） |
| INSERT | 不要求 | 不注入 where；新行改走对象校验（5.3） |
| MERGE | — | **直接拒绝**执行 |

锚点语法（写在 SQL 文本中，运行时替换为别名）：

```sql
select * from dde_orders a where 1=1 {required dde_orders:a} and a.state = :state
-- 多表锚点（配合跨表表达式）：逗号分隔声明多张表，各表分别给出别名
select o.*, c.name from dde_orders o join dde_customers c on o.customer_id = c.customer_id
 where 1=1 {required dde_orders:o, dde_customers:c}
```

锚点书写规则（锚点前不要手写 `and`、锚点移除后语句必须仍合法）见第 0 节。锚点声明的表名与表达式列引用的表名忽略大小写匹配、兼容 PO 类名驼峰互转（见 3.1）。

编译失败（变量缺失/字段不适用/参数冲突/锚点漏声明表达式引用的表）→ 拒绝执行并抛出 `ERROR_PRECONDITION_FAILED`，错误信息含失败 filter 编号、原因码与表达式原文。**不存在"跳过失败的过滤继续执行"的路径。**

唯一允许的"跳过"：表达式目标表与当前语句**无关**（全部列引用的表都不匹配锚点声明的表）→ 该表达式不适用，跳过。因此：

> **"表 A 全量、表 B 过滤"的配置方法**：SQL 中只为表 B 写锚点 `{required 表B:别名}`；数据范围表达式只引用 `[表B.字段]`。不引用表 A 的表达式对表 A 天然不适用，表 A 全量。
> **跨表过滤的配置方法**：SQL 写多表锚点 `{required 表A:a, 表B:b}`，表达式同时引用 `[表A.字段]` 和 `[表B.字段]`（join 场景按关联后的行联合过滤，见 6.4）。

### 5.3 对象校验（checkObject）

元数据驱动算子（getObject/updateObject/insertObject）、元数据 list 查询和 SQL 写保护用内存/片段校验：

- 每条表达式先做目标表三分判定（见 3.1）：全部命中 → 代入对象字段值与上下文变量求值，命中放行、明确不命中拒绝（`dde.707`）；全部不命中 → 该条不适用（跳过）；**部分命中（跨表引用）→ 拒绝**——单对象/单表查询无法求值跨表谓词，fail-close 而不是放开。
- 元数据 list 查询的过滤片段编译同理（`DataPowerFilter.translateQueryFilterStrictSingleTable`）：适用的表达式**任一条编译失败（变量缺失等）即拒绝执行**，不会静默丢弃过滤导致放开。
- **级联子表继承主表**：单对象查询/级联更新只校验根对象，子表随根对象放行/拒绝（非级联场景请为子表单独建 API 与数据范围）。

### 5.4 写保护（简化版 USING）

| 写操作 | 校验对象 |
| --- | --- |
| update / delete（含 softDelete / updateWithVersion / merge-命中旧行） | **数据库中的旧行**（按主键批量取回后 checkObject；旧行不存在时 update 跳过） |
| insert / merge-未命中旧行 | **最终新行**（字段映射后的行数据 checkObject） |

目标表没有主键 → 无法取回旧行，直接拒绝。注意：旧行取回与写入之间存在窄 TOCTOU 窗口，第一阶段接受（与语句内子查询方案相比换取实现简单）。

### 5.5 GET 结果缓存

API 只要被任一角色配置过非空 `OPT_SCOPE_CODES`（即"启用了数据范围"）→ 该 API 的 GET 结果**不走 buffer 缓存**。判定结果挂在角色权限缓存上，权限变更时自动逐出。

## 6. 端到端配置示例集

以下示例均可直接套用（表名换成业务表）。

### 6.1 仅本人数据

```text
F_OPT_DATA_SCOPE:
  OPT_SCOPE_CODE: (系统生成)
  SCOPE_NAME:     仅本人
  FILTER_CONDITION: [dde_orders.create_user] = {currentUser.userCode}
F_ROLE_POWER:
  roleX @ apiQueryOrders → OPT_SCOPE_CODES = "<上面的code>"
```

### 6.2 本机构及下级（登录用户）

```text
FILTER_CONDITION: [dde_orders.unit_code] in ({D(userUnits,userUnits++):myUnits})
```

简写形式 `{userUnits++}` 等价于"仅全部下级（不含本机构）"；只匹配本机构（不含下级）用 `in ({userUnits})`（机构表达式进阶用法见 3.3）。

### 6.3 多角色并集 + 全量短路

```text
角色 sales  @ apiQueryOrders → "scopeDept"     （本部门）
角色 boss   @ apiQueryOrders → "all"           （显式全量）
用户同时拥有两角色 → 整体放开
```

### 6.4 表 A 全量、表 B 过滤（多表 join）

```sql
-- API 的 SQL（sqlRun/querySql 算子）。只为 dde_orders 写锚点：
select o.*, c.customer_name
from dde_orders o
left join dde_customers c on o.customer_id = c.customer_id
where  o.state = :state {required dde_orders:o} 
```

```text
FILTER_CONDITION: [dde_orders.unit_code] in ({userUnits})
```

效果：订单行按机构过滤；客户表 dde_customers 不受影响（全量参与 join）。
锚点 {required 表名：别名} 去掉要保证语句还是合法的，所以锚点外面不要有多余的and 锚点替换是会自动添加 and

### 6.5 跨表表达式（多表锚点联合过滤）

订单 join 客户后，要求"订单属于用户机构 **且** 客户处于正常状态"两个条件同时成立：

```sql
-- API 的 SQL：多表锚点同时声明两张被过滤的表
select o.*, c.customer_name
from dde_orders o
join dde_customers c on o.customer_id = c.customer_id
where o.state = :state {required dde_orders:o, dde_customers:c}
```

```text
FILTER_CONDITION: [dde_orders.unit_code] in ({userUnits}) and [dde_customers.state] = 'NORMAL'
```

效果：注入为 `and (o.unit_code in (...) and c.state = 'NORMAL')`，两表条件联合作用于 join 后的行。
锚点必须声明表达式引用的**全部**表（缺 `dde_customers` 会因"部分命中"拒绝执行）；表达式引用几张表，锚点就声明几张。跨表表达式只能用于这种 SQL 场景，不能授权给元数据驱动算子（见 3.4）。

### 6.6 匿名 / API Client 主体

```text
-- 匿名访问的公开查询 API，限制在演示租户数据
FILTER_CONDITION: [dde_products.top_unit] = {topUnitCode}
F_ROLE_POWER: anonymous @ apiPublicProducts → "<code>"
```

`topUnitCode` 是匿名/API Client 唯一可用的内置变量；不要在匿名 API 的表达式中引用 `currentUser` / `userUnits`（会因变量缺失被拒绝）。

### 6.7 写保护

数据范围表达式与 6.1 相同时：

- `update dde_orders set price=… where id=:id`：旧行 `create_user` 不是当前用户 → 拒绝；
- `insert into dde_orders …`：新行 `create_user` 与当前用户不符（表达式命中失败）→ 拒绝。

## 7. AI agent 配置生成守则

1. 永远先 `GET /dde/optScope/module/{moduleId}`（或 application 级）查重，再决定新建还是复用数据范围。
2. 生成 FILTER_CONDITION 时：列引用一律 `[物理表名.字段名]`；变量只从第 3.2 节清单中选取，并核对调用主体（匿名/API Client 只有 `topUnitCode`）。
3. 多表 SQL 中需要过滤哪张表，就只为哪张表写 `{required 表:别名}`；不想过滤的表不写锚点。
4. **跨表表达式**只在 join 后联合过滤确有必要时使用：表达式引用几张表，SQL 锚点（多表锚点 `{required 表A:a, 表B:b}`）就必须声明几张；跨表表达式不得授权给元数据驱动算子（list/get/update/insert）。
5. 表达式长度 ≤ 1024（列宽限制）；更复杂逻辑拆成多条数据范围（运行时并集）或拆 API。
6. 角色授权写 `OPT_SCOPE_CODES`：全量写 `all`，不启用写空串，多选用逗号连接且不留空格也可（解析时 trim）。
7. 交付前自检清单：
   - [ ] 每个 `[表.字段]` 的表名在目标 SQL 中存在且需要过滤
   - [ ] 跨表表达式配了多表锚点，锚点声明的表 ⊇ 表达式引用的表
   - [ ] 每个变量对目标调用主体可用
   - [ ] SELECT/UPDATE/DELETE/WITH 语句含 `{required …}` 锚点
   - [ ] 无 MERGE 语句
   - [ ] 引用的 OPT_SCOPE_CODE 均已定义

## 8. 与实现的对应关系（溯源）

| 规范条目 | 实现位置 |
| --- | --- |
| 变量装载 | `DataScopePowerManagerImpl.createUserDataPowerFilter` |
| 角色 → scope → filters | `DataScopePowerManagerImpl.listRoleDataFiltersByApiId` |
| strict 注入与失败诊断 | `DataPowerFilter.translateQuery` → `ParamsDrivenSQL.translateQueryStrict`（centit-database） |
| 多表锚点解析、表名忽略大小写与 PO 类名互转 | `ParamsDrivenSQL.parseStrictAnchor` / `ParamsDrivenSQL.resolveTableAlias`（centit-database） |
| 锚点/语句类型分派 | `RunSqlOperation`（SqlStatementAnalyzer）、`QuerySqlOperation` |
| 写保护旧行/新行校验 | `WriteSqlOperation.checkWriteDataScope`、`MetadataUpdateOperation.checkUpdateDataScope` |
| 对象校验三值 + 目标表三分判定 | `DataPowerFilter.checkObjectFilter` / `DataPowerFilter.tableReferenceMatchState` |
| 元数据 list 过滤片段编译（fail-close） | `DataScopePowerUtil.translateTableFilterWithDataScope` → `DataPowerFilter.translateQueryFilterStrictSingleTable` |
| scope code 保存校验 | `RolePowerManagerImpl.assertWritableScope` |
| FILTER_CONDITION 保存时校验（含跨表表达式合并锚点 dry-run） | `OptDataScopeManagerImpl` → `DataScopeExpressionValidator`（四层规则，失败抛 DATA_VALIDATE_ERROR） |
| GET 缓存禁用 | `RunOptApiImpl.notNeedBuf` + `SecurityMetadata.apiHasDataScopeConfigured` |
| 主体显式角色 | `DataOptContext.dataScopeRoleCodes`（DoApiController 填充） |
| 测试基准 | `DataPowerFilterStrictTest`、`DataScopePowerUtilTest`、`DataScopePowerManagerImplTest`、`RolePowerManagerImplTest`、`DataScopeExpressionValidatorTest`、`OptDataScopeManagerImplTest`、`ParamsDrivenSQLStrictTest`（centit-database） |
