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

## 更正几个信息

1. 现状分析 流程二：历史版本管理（HistoryManager）中的管理对象包括 模块的需求分析 和 数据库表结构关系描述 ；这也是重要的目标
2. 现状分析 表结构版本管理（TableStructManager） 现在只管理模块相关的表结构关系图（这个描述是一个json其中包括了表结构信息，但是每次获取时还是以数据库中为准），没有管理表机构本身的版本，表结构是保持在F_TABLE_STRUCT 表中的，只有最新的版本
3. 一个比较担心的问题，就是现在的文件结构（ApplicationVersionManagerImpl中描述的结构）是后端定义的文件结构，和前端的文件结构是否一致请扫描前端代码确认，并给出一个差异表格
4. 计划中 3.2 改进方案详解 给出了4个方案，需要做一个不同方案之间的对比

## 疑问
1. 我感觉给出的方案一、方案二、方案三、方案四，有点混乱这 4个方案不是4选1吗？在实施步骤中又全部实施了一遍
2. 方案一和方案二 应该是拍他的，方案一扩展了扩展 HistoryVersion 表 应该就不需要再 新增 TableStructVersion 表了。 因为其他的对象的历史版本都在一起，所以我觉得方案二没有任何必要提出了
重点说明一下几个方案的关系和实施步骤


方案一、方案二、方案三既然是互相依赖的，不是排他的那就应该是步骤一、步骤二、步骤三，不是不同的方案。 
另外 前端ai生成页面、api、流程的代码应该在 locode-www/apps/ai-api 目录下，需要扫描这部分代码，已确定前端的文件对象的目录结构 这个工作有没有做过

让我们将问题集中在git版本管理的便捷、完备 和 一致性问题上了； 忽略刚才提到的
页面和api的草稿表（locode-platform-core/src/main/java/net/locode/platform/page/po/PageDraft.java 和 locode-platform-core/src/main/java/net/locode/platform/dde/po/OptApiDraft.java） 
这两个草稿表和调试有关联，并且和git管理关联不大，不应该把这个和git版本管理混着一起。

基于这个修正 我们再次从头深入思考一下这个问题，探讨一下是否需要 HistoryVersion这个表并与git关联？也就是说是否可以删除HistoryVersion表，完全依赖git，这是在发布的时候将最新的保存到数据库，这样就不需要HistoryVersion表。
然后将这个作为一个真正的方案二 和前面的这个方案进行比较，将这个方案二的内容写入到 document/ai-prompt/git-improve2-plan.md 并在末尾添加和前面方案一的对比  


## 研发

我们现在按照document/ai-prompt/git-improve2-plan.md中的方案二进行重构，熟悉实现 8.2.3 方案二：后端工作量 中的 除了‘删除 HistoryVersion 相关代码’之外的其他工作；
请深入思考，并发现可能的问题，并给出详细的研发计划，

思考一下是不是应该建立一个类似于HistoryVersion 的vo类 GitObjectVersion ，其中的字段参见 document/ai-prompt/git-improve2-plan.md 中的 2.2 HistoryVersion 表字段与 Git commit 的对应关系；
GitObjectVersion 类中还需要添加 applicationId 和 moduleId 两个属性  
filePath 可以用这个对象来映射，所有的接口也可以用这个类来简化参数列表

现在检查一下有没有依赖 HistoryVersion 地方，重点检查 locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ 中的类
如果 确认没有则 删除 HistoryVersion 相关的所有类，数据库 我会手动删除

## git目录结构整理
根据 locode-platform-core/src/main/java/net/locode/platform/application/service/impl/ApplicationVersionManagerImpl.java 类中的
注释和代码，整理git上的目录结构，记录在 locode-ai-support/src/main/resources/prompt/git-file-struct.md 文件中
