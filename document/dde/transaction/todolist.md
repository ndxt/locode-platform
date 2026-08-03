# DDE逻辑执行引擎（API）的事务管理

dde引擎的事务管理代码参见 locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java 中的102～112行
关于事务和资源的链接池管理参见 locode-platform-core/src/main/java/net/locode/platform/resource/transaction 目录中的代码

这些代码都是从老版本中迁移过来的，现在发现老版本中有问题，问题描述参见 document/dde/transaction/report2.md
现在请分析新版本中事务管理、资源链接池（不限于数据库链接池，还包括其他资源的链接池）管理代码，并给出整改方案
问题和整改方案以markdown的格式写入到 document/dde/transaction/ 目录中

---
这个 ResourcePoolLifecycle 类是如何生效的，它什么时候运行
