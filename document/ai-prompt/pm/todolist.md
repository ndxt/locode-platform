# 项目研发管理

locode-platform-core/src/main/java/net/locode/platform/pm/controller/DevelopTaskController.java
locode-platform-core/src/main/java/net/locode/platform/pm/po/DevelopTaskInfo.java
locode-platform-core/src/main/java/net/locode/platform/pm/po/DevelopTaskLog.java

计划研发一个项目研发任务和研发日志管理
1. 项目组 记录在 locode-platform-core/src/main/java/net/locode/platform/system/po/WorkGroup.java 中，其中groupId为项目的id
2. 项目任务 DevelopTaskInfo 管理到 applicationId 或者 moduleId
3. 系统需要更加用户在平台上的操作自动记录工作日志 DevelopTaskLog ；每天下班前开发人员点击总结工作，系统自动收集他当天在平台上的操作日志，并生成一份工作总结，并保存到数据库中

请根据上述目标，分析和设计这个项目任务管理模块，并形成设计方案和研发计划记录在 document/ai-prompt/pm/pm_develop_plan.md 文件中

# 日志记录完善计划

分析 locode-platform-core 模块中的所有代码，现在写日志的方式有两种，

1. 通过注解 locode-platform-core/src/main/java/net/locode/platform/framework/logbook/RecordOperationLogAspect.java，这个比较简单，但是不够灵活，它只能通过方法的参数和session中获得信息
2. 通过 locode-platform-core/src/main/java/net/locode/platform/framework/logbook/OperationLogCenter.java 中的 log静态方法写日志

现在的问题是，系统中的操作并没有都添加日志记录，现在需要做的是：

1. 分析操作是否需要记录日志，比如一些非关键信息查询和更改并不需要记录日志
2. 如果需要记录日志用那种方式记录日志，日志内容如何填写能够精准的描述操作的内容或者意图
3. locode-platform-adaptor/src/main/java/net/locode/platform/framework/logbook/OperationLog.java 这个结构是否能够满足系统的需求，是否需要增强或者优化

请扫描整个项目然后分析上面的问题，并形成设计方案和研发计划记录在 document/ai-prompt/pm/pm_log_plan.md 文件中
在这个过程中如果发现什么疑问，要先澄清再做计划。


请在 规范中说明 哪些可以用  @RecordOperationLog 记录日志，哪些需要用 OperationLogCenter.log() ； 原则生只有参数中有说有 日志信息的才能用 @RecordOperationLog ，其他的都需要用 OperationLogCenter.log() 

现在请 根据 document/ai-prompt/pm/log_naming_standard.md 这个规范 完成 document/ai-prompt/pm/pm_log_plan.md 中的阶段二到阶段五的日记记录工作    

# 日志中topUnit字段的重构

topUnit 是 OperationLog 日志类中一个非常重要的字段，但是在 RecordOperationLogAspect 中的 164行
String topUnit = StringBaseOpt.castObjectToString(map.get("topUnit")); 
可能获取不到topUnit，就是参数重没有 topUnit
所以像重构 locode-platform-core/src/main/java/net/locode/platform/framework/logbook/RecordOperationLog.java 注解
参照 locode-platform-core/src/main/java/net/locode/platform/framework/certification/CertificateFilter.java 注解 添加 topUnit 属性
然后 重新检查 document/ai-prompt/pm/pm_log_plan.md 中用 RecordOperationLog注解设置的 日志，并添加 topUnit 属性，
如果无法直接从参数中获取日志 就转换为用 OperationLogCenter.log() 静态方法 实现
如果 在代码中也无法获得topUnit也就是用OperationLogCenter.log() 也不行，请添加fixed it 标记，并在结果文件document/ai-prompt/pm/pm_log_results.md中记录

这个工作分两步进行，第一步在 RecordOperationLog 中添加 topUnit 并在 RecordOperationLogAspect 重构获取 topUnit方法
完成这个工作后，我人工确认。
下一步在做有所得 @RecordOperationLog使用这个注解的地方的重构工作，主要是添加topUnit的配置


现在将 @RecordOperationLog 的  module、 method 和 topUnit() 都设置为必填（去掉 default "") 再次检查 所有的注解是否都填写了对应的内容
如果有未填写的尝试修复，并将结果合并到 document/ai-prompt/pm/pm_log_results.md中
