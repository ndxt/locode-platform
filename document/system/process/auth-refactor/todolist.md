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

##  m2m-token 设计反省
阅读  document/authenticate/m2m-token.md
和 document/authenticate 目录下其他文档
现在我们的认真 和 权限控制有两个方式：
1. 人工登录（多种方式登录）统一用session来存储用户信息，然后通过session来控制权限
2. m2m的oauth2 模式，用令牌（JwtTokenService）来控制权限

现在有三个的疑问：
1. oauth2 验证的必要性？ 这个是不是m2m的认证标准，必须这样做，或者标准就这样做？
2. 用oauth2认证时，是否可以在JWT中存储一个session-id 这样我就可以统一通过session来控制权限，这样就不用再做一套获取权限的方式。相关代码：locode-platform-core/src/main/java/net/locode/platform/dde/controller/DoApiController.java 中的 judgePower 和 locode-platform-core/src/main/java/net/locode/platform/framework/certification/ApiClientAuthorization.java
3. F_API_CLIENT（locode-platform-core/src/main/java/net/locode/platform/system/po/ApiClient.java） 表设计的必要性，在用户表 f_user_info（locode-platform-adaptor/src/main/java/net/locode/platform/system/po/UserInfo.java）中的 添加一个用户类别 USER_TYPE（ C client） 是不是更简洁，更灵活（配置角色、维护都不需要额外开发）

将分析的结果用markdown格式保存到 document/authenticate/m2m-token-improve-plan.md 中
