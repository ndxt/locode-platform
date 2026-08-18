# 03 · 推荐设计：数据范围权限 v2

> 状态：**v0.6 存档说明（2026-08-17）——本文行权限部分已被简化裁决取代，仅部分内容仍然有效**
> 核实日期：2026-08-16
> 设计基础：保留 `DataPowerFilter`、`ParamsDrivenSQL`、机构引擎和元数据体系；允许同步演进 `centit-persistence/centit-database`，先修安全语义，再增加配置能力。
>
> **有效性分区**：
> - ✅ **仍然有效**：安全语义分析（R01–R10 风险定位）、strict fail-close 注入方向、opt-in 产品原则、字段权限（列级）设计——后者作为后续候选保留；
> - ❌ **已被 2026-08-17 四点裁定取代**：表级基线 + API 细化双层模型、FULL/FILTERED/DENY 显式决策与持久化、逐表写守卫、行策略 v2 规范化表、`AccessSubject` 体系、REQUIRED 灰度主线；
> - **已按简化形态落地（2026-08-17～18）**：第 8 节"预设与表达式"落地为前端快捷模板生成表达式草稿（permission 插件四预设）+ 保存时编译校验，机构表达式语法（`{userUnits++}`/`{D(...):别名}`）见 08 规范 §3.3；
> - 实际实施的第一阶段简化契约见 [08-data-scope-config-spec.md](08-data-scope-config-spec.md)（权威）与 [04-development-plan.md](04-development-plan.md) 第 0 节实施记录。

## 1. 目标与非目标

### 1.1 目标

本方案要建立一套可以被代码、测试、配置界面和审计共同理解的数据访问契约：

1. 对每个调用主体、API、目标表和动作，得到明确的 `FULL / FILTERED / DENY`，不再用 `null` 同时表示多种状态；
2. 读取、插入、更新、删除分别执行正确的旧行/新行校验；
3. 支持表级复用基线和 API 级细化，且 API 不能削弱表级强制安全；
4. 多角色授权可预测：许可授权取并集，强制约束取交集；
5. 字段权限拆为 READ、CREATE、UPDATE，并受 `MetaColumn` 全局安全上限约束；
6. 预设让业务人员无需写表达式，同时保留金额、区域、项目类别等通用条件；
7. 配置可校验、决策可解释、变更可版本化、拒绝可审计；
8. 存量 API 能通过双读、扫描和灰度从兼容开放迁移到 REQUIRED。

### 1.2 不变边界

- **不修改业务表结构**。新增或调整的是平台权限元数据；owner/机构映射只指向业务表已有列。
- **不假定每张表都有 owner 或机构列**。没有语义映射就不显示相应预设，继续使用自定义表达式。
- **不自动改写任意 SQL**。元数据驱动算子由平台自动处理；原生 SQL 使用 `{required table:alias}` 锚点和发布门禁。
- **不破坏参数驱动 SQL 的 legacy 行为**。通用库新增严格接口，Locode v2 受保护路径显式调用；大量非安全模板调用仍可迁移评估后再切换。
- **不把查询过滤当成完整写安全**。所有结构化写入按 `USING / WITH CHECK` 校验。
- **首期不引入 OPA、Cedar 或数据库原生 RLS**。它们不能直接替代当前跨数据源的 SQL 谓词下推和 DDE 写入校验。
- **首期不做单元格级、ABAC 和非关系型适配**。这些能力在核心契约稳定后按需求扩展。

## 2. 核心术语

| 术语 | 含义 |
| --- | --- |
| 调用主体 `AccessSubject` | 发起访问的 USER、ANONYMOUS、API_CLIENT 或 JOB，不等同于一定存在的 `UserInfo` |
| 资源模式 | 某表在某 API 下的 `OFF / OPTIONAL / REQUIRED` 生效级别 |
| 表级层 | 对目标 `MetaTable` 建立的跨 API 复用基线 |
| API 级层 | 对 `API + 目标表` 建立的细化条件；缺省继承表级，不能绕过表级限制 |
| 许可策略 | 来自角色的数据授权，各角色/策略之间用 `OR` 扩大可访问集合 |
| 强制约束 | 租户隔离、合规边界等不可被普通角色放宽的限制，全部用 `AND` |
| `FULL` | 某一许可层的显式全量授权；不是空表达式，也不绕过强制约束或另一层 |
| `FILTERED` | 访问被一个已成功编译的谓词限制 |
| `DENY` | 明确拒绝，谓词等价于 `FALSE` |
| `USING` | 对数据库旧行/当前行求值，控制行能否被读取、更新或删除 |
| `WITH CHECK` | 对插入或更新后的最终新行求值，控制新状态能否存在 |

## 3. 总体决策模型

```text
AccessSubject
  → 现有操作权限：是否允许调用 API / 执行动作
  → 取出真正授予本 API 操作权限的角色（EligibleRoles）
  → 解析有效资源模式：max(表级模式, API+表模式)
  → 每个角色内部：表级许可 AND 该角色的 API 级细化
  → 多个有效角色之间：角色结果用 OR
  → 计算所有强制约束：表级与 API 级全部 AND
  → 按 SELECT / INSERT / UPDATE / DELETE 生成 USING / WITH CHECK
  → 应用字段 READ / CREATE / UPDATE 决策
  → SQL 下推、可信写校验、字段投影/脱敏
  → 携带权限版本写缓存与审计
```

行谓词的规范公式为：

```text
RolePermit(role)
  = TablePermit(role)
  AND ApiRefinement(role)

EffectivePredicate
  = OR(RolePermit(role) for role in EligibleRoles)
  AND TableMandatoryConstraints
  AND ApiMandatoryConstraints
```

`EligibleRoles` 只包含“主体拥有且实际授予本 API 操作权限”的角色；主体的其他无关角色不能参与本次数据授权。每个角色、每个许可层内部：

```text
LayerPermit = HasExplicitFull OR Policy1 OR Policy2 OR ...
```

每个强制层内部：

```text
MandatoryConstraints = Constraint1 AND Constraint2 AND ...
```

如果操作权限存在不经普通角色的管理员/系统旁路，必须先把它规范为可审计的特权角色或独立 `PRIVILEGED_BYPASS` 决策；不能因为 `EligibleRoles` 为空而自动得到 FULL。首期推荐不提供行/字段权限的隐式管理员绕过。

### 3.1 单层真值表

| 同一层适用绑定 | 层结果 | 说明 |
| --- | --- | --- |
| 无绑定 | `NO_APPLICABLE_GRANT` | 后续由资源模式决定，不能伪装成显式 FULL |
| 一个 `FULL` | `TRUE` | 该层不再增加许可过滤 |
| `P1` | `P1` | FILTERED |
| `P1, P2` | `P1 OR P2` | 同一角色、同一层的多许可策略并集 |
| `FULL, P1` | `TRUE` | FULL 是本层许可并集的真值 |
| 任一组合 + `C1, C2` | `permit AND C1 AND C2` | FULL 也不能绕过强制约束 |

### 3.2 表级与 API 级真值表

API 级被定义为同一角色表级授权的“细化层”，不是表级的替代品：

| 同一有效角色的表级许可 | 该角色的 API 级许可 | 该角色结果（强制约束另行 AND） |
| --- | --- | --- |
| `FULL` | 未配置 | `FULL` |
| `P1` | 未配置 | `P1` |
| `FULL` | `P2` | `P2` |
| `P1` | `FULL` | `P1` |
| `P1` | `P2` | `P1 AND P2` |
| 无表级许可 | 任意 | 该角色不产生授权；API 级不能单独补出表级基线 |

各角色结果最后用 OR 合并。这样既保持 RBAC 的单调性（增加一个角色不会让原有角色授权变少），又允许某个角色在导出、审批或统计 API 上进一步缩小自己的范围。若某个 API 必须对**所有角色**统一收紧，应配置 API 级 `MANDATORY` 约束，而不是依靠某个角色的许可绑定。

当所有有效角色都没有表级许可时，才由资源模式处理：OPTIONAL 兼容放行并告警，REQUIRED 拒绝。一旦存在至少一个 v2 表级许可，没有配置的其他角色不获得隐式 FULL，否则任何普通 API 角色都会冲掉已配置范围。

### 3.3 FULL 的严格含义

`FULL` 只允许存放在许可绑定上：

- 它必须是数据库中的显式值和审计事实；
- 它不能由空字符串、空范围列表、缺少用户或编译失败推导；
- 它只让当前角色、当前许可层谓词变为 `TRUE`；
- 表级 FULL 仍受 API 级 FILTERED 和所有强制约束限制；
- API 级 FULL 仍受表级 FILTERED 和所有强制约束限制。

因此不再创建名为 `ALL` 且表达式为空的策略记录，也不再让 `OPT_SCOPE_CODES=''` 承担 FULL 语义。

## 4. 主体模型

### 4.1 `AccessSubject`

新增统一的不可变运行时对象，建议字段如下：

```java
public record AccessSubject(
    SubjectType subjectType,       // USER | ANONYMOUS | API_CLIENT | JOB
    String subjectId,
    String topUnit,
    String applicationId,
    Set<String> roleCodes,
    Set<String> currentUnitCodes,
    Set<String> currentAndDescendantUnitCodes,
    Map<String, Object> attributes,
    long securityVersion
) {}
```

主体解析规则：

| 类型 | 身份来源 | 数据权限要求 |
| --- | --- | --- |
| USER | 已认证 Session/JWT | 角色、有效任职机构、机构层级均由服务端获取 |
| ANONYMOUS | 匿名认证上下文 | 使用专用匿名角色；不能以“无用户”为理由跳过 |
| API_CLIENT | 客户端凭据 | 使用专用服务账号/角色；用户委托必须显式且可审计 |
| JOB | 任务配置和运行记录 | 绑定任务服务账号或明确 `runAs`；临时 `taskAgent` 不再隐式拥有全量 |

只要资源模式不是 OFF，无法构造主体就返回 `DENY(SUBJECT_MISSING)`。内部 `directCallApi(...)` 也必须显式传入主体或只访问 OFF 资源。

### 4.2 稳定变量契约

为避免对象类型和文档示例漂移，v2 注册一组有类型的变量：

| 变量 | 类型 | 语义 |
| --- | --- | --- |
| `subjectType` | `String` | 主体类型 |
| `subjectId` | `String` | 当前主体 ID |
| `currentUserCode` | `String?` | 仅 USER 或显式用户委托时存在 |
| `topUnitCode` | `String` | 当前租户 |
| `currentUnitCodes` | `Set<String>` | 当前用户全部有效任职机构，去重后的稳定集合 |
| `currentAndDescendantUnitCodes` | `Set<String>` | 所有有效任职机构及其下级机构的并集 |
| `roleCodes` | `Set<String>` | 有效角色集合 |
| `subjectAttributes` | `Map<String,Object>` | 经注册、带类型的扩展属性 |

推荐多机构语义采用“所有有效任职机构取并集”，符合多个任职带来授权并集的 RBAC 直觉。若产品需要“当前切换机构”，应另增服务端校验的 `activeUnitCode` 及对应预设，不能直接信任请求参数。该选择列入 `D06` 确认。

原有 `currentUser`、`userUnits` 等变量在迁移期继续只读支持，但新策略只生成并校验上述稳定变量。

## 5. 资源模式与失败语义

### 5.1 模式

表设置 `OFF / OPTIONAL / REQUIRED`，`API + 表` 只允许 `INHERIT / OPTIONAL / REQUIRED`，生效模式取更严格者：

```text
OFF < OPTIONAL < REQUIRED
effectiveMode = apiTableMode == INHERIT
  ? tableMode
  : max(tableMode, apiTableMode)
```

| 模式 | 无适用表级许可 | 已配置策略无效/不可编译 | 用途 |
| --- | --- | --- | --- |
| OFF | 不运行行权限引擎 | 不运行 | 明确不受动态行权限保护的资源 |
| OPTIONAL | 兼容放行并产生迁移告警 | 拒绝并告警 | 存量迁移；只兼容“尚未配置”，不掩盖错误配置 |
| REQUIRED | 拒绝 | 拒绝并告警 | 敏感表和迁移完成后的目标状态 |

这里刻意区分：

- **没有配置**：OPTIONAL 为兼容旧系统可放行，但必须记录 `OPTIONAL_NO_GRANT`；
- **配置存在但不适用、字段/变量错误或编译失败**：属于安全配置故障，所有启用模式都失败关闭；
- **显式 FULL**：是成功匹配的授权，不产生迁移告警。

API 级没有 OFF 值，不能把表级 REQUIRED 改成 OPTIONAL/OFF。REQUIRED 表在没有表级许可基线时拒绝，即使 API 层存在许可策略。

### 5.2 不再使用“不适用即忽略”

策略发布前必须已经绑定目标表。运行时结果只允许：

```text
COMPILED(expression, params)
FULL
INVALID(reason)
```

不存在供安全决策使用的 `N/A → allow`。变量集合为空时：

- `column IN emptySet` 编译为 `FALSE`；
- 缺少必需变量返回 `INVALID(VARIABLE_MISSING)`；
- 目标列不存在返回 `INVALID(COLUMN_NOT_FOUND)`；
- 目标表不一致返回 `INVALID(TARGET_MISMATCH)`。

## 6. 动作语义：USING 与 WITH CHECK

| 动作 | `USING` 检查 | `WITH CHECK` 检查 | 拒绝时外部表现 |
| --- | --- | --- | --- |
| SELECT/list | 查询当前行，谓词下推 SQL | — | 返回空集合，不泄露存在性 |
| SELECT/get | 根行必须在查询谓词中命中 | — | 返回不存在；关系数据不得先无条件加载 |
| INSERT | — | 服务端规范化后的最终新行 | 整个写入单元失败 |
| UPDATE | 数据库中加锁读取的旧行 | 旧行应用 patch 后的最终新行 | 整个写入单元失败 |
| DELETE | 数据库中加锁读取的旧行 | — | 整个写入单元失败 |
| MERGE | 先按唯一键判断存在 | 不存在按 INSERT；存在按 UPDATE | 同上 |

### 6.1 结构化写入的可信流程

`MetadataUpdateOperation` 和 `WriteSqlOperation` 采用同一 `DataWriteGuard`：

```text
请求对象
  → 字段名/fieldMap 转换
  → 应用服务端默认值、自动创建字段和受信任上下文值
  → 解析目标动作
  → UPDATE/DELETE/MERGE(existing)：按主键/唯一键 SELECT ... FOR UPDATE 取旧行
  → USING(oldRow)
  → 把 patch 应用到 oldRow，形成 finalNewRow
  → WITH CHECK(finalNewRow)
  → 字段 CREATE/UPDATE 权限检查
  → 在同一事务内执行写入
```

关键要求：

1. 权限所需字段必须从数据库旧行或服务端规范化对象取得，不能信任客户端自报的归属字段；
2. UPDATE 的新行是 `oldRow + patch + serverValues`，不是只含部分字段的请求 Map；
3. 批量操作按主键批量加锁读取，避免逐行 N+1；
4. 校验与写入必须在同一连接/事务，结合主键、版本或锁防止 TOCTOU；
5. 数据库触发器若会改变权限相关列，REQUIRED 模式下必须能在事务内回读验证，否则禁止该结构化写路径；
6. 默认原子失败。允许部分提交的批处理必须以每个提交批次为安全原子，并明确审计已提交分段。

### 6.2 原生 SQL 写入边界

任意 SQL 无法可靠推导 UPDATE 后的最终新行，因此不承诺自动完成完整写安全：

| 原生 SQL 类型 | 可自动做什么 | REQUIRED 发布要求 |
| --- | --- | --- |
| SELECT | 在 `{required table:alias}` 注入 `USING` | 每个受保护根表存在 required 锚点 |
| DELETE | 锚点可限制旧行 | required 锚点且分析器确认目标表 |
| UPDATE | 锚点最多限制旧行 | 还必须通过显式 `DataScopeGuard` 证明新值，或改用结构化算子 |
| INSERT | 无旧行挂载点 | 改用结构化算子，或经受审计的特权人工安全实现 |
| 动态 SQL/存储过程 | 无法静态证明 | REQUIRED 下默认拒绝发布 |

“API 逻辑显式处理”必须是有契约的守卫调用或受审计特权，不是勾选一个无行为的“已处理”复选框。

## 7. 推荐数据模型

以下是逻辑模型；实施时按平台支持的数据库方言生成迁移 SQL，不直接把某一数据库的 DDL 当作唯一实现。

### 7.1 `F_TABLE_DATA_SECURITY`：应用内的表级安全基线

| 字段 | 类型建议 | 含义 |
| --- | --- | --- |
| `TOP_UNIT` | `varchar(...)` | 租户边界 |
| `APPLICATION_ID` | `varchar(...)` | 应用边界 |
| `SERVICE_ID` | `varchar(...)` | 目标数据服务 |
| `TABLE_ID` | `varchar(...)` | 引用 `F_META_TABLE`；与应用共同标识安全基线 |
| `ROW_SCOPE_MODE` | `varchar(12)` | `OFF / OPTIONAL / REQUIRED` |
| `FIELD_SCOPE_MODE` | `varchar(12)` | `OFF / OPTIONAL / REQUIRED`，字段策略独立灰度 |
| `OWNER_COLUMN` | `varchar(128)` | SELF 预设映射的已有列，可空 |
| `UNIT_COLUMN` | `varchar(128)` | 机构预设映射的已有列，可空 |
| `VERSION` | `bigint` | 管理配置的乐观锁版本 |
| 审计字段 | — | 修改人、修改时间 |

`TABLE_ID` 当前是 `F_META_TABLE` 的全局主键，`APPLICATION_ID` 当前也是应用主键；据此联合唯一键采用 `(APPLICATION_ID, TABLE_ID)`，另建 `(TOP_UNIT, APPLICATION_ID)` 和 `(SERVICE_ID, TABLE_ID)` 索引，并在服务层/外键上校验冗余的 `TOP_UNIT/SERVICE_ID` 与引用对象一致。若实施前发现部署库允许 ID 跨租户重复，则把 `TOP_UNIT` 加入全部主键/唯一键；不能仅凭文档假定全局唯一。表级在本文中始终指“**应用内的目标表基线**”，不是物理表跨所有应用的全局授权。

采用独立表而不直接扩展 `F_META_TABLE`，是因为同一数据服务/MetaTable 可以被多个应用复用：应用 A 的 REQUIRED 不应自动改变应用 B。映射列必须属于目标 `MetaTable`；数据服务、表与应用资源授权必须一致；元数据同步不能静默删除安全配置；删除/重命名被引用列必须被发布校验拦截。`MetaColumn.ACCESS_TYPE/SENSITIVE_TYPE` 仍是跨应用的元数据全局上限。

### 7.2 `F_API_DATA_SECURITY`：API 对目标表和动作的声明

| 字段 | 含义 |
| --- | --- |
| `TOP_UNIT` | 租户边界，必须与 API 和目标数据服务一致 |
| `APPLICATION_ID` | 应用边界，便于授权校验、查询和版本失效 |
| `OPT_API_ID + TABLE_ID + ACTION_TYPE` | API 内的目标表和动作身份；与 `APPLICATION_ID` 共同组成联合唯一键 |
| `ACTION_TYPE` | 单值 `SELECT / INSERT / UPDATE / DELETE`，不用逗号集合 |
| `ROW_SCOPE_MODE` | `INHERIT / OPTIONAL / REQUIRED`，最终仍与表级取最严格值 |
| `FIELD_SCOPE_MODE` | `INHERIT / OPTIONAL / REQUIRED`，API 只能保持或收紧表级模式 |
| `SQL_ENFORCEMENT` | `METADATA / REQUIRED_ANCHOR / EXPLICIT_GUARD` |
| `LAST_UPDATE_TIME / LAST_UPDATOR / VERSION` | 乐观锁和审计 |

在当前 ID 全局唯一契约下，联合唯一键应为 `(APPLICATION_ID, OPT_API_ID, TABLE_ID, ACTION_TYPE)`，并另建租户查询索引；实施前同样执行跨租户重复审计，不满足则补 `TOP_UNIT`。一行只代表一个动作，避免再次引入逗号集合，并允许不同写动作使用不同发布门禁。元数据算子可以从节点图自动发现目标表；原生 SQL 由 `SqlStatementAnalyzer` 提取候选表后要求设计者确认。声明不是授权本身，不能替代 `RolePower` 操作权限。

### 7.3 `F_DATA_SCOPE_POLICY` 与版本表：可复用策略定义

推荐**不在原表原地扩字段**。`F_OPT_DATA_SCOPE.FILTER_CONDITION` 是 `NOT NULL` 的 v1 查询表达式，把 PRESET、仅 CHECK 的 INSERT 策略和不可变 revision 塞进去会继续制造空值/兼容歧义。v1 表在双读期保持不变，只作为迁移源；v2 新建策略头表：

| 字段 | 含义 |
| --- | --- |
| `POLICY_ID` | UUID22 主键 |
| `TOP_UNIT / APPLICATION_ID` | 策略的租户/应用边界；必须与 `MODULE_ID` 推导结果一致 |
| `MODULE_ID` | 设计归属模块 |
| `SERVICE_ID` | 目标表所在数据服务，避免不同数据服务同名表歧义 |
| `TARGET_TABLE_ID` | v2 策略唯一目标表 |
| `POLICY_NAME / POLICY_MEMO` | 名称和说明 |
| `CURRENT_REVISION` | 当前已启用的不可变版本号，可空表示尚无启用版本 |
| `DRAFT_REVISION` | 当前待编辑版本号，可空；每个策略最多一个活动草稿 |
| `POLICY_STATUS` | `DRAFT / ENABLED / DISABLED` |
| `LEGACY_SCOPE_CODE` | 自动迁移来源，可空；同一 legacy 范围按目标表拆分时用于追溯 |
| 审计字段 | 修改人、时间和乐观锁版本 |

策略内容存入 `F_DATA_SCOPE_POLICY_REVISION`，启用后不可原地修改：

| 字段 | 含义 |
| --- | --- |
| `POLICY_ID + REVISION_NO` | 联合主键 |
| `REVISION_STATUS` | `DRAFT / ENABLED / SUPERSEDED` |
| `SOURCE_TYPE` | `EXPRESSION / PRESET` |
| `PRESET_CODE` | SELF、MY_UNITS 等；表达式策略为空 |
| `PRESET_PARAMS` | JSON 文本，只保存经过 schema 校验的参数 |
| `USING_CONDITION` | 旧/当前行条件，可空表示该策略不支持相应动作 |
| `CHECK_CONDITION` | 最终新行条件，可空 |
| `VALIDATION_DIGEST` | 目标元数据和变量契约的校验摘要 |
| `CONTENT_DIGEST` | 规范化内容摘要，供审计和影子比较 |
| 审计字段 | 创建人、创建时间；已启用版本不可 UPDATE/DELETE |

编辑已启用策略时创建下一条 DRAFT revision，并更新 `DRAFT_REVISION`；校验成功后，在一个事务中把旧版本标为 SUPERSEDED、新版本标为 ENABLED、切换 `CURRENT_REVISION`、清空 `DRAFT_REVISION` 并递增安全版本。任何 ENABLED/SUPERSEDED 版本禁止 UPDATE/DELETE。运行审计记录 `POLICY_ID + REVISION_NO + CONTENT_DIGEST`，从而能还原历史决定。FULL 不存为策略。迁移结束前不修改或删除 `F_OPT_DATA_SCOPE.FILTER_CONDITION`，回退时 v1 数据仍完整可用。

### 7.4 `F_DATA_SCOPE_BINDING`：规范化绑定

| 字段 | 含义 |
| --- | --- |
| `BINDING_ID` | UUID22 主键 |
| `TOP_UNIT / APPLICATION_ID` | 绑定所属租户和应用，表级也只在该应用内复用 |
| `ROLE_CODE` | 许可绑定必填；应用全局强制约束使用固定空串哨兵 `''` |
| `TABLE_ID` | 目标表，必填 |
| `OPT_API_ID` | 表级使用固定空串哨兵 `''`；API 级保存真实 API ID |
| `BIND_LEVEL` | `TABLE / API`，必须与 `OPT_API_ID` 是否为空一致 |
| `ACTION_TYPE` | `SELECT / INSERT / UPDATE / DELETE` |
| `COMBINE_TYPE` | `PERMISSIVE / MANDATORY` |
| `ACCESS_MODE` | `FULL / FILTERED` |
| `POLICY_ID` | FILTERED 必填；FULL 使用固定空串哨兵 `''` |
| `ENABLED` | 是否启用 |
| 审计字段 | 修改人、时间、版本 |

数据库/服务层约束：

- `FULL` 只能是 `PERMISSIVE`；
- `MANDATORY` 必须为 FILTERED 并引用 ENABLED 策略；`ROLE_CODE` 为真实角色时对拥有该角色的主体生效，为空串哨兵时对该应用全部主体生效；
- API 级绑定的 `TABLE_ID` 必须存在于 `F_API_DATA_SECURITY`；
- 引用策略的 `TARGET_TABLE_ID` 必须等于绑定表，且解析其 `CURRENT_REVISION`；
- 租户、应用、角色、API、策略和目标数据服务的归属必须一致；
- 同一角色、层级、动作、模式和策略不得重复；
- 普通角色不能编辑 `MANDATORY` 绑定。

所有参与唯一键的可选维度都保存规范化哨兵而不是 NULL：表级 `OPT_API_ID=''`、应用全局强制约束 `ROLE_CODE=''`、FULL 的 `POLICY_ID=''`；这些字段保持 NOT NULL。哨兵值由服务层常量封装，不能与真实 UUID22/角色/API ID 冲突。这样联合唯一约束在 MySQL 等数据库上也真实生效，不依赖 `UNIQUE` 对 NULL 的方言差异。

该表替代逗号字符串的新增写入。`F_ROLE_POWER.OPT_SCOPE_CODES` 只在双读期兼容，不再扩展其语义。

### 7.5 `F_META_FIELD_POWER`：角色字段权限

| 字段 | 含义 |
| --- | --- |
| `FIELD_POWER_ID` | 主键 |
| `TOP_UNIT / APPLICATION_ID` | 字段规则所属租户和应用 |
| `ROLE_CODE` | 角色 |
| `TABLE_ID` | 目标表 |
| `OPT_API_ID` | 表级使用固定空串哨兵 `''`，API 级保存真实 API ID |
| `BIND_LEVEL` | `TABLE / API`，必须与 `OPT_API_ID` 是否为空一致 |
| `COLUMN_NAME` | 实际列名；允许 `*` 作为本层默认值 |
| `READ_MODE` | `PLAIN / MASKED / HIDDEN` |
| `MASK_TYPE` | MASKED 时的脱敏算法；只允许与 `SENSITIVE_TYPE` 相同或更严格的受控算法 |
| `CREATE_ALLOWED` | `Y / N` |
| `UPDATE_ALLOWED` | `Y / N` |
| 审计字段 | 修改人、时间、版本 |

同一角色/层级先取具体列规则，找不到再取 `*`。这可以用一条默认规则配合少量敏感字段例外，避免 REQUIRED 模式逐列配置。字段表的 `OPT_API_ID` 同样 NOT NULL 并使用空串表级哨兵，保证 `(应用, 角色, 表, 层级, API, 列)` 唯一。

### 7.6 `F_DATA_SECURITY_VERSION`：缓存安全版本

建议按 `TOP_UNIT + APPLICATION_ID` 保存单调递增的 `VERSION_NO`，联合主键即这两个字段。下列变化在同一事务或可靠事件中递增：

- 角色成员、匿名/客户端/任务主体角色变化；
- 用户任职机构和机构层级变化；
- 行策略、绑定、字段策略变化；
- 应用表安全模式、语义列映射或 MetaColumn 安全上限变化。

首期采用租户+应用粗粒度版本会多失效一些缓存，但比计算不完整的细粒度版本安全，之后再按热点优化。

## 8. 预设与表达式

### 8.1 首批预设

| 预设 | 元数据前提 | 规范中间表示 |
| --- | --- | --- |
| `SELF` | 应用表安全配置的 `OWNER_COLUMN` 已映射；主体有 `currentUserCode` | `column(owner) = variable(currentUserCode)` |
| `MY_UNITS` | 应用表安全配置的 `UNIT_COLUMN` 已映射 | `column(unit) IN variable(currentUnitCodes)` |
| `MY_UNITS_AND_DESCENDANTS` | 应用表安全配置的 `UNIT_COLUMN` 已映射 | `column(unit) IN variable(currentAndDescendantUnitCodes)` |
| `SPECIFIED_UNITS` | 应用表安全配置的 `UNIT_COLUMN` 已映射；参数机构属于当前租户 | `column(unit) IN constant(validatedUnitCodes)` |
| `EXPRESSION` | 目标表和变量校验通过 | 受控布尔表达式 |

`FULL` 不在预设列表中；它是绑定决策。用户没有机构时，机构集合预设结果为 FALSE，不能因为集合为空而忽略条件。

预设编译器先生成与 SQL 方言无关的中间表示，再由现有 `DataPowerFilter`/`ParamsDrivenSQL` 适配器生成经过测试的表达式。设计文档不再把未经测试的 `{allSubUnits.unitCode}` 当作稳定语法。

### 8.2 表达式约束

v2 表达式保留比较、逻辑、IN、NULL 判断和批准函数，足以表达：

```text
项目类别属于用户负责类别
AND 金额小于角色阈值
AND 区域在主体授权区域内
AND 状态不等于已归档
```

发布校验至少包括：

1. 只能引用 `TARGET_TABLE_ID` 的列；
2. 变量必须在类型注册表中，集合/标量用法正确；
3. USING/CHECK 是否与绑定动作相容；
4. 禁止分号、注释、DDL/DML、未批准子查询和未批准函数；
5. 所有值都参数化，不能把主体输入拼为 SQL；
6. 对支持的数据源方言做 dry compile；
7. 生成校验摘要，元数据或变量版本改变后要求重验。

旧表达式先由迁移扫描器分类；无法转为受控 v2 的表达式只能留在 OPTIONAL legacy 路径并列入人工整改，不能直接启用 REQUIRED。

## 9. 字段权限语义

### 9.1 三轴而不是混合四态

字段决策分别计算：

```text
READ   = PLAIN | MASKED(maskType) | HIDDEN
CREATE = ALLOW | DENY
UPDATE = ALLOW | DENY
```

“只读”由 `CREATE/UPDATE` 决策表达，“脱敏”只影响 READ。这样能明确表达“创建时可写、之后不可改”“可改但只能看到掩码值”等组合。

### 9.2 多角色和多层合并

字段权限也先在**同一有效角色内部**用 API 级规则细化表级规则，再在多个有效角色之间取最宽授权：

```text
roleRead(r)   = stricter(tableRead(r), apiRead(r) or NEUTRAL)
roleCreate(r) = tableCreate(r) AND (apiCreate(r) or TRUE)
roleUpdate(r) = tableUpdate(r) AND (apiUpdate(r) or TRUE)

roleUnionRead   = widest(roleRead(r) for r in EligibleRoles)
roleUnionCreate = any(roleCreate(r) == ALLOW)
roleUnionUpdate = any(roleUpdate(r) == ALLOW)
```

最后与全局上限取更严格值：

```text
effectiveRead   = stricter(roleUnionRead, globalReadCap)
effectiveCreate = roleUnionCreate AND globalCreateCap
effectiveUpdate = roleUnionUpdate AND globalUpdateCap
```

字段模式的缺省处理与行权限一致：OFF 只执行 MetaColumn 全局上限；OPTIONAL 在所有有效角色均无字段配置时兼容为全局上限并告警；REQUIRED 在没有适用的 `*` 或具体列规则时，READ 取 HIDDEN、CREATE/UPDATE 取 DENY。一旦存在 v2 字段配置，未配置角色不获得隐式 PLAIN/ALLOW。

全局上限来自 `MetaColumn`：

| `ACCESS_TYPE` | READ 上限 | CREATE 上限 | UPDATE 上限 |
| --- | --- | --- | --- |
| H | HIDDEN | DENY | DENY |
| R | PLAIN/全局敏感上限 | DENY | DENY |
| C | PLAIN/全局敏感上限 | ALLOW | DENY |
| N | PLAIN/全局敏感上限 | ALLOW | ALLOW |

非空 `SENSITIVE_TYPE` 提供全局脱敏算法和上限；普通角色字段规则不能把被强制脱敏的字段提升为 PLAIN，也不能用较弱掩码覆盖全局算法。当前算子级 `desensitize=false` 不能再关闭安全要求的脱敏：该参数迁移为“是否额外应用全局展示脱敏”，只允许在权限决定之上进一步收紧。多个角色都得到 MASKED 但算法不同且无法证明强弱时，选择全局算法；没有全局算法时配置冲突视为 INVALID，而不是任意选一个。是否允许单独配置“敏感明文特权”属于后续安全裁决，首期不提供隐式豁免。

### 9.3 执行位置

- 元数据查询：优先在 SELECT 投影中排除 HIDDEN；MASKED 可由受控 SQL 函数下推或结果处理；返回前再次执行结果兜底；
- 元数据写入：规范化字段名后，在行权限检查之外检查 CREATE/UPDATE；
- 原生 SQL：只有能把输出字段可靠映射回目标表列时自动执行；复杂 JOIN/表达式必须声明输出 schema 和 lineage，REQUIRED 字段模式下无法证明则拒绝发布；
- DDE 下游契约：发布校验检查被 HIDDEN 的字段是否仍被后续节点或响应 schema 引用。

隐藏字段从 JSON 中移除；脱敏字段保留 key 和类型兼容的脱敏值。不得先把明文写入共享缓存再在响应端脱敏。

现有参数驱动 SQL 在 SELECT 片段中按角色做条件分支的能力继续作为 legacy/复杂业务逃生口，但不作为字段权限中心：它需要每个 API 重复配置，难以统一回读、合并多角色、保护 get/缓存/日志，也无法自动证明响应契约。OFF 或迁移期 OPTIONAL API 可以显式保留；REQUIRED 字段模式必须通过受控投影、输出 lineage 或发布门禁证明安全。

## 10. 级联与关系数据

默认原则是“每张表独立决策”，不隐式继承：

- 根对象查询先把 USING 下推到根表，避免先取出越权对象；
- 每次加载子集合时，将外键条件与子表自己的 USING 一起下推；
- 加载父引用时，父表不允许则返回 `null`/不包含，不泄露父对象；
- 级联 INSERT/UPDATE/DELETE 递归解析实际目标表和动作，对每个对象执行其 USING/WITH CHECK 和字段权限；
- 任一对象拒绝时默认整个事务回滚。

短期 S1 在尚未具备逐表过滤前采取门禁：受保护 API 请求关系数据时，只有所有关系表都能建立明确决策才允许执行；否则 REQUIRED 拒绝，OPTIONAL 告警并按确认后的兼容策略处理。

类似 Salesforce “Controlled by Parent”的关系继承可在 S6 增加，但必须在 `MetaRelation` 上显式声明，例如：

```text
INDEPENDENT          子表独立策略（默认）
CONTROLLED_BY_PARENT 子表继承父表行决策
```

继承还要分别定义读、写和删除行为，不能仅凭外键自动开启。

## 11. 原生 SQL 锚点与发布门禁

统一采用现有语法：

```sql
select ...
from order_info o
where 1 = 1
{required order_info:o}
```

发布时 `SqlStatementAnalyzer` 与 API 目标声明联合检查：

1. 是否识别出所有受保护的目标表；
2. 每个 REQUIRED 表是否存在匹配的 required 锚点；
3. 锚点表名和别名是否与 SQL 一致；
4. SELECT、DELETE 是否能把 USING 下推到正确位置；
5. UPDATE/INSERT 是否需要结构化算子或显式守卫；
6. CTE、UNION、子查询、多语句或动态片段无法证明安全时拒绝，而不是猜测改写。

目标运行时语义是：required 锚点没有匹配到一份完整、权威且成功编译的决策时整体不可执行（如调用方需要可执行拒绝 SQL，可生成 `0=1` 作为防御性结果，但不得掩盖错误状态）；显式 FULL 则使锚点不增加条件，但必须在决策审计中记录 FULL 来源。

上述描述是目标语义，不是现有 `ParamsDrivenSQL.translateQuery(...)` 已经完整具备的保证。当前集合翻译会静默跳过单条失败表达式，只要还有一条成功，required 就不会追加 `0=1`。因此受保护路径必须使用下面的严格注入协议；legacy 方法保持原行为，不能直接作为 REQUIRED 的执行依据。

### 11.1 跨仓职责边界

```text
Locode（理解授权业务）
  → 对 API + 表 + 动作生成权威 FULL / FILTERED / DENY
  → FILTERED 携带已验证的策略/绑定标识和结构化表达式
  → 调用 centit-database strict API

centit-database（理解参数驱动 SQL）
  → 解析有序锚点及表引用
  → 逐条件翻译、确定性重命名参数并注入
  → 返回可执行 SQL + 逐锚点覆盖报告
  → 对不完整/无效的严格输入拒绝，不推断角色或策略语义
```

底层库不读取 Locode 的角色、资源模式或数据库权限表；Locode 也不再从底层 `null` 猜测 FULL、无绑定或策略错误。二者通过显式输入状态和稳定 reason code 解耦。

### 11.2 `centit-database` 严格 API

推荐在
`centit-database/src/main/java/com/centit/support/database/utils/ParamsDrivenSQL.java`
旁新增兼容并行 API 和结果类型。下列名称是设计名，实施时可按该仓命名习惯调整，但字段语义必须保留：

```java
public enum FilterTranslationStatus {
    COMPILED, NOT_APPLICABLE, INVALID
}

public enum AnchorInjectionOutcome {
    FULL, FILTERED, DENY, SKIPPED
}

public enum ParamsDrivenTranslationStatus {
    READY, INVALID
}

public final class FilterTranslationResult {
    private String filterId;
    private int filterIndex;
    private FilterTranslationStatus status;
    private QueryAndNamedParams translated;
    private String reasonCode;
    private Set<String> referencedColumns;
    private Set<String> referencedVariables;
}

public final class AnchorInjectionReport {
    private int anchorIndex;
    private String queryBlockId;
    private String clauseType;
    private String rawAnchor;
    private boolean required;
    private List<TableAliasRef> tableReferences;
    private List<String> matchedFilterIds;
    private List<FilterDiagnostic> failedFilters;
    private AnchorInjectionOutcome outcome;
    private List<String> generatedParameterNames;
}

public final class ParamsDrivenTranslationResult {
    private ParamsDrivenTranslationStatus status;
    private QueryAndNamedParams executable;
    private List<AnchorInjectionReport> anchorReports;
    private List<TranslationDiagnostic> diagnostics;
}
```

推荐把 API 分为同源的分析和翻译两步，而不是发布期、运行时各写一套扫描：

```text
StrictParamsDrivenTemplate analyzeStrict(sql)
ParamsDrivenTranslationResult translateStrict(template, anchorDecisions,
                                                translator, options)
```

`StrictParamsDrivenTemplate` 保存 SQL artifact hash、有序锚点、方括号片段和结构诊断。只有 `status=READY` 才允许读取/执行 `executable`；`INVALID` 时该字段必须为 null（或 getter 明确拒绝），不能同时返回一条容易被误执行的半成品 SQL。合法、显式的 `DENY` 属于 `READY + DENY`，可以短路，也可以生成 `0=1`；缺决策、部分编译和语法错误属于 `INVALID`，不是合法 DENY。

调用输入不能只传 `Collection<String>`，而应至少支持带稳定 ID、要求级别和显式决定的描述，例如：

```text
FilterInput(id, expression, required=true)
PredicateGroupInput(operator=AND|OR, children=[FilterInput|PredicateGroupInput...])
AnchorDecisionInput(anchorIndex, table/alias occurrence target,
                    outcome=FULL|FILTERED|DENY, rootPredicate)
StrictTranslationOptions(failOnInvalid=true, deterministicParameters=true)
```

`PredicateGroupInput` 保存由 Locode 决策引擎算好的组合树，底层只负责按括号忠实翻译，不能自行假设所有 filter 都是 OR。`required=true` 是“该决策叶子必须成功编译”，与 SQL 文本中的 required 锚点互补：前者防止部分策略丢失，后者防止目标表没有挂载点或没有决策。强制约束和所有已启用的 v2 叶子都必须标记 required；也可把规范化后的最终合并谓词作为一个 required 叶子，同时携带来源 ID，从结构上保证部分语句不会被保留执行。

严格模式必须满足：

1. 任一必需 `FilterInput` 为 `INVALID`，该锚点和整体结果均不可执行；不得简化组合树后保留其他成功片段；Locode 必须使用 `failOnInvalid=true`；
2. `NOT_APPLICABLE` 只允许由调用方明确声明的目标不适用产生，不能作为缺变量、未知列或语法错误的别名；REQUIRED 决策中未预期的 N/A 视为无效；
3. 空集合用于 `IN` 时编译为常量 `FALSE`（建议 `0=1`），不能生成 `IN ()`、空 SQL 或删除条件；
4. `FULL` 是显式输入和报告结果，不以空 filter/null 表示；在 required 锚点处合法 FULL 移除锚点但记录来源；
5. 显式 `DENY` 生成常量 FALSE 并记录业务拒绝原因；required 锚点没有权威 FULL/FILTERED/DENY 决策时报告锚点 DENY，但整体状态必须是 `INVALID`、不返回可执行 SQL；
6. 锚点表引用改为有序 `List<TableAliasRef>`，保留同表多别名；不再用 `Map<table, alias>` 表示严格模型。v2 受保护路径规定“一张表的一次别名出现对应一个 required 锚点”；自连接每个别名分别放置锚点。多表单锚点只保留给 legacy，strict 安全模式返回 `MULTI_TARGET_ANCHOR_UNSUPPORTED`，避免猜测不同表策略如何组合；
7. 每个锚点/条件的参数采用确定性命名空间，如 `ds_a{anchor}_f{filter}_{name}_{index}`；合并时检测碰撞而非 `putAll` 覆盖；
8. 每个锚点必须关联到唯一 query block 和合法布尔位置。首期 SELECT/UPDATE/DELETE 只接受主目标 query block 的顶层 WHERE 尾部锚点（已有 WHERE 时在其末尾；无 WHERE 时由模板作者先写 `where 1=1`）；JOIN ON、HAVING、SELECT 投影、ORDER/GROUP、注释、字符串中的花括号均不算安全锚点；空锚点、重复/缺失别名、未闭合 `{}`/`[]` 和不能定位的锚点均返回稳定错误；
9. 发布期 dry-run 和运行时调用复用同一解析器、严格翻译结果和 reason code；发布校验不得另写一套宽松解析规则；
10. 报告和日志只包含标识、列/变量名、参数名及原因，不包含参数值或完整敏感谓词。

严格翻译主流程为：

```text
strictTranslate(sql, anchorDecisions, options):
  template = analyzeStrict(sql)
  if malformed or unclosed: return INVALID with executable=null
  collect existing named parameters to reserve namespace

  for each anchor in source order:
    refs = ordered table/alias references
    verify queryBlockId and clauseType are an allowed injection position
    decision = match exactly by anchorIndex + queryBlockId + table occurrence/alias
    if decision missing:
      required anchor -> report DENY and return INVALID with executable=null
      optional anchor -> report SKIPPED; Locode protected paths may not infer FULL from it

    if decision is FULL: remove anchor; report FULL with decision source IDs
    if decision is DENY: replace anchor with " and 0=1 "; report DENY
    if decision is FILTERED:
      compile every predicate leaf under its unique alias context
      if any INVALID or unexpected NOT_APPLICABLE:
        report failed leaves; return INVALID with executable=null
      else:
        rebuild the exact AND/OR tree with parentheses
        deterministically rename and merge parameters
        inject " and (<predicate>)"; report FILTERED

  verify every required target decision was consumed exactly once
  return READY + executable SQL only when all anchor reports are complete
```

`anchorIndex` 是严格解析器按源 SQL 顺序生成的位置，`queryBlockId` 标识所属主查询/子查询/CTE 块；目标还包含规范化表名、别名及同表出现序号。不要把原始锚点文本或仅表名当作唯一键，因为相同锚点可能出现多次，格式化也会改变文本。发布产物应保存 SQL artifact hash 与锚点清单；运行时 hash/锚点结构与发布结果不一致时重新校验，在 REQUIRED 下无法重新证明则拒绝。

方法二 `[...]` 动态片段也属于安全边界：若它能改变 FROM/JOIN、目标表、WHERE 结构或写入目标，发布扫描必须对所有允许变体证明同一组 required 锚点仍覆盖，或者 REQUIRED 拒绝。strict API 不能只验证当前请求恰好展开出的安全变体。

上面伪代码中的 `SKIPPED` 只是未受保护 legacy/optional 锚点的技术报告状态，绝不等于 Locode 的 FULL。一个被 API 目标声明引用的受保护表若只得到 SKIPPED，发布和运行均失败。

外连接需要单独说明：对 LEFT/RIGHT/FULL OUTER JOIN 的可空侧，把行谓词从 ON 移到顶层 WHERE 会改变结果语义。首期 strict 不自动做这种迁移，也不接受“虽然更少但安全”作为透明兼容。若外连接可空侧也是受保护目标，API 必须把该侧先放入带 required WHERE 锚点的受控派生表/独立节点，或改用结构化查询；无法证明等价则拒绝发布。ON 锚点只有在后续完成 query-block/连接类型专项设计和测试后才能开放。

建议底层 reason code 至少包括：

```text
ANCHOR_MALFORMED
ANCHOR_REQUIRED_DECISION_MISSING
ANCHOR_UNSAFE_POSITION
QUERY_BLOCK_MISMATCH
TABLE_ALIAS_AMBIGUOUS
MULTI_TARGET_ANCHOR_UNSUPPORTED
COLUMN_UNRESOLVED
VARIABLE_MISSING
FILTER_SYNTAX_INVALID
FILTER_PARTIAL_FAILURE
EMPTY_COLLECTION_FALSE
PARAMETER_COLLISION
UNSUPPORTED_STATEMENT_BOUNDARY
```

现有 `IFilterTranslate.setTableAlias(Map<String,String>)` 和 legacy 重载保留。严格接口可增加 `IStrictFilterTranslate` / 新上下文对象以接收有序引用，并在兼容适配器中调用旧 translator；不要为了同表自连接直接改变旧接口签名。`SqlAnalysisResult.ParamDrivenElement` 的严格解析表示也应改用/补充有序引用，同时保留原 Map getter 供兼容调用。

### 11.3 能力边界

- SELECT：在发布分析确认锚点位置后，下推 USING；
- DELETE：只在能确认锚点落入目标行选择条件时下推 USING；
- UPDATE/INSERT/MERGE：严格翻译器只报告目标、锚点和分析边界，不声称仅靠 SQL 片段已经完成 WITH CHECK；使用结构化写守卫或显式、可审计的写前/写后守卫；
- CTE、UNION、子查询、多语句和动态片段：分析结果无法证明所有受保护分支被覆盖时，REQUIRED 拒绝发布；
- OUTER JOIN 的受保护可空侧：首期使用受控派生表/结构化查询；不把顶层 WHERE 注入伪装成等价改写；
- 这项增强仍是“可靠执行显式锚点”，不是任意 SQL 自动重写器。

## 12. 运行时组件设计

### 12.1 核心组件

| 组件 | 职责 |
| --- | --- |
| `AccessSubjectResolver` | 从 HTTP、内部调用、API Client、任务上下文构造主体 |
| `DataAccessPolicyManager` | 读取表/API 配置、绑定和字段规则 |
| `DataAccessDecisionEngine` | 合并多角色、双层许可和强制约束，返回决策对象 |
| `ScopeExpressionCompiler` | 校验/编译表达式和预设，适配 `DataPowerFilter` |
| `StrictSqlInjectionAdapter` | 把 Locode 决策转换为 `centit-database` 严格输入，并校验逐锚点报告 |
| `DataReadGuard` | 为元数据查询和 required 锚点提供 USING 谓词 |
| `DataWriteGuard` | 读取旧行、构造最终新行并执行 USING/WITH CHECK/字段检查 |
| `FieldPowerEnforcer` | 投影、脱敏、隐藏及返回兜底 |
| `DataSecurityPublishValidator` | DDE 发布前分析表、动作、锚点、关系和响应字段 |
| `DataSecurityAuditService` | 记录版本、命中绑定、结果、告警和拒绝原因 |

现有 `DataScopePowerUtil` 在兼容期作为适配门面，内部改为调用决策引擎；算子不再自行判断 `currentUser == null` 或 `filters == null`。

### 12.2 决策对象

```java
public record DataAccessDecision(
    DecisionOutcome outcome,       // FULL | FILTERED | DENY
    String usingPredicate,
    String checkPredicate,
    Map<String, Object> parameters,
    FieldAccessDecision fields,
    List<String> appliedBindingIds,
    List<String> appliedPolicyRevisions,
    long securityVersion,
    String reasonCode,
    List<String> warnings
) {}
```

`DataAccessDecision` 是与 SQL 无关的授权决策；`AnchorInjectionReport` 属于随后执行 `StrictSqlInjectionAdapter` 产生的 `SqlEnforcementResult`，不得反向塞进决策对象造成层间循环。审计/解释服务以同一 `decisionId` 关联二者。谓词在实现中应采用结构化/已编译对象，不建议真的用裸字符串作为内部唯一载体；上例只展示外部可理解字段。拒绝原因至少区分：

```text
SUBJECT_MISSING
OPERATION_DENIED
REQUIRED_NO_TABLE_GRANT
POLICY_INVALID
TARGET_MISMATCH
VARIABLE_MISSING
OLD_ROW_OUT_OF_SCOPE
NEW_ROW_OUT_OF_SCOPE
FIELD_READ_DENIED
FIELD_CREATE_DENIED
FIELD_UPDATE_DENIED
REQUIRED_ANCHOR_MISSING
ANCHOR_INJECTION_INVALID
FILTER_PARTIAL_FAILURE
CASCADE_POLICY_MISSING
```

### 12.3 解析伪代码

```text
resolve(subject, api, table, action):
  assert operation permission was granted
  eligibleRoles = subject roles that granted this API operation
  mode = strictest(table.mode, apiTable.mode)
  if mode == OFF:
      return FULL(reason=RESOURCE_OFF)
  if subject is missing:
      return DENY(SUBJECT_MISSING)

  load enabled table/api bindings for eligibleRoles and action
  if any referenced configuration is invalid:
      return DENY(POLICY_INVALID)

  for each role in eligibleRoles:
      tablePermit[role] = OR(table permissive bindings of role)
      if tablePermit[role] exists:
          apiRefinement[role] = OR(api permissive bindings of role) or TRUE
          rolePermit[role] = tablePermit[role] AND apiRefinement[role]

  if no rolePermit exists:
      if mode == REQUIRED:
          return DENY(REQUIRED_NO_TABLE_GRANT)
      permitUnion = TRUE with warning OPTIONAL_NO_GRANT
  else:
      permitUnion = OR(all rolePermit)

  mandatory = AND(all applicable mandatory bindings at both levels)
  effective = permitUnion AND mandatory

  if effective is constant FALSE: return DENY(...)
  if effective is constant TRUE:  return FULL(...)
  return FILTERED(effective, ...)
```

## 13. 缓存、性能与审计

### 13.1 缓存

在权限版本闭环前，任何访问 OPTIONAL/REQUIRED 表的 API 都关闭共享 GET 结果缓存。完成版本机制后，缓存键至少包含：

```text
apiId + normalizedRequest
+ subjectType + subjectId
+ hash(sorted roles, unitCodes, relevant attributes)
+ F_DATA_SECURITY_VERSION.VERSION_NO
+ API artifact version
```

配置或组织/角色变化先递增版本，再允许新请求生成缓存；旧键自然失效。禁止只用用户名，因为机构、角色和策略变化同样会改变结果。

### 13.2 性能原则

- 列表查询必须把行谓词下推数据库，不能取全量后逐行 Java 过滤；
- 编译后的策略按 `subjectFingerprint + api + table + action + version` 短时缓存；
- UPDATE/DELETE 的旧行按批次一次性锁定读取；
- owner/unit/常用过滤列是否建索引由扫描报告建议，不强制修改业务表；
- 预设编译不能在每行递归查询机构树，主体解析时一次性得到集合；
- 记录编译耗时、谓词长度、命中行数、拒绝数和缓存命中率，发现异常策略。

### 13.3 审计

运行审计至少记录：

- 主体类型和 ID、租户、应用、API、表、动作；
- 最终 FULL/FILTERED/DENY；
- 权限版本、策略 ID+revision、绑定 ID；
- reasonCode、告警和影响行数；
- 是否命中缓存、是否使用 required 锚点或显式守卫。

不记录完整敏感行、主体属性值或拼接后的明文 SQL。配置变更继续使用 `OperationLog`，并补充变更前后摘要和版本号。

## 14. 管理 API 契约

推荐统一在 `/dde/data-security` 下提供 DTO API，旧 `/dde/optScope` 在迁移期保留：

| 方法与路径 | 作用 |
| --- | --- |
| `GET /applications/{applicationId}/tables/{tableId}` | 读取应用内表级模式、语义列、字段上限和版本 |
| `PUT /applications/{applicationId}/tables/{tableId}` | 乐观锁更新应用内表安全配置 |
| `GET /apis/{apiId}/targets` | 读取 API 目标表及执行边界 |
| `PUT /apis/{apiId}/targets` | 原子保存目标表声明并触发发布校验 |
| `POST /policies/validate` | 校验草稿，返回规范表达式、变量、列和错误；不查询业务数据 |
| `POST /policies` / `PUT /policies/{id}` | 新增/修改草稿策略 |
| `POST /policies/{id}/enable` | 校验通过后启用并递增 revision/version |
| `GET /roles/{roleCode}/bindings` | 完整回读表/API 行权限绑定 |
| `PUT /roles/{roleCode}/bindings` | 带 `expectedVersion` 原子替换指定范围绑定 |
| `GET/PUT /roles/{roleCode}/fields` | 回读/原子保存字段权限 |
| `POST /decisions/explain` | 只解析决策，不执行查询 |
| `POST /decisions/simulate` | 受控执行 count/样例预览 |
| `GET /migration/report` | 返回 legacy、缺锚点、缺目标、不可编译和缓存风险清单 |

绑定保存 DTO 不再使用逗号字符串，例如：

```json
{
  "roleCode": "project_manager",
  "expectedVersion": 12,
  "bindings": [
    {
      "level": "TABLE",
      "tableId": "orders",
      "action": "SELECT",
      "combineType": "PERMISSIVE",
      "accessMode": "FILTERED",
      "policyId": "my_units_orders"
    },
    {
      "level": "API",
      "apiId": "export_orders",
      "tableId": "orders",
      "action": "SELECT",
      "combineType": "PERMISSIVE",
      "accessMode": "FILTERED",
      "policyId": "approved_only"
    }
  ]
}
```

`explain` 返回最终结果、组合树、策略版本和警告，但不回显敏感参数值。接口中的 `userCode` 只用于受权模拟并由服务端解析主体，调用方不能提交角色、机构或属性覆盖真实目录。`simulate` 仅管理员/授权开发者可用；模拟其他用户需要额外权限。默认只返回计数，样例数据仍应用字段隐藏/脱敏并限制条数。

## 15. permission 插件设计

当前插件不能继续把 `org`、`self` 或机构 ID 直接写入 `OPT_SCOPE_CODES`。前后端完成 v2 契约前，应禁用这些未接通选项或明确标注“尚未生效”，避免产生虚假安全感。

完成后界面按以下结构组织：

1. **API 操作授权**：保持现有 API 是否可调用配置；
2. **目标表与生效模式**：展示表级基线、API 细化和 REQUIRED 状态；
3. **行权限**：明确显示“继承表级 / 本层 FULL / 许可策略 / 强制约束（只读）”；
4. **预设配置**：只有当前应用的表安全配置已映射 owner/unit 列时显示对应选项；
5. **字段权限**：按列配置 READ/CREATE/UPDATE，显示 MetaColumn 全局上限；
6. **校验和解释**：保存前展示编译错误、缺锚点、关系表缺策略和最终组合树；
7. **模拟**：选择有权限模拟的主体，只显示受控计数/脱敏样例；
8. **原子保存与回读**：后端成功后再更新本地状态，版本冲突时重新加载，不能“先成功显示、后端部分失败”。

前端类型直接对应后端 DTO：`accessMode: FULL | FILTERED`、`policyId`、`level`、`action` 等，不再通过 `PermissionDataScopeMode` 编码为后端范围 ID。

## 16. 双读迁移与兼容

### 16.1 扫描分类

对现有 `F_ROLE_POWER.OPT_SCOPE_CODES` 和 `F_OPT_DATA_SCOPE` 生成报告：

- 空/`all`：候选显式 FULL；
- 单一且能映射到 MetaTable 的表达式：可自动生成 v2 policy/binding；
- 多表、未知表或动态表：人工确认目标；
- 字段、变量、语法无效：阻止 REQUIRED；
- API 原生 SQL 缺 required 锚点：列为发布整改；
- API 含级联、缓存或非用户调用：列为安全基线整改。

### 16.2 能证明等价时的自动迁移

对成功识别目标表的 legacy **读取**授权，可按 `应用 + 角色 + 表 + 动作` 保持原 API 语义：

```text
LegacyPermit(api) = 该角色在该 API 上的 FULL 或过滤表达式 OR
TablePermit       = OR(LegacyPermit(api) for all discovered APIs)
ApiRefinement(api)= LegacyPermit(api)

TablePermit AND ApiRefinement(api) == LegacyPermit(api)
```

例如 API-A 为 P1、API-B 为 P2，则迁移后的表级基线是 `P1 OR P2`，API-A 细化为 P1、API-B 细化为 P2；每个既有 API 的最终结果不变。某个 API 为 FULL 时，表级必须是 FULL，其他受限 API 仍由各自细化条件收紧。

自动迁移只生成 DRAFT，并要求管理员确认聚合后的表级基线；以后给该角色新增 API 操作授权且不配置细化时会继承此基线，UI 必须显著提示。INSERT/UPDATE/MERGE 不能从 v1 的提交对象校验自动推导可信 `WITH CHECK`，只进入人工整改；DELETE 也只有在表达式能编译为旧行 USING 且 SQL 目标可证明时才允许候选迁移。

### 16.3 双读规则

1. 新写入只进入 v2 表，旧逗号字段变为只读；
2. 对某个 `role + api + table + action` 已有 v2 绑定时，v2 完全优先，不再与 v1 OR，避免意外扩大；
3. 没有 v2 时，OPTIONAL 可回退 v1，并记录 `LEGACY_FALLBACK`；
4. REQUIRED 禁止回退未经验证的 v1；
5. 灰度期可影子计算 v1/v2 差异，只记录摘要，不让影子结果改变生产响应；
6. 迁移完成且连续观察无 fallback 后，才删除运行时旧读；字段物理删除另行版本处理。

空/`all` 不能在不知道 API 目标表时盲目转换。先从 DDE 节点和 SQL 分析目标表，再由管理员确认每个表的 FULL 绑定。

## 17. 安全不变量与验收标准

任何实现都必须满足：

1. OPTIONAL/REQUIRED 下缺少主体不会变成全量；
2. REQUIRED 下无表级许可、策略无效、required 锚点缺失或锚点部分编译均不能访问；
3. 显式 FULL 不绕过强制约束、表级限制或 API 级细化；
4. 多角色顺序变化不改变结果；
5. UPDATE 同时验证数据库旧行和最终新行；DELETE 验证旧行；INSERT 验证最终新行；
6. 请求体伪造 owner/unit 字段不能修改范围外记录；
7. 级联中的每张表都有独立决策或显式继承；
8. HIDDEN 字段不会出现在响应、缓存和日志，MASKED 字段不会先缓存明文；
9. MetaColumn 全局限制不能被角色字段规则放宽；
10. 撤权或策略/组织变更后，新版本请求不能命中旧权限缓存；
11. 前端保存后重新加载所得配置与后端决策完全一致；
12. 所有 DENY 都有稳定 reasonCode，审计不泄露敏感值；
13. strict SQL 注入中必需策略不能被静默跳过，同表自连接不丢别名，参数重名不覆盖；
14. 发布期与运行时对同一 SQL/决策生成一致的锚点覆盖结论。

分阶段落地任务、文件位置和测试门禁见 [04-development-plan.md](04-development-plan.md)；需要先确认的裁决见 [05-decision-checklist.md](05-decision-checklist.md)。
