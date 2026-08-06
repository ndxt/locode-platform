# DDE逻辑执行引擎（API）的事务管理

dde引擎的事务管理代码参见 locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java 中的102～112行
关于事务和资源的链接池管理参见 locode-platform-core/src/main/java/net/locode/platform/resource/transaction 目录中的代码

这些代码都是从老版本中迁移过来的，现在发现老版本中有问题，问题描述参见 document/dde/transaction/report2.md
现在请分析新版本中事务管理、资源链接池（不限于数据库链接池，还包括其他资源的链接池）管理代码，并给出整改方案
问题和整改方案以markdown的格式写入到 document/dde/transaction/ 目录中

---
这个 ResourcePoolLifecycle 类是如何生效的，它什么时候运行


--
数据库连接未关闭情况分析：
分析 locode-platform-core/src/main/java/net/locode/platform/resource/utils/SqlDictionaryMapSupplier.java 代码中de
Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
是否存在连接没有关闭的情况。
平台连接管理参见：
1. 文档参见 document/dde/transaction/report4.md  document/dde/transaction/design-plan.md
2. 代码参见 locode-platform-core/src/main/java/net/locode/platform/resource/transaction 目录中的类

继续做批次C和批次D的所有工作
测试数据库用MySql数据库 jdbc:mysql://192.168.137.63:30308/test?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC
数据库为 test 用户名为 root 密码为 iIl1o0O
cipher:gwCHZmD+XZckUyzNjGDjAg==


# 再次分析系统中的关系数据库连接（池）管理的缺陷和可以改进的空间
阅读 document/dde/transaction 中的文档
和 ocode-platform-core/src/main/java/net/locode/platform/resource/transaction 目录中的代码 
以及 locode-platform-core/src/main/java/net/locode/platform/dde/engine 和 locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/MetaObjectServiceImpl.java 代码
分析整个项目中关系数据库连接（池）管理的缺陷和可以改进的空间（ 非spring托管部分）
并形成文档写入到 document/dde/transaction 目录中

项目的运行入口只有两个 locode-background-apis 和 locode-timed-task-agent 。
1. 这样是否存在  core/DDE 被嵌入非 Spring 进程、独立测试容器或手工创建对象 的情况？
2. 所有的情况都仅仅考虑现在项目的实际情况，不需要考虑未成事实的假想情况。

请用git提交现有的变更，然后开始执行后面所有的开发工作
每个阶段的 实施记录 不要追加到 remediation-plan-rdbms-connection-pool.md 中，另开一个文件记录所有阶段的执行结果
没完成一个阶段提交一下，并自动进入下一阶段的开发工作

----
你正在继续整改 /Users/codefan/projects/centit/locode 项目中的动态关系数据库连接管理。
阅读 document/dde/transaction/report5-rdbms-connection-pool-review.md 
和 document/dde/transaction/remediation-plan-rdbms-connection-pool.md 了解工作的全貌

阅读 document/dde/transaction/remediation-execution-record.md 了解当前的工作进度，
**请检查前面的工作质量，并继续后面的开发工作**
其他的信息还可以阅读：
- AGENTS.md
- document/dde/transaction/report5-rdbms-connection-pool-review.md
- document/dde/transaction/remediation-plan-rdbms-connection-pool.md
- document/dde/transaction/design-plan.md
- document/dde/transaction/report4.md
- locode-platform-core/src/main/java/net/locode/platform/resource/transaction/
- locode-platform-core/src/main/java/net/locode/platform/dde/engine/
- locode-platform-core/src/main/java/net/locode/platform/resource/service/impl/MetaObjectServiceImpl.java

还有一个疑问需要确认一下：

️ 发现一处真实缺口:RDB-06(P1)在阶段 7/8 实际只做了 forced-close 计数,close 失败的可观测性并未真正实现(无 close-failure 计数、无 CLOSE_FAILED 状态、close 异常仍被静默吞掉)。

前面提到的这个发现是怎么处理的？有没有解决？
