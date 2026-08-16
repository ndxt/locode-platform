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
centit-persistence项目的jdk21分支，是专门给这个项目使用的，它基于的jdk的版本也是17， pom.xml中的1.8是错误的，我已经手动修改，
centit-persistence项目的jdk21分支只有locode平台使用，并且locode平台没有真实上线，所以可以放心的修改，不需要考虑版本兼容问题，也不需要考虑其他项目使用的问题。
请更新 document/dde/data-scope-power/04-development-plan.md 中关于 centit-persistence项目相关的信息，包括jdk版本信息


#
