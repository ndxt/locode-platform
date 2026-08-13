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
