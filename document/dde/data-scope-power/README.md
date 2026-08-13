# Locode 数据范围权限设计方案

> 状态：**方案稿 v0.2 — P0 第一步已落地**。已补齐算子数据范围覆盖（`RunSqlOperation` / `WriteSqlOperation` / `MetadataQueryOperation.get` 接入）并抽出统一注入工具 `DataScopePowerUtil`（JDK17 编译通过）；预设编译、列级权限、default-deny、声明式自动注入等仍为设计，待逐步实现。
>
> 范围：针对平台"数据范围权限"（基于 `F_OPT_DATA_SCOPE` 的动态行级过滤）能力进行对标分析与增强设计。
> 不涉及设计期 API 绑定（手段 1）、业务分支（手段 2）的改造——这两项是设计期固化的，不在动态配置范畴。

## 文档导航

| 文档 | 内容 | 读者 |
| --- | --- | --- |
| **README.md（本文）** | 执行摘要、核心设计决策、路线图 | 决策者、全员入口 |
| [01-current-state.md](01-current-state.md) | locode 现有数据范围权限的运行时链路盘点 + 12 条核心局限 | 后端架构、评审者 |
| [02-competitor-benchmark.md](02-competitor-benchmark.md) | 主流产品对标（5 大流派 + 7 款低代码平台）+ 差距分析 | 产品、架构 |
| [03-recommended-design.md](03-recommended-design.md) | 推荐方案细节：目标模型、表结构、运行时改造、表达式演进、分阶段计划 | 后端实现 |

---

## 1. 一句话结论

> **Locode 的数据权限"内核"（参数驱动 SQL + 机构/人员表达式引擎 + 元数据体系）比多数竞品更强；真正落后的是"外壳"——业务人员够不着的配置门槛、缺失的列级权限、有漏洞的算子覆盖、默认开放的语义、以及无法在配置期校验和预览。**
>
> 方案的核心是：**不重造内核，补齐外壳，并把内核能力通过"预设范围"翻译给业务人员。**

## 2. 现状速览（详见 01）

平台已有的数据范围权限（手段 3）运行时链路：

```
用户请求 DDE API
  → DataScopePowerManager.listUserDataFiltersByApiId(topUnit, userCode, apiId)
      → 取用户角色(SecurityMetadata) → 查 F_ROLE_POWER.OPT_SCOPE_CODES → 查 F_OPT_DATA_SCOPE.FILTER_CONDITION
      → 返回 filterCondition 字符串列表（null/空 = 无限制）
  → DataScopePowerManager.createUserDataPowerFilter()  装载 currentUser/userUnits/... 上下文
  → DataPowerFilter.translateQueryFilter()  把表达式编译为参数化 SQL where 片段
  → 拼入元数据查询 SQL 或参数驱动 SQL 的 {} 锚点位置
```

**P0 第一步接入前实测生效的算子**：仅 `MetadataQueryOperation(list)`、`MetadataUpdateOperation(行级白名单校验)`、`QuerySqlOperation(需手写锚点)` 三个；`RunSqlOperation`、`WriteSqlOperation` 原本未接入，`MetadataQueryOperation.get` 单对象模式也无过滤。**这三处缺口已由 P0 第一步补齐**——三个算子均接入数据范围，并抽出统一注入工具 `DataScopePowerUtil`（5 个算子共用，含批量场景的快照式复用优化），详见 [03 §4.4](03-recommended-design.md)。

## 3. 与主流产品的差距（详见 02）

| 维度 | 主流产品（简道云/微搭/Salesforce/Mendix） | locode 现状 | 差距 |
| --- | --- | --- | --- |
| **预设范围枚举** | 本人/本部门/本部门及以下/指定部门/全部，一键选 | 无，必须手写 SQL 表达式 | **大** — 业务人员无法自助 |
| **列级（字段级）权限** | 普遍三态（隐藏/只读/脱敏） | 无（仅独立 desensitize，不联动） | **大** |
| **行级引擎表达力** | XPath/条件组/规则 | 参数驱动 SQL + 机构表达式引擎 | **领先**（locode 更强） |
| **部门下钻** | 标配 | 已有 subUnits/allSubUnits 引擎能力 | 持平（能力在，但未暴露为预设） |
| **算子覆盖度** | 全量自动 | 部分，且有静默失效 | **落后** |
| **默认安全语义** | Salesforce 等"先收紧再放开" | 未配置 = 全权限 | **落后（风险）** |
| **配置期校验/预览** | Appian 支持模拟测试 | 无，运行时报错 | **落后** |
| **绑定粒度** | 多为 角色×表 或 权限组 | 角色×API + 逗号字符串 | 管理成本偏高 |

## 4. 核心设计决策（详见 03）

> **三条设计边界**贯穿决策 2/3/5（详见 [03 §1.1](03-recommended-design.md)）：① 预设是"可选糖"、不约束表结构；② 列级权限只动查询结果、不动表结构；③ 平台权限作用域 = 元数据驱动算子（原生 SQL/复杂逻辑由业务自负）。这是对齐 locode"研发平台不约束表结构、不内置业务逻辑"定位的核心约束。

### 决策 1：三轴分离的数据权限模型
`操作权限（已有 RolePower） × 字段权限（列级，新增） × 数据范围（行级，增强 OptDataScope）`，三个维度正交配置。
对齐简道云/腾讯微搭的主流模型。

### 决策 2：行级范围 = 预设枚举（皮）+ 规则表达式（核）；预设是"可选糖"，不约束表结构
提供业务人员可一键选择的预设：`本人 / 本部门 / 本部门及以下 / 指定部门 / 全部 / 自定义表达式`。
**预设只是编译器**——编译为现有的 `filterCondition` 表达式。例如"本部门及以下"→ `[T.unit_code] in ({allSubUnits.unitCode})`。
内核完全复用 `DataPowerFilter` / `ParamsDrivenSQL` / 机构引擎，零重写。

> **预设是"可选糖"，不是义务**（边界 1）：预设**不约束表结构**，只需在 `MetaTable` 元数据上声明 `ownerField`/`deptField` 映射（指向表里**已存在的任意列**，不改表）。未声明映射的表不暴露预设按钮，直接用**条件表达式**（如按项目类别/金额控权）。预设与表达式**分层并存**，平台不假定任何业务表必须有归属人/部门字段。

### 决策 3：列级权限基于 MetaColumn；只动查询结果，不动表结构
利用现有 `MetaColumn` 元数据，为字段配置策略 `可见 / 隐藏 / 只读 / 脱敏`，在 `MetadataQueryOperation` 返回时裁剪/脱敏，并与现有 `desensitize` 机制合并。

> **列级权限只动"查询结果"，不动"表结构"**（边界 2）：`F_META_FIELD_POWER` 只是**权限层声明表**，不改任何业务表。运行时复用 `MetadataQueryOperation` **已有的结果集后处理钩子**（`:158`/`:197`，调用 `DesensitizeOptUtils`）——`HIDDEN` 删 key、`DESENSITIZE` 复用脱敏、`READONLY` 写时拦截。现状该钩子是算子级全局开关（不区分角色），列级权限只补"按角色分发策略"这一层。对标 Salesforce FLS / ServiceNow ACL / Apache Ranger，主流产品无一改表结构。

### 决策 4：默认安全（Default-Deny）开关
在 API / MetaTable 层面增加数据范围策略开关：`off（不启用）/ required（必须匹配，否则空集）/ optional（现状：有则过滤无则全量）`。
逐步将敏感场景从 `optional` 迁移到 `required`。

### 决策 5：补齐算子覆盖 + 声明式注入
- `RunSqlOperation` / `WriteSqlOperation` / `MetadataQueryOperation.get` 接入数据范围；
- 新增**声明式数据范围**：基于 `MetaTable` 自动注入过滤，**无需 SQL 锚点**，消除"漏写锚点 = 静默不过滤"的安全风险。

### 决策 6：配置期校验 + 模拟测试面板
- 表达式保存时基于 `MetaColumn` 校验字段名/类型；
- 配置面板支持"选一个用户 → 预览该用户可见记录"（借鉴 Appian）。

### 决策 7：绑定模型演进
保留细粒度的"角色 × API"，新增粗粒度的"角色 × MetaTable"（声明式场景）。
`OPT_SCOPE_CODES` 逗号字符串演进为关联表（可选，向后兼容）。

### 决策 8：数据拥有者字段（Owner Field）
借鉴 Mendix Owner / 明道云拥有者字段：`MetaTable` 可声明"数据拥有者字段"（如 `createdBy`），让"本人""本人参与"等预设自动可用，无需在每个表达式里重复写。

## 5. 路线图（详见 03）

| 阶段 | 目标 | 主要工作 | 风险 / 性质 |
| --- | --- | --- | --- |
| **P0 补漏**（大部分已完成） | 修缺陷、堵安全漏洞 | ✅修 `userUnits` 映射 bug；✅修注释/实现矛盾；✅接入 RunSql/WriteSql/get；⏸️新增 default-deny 开关（暂缓，待方案讨论后实施） | 低风险，部分为 breaking（语义修正） |
| **P1 业务化** | 让业务人员能用 | 预设范围枚举 + 编译器；MetaColumn 列级策略；配置期校验；模拟测试面板 | 中，前端需配套 |
| **P2 声明式** | 自动覆盖、降低管理成本 | MetaTable 声明式注入；owner 字段；角色×表 绑定；OPT_SCOPE_CODES 关联表演进 | 中高，涉及运行时注入改造 |

> 各阶段均**不推翻现有内核**，P0/P1/P2 都建立在对 `DataPowerFilter` / `ParamsDrivenSQL` / 机构引擎 / `MetaTable` 的复用之上。

## 6. 关键风险与取舍

1. **default-deny 是语义变更**：将"未配置=全权限"改为"未配置=空集"会破坏现有依赖该行为的 API。方案采用**开关 + 逐步迁移**，而非一刀切。
2. **声明式注入的性能**：自动为元数据查询追加 where 需评估对复杂查询/分页的影响，需配合现有 `sqlAnalyze` 能力做下推校验。
3. **列级裁剪与 API 契约**：字段被裁剪后，下游 DDE 节点引用该字段会失败。需在编译期/设计期提示字段可见性依赖。
4. **预设的边界**：预设无法覆盖所有场景（矩阵式管理、跨组织授权），必须保留"自定义表达式"逃生口——这也正是 locode 内核的强项。

---

下一步建议：先评审本方案的核心决策（尤其决策 4 的默认安全、决策 7 的绑定模型），确认方向后再进入 P0 的详细设计与实现。
