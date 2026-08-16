# 数据范围权限增强 — 后续会话接力说明

> 更新日期：2026-08-16
> 当前状态：v0.4 方案已经完成核实、修订和开发拆解；已纳入可修改的 `centit-persistence/centit-database` 严格注入设计，等待按 D01–D12 逐项确认。尚未按 v0.4 开发业务代码，也未提交 Git。

## 1. 用户目标

用户希望结合 `document/ai-prompt/model-design/architecture.md`、当前代码和同类政企/数据集成产品，核实 Claude 留在本目录的方案，补充详细设计与开发步骤，然后逐条确认后再开发。

因此下一会话不要直接选择 S1/S2 开发；先继续 [05-decision-checklist.md](05-decision-checklist.md) 的逐项确认。用户可以修改推荐项，确认后的变化必须同步回总览、设计和开发计划。

## 2. 文档现状

| 文档 | 当前内容 |
| --- | --- |
| [README.md](README.md) | v0.4 执行摘要、对原方案的保留/修订、S0–S6 路线图 |
| [01-current-state.md](01-current-state.md) | 当前数据模型、算子覆盖、跨仓 SQL 注入链和 R01–R10 安全风险 |
| [02-competitor-benchmark.md](02-competitor-benchmark.md) | PostgreSQL、Oracle VPD、IBM Db2 RCAC、Salesforce、Dataverse、Snowflake、Databricks、Lake Formation、Ranger、Trino、Mendix 官方资料核实 |
| [03-recommended-design.md](03-recommended-design.md) | FULL/FILTERED/DENY、双层合并、USING/WITH CHECK、严格锚点注入、数据表、主体、字段、级联、缓存、API、前端和迁移设计 |
| [04-development-plan.md](04-development-plan.md) | S0–S6 的数据库、跨仓代码、测试、发布和验收门禁 |
| [05-decision-checklist.md](05-decision-checklist.md) | D01–D12 推荐、替代项、影响和确认语句 |
| `task_history.md` | 用户已有未提交的讨论历史；不要覆盖或回退 |

## 3. 核心修订结论

保留原方案：

- 复用 `DataPowerFilter`、`ParamsDrivenSQL`、机构引擎和元数据体系；
- 不修改/约束业务表结构；owner/unit 只映射已有列；
- 预设是可选语法糖，通用表达式继续处理项目类型、金额、区域等条件；
- 操作、行、字段三轴分离；
- 表级模式采用 OFF/OPTIONAL/REQUIRED 灰度。

必须修订：

- FULL 是绑定上的显式决定，不是空表达式或空 `OPT_SCOPE_CODES`；
- 只有实际授予当前 API 的角色参与；同角色表级许可与 API 细化取 AND，再跨角色 OR；强制约束最终 AND；FULL 只把本角色本层变为 TRUE；
- 表级是复用基线，API 级是细化层，二者取交集而非相互替代；
- SELECT/INSERT/UPDATE/DELETE 分别采用 USING/WITH CHECK；
- 字段权限拆为 READ(PLAIN/MASKED/HIDDEN)、CREATE、UPDATE；
- 不自动改写任意 SQL，原生 SQL 使用 `{required table:alias}` 和发布门禁；
- 现有 required 只在整个集合无成功 filter 时 DENY，不能阻止部分 filter 静默失败；`centit-database` 必须新增兼容并行 strict API 和逐锚点覆盖报告；
- strict 整体状态区分 READY 与 INVALID；显式 DENY 可生成 FALSE，缺决策/部分编译为 INVALID 且 executable 必须为空；每张表每个别名使用独立 required 锚点；
- Locode 负责业务授权决策，底层库只负责显式锚点解析/注入，不让底层理解角色或访问权限表；
- 默认逐表保护级联，父级继承未来显式配置；
- USER/ANONYMOUS/API_CLIENT/JOB 统一为 AccessSubject；
- 行列联动、ABAC、非关系型适配延后；
- `F_OPT_DATA_SCOPE` 保持为 v1 迁移源；v2 使用独立策略头/不可变 revision 表，API 目标按单一动作建行。

## 4. 当前代码的关键风险

1. `MetadataUpdateOperation.java:105-119` 和 `WriteSqlOperation.java:224-236` 校验请求对象而非可信数据库旧行；后者还在 `fieldMap` 前校验。
2. `DataPowerFilter.java:338-348` 在所有条件均不适用时允许。
3. `RolePower` 注释约定空/`all` 为全量，但 `RolePowerDao` 只返回非空 scope code，多角色 FULL 合并不可靠。
4. `MetaObjectServiceImpl` 加载/写入级联时没有逐表范围守卫，算子只检查根对象。
5. `DataScopePowerUtil` 无当前 `UserInfo` 时直接跳过；内部调用、匿名、客户端和任务身份不统一。
6. `RunOptApiImpl` 缓存键没有稳定权限版本；撤权后可能命中旧数据。
7. permission 插件把 `org/self/机构ID` 直接编码为 `OPT_SCOPE_CODES`，后端没有相应策略；前端完整回读也未闭环。
8. `MetaColumn.ACCESS_TYPE` H/R/C/N 和 `SENSITIVE_TYPE` 是已有全局上限，新角色字段权限不能突破。
9. `ParamsDrivenSQL` 已支持 `{required table:alias}`，`SqlStatementAnalyzer` 能识别 required，应该复用而非自动重写 SQL；但集合翻译会跳过失败项，不能直接承载 REQUIRED。
10. 底层参数通过 `putAll` 合并可能覆盖，同表自连接被 `Map<table, alias>` 压缩，空 IN/畸形锚点也没有 strict 结果；均已纳入 S1-C。

## 5. `centit-persistence` 补充范围

- 可修改仓库：`/Users/codefan/projects/centit/centit-persistence`；目标模块：`centit-database`；核心类：`ParamsDrivenSQL.java`；
- 当前分支 `jdk21`，2026-08-16 最终核查时 HEAD `679bac068ec2d625c85f8b087dc67ef9ee6d1c04`；仅有用户未跟踪 `.DS_Store`，不要删除或纳入提交；
- 根 POM 版本为 `JDK21-SNAPSHOT`，当前 compiler source/target 实际均为 17；Locode release 17 并依赖同名 snapshot。新公共 API 以 Java 17 为共同基线，不使用 Java 21 专属 API；
- 该仓当前没有 JUnit 测试依赖，`src/test` 为 main 工具；实现 strict API 前先加入真实纯算法单元测试；
- legacy `translateQuery*`、`IFilterTranslate.setTableAlias(Map)` 和旧分析 getter 保持不变；新增 strict 输入/结果、顺序表引用、确定性参数名和诊断；
- 两仓交付顺序是底层 strict API + 测试先可用，再升级 Locode 依赖并接适配器，最后跑跨仓 clean build；正式发布记录明确 commit/版本，不依赖不可追踪的 snapshot 漂移。

## 6. 官方竞品事实边界

- PostgreSQL：无策略 default-deny；permissive OR、restrictive AND；USING/WITH CHECK。
- Oracle VPD：解析时动态谓词、按语句类型绑定；`update_check` 校验 INSERT/UPDATE 后值；同对象多策略 AND。
- IBM Db2 RCAC：表级 row permission 与独立 column mask；各种 SQL 访问统一受控，普通 DATAACCESS 不隐式豁免。
- Salesforce：OWD 最小基线，再由层级和共享扩大；Controlled by Parent 是显式模型。
- Dataverse：机构/角色/团队/所有权/层级组合；列安全分 Read/Create/Update。
- Snowflake：行策略和列掩码成熟，但官方明确行策略不阻止插入或对已可见行的更新/删除。
- Databricks：row filter/column mask；ABAC 治理标签适合远期规模化。
- Lake Formation：行/列/单元格过滤仅适用于 SELECT。
- Ranger：集中策略、插件执行和审计闭环。
- Trino：filter/mask、无匹配拒绝；首条匹配不适合作为 Locode 多角色合并。
- Mendix：XPath/成员权限；Owner 依赖存储语义；创建不应用 XPath、删除应用。
- Appian 的“用户模拟预览”未从本次可访问的一手资料确认，不再作为竞品事实；解释/模拟仍是本项目建议。

## 7. 下一步操作

从 D01 开始，一次只聚焦一个裁决：

1. 用一两句话复述推荐项及其直接影响；
2. 回答用户疑问或比较替代项；
3. 用户明确确认后，修改 `05-decision-checklist.md` 的状态；
4. 如选择非推荐项，同步更新 `README.md`、`03-recommended-design.md` 和 `04-development-plan.md`；
5. 再进入 D02，直至 D12；
6. 全部确认后先做 S0 契约测试和 S1 安全基线，不直接跳到预设/字段 UI。

D01 推荐确认语句：

```text
确认 D01：采用受控语义边界；原生 SQL 使用 required 锚点和兼容并行的 strict 注入 API，不自动重写任意 SQL。
```

## 8. 工作区和红线

- 当前分支：`master`；2026-08-16 最终核查时 HEAD 为 `3fe37171aa063fbe05ab08b2bac6a5ea898ca965`；后续以实际 HEAD 为准；
- 本轮文档改动预计包括 README、01、02、03、04、05、本文；
- `task_history.md` 是用户原有未提交修改，绝不能覆盖或回退；
- `centit-persistence/.DS_Store` 是该仓用户原有未跟踪文件，绝不能覆盖、删除或提交；
- 用户要求逐条确认后再开发，所以不要自行修改 Java/TS/SQL 业务代码；
- 未经明确要求不执行 Git commit；
- 后续开发若修改 REST/DTO，必须在同一变更集同步现代前端；
- Locode Java release 17；`centit-persistence` 当前 source/target 17；测试与构建分别以两仓当前 POM 为准；
- 使用中文沟通。
