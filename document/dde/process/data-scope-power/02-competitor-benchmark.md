# 02 · 竞品核实：企业应用、数据库与数据治理产品

> 状态：v0.4 核实稿
> 核实日期：2026-08-16
> 方法：优先采用产品官方文档，只把可由一手资料确认的能力写成“竞品事实”；由事实推导出的 Locode 取舍单独标为“设计启示”。

## 1. 为什么调整上一版对标

上一版覆盖面较广，但混合了第三方文章、产品旧版本说明和无法稳定访问的页面，也把部分产品的查询过滤能力外推成了完整写权限。此稿不追求产品数量，而是选取十一个有代表性且能用官方资料交叉验证的模型：

- 数据库语义与政企数据安全基准：PostgreSQL、Oracle VPD、IBM Db2 RCAC；
- 政企/企业应用：Salesforce、Microsoft Dataverse；
- 数据平台与治理：Snowflake、Databricks、AWS Lake Formation、Apache Ranger、Trino；
- 低代码：Mendix。

Appian 页面在本次检索中未取得可核验的官方正文，因此删除“Appian 已内置用户模拟预览”的确定性归因。模拟/解释能力仍值得做，但它是本项目的工程建议，不以该竞品事实作为前提。

## 2. 横向结论

| 产品 | 行级模型 | 字段/列模型 | 写操作边界 | 无匹配/基线 | 对 Locode 最有价值的部分 |
| --- | --- | --- | --- | --- | --- |
| PostgreSQL RLS | 表上按命令和角色挂策略 | 与列权限分层 | `USING` + `WITH CHECK` 完整区分旧行/新行 | 启用 RLS 后无策略默认拒绝 | 行策略语义和合并规则的基准 |
| Oracle VPD | 策略函数在解析时生成动态谓词，可按语句类型绑定 | 可按安全相关列触发；可对 SELECT 返回 NULL/掩码效果 | `update_check` 可检查 INSERT/UPDATE 后的值 | 多策略谓词取 AND；空谓词表示本策略不限制 | 动态注入、动作边界、写后检查与缓存失效 |
| IBM Db2 RCAC | 表级 row permission，用 SQL search condition 定义可访问行 | 独立 column mask，用 CASE 返回明文/替代值/NULL | 官方对标页强调数据中心化执行，本稿不外推未核实写细节 | 激活后对各种 SQL 访问生效；普通 DATAACCESS 不自动豁免 | 行/列规则分离、显式激活、不可隐式绕过 |
| Salesforce | OWD + 角色层级 + 共享 | Field-Level Security | 对象权限与记录共享共同作用 | 先设最小 OWD，再扩大共享 | 基线、层级、关系继承 |
| Microsoft Dataverse | 机构、角色、团队、所有权、共享、层级 | 列安全分 Create/Update/Read | 权限按操作和访问深度拆分 | 由安全角色和记录归属建立基线 | 主体模型与字段三轴 |
| Snowflake | 表/视图 Row Access Policy | Masking Policy | 官方明确行策略不阻止插入，也不阻止对已可见行更新/删除 | 面向查询时可见性 | 映射表、查询时掩码；不可照搬写安全 |
| Databricks Unity Catalog | 表级 row filter；ABAC 可按治理标签覆盖 | column mask | 本轮只把它作为读取/治理模型参考 | 治理对象层级与标签 | 远期标签化、规模化管理 |
| AWS Lake Formation | 行、列、单元格 Data Filter | 列包含/排除和 cell filter | 官方限定数据过滤用于 SELECT | 授权时绑定过滤器 | 单元格能力的复杂度和适用边界 |
| Apache Ranger | 用户/组/角色策略，经插件执行 row filter | data masking | 能力取决于具体服务插件 | 集中式策略与审计 | 策略生命周期和审计闭环 |
| Trino file access control | 表规则可带 filter | 列 allow/mask | 主要是查询访问控制 | 规则有顺序，未匹配拒绝 | 发布校验和默认拒绝；不照搬首条匹配合并 |
| Mendix | Entity access rule + XPath constraint | member None/Read/Read+Write | 创建不应用 XPath 约束，删除应用 | 模块角色访问规则 | 预设语法糖与写入非对称警示 |

跨产品最稳定的共识不是某一组“本人/本部门”枚举，而是：

1. 操作、行、字段是不同决策维度；
2. 默认基线和例外授权要有明确顺序；
3. 多主体、多角色的合并语义必须可解释；
4. 读取过滤不能自动等价为写入保护；
5. 字段的读取、创建和更新至少需要分开；
6. 大规模治理最终需要元数据、标签、版本和审计，而不只是散落的表达式。

Oracle 和 Db2 还共同说明：成熟实现会把安全规则挂到稳定对象/语句边界上，由统一执行层应用；它们不是“遇到某个 API 临时拼一段字符串”。Locode 不采用单一数据库特性，但 `centit-database` strict 注入报告和发布/运行时共用解析器正是在平台层复现这一可靠性。

## 3. 数据库语义与政企数据安全基准

### 3.1 PostgreSQL Row-Level Security（RLS）

PostgreSQL 官方 RLS 文档确认了四项关键行为：

- 表启用 Row Security 后，如果没有适用策略，采用 default-deny；
- 策略可以按 `SELECT / INSERT / UPDATE / DELETE / ALL` 和角色设置；
- `USING` 决定哪些现有行可见、可被选中或修改，`WITH CHECK` 决定新增或更新后的行是否允许存在；
- permissive 策略用 `OR` 合并，restrictive 策略用 `AND` 合并。

按动作展开：

| 动作 | 旧/当前行 | 新/最终行 |
| --- | --- | --- |
| SELECT | `USING` | — |
| INSERT | — | `WITH CHECK` |
| UPDATE | `USING` | `WITH CHECK` |
| DELETE | `USING` | — |

设计启示：这比“把同一表达式对提交对象算一次”严格得多，也恰好解释了 Locode 当前 UPDATE/DELETE 漏洞。推荐采用同样的动作语义，但不依赖具体业务数据库开启原生 RLS，因为 Locode 需要跨数据源、跨租户配置并在 DDE 运行时解释策略。

还需要注意 PostgreSQL 的表所有者、超级用户和 `BYPASSRLS` 等绕过机制是数据库运维语义，不应原样映射成平台普通角色的隐式绕过。Locode 的全量授权应是可审计的显式 `FULL`。

官方资料：[PostgreSQL Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)

### 3.2 Oracle Virtual Private Database（VPD）

Oracle 官方 `DBMS_RLS` 文档确认：VPD 的策略函数在 SQL 解析时生成动态谓词，数据库把受保护对象视为带该谓词的临时视图；策略可指定 `SELECT / INSERT / UPDATE / DELETE` 等语句类型。对 INSERT/UPDATE，`update_check=true` 会对写入后的值重新检查策略。相同对象上的多个 VPD 策略谓词组合效果为 `AND`；策略函数返回空谓词则表示该策略对当前主体不增加限制。

设计启示：

- 现有 `{required ...}` 的方向成立：受控挂载点比尝试任意 SQL 文本改写更可靠；
- 但挂载点必须知道动作、完整编译状态和来源，不能把部分失败的集合当成成功；
- UPDATE 只限制旧行不够，必须校验最终新值，这再次支持 `USING + WITH CHECK`；
- Oracle 还提供 policy refresh 使相关缓存语句重新解析，侧面支持 Locode 将权限版本纳入缓存失效，而非只依赖 TTL。

Oracle 属于单数据库内核执行，Locode 是多数据源平台，因此不直接采用 VPD；借鉴的是动作化谓词、写后检查、统一执行入口和显式刷新语义。

官方资料：

- [Oracle Virtual Private Database](https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/using-oracle-vpd-to-control-data-access.html)
- [Oracle DBMS_RLS](https://docs.oracle.com/en/database/oracle/oracle-database/19/arpls/DBMS_RLS.html)

### 3.3 IBM Db2 Row and Column Access Control（RCAC）

Db2 RCAC 是表数据之外的一层细粒度控制，补充传统表权限。官方文档明确把规则拆为两套：row permission 用 SQL search condition 描述用户可访问的行，column mask 用 SQL CASE 表达式决定列返回原值、替代值或 NULL。规则在表上显式激活；激活后，不论应用、临时查询工具还是报表如何通过 SQL 访问表都受到约束。普通 `DATAACCESS` 高权限也不会天然绕过，只有安全管理员管理规则。

官方医疗示例还把“本人、医生负责的患者、若干角色全量”写在同一个可解释的 OR 条件中，并把账户余额、SSN、药房信息分别做列掩码。这与本项目“许可并集 + 显式 FULL + 独立字段读策略”的方向一致。

设计启示：

- 表级安全基线和显式启用状态是必要治理对象，不能只在每个 API 上重复配置；
- 行规则与列掩码应分开建模，但在一次访问中共同生效；
- FULL 必须来自可审计规则，而不是因调用者权限高或配置为空就隐式绕过；
- Db2 的数据中心化执行依赖数据库内核，Locode 则需要确保所有受保护算子和 strict 锚点都经过统一守卫，不能宣称对任意绕开平台的 SQL 自动生效。

官方资料：

- [IBM Db2 RCAC overview](https://www.ibm.com/docs/en/db2/11.5.x?topic=security-row-column-access-control-rcac)
- [IBM Db2 RCAC rules](https://www.ibm.com/docs/en/db2/11.5.x?topic=rcac-row-column-access-control-rules)
- [IBM Db2 row permission example](https://www.ibm.com/docs/en/db2/11.5.x?topic=control-row-permissions)
- [IBM Db2 column mask example](https://www.ibm.com/docs/en/db2/11.5.x?topic=control-column-masks)

## 4. 企业应用产品：基线、组织与共享

### 4.1 Salesforce

Salesforce 的记录访问以 Organization-Wide Defaults（OWD）建立最小基线，再由角色层级、共享规则和手工共享等机制扩大访问。字段安全独立于记录共享；部分对象还支持由父对象控制访问。

设计启示：

- “先有基线，再逐层扩大”比“找不到表达式就全量”更易治理；
- 父子继承是显式关系语义，不应因为查询返回了子对象就自动推定；
- 所有权/共享模型适合记录型应用，但不是项目金额、区域、状态等通用条件的替代品。

Locode 应借鉴分层思路，但不能强迫业务表拥有固定 owner 列。`ownerColumn` 只能是对已有业务列的元数据映射，未映射时继续使用通用表达式。

官方资料：[Salesforce Trailhead — Control Access to Records](https://trailhead.salesforce.com/content/learn/modules/data_security/data_security_records)

### 4.2 Microsoft Dataverse

Dataverse 将业务单元、安全角色、团队、记录所有者、共享和层级安全组合起来；记录权限带有 User、Business Unit、Parent:Child Business Units、Organization 等访问深度。列安全配置独立于记录权限，并分别控制 Read、Create、Update。

设计启示：

- USER、团队/机构、角色都可能影响决策，不能把主体简化为一个普通用户编码；
- 多机构任职、管理层级和直接共享是不同关系，必须明确当前机构/主机构/全部任职机构的含义；
- 字段权限应拆成 `READ × CREATE × UPDATE`，而不是把“隐藏、只读、脱敏”塞进一个互斥枚举。

官方资料：

- [Microsoft Dataverse security concepts](https://learn.microsoft.com/en-us/power-platform/admin/wp-security-cds)
- [Hierarchy security](https://learn.microsoft.com/en-us/power-platform/admin/hierarchy-security)

## 5. 数据平台与治理产品：过滤、掩码与规模化管理

### 5.1 Snowflake

Snowflake 的 Row Access Policy 是返回布尔值的策略对象，可绑定到表或视图列，也可查询映射表后按当前上下文决定行可见性。Dynamic Data Masking/列级安全在查询时对列值应用掩码。

最关键的适用边界是：官方明确 Row Access Policy 用于查询结果的行可见性，它不阻止插入，也不阻止对已经可见行的更新或删除。因此它能证明“策略对象 + 映射表 + 查询时下推”是成熟模式，却不能证明 Locode 只做查询过滤就完成写安全。

设计启示：

- 表级策略可成为跨 API 的复用基线；
- 掩码应与行过滤独立；
- 写权限仍必须单独实现 `USING / WITH CHECK`。

官方资料：

- [Snowflake row access policies](https://docs.snowflake.com/en/user-guide/security-row-intro)
- [Snowflake column-level security](https://docs.snowflake.com/en/user-guide/security-column-intro)

### 5.2 Databricks Unity Catalog

Databricks 支持在表上应用 row filter、在列上应用 column mask。ABAC 则以 governed tags 和目录/模式/表层级的策略降低逐表配置成本。

设计启示：标签化策略适合数百张表、跨模块治理，但需要先解决标签权威来源、策略冲突、继承、发布和审计。Locode 首期只有少量范围记录和 API 绑定，直接引入 ABAC 会把治理问题提前；应先建立稳定的表级策略与决策解释，在 S6 再评估标签。

官方资料：

- [Databricks row filters and column masks](https://docs.databricks.com/en/tables/row-and-column-filters.html)
- [Unity Catalog ABAC](https://docs.databricks.com/aws/en/data-governance/unity-catalog/abac/)

### 5.3 AWS Lake Formation

Lake Formation 的 Data Filters 可同时选择列并设置行过滤表达式，也能表达行列交叉的 cell-level filtering。官方文档同时明确，这类数据过滤权限适用于 `SELECT`。

设计启示：行列联动不是普通字段权限，而是单元格级策略。它会影响投影、聚合、分页、缓存和结果契约，不能只给字段表增加一个 `SCOPE_CODE` 就宣称完成。除非出现明确业务需求，应放在角色字段权限闭环之后。

官方资料：[AWS Lake Formation data filtering](https://docs.aws.amazon.com/lake-formation/latest/dg/data-filtering.html)

### 5.4 Apache Ranger

Ranger 的策略模型围绕资源、用户/组/角色、访问类型、条件和例外组织，并通过服务插件执行。支持相应插件的服务可以提供 row-level filter、data masking，并把访问审计集中到治理面。

设计启示：Ranger 值得借鉴的是“统一策略元数据—插件执行—审计”的闭环，而不是再为 Locode 引入一个平行策略中心。Locode 已经有表达式和算子注入层，短期应增加版本、解释和审计；不同数据源的执行适配可在以后按插件式接口扩展。

官方资料：[Apache Ranger policy model](https://ranger.apache.org/blogs/policy_model.html)

### 5.5 Trino

Trino 的 file-based access control 可在表规则中配置行过滤表达式和列掩码。规则按配置顺序匹配，未匹配时拒绝。这适合单一集中配置文件，但“首条匹配”会使结果依赖规则顺序。

设计启示：Locode 的用户经常同时拥有多个业务角色，沿用首条匹配会让角色授予顺序改变权限结果。应保留 RBAC 的授权并集，并把强制约束单独 `AND`；可借鉴的是无匹配拒绝和配置发布前检查。

官方资料：[Trino file system access control](https://trino.io/docs/current/security/file-system-access-control.html)

## 6. Mendix：低代码表达式与写入边界

Mendix 的 Entity Access Rule 按模块角色设置 XPath 约束，并给成员（字段/关联）配置 None、Read、Read and write。Owner 快捷配置依赖实体启用并存储 owner 信息，不是无需数据字段的魔法能力。

官方文档还指出，创建对象时不应用 XPath constraint，而删除对象时会应用。这再次说明，查询/删除范围与创建后新行合法性不是同一个检查。

设计启示：

- “本人”等预设只能在目标表存在并映射相应业务语义列时开放；
- 预设应编译为通用策略，表达式仍是复杂业务的逃生口；
- Locode 不能复刻 Mendix 的创建例外，否则会留下把数据写入任意归属范围的漏洞，应显式增加 `WITH CHECK`。

官方资料：[Mendix access rules](https://docs.mendix.com/refguide/access-rules/)

## 7. 哪些做法不能直接照搬

| 外部做法 | 不直接照搬的原因 | Locode 处理 |
| --- | --- | --- |
| 数据库原生 RLS | 多数据源、平台元数据和 DDE 执行链无法保证所有数据库均支持且配置一致 | 借用语义，在平台层编译和校验 |
| Oracle VPD / Db2 RCAC 的透明全 SQL 执行 | 依赖规则安装在每个真实数据库对象上；Locode 还允许动态数据源和平台外访问 | 平台只承诺受控算子与显式 strict 锚点，不虚称数据库级全覆盖 |
| Snowflake/Lake Formation 查询过滤 | 只覆盖 SELECT 或结果可见性 | 单独实现写入 `USING / WITH CHECK` |
| Salesforce/Mendix 固定 owner 能力 | 依赖产品控制的数据模型或内置 owner 存储 | 只映射已有列，不修改业务表 |
| Trino 首条匹配 | 多角色结果依赖顺序，不符合现有 RBAC 直觉 | 许可 OR、强制 AND、显式 FULL |
| 单元格过滤 | 性能和契约复杂度远高于普通列隐藏/脱敏 | 延后到 S6 |
| 直接引入 ABAC/独立策略引擎 | 当前策略数量和执行面不足以抵消治理与集成成本 | 先完成表级策略、版本和解释 |

## 8. 对 Claude 原方案的确认与修订依据

| 原方案内容 | 竞品核实后的结论 | 理由 |
| --- | --- | --- |
| 行、字段、操作三轴分离 | 保留 | Dataverse、Salesforce、Ranger 等均体现分层 |
| 预设 + 自定义表达式 | 保留 | Mendix Owner/XPath 证明二者可并存 |
| 默认安全开关 | 保留并细化为资源模式 | PostgreSQL 无策略默认拒绝；存量又需要兼容迁移 |
| 多范围 OR | 保留为许可策略规则 | PostgreSQL permissive OR；符合多角色授权并集 |
| 所有规则统一 OR | 修订 | restrictive/强制约束需要 AND |
| `ALL` 是空表达式 | 修订为显式 FULL | 空值必须与未配置、失败区分 |
| 字段四态 | 修订为 READ/CREATE/UPDATE | Dataverse 明确按三种动作拆分；掩码只属于 READ |
| 提交对象写前校验 | 修订为旧行/新行双校验 | PostgreSQL `USING / WITH CHECK` 与 Oracle `update_check` 均证明新值需独立验证 |
| 任意 SQL 自动改写 | 不采用 | 数据平台过滤依赖受控 SQL/引擎；Locode 无法安全覆盖任意方言和动态 SQL |
| 行列联动首期实现 | 延后 | Lake Formation 显示其本质是 cell-level filtering |
| 模拟预览归因于 Appian | 删除竞品归因，保留产品建议 | 一手资料未能核验，但解释/模拟本身仍有工程价值 |

## 9. 最终设计原则

竞品对标最终收敛为十条可执行原则：

1. 表级策略是复用基线，API 级绑定是上下文细化；
2. 许可策略 OR，强制约束 AND，显式 FULL 只跳过许可过滤、不跳过强制约束；
3. `REQUIRED` 下没有适用策略或无法编译必须拒绝；
4. SELECT/INSERT/UPDATE/DELETE 分别采用 `USING / WITH CHECK`；
5. 字段 READ、CREATE、UPDATE 分轴，脱敏是 READ 的一种结果；
6. 角色字段权限不得突破 `MetaColumn` 全局上限和敏感规则；
7. 预设不约束业务表，只在已有列完成语义映射时可用；
8. 原生 SQL 使用显式 required 锚点、strict 完整性报告和发布门禁，不自动重写任意 SQL；
9. 策略必须可验证、可解释、可版本化、可审计；
10. ABAC、单元格和非关系型适配在核心语义稳定后再扩展。

这些原则在 [03-recommended-design.md](03-recommended-design.md) 中转化为具体数据模型与运行时契约。
