# 身份认证

## 任务描述与分析

现状系统提供用户名密码认证和企业ldap认证，第三方平台认证已有框架，但没有真正接入。
文档 document/authenticate/auth-framework-analysis.md，document/authenticate/thirdpartauth.md 是前面的AI的分析与总结。
相关代码在 locode-platform-core/src/main/java/net/locode/platform/system/controller 目录中。
接下来需要扩展的工作：
1. 后续可能添加usbkey，生物识别，实名认证，现有的框架该如何扩展（重构）以适应这样的需求。
2. 平台如何要接入第三方单点登录服务，该如何设计（重构）以适应不同的（主流的）单点登录平台的集成需求。
3. 现有的认证如何为第三方提供认证服务？
请阅读项目的文档和源码，根据上面的三个潜在的需求，提出平台的重构方案和计划，要求在能满足需求的情况下，尽量平稳（低风险）的改造，并且尽量符合相关的规范便于后续集成。
将重构方案和计划写入到document/authenticate目录中。
