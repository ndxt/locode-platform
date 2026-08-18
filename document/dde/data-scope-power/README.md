# Locode 数据范围权限增强方案

> 状态：**v1.0，第一阶段（行权限简化契约）与第二阶段（机构表达式 + 保存时校验 + 预设模板）均实施完成（2026-08-17～18），ROW_SCOPE_CONFIG 结构提案已否决**
> 核实日期：2026-08-16；第一阶段实施：2026-08-17（locode `c42dfd86e`）；第二阶段实施：2026-08-17～18（locode `7a4d3037e`/`966266b36`/`5c2a31862`，centit-persistence `674c266`/`b0d459e`）
> 范围：DDE 动态数据范围、字段权限及其在元数据驱动算子和参数驱动 SQL 中的执行边界；包含可修改的 `centit-persistence/centit-database` 底层注入组件。
> 产品原则：数据范围权限是按需启用的开发平台能力，不是业务必配项；完全未配置时放开访问，已配置但无效时拒绝。
>
> **v1.0 变更要点**：
> 1. **第二阶段完成**（在 v0.6 第一阶段基础上）：机构表达式接驳（`{userUnits++}` 层级简写与 `{D(...):别名}` 完整 DSL、集合 in 自动展开）；FILTER_CONDITION 保存时编译校验（四层规则，`DataScopeExpressionValidator`，错误消息国际化）；permission 插件"数据范围"编辑界面 + 本人/本机构/本机构及下级/仅下级四预设快捷模板。执行记录见 [10-phase2-org-expression-plan.md](10-phase2-org-expression-plan.md)。
>
> **v0.6 变更要点**：
> 1. 用户四点裁定推翻 06 文档原 3.2"当前结构无法可靠表达"（多表 `[表.字段]` 已能表达 / 分动作范围拆 API / 漏配与 FULL 不区分 / 子表级联继承主表），`ROW_SCOPE_CONFIG` JSON 契约与五态决策机、写守卫体系、`LegacyDataScopeDecisionResolver` 等过度设计全部回滚（详见 07 头部 REJECTED 与 task_history）。
> 2. 第一阶段按**零 DDL 简化契约**重做并完成：两态运行时决策（filters 空→放开，非空→strict fail-close 注入）；主体补齐（API Client 绑定角色、匿名角色，无用户不再等于跳过）；写保护简化版 USING（update/delete 校验数据库旧行、insert/merge 校验新行）；GET 缓存禁用；保存时 scope code 存在性校验；前端授权界面三态（全部数据 `all` / 指定数据范围多选 / 不启用）。
> 3. `centit-persistence` 的 `ParamsDrivenSQL.translateQueryStrict` 全部保留（纯 SQL 工具、边界干净），定位论证见 [09-cross-repo-boundary.md](09-cross-repo-boundary.md)。
> 4. 配置存储格式权威规范（人 + AI agent 双读者）见 [08-data-scope-config-spec.md](08-data-scope-config-spec.md)。

## 文档导航

| 文档 | 内容 | 主要读者 |
| --- | --- | --- |
| [01-current-state.md](01-current-state.md) | 2026-08-16 现状核实稿（**历史存档**：R01–R09 已在第一阶段修复，正文保留作风险追溯依据） | 后端、安全评审 |
| [02-competitor-benchmark.md](02-competitor-benchmark.md) | 政企低代码、数据治理及 PostgreSQL/Oracle/Db2 等数据库权限产品的一手资料对标 | 产品、架构 |
| [03-recommended-design.md](03-recommended-design.md) | 推荐设计 v2（**部分存档**：行权限双层模型已被简化裁决取代，字段权限章节作为后续候选保留） | 架构、研发 |
| [04-development-plan.md](04-development-plan.md) | 第一/二阶段实施记录 + DB-GATE 结构变更门禁 + 后续候选 | 研发、项目管理 |
| [05-decision-checklist.md](05-decision-checklist.md) | 设计裁决清单 D01–D12（多数已裁决实施，D10 字段权限等待后续确认） | 决策者、全员 |
| [06-phase1-baseline.md](06-phase1-baseline.md) | 第一阶段调用面、缺陷测试和结构必要性基线（3.2 已按裁决改写） | 研发、安全评审 |
| [07-db-gate-01-row-scope-config.md](07-db-gate-01-row-scope-config.md) | 行权限结构化配置提案（**REJECTED**，存档） | 决策者、架构、研发 |
| [08-data-scope-config-spec.md](08-data-scope-config-spec.md) | **配置存储格式权威规范**（F_OPT_DATA_SCOPE / OPT_SCOPE_CODES / 表达式与锚点语法，人 + AI agent 双读者） | 研发、AI agent |
| [09-cross-repo-boundary.md](09-cross-repo-boundary.md) | centit-persistence 与 locode 的职责边界及 StrictSql 定位论证 | 架构、两仓维护者 |
| [10-phase2-org-expression-plan.md](10-phase2-org-expression-plan.md) | 第二阶段执行记录：机构表达式接驳 + 保存时编译校验 + 预设快捷模板（三项均完成） | 研发 |

## 1. 核实结论

Claude 方案的**总体方向成立**：继续复用 `DataPowerFilter`、`ParamsDrivenSQL`、组织机构引擎和 `MetaTable` / `MetaColumn`，不修改业务表结构；用语义预设降低配置门槛；把操作、行、字段权限分开。

但不能按 v0.2 的顺序直接进入“预设 + 列权限”开发。本次代码核查发现，必须先处理下列安全语义：

1. **更新校验对象不可信**：`MetadataUpdateOperation` 和 `WriteSqlOperation` 当前校验客户端提交的新对象，而不是数据库中的旧记录；归属字段还可能在字段映射前缺失。攻击者可能伪造归属字段通过校验后修改范围外记录。
2. **角色全量授权合并错误**：`RolePower` 声明“空 / `all` 表示全部”，但 DAO 只读取非空范围码。用户同时拥有全量角色和受限角色时，全量授权会被忽略。
3. **不适用表达式可能失败开放**：表达式与目标表不匹配、字段取不到或变量为空时，现有翻译 / 对象校验存在“忽略该条件，最终放行”的路径。
4. **级联数据只保护根表**：单对象查询先加载父子数据，再只校验根对象；级联更新也只在根对象层解析一次权限，子表可能泄露或被越权修改。
5. **非用户调用主体会绕过行权限**：匿名用户、API Client、定时任务并不都具备普通 `UserInfo`，而 `DataScopePowerUtil` 在无当前用户时直接视为无范围限制。
6. **GET 缓存缺少明确权限版本**：缓存键包含调用栈，通常能区分会话/用户，但没有稳定的权限指纹和策略版本；撤权后可能在 TTL 内继续返回旧结果。
7. **现代前端已有“看似可用”的预设**：permission 插件已展示“本机构 / 本机构及下级 / 本人”，但保存时只是把 `org`、`self` 或机构 ID 当作 `OPT_SCOPE_CODES` 写入，后端并没有相应策略记录，且加载链路也未完整回读 API 数据范围。这不是可交付的预设实现。
8. **底层 required 锚点还不是严格安全协议**：`ParamsDrivenSQL` 会跳过无法翻译的单条 filter；只要集合中另有一条成功，required 就不会生成 `0=1`。它还没有逐锚点覆盖报告、显式 FULL、同表多别名和参数碰撞诊断。必须在 `centit-database` 增加兼容并行的 strict API，并保证 INVALID 不返回可执行半成品，不能只在 Locode 上层补判断。

因此，推荐顺序由原来的 `P0 补漏 → P1 预设/列级 → P2 声明式` 调整为：

```text
安全语义闭环（已完成，2026-08-17，简化版）
  → 预设、校验与前端闭环（已完成，2026-08-17～18：三态授权界面 + 原子保存
    + 机构表达式 + 保存时编译校验 + 数据范围编辑界面与四预设快捷模板；解释/模拟未做）
  → 字段权限
  → REQUIRED 灰度与治理（opt-in 语义下优先级降低）
  → 关系继承、ABAC、非关系型等高级能力
```

> 2026-08-17 裁决：原第二环"行策略模型规范化"（ROW_SCOPE_CONFIG 结构化配置）已否决——四点裁定确认现有逗号契约足以表达第一阶段语义，平台不做数据库管理系统式的行权限建模。

## 2. 对原方案的确认与修订

| 原方案判断 | 核实结论 | 处理 |
| --- | --- | --- |
| 复用参数驱动 SQL 与组织机构引擎 | 正确，重写策略引擎收益低、风险高 | **保留** |
| 现有 required 锚点已经等价于失败关闭 | 不成立；部分 filter 失败会被静默跳过 | **保留语法，在 `centit-database` 新增严格结果/诊断 API** |
| 预设只是表达式的语法糖，不要求固定列名 | 正确；但必须存在可映射的业务语义列 | **保留并细化** |
| 列权限不修改业务表 | 正确 | **保留** |
| 操作 × 行 × 字段三轴分离 | 正确 | **保留** |
| `OFF / OPTIONAL / REQUIRED` 灰度 | 正确；生效模式应取最严格值，API 不得弱化表级 REQUIRED | **修订** |
| `ALL` 作为无表达式预设 | 容易把“无策略”和“全量授权”混为一谈 | **改为绑定上的显式 `FULL` 决策** |
| 字段四态 `VISIBLE/HIDDEN/READONLY/DESENSITIZE` | 把读、写、脱敏混成单轴，冲突无法稳定合并 | **改为读策略 × 创建策略 × 更新策略** |
| 写前检查提交对象即可 | 不安全，必须区分旧记录 `USING` 与新记录 `WITH CHECK` | **重做** |
| P2 自动解析 SQL 并注入 | 与“不解析任意 SQL”的平台边界冲突，方言/CTE/JOIN 风险高 | **否决任意 SQL 改写；复用 `{required ...}` 锚点** |
| 角色 × 表可替代角色 × API | 两者用途不同 | **表级作为复用基线，API 级作为细化覆盖** |
| 在 `F_OPT_DATA_SCOPE` 原地追加所有 v2 字段 | 旧表的单一 NOT NULL 表达式无法清晰承载动作和不可变 revision | **v1 表保持为迁移源；v2 使用独立策略头/版本表** |
| 行列联动 `SCOPE_CODE` | 实际是单元格级安全，会引入分页、契约和性能复杂度 | **延后** |
| Appian 已有用户模拟预览 | 本次未从可访问的一手资料确认该具体能力 | **不再作为竞品事实；仍建议作为本项目工程能力** |

## 3. 推荐目标模型

一次数据访问按以下顺序决策：

```text
调用主体（用户 / 匿名 / API Client / 任务）
  → 操作权限：能否调用 API / 执行动作（现有 RolePower）
  → 行权限：对目标表和动作解析 FULL / FILTERED / DENY
       读取：USING(当前行)
       新增：WITH CHECK(新行)
       修改：USING(旧行) AND WITH CHECK(新行)
       删除：USING(旧行)
  → 字段权限：READ(明文/脱敏/隐藏) × CREATE × UPDATE
  → 查询投影 / WHERE 下推 / 写入校验
  → 权限版本化缓存与审计
```

核心合并规则推荐为：

- 只让实际授予本 API 操作权限的角色参与数据决策；同一角色内“表级许可 AND API 级细化”，多个有效角色再用 `OR` 合并。这样 API 不能放宽表级基线，增加角色也不会削弱已有授权。
- 任一有效角色在相应许可层显式 `FULL`，表示该角色在该层不再增加过滤；FULL 仍受同角色另一层和所有强制约束限制。
- 强制约束型策略用 `AND`，即 `(FULL 或许可策略 OR) AND 所有强制约束`。
- API/目标完全没有配置行权限时放开访问；业务显式启用后才计算策略。`OFF` 不启用，`OPTIONAL` 用于迁移已存在的配置，`REQUIRED` 只能由业务设计者显式选择；配置存在但无效时拒绝。
- 字段读权限在角色间取最宽授权，但不得突破 `MetaColumn.accessType`、全局敏感规则等强制上限。

## 4. 不变的产品边界

1. **不改业务表结构**：新增的是平台权限元数据；应用 × 表安全配置中的 `ownerColumn` / `unitColumn` 只映射已有列。同一 MetaTable 可被多个应用复用，因此安全模式不直接写成跨应用全局值。
2. **不强迫业务采用“本人/部门”模型**：项目类别、金额、区域、状态等继续使用通用条件表达式。
3. **自动权限只覆盖平台理解的数据语义**：
   - `MetadataQuery` / `MetadataUpdate`：平台全自动处理；
   - 原生 SQL：必须使用 `{required table:alias}` 锚点、通过发布校验，并由 `centit-database` strict API 返回完整锚点覆盖报告；
   - 无法可靠分析的动态 SQL、存储过程和复杂跨表写：由 API 逻辑显式处理，或在 REQUIRED 模式下拒绝发布。
4. **不在本阶段引入 OPA/Cedar 等独立策略引擎**：它们适合做通用授权决策，但不能直接替代当前 SQL 谓词下推；现有内核更贴近本项目执行链路。
5. **跨仓职责分离**：Locode 计算角色、策略和 `FULL/FILTERED/DENY`；`centit-database` 只负责可靠解析/注入显式锚点并报告结果，不读取 Locode 权限表。旧参数驱动方法保留，受保护 v2 路径显式调用 strict API。

## 5. 分阶段路线图

| 阶段 | 目标 | 关键交付 | 状态 |
| --- | --- | --- | --- |
| **S0 裁决冻结** | 先把歧义变成可测试契约 | 确认清单、合并真值表、兼容策略 | 部分裁决（四点裁定 + DB-GATE-01 否决；D10 字段权限等待后续） |
| **S1 安全基线** | 修复现有路径上的越权风险 | `centit-database` strict 注入、旧值/新值写校验、失败关闭、主体与缓存修复、前端授权界面 | **完成（简化版，2026-08-17）** |
| **S2 行策略 v2** | ~~建立可查询、可迁移的规范模型~~ 已随 ROW_SCOPE_CONFIG 一并否决 | ~~应用 × 表安全基线、不可变策略版本、规范关联表、双读迁移、决策解释~~ | **取消** |
| **S3 可配置化** | 让业务人员正确使用 | 上下文变量（含机构表达式）、保存时编译校验、permission 插件编辑界面 + 预设快捷模板、原子保存 | **完成（2026-08-17～18；解释/模拟 API 未做）** |
| **S4 字段权限** | 明文/脱敏/隐藏及写权限闭环 | 查询投影 + 结果兜底、CREATE/UPDATE 校验、角色冲突规则 | 未启动（进入前确认 D10） |
| **S5 REQUIRED 灰度** | 从兼容开放迁到默认安全 | 扫描报告、发布门禁、策略版本/审计、逐表启用 REQUIRED | 未启动（opt-in 语义下优先级降低） |
| **S6 高级能力** | 按真实需求扩展 | 父子继承、标签/ABAC、单元格级、ES/Redis/HTTP 适配 | 未启动 |

详细任务和验收见 [04-development-plan.md](04-development-plan.md)。

## 6. 逐条确认方式

按 [05-decision-checklist.md](05-decision-checklist.md) 的 `D01 → D12` 顺序确认。已裁决项的状态直接见 05 文档；第一阶段实施基于 D01（自动执行边界）、D04（opt-in 未配置=放开）、以及 2026-08-17 的四点裁定。剩余未裁决项（字段权限、REQUIRED 灰度等）在进入 S4/S5 前确认即可。
