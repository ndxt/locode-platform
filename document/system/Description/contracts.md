# 身份与授权合同入口

所属领域：system。状态：当前契约。更新：2026-10-14。

| 合同 | 权威说明 |
| --- | --- |
| 验证码、loginConfig、自助改密、会话 Redis/H2 一次性许可和退出 | [authentication](authentication.md) |
| JWT有效期、client_credentials、换发与无refresh_token | [m2m-token](m2m-token.md) |
| LDAP/CAS/OIDC参数、HTTPS、敏感字段及SAML2预留 | [user-directories](user-directories.md) |
| WX/DD/QQ/FS绑定、回调和扫码 | [third-party-login](third-party-login.md) |
| 应用/模块、菜单M授权与接口A授权 | [应用workspace合同](../../application/Description/contracts.md) |
| 资源、机构表达式与行级范围 | [资源合同](../../resource/Description/contracts.md)、[DDE合同](../../dde/Description/contracts.md) |

所有租户、应用、角色和数据资源的归属在服务端核验；目录可见、菜单隐藏、合法token、前端按钮禁用均不能代替接口鉴权。企业目录配置不回传secret，未提交的敏感字段保持现有更新语义。
