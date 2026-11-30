# 系统身份、企业目录与登录

本领域维护平台用户、租户与组织、角色成员关系，以及浏览器、企业目录、第三方账号和机器客户端的认证。普通用户可以先登录再选择租户或应用。对每次接口调用，服务端仍核对当前主体与目标资源的授权。[身份架构](Description/architecture.md) · [权限分层](../platform/Description/permission-model.md)

| 想查什么 | 阅读入口 |
| --- | --- |
| 浏览器登录、验证码、测试登录、自助改密与会话撤销 | [登录与改密](Description/authentication.md) |
| 企业用户目录和单点登录 | [LDAP、CAS、OIDC 与配置规则](Description/user-directories.md)。SAML2 目前仅预留目录类型。 |
| 平台账号绑定微信、钉钉、QQ、飞书，或用已登录设备扫码 | [第三方登录与扫码](Description/third-party-login.md) |
| 机器客户端、开发工具与权限 | [M2M 令牌](Description/m2m-token.md)、[外部开发 MCP 认证](../mcp/Description/contracts.md)、[用户角色与资源授权合同](Description/contracts.md) |
| 维护用户、机构、关系或字典 | [开发入口](Description/development.md)、[已实施的维护组件改动](process/system-component-enhancement-plan.md)、[原基础资料迁移组件的移除记录](process/migration-removal-plan.md) |
| 规划下一步与复验 | [待开发、暂缓与现场联调](backlog.md)、[验证记录与适用范围](Description/testing.md) |

身份实现见[系统模块](../../locode-platform-core/src/main/java/net/locode/platform/system)。应用和模块的授权归[应用](../application/README.md)，数据查询范围归[DDE](../dde/README.md)。
