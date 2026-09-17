# 系统与认证文档

> 更新：2026-09-16。三份 Description 文档已逐项对照当前代码核实（类、端点、配置默认值均一致）。

本领域覆盖认证与账号体系：M2M 机器身份（JWT）、租户用户目录（企业 SSO/LDAP）、消费级第三方账号绑定与扫码登录。认证重构（P0–P8）已于 2026-07 完成基础阶段并交付总结报告，现行状态以 [认证重构总结报告](./process/auth-refactor/auth-refactor-final-report.md) 为准；P3（生物识别）、P6（SAML2）、P8（平台作为授权服务器）保持需求触发，未实现。

## 文档索引

| 文档 | 内容 |
| --- | --- |
| [M2M 令牌](./Description/m2m-token.md) | `client_credentials` + HS256 JWT 的有效期、换发规则；不设 refresh_token，到期重新调用 `/sys/m2m/token` |
| [租户用户目录扩展参数](./Description/tenant-user-directory-ext-props.md) | `TenantUserDirectory.extProps` 按 `directoryType`（LDAP/CAS/OIDC，SAML2 预留）的字段规范；敏感字段不回传 |
| [第三方账号绑定与登录](./Description/thirdpartauth.md) | WX/DD/QQ/FS 绑定、OAuth 回调与扫码登录的表结构、端点、平台接入指南 |

## 过程记录

| 文档 | 内容 |
| --- | --- |
| [认证重构总结报告](./process/auth-refactor/auth-refactor-final-report.md) | 2026-07-15 阶段总结与交接：三条认证主线、已完成阶段、已知问题与发布清单 |
| [重构设计](./process/auth-refactor/auth-refactor-design.md)、[路线图](./process/auth-refactor/auth-refactor-roadmap.md) | 架构决策与 P0–P8 排期（路线图已按总结报告修正 OIDC 验签表述） |
| [M2M 设计反省](./process/auth-refactor/m2m-token-improve-plan.md) | 对 M2M 方案三个质疑的分析结论（保留独立 ApiClient，不并入用户表） |
| [登录用户设置与系统管理](./process/登录用户设置与系统管理.md) | 登录页企业目录入口、租户管理员维护、SessionDataManager 并发登录等历史任务记录 |

数据库脚本（USBKey 公钥列、第三方绑定唯一约束、SSO 目录类型示例）已归档到 [platform/sql](../platform/sql/)。
