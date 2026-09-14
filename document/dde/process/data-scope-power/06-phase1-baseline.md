# 06 · 第一阶段 P1-0 基线与结构必要性结论

> 状态：**已被简化裁决取代（2026-08-17）**——第 3.2 节"当前结构无法可靠表达"的六点经用户逐条裁定后不成立，第 5 节 `ROW_SCOPE_CONFIG` 结构变更方案已否决（见 [07-db-gate-01-row-scope-config.md](07-db-gate-01-row-scope-config.md) 头部 REJECTED 说明）。第一阶段按**零 DDL 简化契约**实施完成，权威规范见 [08-data-scope-config-spec.md](08-data-scope-config-spec.md)。本文其余章节（调用面清单、缺陷基线）作为历史调研记录保留。
> 核实日期：2026-08-16
> 范围：只读核实、测试基线和结构方案；未修改 Locode 平台正式表结构，未改变生产行权限行为

> 产品语义：数据范围权限为业务可选能力。业务/API 完全未配置时放开访问；平台不默认启用 REQUIRED。配置存在但内容无效时才失败关闭。

## 1. 仓库与依赖基线

| 项目 | 分支 | 核实时 commit | Java 基线 |
| --- | --- | --- | --- |
| Locode | `master` | `3c517b101eccb974b84108daae607efdc54ce1d4` | Java 17 |
| `centit-persistence` | `jdk17` | `679bac068ec2d625c85f8b087dc67ef9ee6d1c04` | Java 17 |

Locode 通过 `locode-platform-adaptor` 使用 `com.centit.support:centit-database:JDK17-SNAPSHOT`。分支名和版本名中的 `JDK17` 不改变本次 Java 17 编译基线。

## 2. 生产调用面清单

| 调用面 | 当前行权限入口 | 已确认问题 | 第一阶段批次 |
| --- | --- | --- | --- |
| `MetadataQueryOperation.list` | 仅有 `currentUser` 时编译 `extFilter` | 无用户直接跳过；N/A/INVALID 没有显式状态 | P1-1、P1-3 |
| `MetadataQueryOperation.get` | 完整加载后只校验根对象 | 引用和子集合已加载且未逐表过滤 | P1-3 |
| `MetadataUpdateOperation` | 对请求对象调用 `checkObject` | UPDATE/DELETE 未读取可信旧行；级联子对象未逐表校验 | P1-4 |
| `QuerySqlOperation` | `{table:alias}` 锚点注入 | 漏锚点、部分编译、同表多别名和参数碰撞无完整报告 | P1-2、P1-3 |
| `RunSqlOperation` | 对通用执行 SQL 使用同一翻译入口 | SELECT/INSERT/UPDATE/DELETE/MERGE 未区分 USING/WITH CHECK 能力 | P1-2～P1-4 |
| `WriteSqlOperation` | `fieldMap` 前校验请求 Map | 字段名可能不匹配；UPDATE/MERGE 未取旧行和最终新行 | P1-4 |
| HTTP 用户 | `SESSION_DATA_TAG -> UserInfo` | 普通用户路径存在，但仍受其他决策缺陷影响 | P1-1 |
| 匿名 HTTP | 无 `UserInfo` | 操作权限可放行匿名角色，行权限却直接跳过 | P1-1 |
| API Client | 已验证 `ApiClientPrincipal.roleCode` | principal 没有进入 `DataOptContext` 的行权限主体 | P1-1 |
| JOB | 人工构造 `taskAgent` | 没有可验证的服务账号/角色语义 | P1-1 |
| `directCallApi` | 新建空 `DataOptContext` | 内部调用没有显式主体，直接绕过 | P1-1 |
| GET 结果缓存 | key=`API + 参数` | 没有主体、角色、机构或策略版本，撤权后可继续命中 | P1-5 |
| permission 插件 | `mode -> OPT_SCOPE_CODES` 字符串 | `org/self/custom` 并非真实 scope，`all` 还会编码为空 | P1-5 |

当前只有上述五类关系型 DDE 算子进入第一阶段。ES、Redis、HTTP 数据源不在第一阶段执行面内。

## 3. 当前数据结构能表达什么

### 3.1 可以继续复用

- `F_OPT_DATA_SCOPE` 可以继续保存通用条件表达式；表达式本身能组合类别、金额、区域、人员、机构等任意业务条件；
- `F_ROLE_POWER` 已经表达角色对 API 的操作权限；
- `OPT_SCOPE_CODES` 能表达同一角色/API 下多个旧 scope code；
- `F_OPT_API_INFO.DATA_OPT_DESC_JSON` 已保存节点、表、动作和关系配置，可以承载节点级 `OFF/OPTIONAL/REQUIRED` 声明；
- `F_OPT_API_INFO.SCHEMA_PROPS/EXT_PROPS` 有完整的草稿发布复制链，但不应把角色授权事实放入 API 自身 JSON；
- `F_API_CLIENT.BOUND_ROLE_CODE` 已能提供 API Client 的有效角色；JOB 和内部调用可通过现有 API 扩展 JSON 配置服务账号，无需为主体单独新建表。

因此下列修复不依赖平台 DDL：

- `DataPowerFilter` 的 N/A/INVALID 失败关闭；
- `ParamsDrivenSQL` strict 注入、锚点和参数碰撞报告；
- 可信旧行/最终新行校验；
- 关系查询/写入逐表守卫；
- API Client、匿名、JOB、内部调用主体解析；
- 受保护 API 暂停共享缓存；
- 表达式校验、基础 explain 和结构化日志。

### 3.2 原判"当前结构无法可靠表达"——已被 2026-08-17 用户裁决推翻

> 原文本断言 `OPT_SCOPE_CODES` 逗号列表无法表达六种语义，进而推出需要 `ROW_SCOPE_CONFIG` 结构变更。用户逐条裁定后结论反转，本节按裁决改写；原文六点以引用块保留在下方供追溯。

**用户四点裁定**：

1. **多表"表 A 全量、表 B 过滤"**——现有契约已能表达：表达式的 `[表.字段]` 已关联具体表，不为表 A 配置/写锚点即全量，strict 的"表不匹配跳过"语义天然支持。无需目标表列。
2. **同一表 SELECT 可见、UPDATE 受另一范围限制**——不需要。平台是低代码研发工具而非数据库管理系统，同表分动作范围应拆成不同 API；同 API 内同表不同范围无业务意义。无需动作列。
3. **漏配与显式 FULL 不区分**——不需要。数据范围是 opt-in 能力，未配置 = 放开；配置正确性由保存时校验（scope code 存在性）与测试用例保证，不需要 `NOT_CONFIGURED`/FULL 的持久化区别。
4. **关系子表逐表守卫**——不需要。级联查询/更新继承主表（只校验根对象）；非级联场景各自建 API 与数据范围。

<details><summary>原文六点（已否决，仅存档）</summary>

> 1. 同一 API 中，角色对表 A 为 FULL、对表 B 为 FILTERED；
> 2. 同一表 SELECT 可见、UPDATE 受另一范围限制；
> 3. 多表/关系 API 中某张表明确 FULL，而不是因为没有适用表达式被误放行；
> 4. `NOT_CONFIGURED`、空绑定、显式 FULL、显式 DENY 和无效 scope 引用的持久化区别；
> 5. 原子保存和完整回读"角色 × API × 表 × 动作"的结构化配置；
> 6. 配置期证明每个 REQUIRED 目标均有明确决定。

</details>

## 4. 已知缺陷测试基线

### 4.1 决策和表达式

| 编号 | 场景 | 当前风险 | 目标结果 |
| --- | --- | --- | --- |
| C01 | 单角色 `all` | DAO 会跳过/压平 | FULL |
| C02 | FILTER A + FILTER B | 只保留表达式列表 | A OR B，保留来源 |
| C03 | FULL + FILTER A | FULL 事实丢失 | FULL |
| C04 | 角色无关但用户拥有 | 可能参与范围查询 | 不参与当前 API 决策 |
| C05 | scope code 不存在 | 查询结果为空后可能全量 | INVALID / 拒绝 |
| C06 | 表不匹配，所有条件 N/A | `checkObject` 当前返回 true | INVALID 或 NOT_APPLICABLE 后由目标模式拒绝 |
| C07 | 字段/变量缺失 | 可能跳过或产生 N/A | INVALID / 拒绝 |
| C08 | 空集合 IN | 翻译边界不稳定 | 安全 FALSE |
| C09 | 无主体且完全未配置行权限 | 当前返回无过滤 | 保持放开 |
| C10 | 无主体但 API 已显式配置行权限 | 当前仍返回无过滤 | 拒绝或使用经验证的匿名/API Client/JOB/内部主体 |

已增加 `DataPowerFilterSecurityBaselineTest`，用自动化断言固定 R03 当前“全部 N/A 最终放行”的可重复事实；P1-1 修复时将把该断言翻转为目标安全契约，并补齐上述真值表。

### 4.2 SQL strict

- 单 filter 成功、未知列、缺变量；
- 多 filter 全成功、部分成功/部分失败；
- required 锚点无决定、显式 FULL、显式 DENY；
- 同表自连接、多表、多锚点、参数重名；
- 空 IN、未闭合 `{}`/`[]`、错误 query block；
- JOIN ON/HAVING/投影/排序/注释/字符串中的伪锚点；
- OUTER JOIN 可空侧；
- SELECT/DELETE 可支持边界与 INSERT/UPDATE/MERGE 写守卫边界。

### 4.3 USING/WITH CHECK

| 动作 | 可信输入 | 攻击用例 |
| --- | --- | --- |
| SELECT | 当前数据库行 | 关系子表绕过、漏锚点 |
| INSERT | 服务端最终新行 | 请求字段映射前缺失归属字段 |
| UPDATE | 数据库旧行 + 最终新行 | 范围内 owner + 范围外主键；迁出/迁入 |
| DELETE | 数据库旧行 | 伪造请求 owner 删除范围外记录 |
| MERGE | 存在走 UPDATE，不存在走 INSERT | 通过主键存在性切换绕过 |

## 5. P1-0 结构结论（已否决，2026-08-17）

> 原推荐方案（`F_ROLE_POWER` 新增 `ROW_SCOPE_CONFIG` LONGTEXT JSON 列）连同备选方案（两张规范化绑定表）一并否决：前提（3.2 六点）不成立，结构变更失去必要性。实际实施为**零 DDL**：`F_OPT_DATA_SCOPE` + `F_ROLE_POWER.OPT_SCOPE_CODES` 原表原列，语义契约见 [08-data-scope-config-spec.md](08-data-scope-config-spec.md)。详细否决理由见 [07-db-gate-01-row-scope-config.md](07-db-gate-01-row-scope-config.md) 头部。

## 6. P1-0 验收（历史记录）

- [x] 两仓分支、commit、Java 和依赖坐标已记录；
- [x] 五类算子、五类主体、关系和缓存调用面已归类；
- [x] R01～R07、R09 已映射到实施批次和测试场景；
- [x] 已区分现有结构可复用能力与无法表达的目标语义（后被 3.2 裁决推翻）；
- [x] 已形成结构变更的推荐、备选和无 DDL 对比（推荐与备选均被否决，实际走零 DDL）；
- [x] 未修改 Locode 平台正式表结构；
- ~~用户确认 `DB-GATE-01`~~ → 用户裁决否决结构变更，`DB-GATE-01` 关闭为 REJECTED。
