# 节前会议讨论内容

1. 现有的功能在新的框架下页面的布局与构想
   a. 调试与日志
   b. 回收站
   c. 权限设置
   d. 团队设置、项目文档、（IM）
   e. 应用设置(基本信息、资源配置、字典配置、角色管理、规则、国际化、版本管理)
   f. 需求文档的展示方式
   
   说明和新的功能的对应关系和展示方式（这部分 张凯准备一下）

2. 流程引擎的构想
   a. 现有工作流引擎和业务数据的交互，对页面的控制
   b. 如何针对审批业务（最常用的场景）进行流程配置的优化或重新设计一个审批流引擎

3. 后续功能研发工作
   a. IM即时通讯
   b. api接口文档
   c. 移动端设计与原生壳程序
   d. 帮助文档
   e. 文档编辑控件
   f. git整合与开发桌面端

# 后续完善的内容

1. 管理页面和开发页面整合，共用相同内容，统一操作逻辑和交互页面。
2. 完善页面、接口、流程 绘制页面上的组件的属性，兼顾人工操作，现在的属性输入页面交互不够友好。
3. 项目（开发）管理（权限设置、导入导出、版本管理）需要和后台联合调试。
4. 帮助文档的整理与维护，项目开发过程中帮助文档的同步开发协助。
5. 元数据的配置（包括管理关联关系），与表结构的重构，需要再次确认和联合调试。
6. IM 即时通讯开发与集成。
7. 移动端设计与原生壳程序


# ElasticSearch 索引的 index.max_result_window 问题

locode-platform-core/src/main/java/net/locode/platform/foundation/service/impl/ElkOptLogManagerImpl.java
中调用了 elkOptLogSearcher.esSearch
locode-platform-core/src/main/java/net/locode/platform/dde/dao/CallApiLogDao.java
中也调用了 callApiLogSearcher.search
locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/EsQueryOperation.java
中调用了 SearchRequest.Builder searchRequestBuilder = new SearchRequest.Builder()
.index(indexName)
.query(q -> q.bool(boolQueryBuilder.build()))
.from((pageNo - 1) * pageSize)
.size(pageSize)
.trackTotalHits(t -> t.enabled(true))
.explain(false)
.sort(sorts);
-----
这三个地方都有可以导致 超出 index.max_result_window 的问题，请问怎么解决？
