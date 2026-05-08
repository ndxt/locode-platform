# 项目研发管理

locode-platform-core/src/main/java/net/locode/platform/pm/controller/DevelopTaskController.java
locode-platform-core/src/main/java/net/locode/platform/pm/po/DevelopTaskInfo.java
locode-platform-core/src/main/java/net/locode/platform/pm/po/DevelopTaskLog.java

计划研发一个项目研发任务和研发日志管理
1. 项目组 记录在 locode-platform-core/src/main/java/net/locode/platform/system/po/WorkGroup.java 中，其中groupId为项目的id
2. 项目任务 DevelopTaskInfo 管理到 applicationId 或者 moduleId
3. 系统需要更加用户在平台上的操作自动记录工作日志 DevelopTaskLog ；每天下班前开发人员点击总结工作，系统自动收集他当天在平台上的操作日志，并生成一份工作总结，并保存到数据库中

请根据上述目标，分析和设计这个项目任务管理模块，并形成设计方案和研发计划记录在 document/ai-prompt/pm/pm_develop_plan.md 文件中
