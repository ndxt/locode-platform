# 系统身份与认证架构

所属领域：system。状态：当前实现。代码核对：2026-10-14。

## 身份与认证链路

普通账号、LDAP、企业SSO、消费级第三方账号及USBKey复用登录收尾与Session；M2M是独立API Client主体。`LoginSessionHelper`统一登录态收尾，`AuthenticationMethod`标记认证类型。平台仍使用现有Filter、Session与自定义授权链。

| 能力 | 实现入口 | 当前边界 |
| --- | --- | --- |
| 普通登录/测试登录 | AuthController、UserAuthManager | 校验真实密码、账号状态与验证码；测试名单显式受限 |
| 企业目录 | TenantUserDirectoryController、LdapUserManagerImpl、SsoManagerImpl | 租户目录是企业身份源；CAS/OIDC适配器负责协议验证与一次性state |
| 第三方登录 | 第三方绑定控制器与对应Manager | 已有平台账号的附加绑定；WX/DD/QQ/FS不是企业目录类型 |
| M2M | OAuthTokenController、JwtTokenService、JwtAuthenticationFilter | client_credentials、请求作用域机器身份、租户/应用/角色三重边界 |
| 开发PAT | McpAccessTokenAuthenticationFilter | 开发工具认证与浏览器Session分开，不冒充业务用户会话 |
| 租户与角色 | SecurityMetadata、CertificateFilterAspect | 认证身份不等于当前租户、应用或数据资源授权 |

SAML2、生物识别和平台作为代表用户授权服务器没有现行完整实现，见 [遗留工作](../backlog.md)。企业私有协议不应通过随意修改OIDC字段映射假装兼容。

## 缓存

`SecurityMetadata`与`CodeRepositoryCache`当前使用RefreshableCache/Caffeine，权限外层用户缓存有容量与过期回收。角色/应用/目录变化须沿现有逐出入口失效关联缓存。旧CachedMap泄漏分析只作历史问题来源，不是当前仍未修复的结论。

## 基础数据迁移

迁移执行器读取已发布Gateway定义、平台事务数据库及私有FileStore状态，不读取仓库文档。定时代理跳过tenant-migration任务。对象映射、预检与执行规则见 [迁移说明](basic-data-migration.md)。
