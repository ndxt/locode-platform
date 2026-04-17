# 用Git对低代码平台中的页面、api业务流、工作流的设计进行版本管理

## 版本管理现状

1. 在发布版本和导入导出时对系统数据库中的当前应用的所有 页面、api业务流、工作流 进行版本管理，并同步推送到应用对应的git服务上；代码在下面的类中
locode-platform-core/src/main/java/net/locode/platform/application/controller/ApplicationVersionController.java 
locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationVersionManagerImpl.java
locode-platform-core/src/main/java/net/locode/platform/application/service/impl/GitRepoManagerImpl.java
应用的配置中git服务同步是可选的，如果没有配置平台会在服务器的目录中创建一个本地的git（这个有没有配置都一样），如果配置了远程git服务平台会推送到git服务上

2. 在编辑页面、api业务流、工作流时，用户可以手动的创建当前对象的版本，并保存在数据库中（没有同步到git上）；代码在下面的类中
locode-platform-core/src/main/java/net/locode/platform/application/controller/HistoryVersionController.java
locode-platform-core/src/main/java/net/locode/platform/application/service/impl/HistoryManagerImpl.java

3. 前端用ai生成 页面、api业务流、工作流 时会先生成文本，推送到git然后调用后台接口存入数据库，这边推送的git服务一般和应用配置的git服务是一致的，相关代码如下：
   locode-www/apps/ai-api/src/middleware/gitlab-auth.ts
   locode-www/apps/ai-api/src/adapters/gitlab-oauth.ts  
   locode-www/apps/ai-api/src/adapters/gitlab-api.ts

## 版本管理目标
现在的方式感觉不太一致，有点混乱，目标是希望能够用git管理版本，并且要保持简单清新，请先分析一下现在然后给出改进的建议和方案。
不接着执行，将方案写入到 document/ai-prompt/git-improve-plan.md 文件中供下次执行时作为ai提示词输入

## 补充内容

1. 当初设计HistoryVersion的目的是在编辑（页面、api业务流、工作流）的页面上能够方便的看到历史版本列表，便于对比会会滚
2. 以前只有在界面上编辑单一的对象（页面、api业务流、工作流），现在平台引入了ai可以用ai批量生成（页面、api业务流、工作流）
3. 系统的表结构设计也需要进行历史版本管理，表结构设计相关的代码如下：
   locode-platform-core/src/main/java/net/locode/platform/resource/controller/TableDesignController.java
   locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/TableStructManagerImpl.java

## 对上一步给出方案的疑问
1. 重构后如何迁移 HistoryManager 到新架构，还需要 locode-platform-core/src/main/java/net/locode/platform/application/po/HistoryVersion.java 类 和f_history_version数据库表吗？
2. 改造的方案好像都是后端的接口，和前端的操作流程有关系吗？也就是前端需要做调整吗？
3. 改造后不能削弱现有的能力，需要能够便捷的看到单个文件的历史版本（这个应该是git已有的功能，需要做对应的接口）
4. 有一个非常重要的信息，locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationVersionManagerImpl.java 中
定义的目录结构是前面经过多次讨论的，介于合理性和人可以理解之间的平衡的结果，不是说不能改是要确保可以保持这个平衡并且更合理的情况下才能修改。 
现在这个git目录中的文件和数据库中的记录也不是一一对应的，比如应用模块信息，模块需求文档 ，用模块相关表之间的关系图 三个文件对应后台的一个表 ，这并不是问题，而是故意为之，为了较好的理解git中的文件，也是为了ai容易生成。
