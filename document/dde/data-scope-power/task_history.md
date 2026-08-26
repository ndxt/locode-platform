# worktree 的使用方法

claude --worktree feature-scope-power

/merge 或者 finish this feature

# 数据范围权限的设计

平台的背景信息和架构参见：document/ai-prompt/model-design/architecture.md

## 已有的数据范围权限能力

1. 为设计不同的API（DDE 图形描述 接口）在接口中访问不同范围的数据，并通过api和角色的对应关系来间接的实现数据范围权限。
2. 在API中 获取当前用户所在的机构、岗位、角色 来走不同的分支或者过滤条件 来实现数据范围权限。
3. 通过 F_OPT_DATA_SCOPE 表（locode-platform-core/src/main/java/net/locode/platform/dde/po/OptDataScope.java） 配置数据范围过滤表达式，在配置角色时添加数据范围权限。

其中 1、2 都是需要在设计时通过api固定的，3 是可以在运行时动态配置的 但是只能用于 元数据 读取数据库或者 嵌入锚点的 参数驱动sql才能实现。
相关的组件：
1. locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/MetadataQueryOperation.java 元数据读数据库
2. locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/MetadataUpdateOperation.java 元数据更新数据库
3. locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/QuerySqlOperation.java 参数驱动sql 查询
4. locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/RunSqlOperation.java 运行参数驱动sql
5. locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/WriteSqlOperation.java 参数驱动sql 写入

## 目标与任务

请检索 主流的类似产品，分析它们的数据范围权限能力，分析我们产品和它们的差距，并给出一个推荐的数据范围设计方案。
方案以markdown的格式写入到 document/dde/data-scope-power 目录中。


# 第一步 修复 补齐算子覆盖 + 声明式注入
参照  QuerySqlOperation（locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/QuerySqlOperation.java） 

RunSqlOperation / WriteSqlOperation / MetadataQueryOperation.get 接入数据范围；

并且将 注入数据范围权限过滤条件 部分 抽象出一个功能的函数 DataScopePowerUtil 类中

修改好后，更新相关文档中内容，我们再来讨论下一步研发方案

# 我关注的重点问题

范围枚举：
本项目（locode低代码AI agent 研发平台）的目标是一个研发平台，不想内置一些业务逻辑，也不想约束业务的表结构设计。所以有以下问题需要考虑：
1. 本人/本部门/本部门及以下/指定部门/全部； 如果要实现这样的效果，是不是要约束表结构设计，其中必须有，归属人员 和 归属部门两个字段
2. 另外，如果我想通过项目的类别 和 项目的金额 来实现数据范围权限，这时候就设置就比较麻烦，所以我设计的是通用的 条件表达式语句
所以我想如果用 范围枚举 就需要约束 业务的表结构设置，这个判断对吗？

列级权限：
列级权限一直没有想到比较通用的方式，我想知道这个主流的产品是如果做到的，并且和上面的原则一样，我不想约束业务的数据库表结构设计（因为我们平台是可以在已有的数据库表结构上设计的，可能不允许修改表结构）
另外（这个不重要）：现在我们的 参数驱动sql 是可以做到列级权限的，但是这个配置难度比较高，参数驱动sql 中的条件语句是可以用在 select部分的，并且可以引用用户的角色，但是这个配置的难度比较高，不如直接在api中写权限分支

# 方案核实与确认

我想通过对比本项目（平台的背景信息和架构参见：document/ai-prompt/model-design/architecture.md） 和 同类产品（或者其他面向政企的产品、数据集成产品）的数据范围权限的实现方式
来制定本项目的 数据范围权限 的增强（改进）方案。
目录 document/dde/data-scope-power 中的文档，是claude 分析的结果。 我想让你继续检索同类竞品，结合现有的分析结果 对现有的方案进行 确认和补充
从而给出一个 详细的设计方案和开发步骤，然后我们逐条确认后再开发

分析结果可以再现有的方案的基础上修改（ 如果觉得现有的已经很好了，也可以不改）并给出理由

# 跨仓（centit-persistence）开发 （信息更正）
centit-persistence项目的jdk17分支，是专门给这个项目使用的，它基于的jdk的版本也是17， pom.xml中的1.8是错误的，我已经手动修改，
centit-persistence项目的jdk17分支只有locode平台使用，并且locode平台没有真实上线，所以可以放心的修改，不需要考虑版本兼容问题，也不需要考虑其他项目使用的问题。
请更新 document/dde/data-scope-power/04-development-plan.md 中关于 centit-persistence项目相关的信息，包括jdk版本信息


# 分阶段开发计划

我是想讲 数据范围权限 分两个阶段开发，第一阶段只做以下内容：

1. 修复已经发现的明确的错误和缺陷
2. 行级数据范围权限的完善。
3. 在完善行级数据范围权限时，如果需要对locode平台的表结构进行修改，请让我确认。

第二阶段主要做 列级数据范围权限的完善工作，并且第二阶段可能并不一定会实施。

根据上面的要求 和 04-development-plan.md 中分析的结果，指定第一阶段的研发计划，我们将按照这个计划来逐步实施

# 重做codex的工作
阅读 document/dde/data-scope-power 中的所有文档
我已经让codex 做 第一阶段的工作，没有做完，并且我对这个方案也不满意，我想让你重新做，
请你收集它已经做的工作 和 我下面描述的问题，决定是在现有的基础行继续修改 还是回滚后重做。
前期工作包括现在本项目下所有未提交的变更和 /Users/codefan/projects/centit/centit-persistence 项目中未提交的变更


# 有几个疑问需要澄清，并且可能需要纠正前面的设计

## document/dde/data-scope-power/06-phase1-baseline.md 3.2 当前结构无法可靠表达 存疑
1. 多表 API 无法表达“表 A 全量、表 B 过滤”； 这个我觉得是不属实的，因为 F_OPT_DATA_SCOPE 中 数据范围表达式 是关联到 具体表的
2. SELECT 与 UPDATE 无法使用不同范围；这个在同一个api中是无法实现的，但是不同api是可以的，而且在同一个api中同事操作一个表的不同范围我觉得是没有意义的
3. 没有适用表达式无法区分明确 FULL 和漏配； 这个觉得也是没有意义的，平台提供数据范围权限的能力，并不强制要求配置数据范围权限，只有在需要的时候才配置，并且会有对应的测试用例
4. 关系子表缺配置时无法证明应拒绝还是继承；这个关系不一定是从属关系，级连查询和更新是继承主表，其他情况分配配置，不需要考虑关系。

所以我觉得 07-db-gate-01-row-scope-config.md 中的 ROW_SCOPE_CONFIG 的JSON契约应该是过分设计了，并且能力不一定比现在的强， 我们看一个现在的例子：

[数据库表1.字段1] = {userInfo.userCode}

其中 数据库表1 就约定这个语句只对 这个表有效，不会影响其他表。

现在的方案我觉得太复杂了，这个平台不是一个数据库管理系统，只是需要给业务系统一定的配置数据访问范围的能力，并且前面我们也讨论了可以通过不同的接口和参数来配置权限。
请简化设计，如果已经实施了，请重写或者回退后在重写。

## LegacyDataScopeDecisionResolver 类的作用？
locode-platform-core/src/main/java/net/locode/platform/dde/service/LegacyDataScopeDecisionResolver.java

LegacyDataScopeDecisionResolver 类的作用是什么？是将旧的契约转换为新的吗？ 如果是的则不需要，因为这个项目还没有投入使用；
表 F_OPT_DATA_SCOPE 和 F_ROLE_POWER 的 OPT_SCOPE_CODES字段 中还没有任何数据。
我需要一个单独的文件，用于说明这些数据存储的格式规范 和 意义， 这个文档不仅要人可以阅读，也要让AI可以理解，便于用于agent生成相关的配置。
**重点记住：locode研发平台新的版本重构的目的就是不仅要给开发人员使用，更重要的是能给ai的agent使用，可以直接根据这些规范文件生成相关的代码和配置**

## 跨仓（centit-persistence）开发边界？
前面我已经说明 centit-persistence 只有locode平台使用，并且locode平台没有真实上线，所以可以放心的修改，不需要考虑版本兼容问题，也不需要考虑其他项目使用。
但是 centit-persistence 和 locode 之间还是要有明确的功能也业务的边界。
centit-persistence 是工具类基础包，不应该包括权限、约束 等概念，它只负责数据库持久化，和sql语句相关的功能。
现在添加的 StrictSql 我不知道具体的作用什么？ 
这一块不一定需要改，我需要一个明确的文档，让我判断它应该放在哪儿？

## 前端权限设置界面同步修改

所有更改的契约、规范如果涉及到前端配置页面，需要同步修改前端页面。


# 2026-08-17 疑问澄清完成与第一阶段简化重做（本次会话）

上一节的四个疑问已全部处理，并按用户授权（"请重写或者回退后再重写"）完成第一阶段重做：

## 疑问裁决落地
1. 06 文档 3.2 六点 → 用户四点裁定推翻（多表 `[表.字段]` 已能表达 / 分动作拆 API / 漏配与 FULL 不区分 / 级联继承主表），3.2 已重写，原文存档在 details 块中。
2. ROW_SCOPE_CONFIG JSON 契约 → REJECTED（07 文档头部标记），连带否决五态决策机、逐表写守卫、AccessSubject 体系、表级基线双层模型。
3. LegacyDataScopeDecisionResolver → 已删除。项目未上线、两表无数据，不存在 legacy 适配；存储格式规范落到新文档 **08-data-scope-config-spec.md**（人 + AI agent 双读者，含表达式语法、变量清单、锚点语法、端到端示例集、AI 配置生成守则）。
4. StrictSql 定位 → 论证落到新文档 **09-cross-repo-boundary.md**：centit-database 纯 SQL 工具（锚点/谓词注入/诊断，无权限概念），locode 负责权限语义；结论保留在库侧，javadoc 措辞中性化已完成。

## 实施批次（全部完成）
- 批次 1：回滚 codex 在 locode 的 63 文件过度设计（备份到 /tmp/locode-codex-backup.patch + untracked tar）；centit-persistence 9 文件全保留。
- 批次 2（后端）：DataScopePowerManager 简化（SCOPE_CODE_ALL 常量 + listRoleDataFiltersByApiId，多角色并集/任一 all 放开）；DataPowerFilter.translateQuery 换 translateQueryStrict（表不匹配跳过、编译失败拒绝、REQUIRED_ANCHOR_MISSING/UNCOVERED、MERGE 拒绝）；DataOptContext.dataScopeRoleCodes 主体显式角色（DoApiController：API Client→绑定角色、匿名→anonymous）；RunSql/QuerySql/WriteSql/MetadataQuery/MetadataUpdate 五算子接入（写保护：update/delete 校验数据库旧行 batchLoadRows、insert/merge 校验新行、无主键拒绝）；RunOptApiImpl.notNeedBuf（GET 缓存禁用，挂 SecurityMetadata.apiHasDataScopeConfigured）；mergeTranslatedParams 参数冲突拒绝；22 个新单元测试 + 既有集成测试改造，全部通过（真实 MySQL）。
- 批次 3（前端+后端配套）：GET /dde/optScope/application/{applicationId}（授权界面数据范围选项数据源）；RolePowerManagerImpl.assertWritableScope（scope code 存在性校验，空/'all' 放行）；permission 插件三态改造（PermissionDataScopeMode = all/scopes/none；RoleApiDataPermissionTab 三选项 + 数据范围多选 checkbox；encode/decode 三态；permission-state 加载选项容错；49 vitest 全过）；admin 插件补 syncRoleApiPowers CAPABILITIES 条目（codex 遗漏导致构建失败）。
- 批次 4（文档）：08/09 新建；06/07/README(v0.6)/04/05/03 状态修订（REJECTED/已裁决/实施记录分区）。
- 批次 5（验证）：locode 全仓 mvn clean compile 通过（JDK17）；数据范围相关测试全绿；前端 pnpm -r build（permission/admin/preview/locode-shell 等本次改动包全部通过；im 插件 Modal.tsx 与 synced-vfs 2 用例为干净 HEAD 上同样存在的既有失败，与本次改动无关）。

## 遗留（第二阶段候选）
- 预设编译器（本机构/本人等语义预设 → FILTER_CONDITION 生成，当前用机构表达式 `{D(userUnits++)}` 等价表达）
- 字段权限（列级）设计（03 文档相应章节保留有效）
- 数据范围表达式的保存时编译校验（当前仅校验 scope code 存在性；表达式可编译性靠运行时 fail-close + 测试）
- WriteSql 旧行校验 TOCTOU 窄窗口（第一阶段接受） Time-of-Check to Time-of-Use（检查时到使用时


# 遗留问题与第二阶段开发
前面提到

既有失败（与本次无关，干净 HEAD 上复现确认）：im 插件 Modal.tsx 的 TS 错误会阻塞 preview/locode-shell 全量构建；locode-shell synced-vfs 有 2 个失败用例。建议后续单独排查。

请修复这个问题

# 关于 WriteSql 的疑问
TOCTOU 是什么意思？

 WriteSql 旧行校验 TOCTOU 窄窗口（第一阶段接受）这个是指的什么内容？这部分工作量大吗？是否值得做？


## 遗留（第二阶段候选）
- 预设编译器（本机构/本人等语义预设 → FILTER_CONDITION 生成，当前用机构表达式 `{D(userUnits++)}` 等价表达）
- 数据范围表达式的保存时编译校验（当前仅校验 scope code 存在性；表达式可编译性靠运行时 fail-close + 测试）

帮我分析上面两个工作的工作量大小，以及是否值得做？


# 文档整理（最后一步工作）
阅读 document/dde/data-scope-power 中的文档
将这些文档进行整理，根据已经执行的实际情况更新和实际代码不一致的部分，
并将已经失效的计划删除


# 有一个事实澄清
先阅读 document/dde/data-scope-power/08-data-scope-config-spec.md 文档，了解数据范围过滤语句的语法

现在下面的数据范围过滤语句，是错误的，因为两个字段来自不同的表：

[table.column1] >= 5 &&  [table2.column1] >= 5

但是 /Users/codefan/projects/centit/centit-persistence/centit-database/src/main/java/com/centit/support/database/utils/ParamsDrivenSQL.java
中我设计 ParamsDrivenSQL 时，是支持多个这样多个表的表达式的，只是要求 外部过滤条件锚点要以下形式：
{required table:t1, table2:t2, table3:t3} 
只要锚点中的表 包含 条件中的所有的表就可以。

请分析 当前的locode工程，和 centit-persistence 两个工程 ，看看现在为什么会要求 约束必须是同一个表，是否可以放开这个约束？


# 回到关于平台权限能力的问题

阅读 document/dde/data-scope-power 
和 代码 locode-platform-core/src/main/java/net/locode/platform/dde/controller/DoApiController.java

逐条回答 document/dde/data-scope-power/LOCODE_PLATFORM_QUESTIONS.md 中的问题
 直接在每个问题的下方 添加回答

完成后自动提交 并推动到 远程仓库
