# 07 · DB-GATE-01：行权限结构化配置提案

> 状态：**REJECTED（2026-08-17 用户裁决否决，本文仅存档）**
> 提案日期：2026-08-16
> 适用范围：第一阶段行级数据范围权限，不包含列级权限
> 当前动作：只提供设计和 DDL 草案；未执行任何平台表结构修改

> **否决理由**：本提案的前提是"逗号列表无法表达多表/分动作/显式 FULL 等语义"（见 [06-phase1-baseline.md](06-phase1-baseline.md) 原 3.2 六点）。用户逐条裁定后该前提不成立——多表语义现有 `[表.字段]` 契约已能表达；SELECT/UPDATE 分范围不需要（拆 API）；漏配与 FULL 不需要区分（opt-in，未配置=放开）；关系子表级联继承主表。平台定位是"给业务系统配置数据访问范围的低代码研发工具"，不是数据库管理系统，结构化行权限配置属过度设计。第一阶段已按零 DDL 简化契约实施完成，权威规范见 [08-data-scope-config-spec.md](08-data-scope-config-spec.md)。

> 产品语义：行权限配置为 opt-in。API 没有任何行权限配置时放开访问；新增结构只为准确表达业务主动配置的权限，不用于强制所有业务配置数据范围。

## 1. 需要解决的问题

当前 `F_ROLE_POWER.OPT_SCOPE_CODES` 是角色 × API 的逗号列表，scope 表达式虽然可以引用表，却不能明确保存目标表、动作和 FULL/FILTERED/DENY。继续只使用该字段会导致：

- 多表 API 无法表达“表 A 全量、表 B 过滤”；
- SELECT 与 UPDATE 无法使用不同范围；
- 没有适用表达式无法区分明确 FULL 和漏配；
- 关系子表缺配置时无法证明应拒绝还是继承；
- 前端无法原子保存和完整回读结构化配置；
- 发布期无法证明每个 REQUIRED 目标都有明确决定。

这些问题直接关系 R02、R03、R04 和 R06，不属于第二阶段列权限，也不能只靠修复 SQL 解析器解决。

## 2. 方案对比

| 方案 | 结构变化 | 优点 | 缺点 | 结论 |
| --- | --- | --- | --- | --- |
| A：`F_ROLE_POWER` 增加 JSON 列 | 1 个 LONGTEXT 列 | 成本最低；与现有角色/API 原子保存一致；项目已有成熟 JSONObject/longtext 模式 | 数据库不能直接约束 JSON 内引用；查询统计需解析 JSON | **推荐用于第一阶段** |
| B：两张规范化绑定表 | 新建 2 张表及索引 | 表/动作/模式可直接查询；约束清晰；适合长期大规模治理 | PO/DAO/API/迁移和 UI 工作明显增加 | 若更重视长期规范化可选择 |
| C：继续逗号字段，不做 DDL | 无 | 改动最少 | 无法完整表达多表、动作和目标级 FULL；继续保留安全歧义 | 不推荐 |

推荐 A 的原因：第一阶段需要的是较小代价获得完整行权限语义，而不是提前建设策略 revision、权限版本、看板和列权限等完整治理平台。一个结构化 JSON 列已经能消除当前核心表达缺口；未来若规模证明需要数据库级检索，再迁移到方案 B。

## 3. 推荐方案 A

### 3.1 DDL 草案

```sql
ALTER TABLE F_ROLE_POWER
    ADD COLUMN ROW_SCOPE_CONFIG LONGTEXT NULL
        COMMENT '行级数据范围配置(JSON v1)'
        AFTER OPT_SCOPE_CODES;
```

当前不建议增加索引：运行时本来就按既有主键 `(ROLE_CODE, OPT_API_ID)` 读取角色授权记录，`ROW_SCOPE_CONFIG` 不作为独立过滤条件。

正式实施时还需同步项目实际使用的初始化库和测试 schema；脚本必须先检查字段是否存在并提供验证 SQL。上述语句只是评审草案，尚未执行。

### 3.2 JSON 契约

```json
{
  "version": 1,
  "grants": [
    {
      "tableId": "table-order",
      "action": "SELECT",
      "access": "FILTERED",
      "scopeCodes": ["scope-owner", "scope-unit"]
    },
    {
      "tableId": "table-order-item",
      "action": "SELECT",
      "access": "FULL",
      "scopeCodes": []
    },
    {
      "tableId": "table-order",
      "action": "UPDATE",
      "access": "DENY",
      "scopeCodes": []
    }
  ]
}
```

约束：

- `version` 首期固定为 `1`；未知版本拒绝保存和执行；
- `(tableId, action)` 在一个角色/API 配置内唯一；
- `action` 只允许 `SELECT/INSERT/UPDATE/DELETE`，MERGE 运行时拆为 INSERT 或 UPDATE；
- `access=FILTERED` 时 `scopeCodes` 必须非空，且所有 code 必须存在；
- `access=FULL/DENY` 时 `scopeCodes` 必须为空；
- 不允许未知字段被静默忽略；保存、发布和运行使用同一 DTO 校验器；
- FULL 只作用于当前角色、当前 API、当前表和当前动作，不能让其他目标表全量；
- 多个 scope code 在同一 grant 内 OR；多个有效角色的 grant OR；配置错误产生 INVALID 而不是回退 legacy。

### 3.3 可选启用模式存放位置

`OFF/OPTIONAL/REQUIRED` 是业务设计者对执行节点/目标的可选安全要求，不是某个角色的授权，因此不放入 `ROW_SCOPE_CONFIG`。第一阶段把节点级声明放入既有 `DATA_OPT_DESC_JSON`；未配置该声明时默认为 `OFF`，平台放开访问：

```json
{
  "rowSecurity": {
    "mode": "REQUIRED"
  }
}
```

- 元数据节点的表和动作由节点参数推导；
- QuerySql/RunSql 的目标由 strict required 锚点和 SQL 分析器推导；
- 关系查询/写入递归得到所有目标表；
- 同一 API 多节点命中同一表/动作时取最严格模式；
- 节点 JSON 已有草稿、发布、导入导出和运行链，不需要新增平台字段。
- 平台不得因为表名、字段名、敏感标记或新建业务而自动设置 REQUIRED；只有业务设计者显式选择后才启用。

### 3.4 Java 与前端影响

后端：

- `RolePower` 增加 `JSONObject rowScopeConfig`；
- `RolePowerDao` 一次读取完整 `ROLE_CODE/OPT_API_ID/OPT_SCOPE_CODES/ROW_SCOPE_CONFIG`；
- 新增 DTO 和严格校验器，不把裸 JSONObject 直接传入决策内核；
- `DataScopePowerManager` 优先读取结构化配置；配置存在但无效时拒绝，不回退；
- `RolePowerManagerImpl`、角色权限 REST、备份/导入导出和查询字段同步增加该列；
- legacy `OPT_SCOPE_CODES` 只在新列为空时作为兼容迁移源。

前端：

- permission 插件改为按表和动作编辑 `FULL/FILTERED/DENY`；
- scope 下拉只允许真实 `F_OPT_DATA_SCOPE` 记录；
- 保存一个角色/API 时整体提交 `rowScopeConfig`，成功后完整回读；
- `org/self/custom` 只有生成并保存真实 scope 后才能启用。

## 4. 迁移与兼容

### 4.1 切换顺序

1. 增加 nullable 新列，不改变旧读取；
2. 发布支持双读的新代码：新列非空时只读新配置；为空时读取 legacy；
3. 运行只读扫描器，按 API 节点、SQL 锚点和表达式表引用生成迁移报告；
4. 仅对“目标表和动作唯一可证明”的配置自动生成 JSON 草稿；
5. 多表、动态 SQL、孤儿 scope、空/歧义表达式进入人工确认，不猜测；
6. permission UI 改用新 DTO，新保存只写结构化配置；
7. legacy fallback 归零后再讨论是否删除旧字段；第一阶段不删除。

### 4.2 legacy 解释建议

- `OPT_SCOPE_CODES='all'`：按 PO 既有公开契约，迁移为所有可证明目标的 FULL；
- 空/空白值：当前 PO 也声明为全量，但 DAO 行为不一致；建议作为“待人工确认的 FULL 候选”，不静默批量转换；
- 多个有效 scope：按可证明的目标表/动作分组，每组 OR；
- scope code 不存在、表达式为空/非法或目标不唯一：标记 INVALID，不能迁移为 FULL；
- 无 `F_ROLE_POWER` 行：仍表示没有 API 操作授权，不生成行权限配置。

### 4.3 回退

- 新列为 nullable，旧代码在数据库层面不受影响；
- 切回旧读取前必须确认新增结构化配置都能映射回 legacy，否则回退会丢失表/动作语义；
- 第一阶段推荐通过 feature flag 切回 legacy 读取用于联调排障；业务从未配置行权限的 API 始终放开，显式 REQUIRED 资源不得在回退时自动降级；
- DDL 回退原则上只在新列尚未写入有效配置时删除；已有数据后不做破坏性 DROP，改为停止读取并保留证据。

## 5. 方案 B：规范化备选

如果选择长期规范化，可以建立：

```text
F_ROLE_ROW_POWER
  PK: ROLE_CODE + OPT_API_ID + TABLE_ID + ACTION_TYPE
  ACCESS_MODE: FULL | FILTERED | DENY
  LAST_UPDATOR / LAST_UPDATE_TIME

F_ROLE_ROW_SCOPE
  PK: ROLE_CODE + OPT_API_ID + TABLE_ID + ACTION_TYPE + OPT_SCOPE_CODE
  仅 FILTERED 模式存在 scope 行
```

它能用 SQL 直接查询和约束，但需要两套 PO/DAO、事务保存、迁移和前端接口。第一阶段的实际运行语义与方案 A 相同；选择 B 不会改变 P1-2～P1-6 的安全目标，只会增加 P1-1/P1-5 的持久化工作量。

## 6. 验收条件

- DDL 幂等，连续执行两次不会重复字段或破坏数据；
- 旧行读写和新 JSON 读写均有 DAO/REST 测试；
- 新配置保存与角色/API 权限变更处于同一事务；
- FULL、FILTERED、DENY、空值、未知版本、重复目标和孤儿 scope 全有负向测试；
- 草稿发布、导入导出、备份恢复和 permission 回读不丢配置；
- 新列存在但内容 INVALID 时失败关闭，不能回退旧字段；
- legacy 迁移报告数量可核对，歧义项不自动转换；
- 所有 REQUIRED 目标都能在发布期证明存在明确授权决定。

## 7. 待确认项

请选择其一：

1. **确认方案 A（推荐）**：给 `F_ROLE_POWER` 增加 `ROW_SCOPE_CONFIG LONGTEXT`，以最小 DDL 完成表/动作级行权限；
2. **确认方案 B**：新增两张规范化绑定表，接受更高实施成本以换取数据库可查询性和长期规范；
3. **不修改结构**：继续使用 `OPT_SCOPE_CODES`；这意味着第一阶段不能承诺多表/动作级显式 FULL 的完整闭环，需要明确缩小目标。

用户确认前，状态保持 `WAITING_USER_CONFIRMATION`，不得执行本提案中的任何 DDL。
