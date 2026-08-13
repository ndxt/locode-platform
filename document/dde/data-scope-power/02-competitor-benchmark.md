# 02 · 竞品对标与差距分析

> 本文调研主流产品的数据范围/数据权限能力，归纳设计模式，并逐维度对比 locode 现状，为推荐方案提供依据。
> 调研覆盖**五大流派 + 七款低代码平台**。

## 1. 五大权限流派

主流产品的数据权限可归为五类，各有适用场景：

| 流派 | 代表产品 | 核心机制 | 与 locode 的相关性 |
| --- | --- | --- | --- |
| **A. 共享/所有权模型** | Salesforce | OWD 基线 + 角色层级继承 + 共享规则扩展 + 字段级 | 高（企业 SaaS 标杆） |
| **B. 策略过滤模型** | Apache Ranger、阿里 DataWorks、MaxCompute | 基于 policy 的行级 WHERE 过滤 + 列级脱敏 | 高（与 locode 机制最像） |
| **C. 数据库行级安全** | PostgreSQL RLS、Oracle VPD | 声明式 policy / 过程式函数追加 WHERE | 中（底层数据库能力） |
| **D. ACL 模型** | ServiceNow | 表级 + 字段级 ACL，操作粒度 read/write/create/delete | 中（细粒度参考） |
| **E. 低代码预设模型** | 钉钉宜搭、简道云、明道云、腾讯微搭、Mendix、Appian | 预设范围枚举 + 规则表达式 + 组织树 | **最高**（同赛道直接对标） |

## 2. 各流派核心模型速写

### 流派 A — Salesforce（共享/所有权）

自顶向下"先收紧再放开"的五层模型：

1. **OWD（Organization-Wide Defaults）**：最严基线（Private / Public Read-Only / Public Read/Write）；
2. **Role Hierarchy**：上级自动继承下级可见记录（仅在 OWD 为 Private/Read-Only 时生效）；
3. **Sharing Rules**：基于所有权或**条件**例外扩展访问（例外型，非限制型）；
4. **Manual Sharing**：记录所有者手工共享；
5. **Field-Level Security（FLS）**：字段级可见/可编辑，独立于记录访问。

> 启示：**默认收紧 + 逐层放开**是安全最佳实践；**角色层级继承**与 locode 的机构层级天然契合；FLS 是列级权限的标杆。

来源：[Trailhead: Record Access Control](https://trailhead.salesforce.com/content/learn/modules/data_security/data_security_records)｜[Salesforce Help: Sharing Model](https://help.salesforce.com/articleView?id=managing_the_sharing_model.htm)

### 流派 B — Apache Ranger / 阿里 DataWorks（策略过滤）

- **Apache Ranger**：在 Ranger Admin UI 配置 policy，按用户/组/角色绑定：
  - **Row-Level Filter**：policy 中的 WHERE 条件限制可见行；
  - **Column Masking**：对敏感列做脱敏（部分截断 / 哈希 / 日期等）。
- **阿里 DataWorks / MaxCompute**：RBAC 角色映射 + 数据集行级权限（选**受控字段**多选 + 行级过滤规则）+ DLF 字段级权限 + 申请/审批/审计闭环。
- **网易数帆 / 腾讯云 BI / AWS Lake Formation**：行列双粒度，过滤条件下推引擎。

> 启示：locode 的 `F_OPT_DATA_SCOPE` 机制本质就是流派 B。**Ranger 的列级脱敏、DataWorks 的受控字段 + 审批审计闭环**是 locode 可直接借鉴的增强方向。Ranger policy 与 locode 的"角色×API 绑定 + filterCondition"几乎同构。

来源：[Cloudera: Ranger Row-level Filtering](https://docs.cloudera.com/runtime/7.3.1/security-ranger-authorization/topics/security-ranger-row-level-filtering-and-column-masking-in-hive.html)｜[MaxCompute 行级访问控制](https://www.alibabacloud.com/zh/maxcompute/user-guide/row-level-access-control)｜[DataWorks 行级权限设置](https://help.aliyun.com/zh/document_detail/177481.html)｜[腾讯云 BI 行列权限](https://cloud.tencent.com/document/product/590/86409)

### 流派 C — PostgreSQL RLS / Oracle VPD（数据库行级安全）

| | PostgreSQL RLS | Oracle VPD |
| --- | --- | --- |
| 机制 | 声明式 `CREATE POLICY` | 过程式 PL/SQL 函数 |
| 工作方式 | 查询时逐行求值谓词 | 解析时函数动态追加 WHERE |
| 易用性 | 简单透明 | 强大但门槛高 |
| 列级 | 有限（独立 grant/policy） | 内建列级 policy |

> 启示：locode 的参数驱动 SQL 锚点机制介于两者之间——比 RLS 声明式更灵活（可插锚点），比 VPD 过程式更透明（表达式而非函数）。**但缺少 RLS 那种"表级自动生效"的声明式能力**——这正是方案要补的"声明式数据范围"。

来源：[HexaCluster: Oracle vs PostgreSQL RLS](https://hexacluster.ai/blog/row-level-and-column-level-security-oracle-vs-postgresql)｜[PostgreSQL Wiki: Row-security](https://wiki.postgresql.org/wiki/Row-security)

### 流派 D — ServiceNow（ACL）

- **表级 ACL** 控制整行访问，**字段级 ACL** 控制字段访问；
- 用户必须**同时通过**表级和字段级 ACL 才能访问某字段（表级失败 → 整行不可见）；
- 操作粒度：`read / write / create / delete / report_on`；
- ACL 可含**脚本 + 条件**（记录状态、用户角色）实现行级逻辑。

> 启示：**表级 + 字段级双层 AND 校验**模型清晰；**操作粒度细分**（read/write/create/delete 分开）值得 locode 在列级权限设计时参考。

来源：[ServiceNow: Explore ACL](https://www.servicenow.com/docs/r/platform-security/access-control/exploring-access-control-list.html)｜[ServiceNow: ACL Rule Types](https://www.servicenow.com/docs/r/platform-security/access-control/acl-rule-types.html)

## 3. 低代码平台对标（流派 E，同赛道）

这是与 locode 最直接的对标。下表按六维度横向对比：

| 产品 | 行级范围 | 列级 | 预设范围 | 绑定主体 | 组织树依赖 |
| --- | --- | --- | --- | --- | --- |
| **钉钉宜搭** | 权限组 + 数据过滤（等于/包含/属于） | 字段可见/可编辑 | 预置 3 组（本人/全员/管理员） | 成员/部门 | 强（支持下钻） |
| **简道云** | 数据权限维度（条件过滤） | 字段权限（可见/可编辑） | 5 个预定义组 | 成员/部门 + 独立角色 | 强（递归下钻） |
| **明道云** | 记录范围（全部/仅本人/用户加入的） | 字段权限 + 按钮权限 | 3 种语义预设 | 角色（RBAC）+ 权限标签 | 部分（经控件/标签） |
| **腾讯微搭** | 行权限（**8 种预设**） | 列权限（无权/仅查看/可编辑） | **最齐全** | 角色（RBAC） | 强 |
| **Mendix** | Entity Access Rule + XPath 约束 | member 三态（None/Read/RW） | Owner / Path-to-user 快捷键 | 模块角色 | 不内置 |
| **Appian** | Record-Level Security（规则/表达式） | Field-Level Security | 无枚举（groups/fields 覆盖） | Group | 不内置 |
| **OutSystems** | 主要靠多租户隔离 | 弱 | 无 | Role / Group | 不内置 |

### 专项：国内低代码主流"数据范围"预设模型

这是本次调研**最重要的对标**——locode 面向的正是这个市场。国内平台普遍围绕**组织架构 + 记录归属**构建语义化预设，而非让用户手写过滤条件。

**预设范围覆盖度对比**：

| 预设范围 | 宜搭 | 简道云 | 明道云 | 微搭 | **locode 现状** |
| --- | --- | --- | --- | --- | --- |
| 本人（创建人=当前用户） | ✅ | ✅ | ✅ | ✅ | ❌（需手写表达式） |
| 本人及下属 | — | — | — | ✅ | ❌ |
| 本部门 | ✅ | ✅ | 间接 | ✅ | ❌ |
| 本部门及以下 | ✅ | ✅ | 间接 | ✅ | ❌（引擎有能力，无预设） |
| 指定部门 | ✅ | ✅ | 间接 | ✅ | ❌ |
| 全部数据 | ✅ | ✅ | ✅ | ✅ | 默认即全部（无约束） |
| 自定义过滤条件 | ✅ | ✅ | ✅ | ✅ | ✅（filterCondition） |

**主流模型的 6 个设计要点**：

1. **预设优先，自定义兜底**：高频范围（本人/本部门/本部门及以下/全部）做成一键枚举，复杂场景再下钻自定义。
2. **以"当前登录人"为锚点的动态语义**：大量使用"当前用户/当前用户所在部门/下级部门"运行时变量。
3. **部门下钻是硬需求**：宜搭"包含下级所有部门"、简道云"递归选择下级部门"，支撑"主管看本部门 + 所有下属"。
4. **"行权限 + 列权限 + 操作权限"三轴分离**：简道云是典型，三维度正交。
5. **记录归属字段是"本人/用户加入"的实现基础**：明道云的"拥有者字段/成员字段"，相当于在数据模型显式埋"数据拥有者"列。
6. **角色 vs 权限组双轨**：宜搭/简道云以"权限组"为单位（绑成员/部门）；明道云/微搭走标准 RBAC 角色。

> 启示：locode 已有的 `subUnits`/`allSubUnits`/机构表达式引擎**完全能实现"本部门及以下"**——缺的只是把它封装成业务人员可点的预设。这是性价比最高的增强。

### 海外平台的 UX 启示

- **Mendix** 的 `Owner` / `Path to user` 一键按钮：把高频 XPath 封装成语义按钮，极佳 UX；
- **Appian** 的 Security Rules 引导式配置 + **内置测试预览**（输入用户名看可见记录数）：可维护性标杆；
- **Appian** 的"安全规则可从关联 Record Type 继承"：主从表场景子表继承主表权限，降低维护成本。

来源：[钉钉宜搭权限设置](https://docs.aliwork.com/docs/yida_support/wtwabe/ckyvwt/ulqab1)｜[简道云自定义权限组](https://hc.jiandaoyun.com/doc/9090)｜[简道云预定义权限组](https://hc.jiandaoyun.com/doc/12407)｜[简道云上级部门管理下级](https://hc.jiandaoyun.com/doc/12703)｜[明道云角色权限](https://help.mingdao.com/role/introduction/)｜[明道云拥有者/成员](https://help.mingdao.com/role/creator-owner-joiner/)｜[腾讯微搭数据模型权限](https://cloud.tencent.com/document/product/1301/82060)｜[Mendix Access Rules](https://docs.mendix.com/refguide/access-rules/)｜[Appian Record-Level Security](https://docs.appian.com/suite/help/26.6/record-level-security.html)

## 4. 行级范围的两条技术路线

竞品在行级范围实现上呈现两条路线，成熟产品都是**两者融合**：

- **路线 A：基于组织树的预设枚举**（国内主流）——预设做皮，底座是组织架构。业务人员易懂，但绑死组织树。
- **路线 B：基于记录归属字段的规则表达式**（Mendix/Appian/明道云）——数据模型埋"拥有者/关联用户"字段，规则用 XPath/表达式判定。表达力强，不绑组织树。

**融合模式 = 预设封装高频场景（路线 A 的皮）+ 底层落到归属字段 + 表达式（路线 B 的核）**。腾讯微搭、明道云都是这种结构。

> locode 的定位：**内核已是路线 B（filterCondition 表达式 + 机构引擎，且表达力强），只需补路线 A 的预设外壳**。这是最低成本达到融合模式目标的路径。

## 5. 差距分析：locode vs 竞品（逐维度）

| 维度 | 竞品主流水平 | locode 现状 | 差距判定 | 对应局限 |
| --- | --- | --- | --- | --- |
| 预设范围枚举 | 标配（本人/本部门/本部门及以下/全部） | 无 | **显著落后** | — |
| 列级（字段级）权限 | 普遍三态 | 无 | **显著落后** | #4 |
| 行级引擎表达力 | XPath / 条件组 | 参数驱动 SQL + 机构表达式 | **领先** | — |
| 部门下钻 | 标配 | 引擎已支持 subUnits/allSubUnits | 持平（能力在，未暴露） | — |
| 算子覆盖度 | 全量自动 | 部分 + 静默失效 | **落后** | #1 #2 |
| 默认安全语义 | 先收紧（Salesforce OWD） | 未配置=全权限 | **落后（风险）** | #12 |
| 配置期校验 | Appian 支持模拟测试 | 无 | **落后** | #10 |
| 绑定粒度 | 角色×表 或 权限组 | 角色×API + 逗号字符串 | 管理成本偏高 | #11 |
| 跨表/主从继承 | Appian 关联继承 | 不支持 | 落后 | #7 |
| 操作粒度细分 | ServiceNow read/write/create/delete | 仅读过滤 + 写白名单 | 可细化 | — |
| 审批/审计闭环 | DataWorks | 无独立审计 | 落后 | — |
| SQL 注入防护 | 因实现而异 | 参数化绑定（:name） | **领先** | — |

## 6. 关键借鉴点（输入到方案 03）

1. **预设枚举 + 编译器**（宜搭/简道云/微搭）→ 决策 2，把高频范围编译为 filterCondition。
2. **列级三态**（微搭无权/仅查看/可编辑 + Ranger 脱敏）→ 决策 3，基于 MetaColumn。
3. **默认收紧**（Salesforce OWD）→ 决策 4，default-deny 开关。
4. **声明式自动生效**（PostgreSQL RLS）→ 决策 5，MetaTable 声明式注入，消除锚点遗漏。
5. **模拟测试**（Appian）→ 决策 6，配置面板预览。
6. **数据拥有者字段**（Mendix Owner / 明道云拥有者）→ 决策 8，MetaTable 声明 owner。
7. **表级 + 字段级双层 AND**（ServiceNow）→ 列级权限的校验模型。
8. **审批审计闭环**（DataWorks）→ 长期演进方向（本方案暂列为远期）。

---

下一章 [03-recommended-design.md](03-recommended-design.md) 将基于上述差距与借鉴，给出具体的推荐设计。
