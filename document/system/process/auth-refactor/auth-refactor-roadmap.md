# 认证框架重构 —— 分阶段实施计划

> 架构设计见《auth-refactor-design.md》。本文同时记录已完成现状和后续触发条件，作为真实需求出现时的后端研发路线。

**当前基线（2026-07-14）**：P0、P1、P2、P4、P5、P7 已完成；P3、P6、P8 仅在明确需求出现时启动。目录维护与 LDAP 协议实现已完成职责拆分，目录相关前端已统一使用 `/sys/user-directory`，LDAP 登录和同步仍使用 `/sys/ldap` 专属接口。P7 已在后端提供默认关闭的 M2M client_credentials + JWT 能力，不包含客户端管理前端、代表用户授权、refresh token 和 token 精确吊销。

## 分阶段总览

| 阶段 | 状态 | 目标 | 对应需求 | 风险等级 | 新依赖 |
|---|---|---|---|---|---|
| P0 | **已完成** | 抽取登录收尾逻辑，修复代码漂移 | 为需求一、二打基础 | 低 | 无 |
| P1 | **已完成** | `AuthenticationMethod` 抽象 + 包装现有三条登录路径 | 需求一（框架部分） | 低 | 无 |
| P2 | **已完成** | USBKey 认证打样，验证抽象 | 需求一 | 中 | 无（JDK 签名验证） |
| P3 | **需求触发** | 生物识别登录 | 需求一 | 中 | 视选定厂商 SDK |
| P4 | **已完成** | SSO 协议适配器抽象 + CAS 打样 | 需求二（框架部分） | 中 | 无（CAS 手写） |
| P5 | **已完成** | OIDC/OAuth2 通用授权码打样 | 需求二 | 中 | 无（复用 `RestTemplate`） |
| P6 | **需求触发** | SAML2 适配器 | 需求二 | 中高 | `java-saml` |
| P7 | **已完成** | JWT 基础设施 + M2M client_credentials | 需求三 | 中高 | `nimbus-jose-jwt` 10.5 |
| P8 | **需求触发** | 平台作为 Authorization Server | 需求三 | 高 | 复用 P7 依赖 |

**后续原则**：基础阶段已能证明认证方式、SSO 协议和 M2M 身份的扩展路径。之后不按编号连续开发，而是按真实客户的认证方式、IdP 协议和代表用户授权需求分别触发 P3/P6/P8。

---

## P0：抽取登录收尾逻辑（已完成）

**实际交付**：新增 `LoginSessionHelper` + `LoginContext`（设计文档 3.2 节），统一 6 个登录收尾调用点：
- `UserAuthManagerImpl.userLogin`
- `UserAuthManagerImpl.userAutoLogin`
- `LdapUserManagerImpl.enterpriseLogin`
- `ThirdAuthManagerImpl.thirdPartyLogin`
- `ThirdAuthManagerImpl.completeQrCodeLogin`
- `SessionDataOperation` 中的程序化登录

同时修正两个已发现的代码异味（顺手修，不额外增加范围）：
- `thirdPartyLogin` 里 `loginInfo.setLoginType("T")` 字符串字面量 → `ConstValueRepo.USER_LOGIN_TYPE_THIRD_APP`；
- `completeQrCodeLogin` 手写 `LoginInfo` 构建 → 统一走 `LoginSessionHelper`。

**不改动**：Controller 方法签名、DTO、异常码、返回结构、`CertificateFilter`/`SecurityMetadata`/`judgePower` 全部不变。

**回归验证点**：
- 现有登录相关的手工/自动化测试全部跑一遍（本地密码登录、自动登录、LDAP 登录、第三方账号登录、扫码登录）；
- 重点检查 `LoginInfo.loginType`/`authLevel` 落库值是否与改造前一致（可以先跑一遍改造前的测试记录落库值，再对比改造后是否一致）；
- 并发登录踢出策略（`SessionDataManagerImpl.checkConcurrentLogin`）、`request.changeSessionId()` 行为不应受影响，建议单独测一遍多端登录场景。

**回滚方式**：这是纯函数抽取，`git revert` 即可，不涉及数据库变更，无状态迁移。

---

## P1：`AuthenticationMethod` 抽象（已完成）

**范围**：新增接口 `AuthenticationMethod<C>`、`AuthenticatedPrincipal`，把 P0 之后的三条现有路径（密码/LDAP/第三方）分别包一层 `PasswordAuthenticationMethod`/`LdapAuthenticationMethod`/`ThirdPartyAuthenticationMethod`。

**关键约束**：这一步*只做包装*，`UserAuthManagerImpl`/`LdapUserManagerImpl`/`ThirdAuthManagerImpl` 的校验流程不重写。**不要求 Controller 改成统一调用 `AuthenticationMethod`**——三个 Controller 继续调用各自的 Manager，包装层用于让后续认证方式具备统一形状。

**回归验证点**：新增的包装类需要单元测试覆盖，验证包装前后行为一致（`methodCode()`/`authLevel()` 返回值与之前硬编码的值一致）。不需要额外的端到端回归，因为没有改动任何调用链路。

**回滚方式**：删除新增类文件，无其它影响。

### P1 后续整理：用户目录与 LDAP 职责拆分（已完成）

- 通用目录维护：`TenantUserDirectoryManager` / `TenantUserDirectoryManagerImpl`、`TenantUserDirectoryController`，新路径为 `/sys/user-directory/*`；
- LDAP 专属能力：`LdapUserManager` / `LdapUserManagerImpl`、`LdapUserController`，只保留 `/sys/ldap/login` 和 `/sys/ldap/sync/{directoryId}`；
- 公开的可登录目录发现使用 SQL JSON 投影，并按 `directoryType` 过滤，不返回 `userPwd`、`extProps` 等敏感配置；
- 更新目录时先按 `directoryId` 读取持久化记录，再以持久化 `topUnit` 做租户管理员校验，并禁止修改目录所属租户；
- LDAP 登录/同步拒绝非 LDAP 目录，按登录名查询 LDAP 用户时改用 JNDI 参数化过滤器，避免 LDAP filter 注入；
- 目录维护、租户目录列表和登录目录发现统一使用 `/sys/user-directory`；
- LDAP 登录、LDAP 同步路由保持不变，避免认证链路发布时发生破坏性变更。

---

## P2：USBKey 认证方式（已完成）

**实际交付**：
- 新增 `UsbKeyAuthenticationMethod implements AuthenticationMethod`；
- 复用 `UserBindInfo`，新增 `infoType="UK"` 语义，并在 `F_USER_BIND_INFO` 增加可空的 `PUBLIC_KEY VARCHAR(1024)` 列；
- 新增 Controller 端点：`POST /sys/auth/usbkey/challenge`、`POST /sys/auth/usbkey/login`；
- 新增 Redis key 前缀 `usbkey:challenge:{userCode}`，用 `getAndDelete` 原子消费挑战码防重放；
- 新增 `/bind`/`/unbind`/`/bindInfo` 绑定管理端点；
- 默认通过配置开关 `auth.usb-key.enabled=false` 关闭，避免未接入真实 UKey SDK/驱动前误暴露端点。

**依赖**：签名验证用 JDK 自带 `java.security.Signature`（RSA/ECDSA 均可，取决于 UKey 厂商证书类型），不需要额外三方库。若目标 UKey 走国密 SM2 证书，复用现有已经在项目里的国密支持（`DefaultPasswordEncoder` 已经用到国密库，具体依赖以现有 `pom.xml` 里已引入的国密库为准，避免引入第二套国密实现）。

**回归验证点**：
- 新增端点的单测（挑战码生成、过期、签名校验通过/失败分支）；
- 验证 `judgePower`/`CertificateFilter` 对通过 USBKey 登录产生的 `UserInfo` 鉴权结果与密码登录一致（因为下游读的是同一个 `UserInfo`，理论上零差异，但建议补一条端到端测试固化这个假设）；
- 确认默认关闭时现有登录流程零影响（功能开关本身的回归测试）。

**回滚方式**：关闭 `auth.usb-key.enabled` 配置即可下线，无需代码回滚；如需彻底移除，删除新增类和端点，`UserBindInfo` 里遗留的 `"UK"` 数据行不影响其它 `infoType` 的查询逻辑（`getBindInfoByID` 按 `infoType` 精确匹配）。

---

## P3：生物识别登录（需求触发）

**范围**：
- `BiometricVerifyProvider` 接口 + 至少一个真实厂商实现（厂商选型取决于业务需求，需要用户/采购确认后再开始编码，避免对接一个后续不用的 SDK）；
- `BiometricAuthenticationMethod`；
- 通过配置开关默认关闭。

**注意事项（需要用户决策，不能由工程侧单方面决定）**：
- 生物识别涉及采集/存储人脸/指纹等敏感个人信息，**必须先明确是否需要走个人信息保护合规评估**（国内需符合《个人信息保护法》对敏感个人信息的单独同意、影响评估要求），建议这一步作为独立的产品/法务确认事项，不与工程排期绑定；
- 本设计强制"不在本地存储原始生物特征数据，只存第三方核验服务返回的模板引用"，如果最终选型的厂商方案要求本地留存原始数据，需要重新评估存储加密方案，这会影响 P3 的工作量估算。

**回归验证点**：与 P2 类似，重点是"核验通过后产出的 `UserInfo` 走既有鉴权路径零差异"这条端到端断言。

**回滚方式**：配置开关关闭；数据表可保留（不影响其它功能）或按需清空。

---

## P4：SSO 协议适配器抽象 + CAS 打样（已完成）

**实际交付**：
- 新增 `SsoProtocolAdapter` 接口、`SsoUserPrincipal`；
- `TenantUserDirectory.directoryType` 扩展 `LDAP/CAS/OIDC/SAML2` 取值语义，租户 IdP 配置放在各自的 `extProps`；
- 新增 `SsoManagerImpl`，按 `directoryId` 读取租户目录，再按 `directoryType` 选择无状态适配器；
- 新增 `CasProtocolAdapter`（手写 ticket 校验，几十行 HTTP 调用）；
- 新增独立 `SsoController` 及 `GET /sys/sso/authUrl/{directoryId}`、`GET /sys/sso/callback/{directoryId}`；
- SSO 登录通过 `LoginSessionHelper` 统一收尾，首次登录按目录默认角色/岗位/职务 JIT 建号。

**多租户配置边界**：`auth.sso.callback-base-url` 是本平台对外回调地址前缀，放在全局配置中是正确的；每个租户自己的 `casServerUrl`、OIDC 端点和企业凭据保存在 `TenantUserDirectory.extProps`。不同租户可使用不同协议，或同用 CAS 但配置不同服务器。一个租户通常只有一个企业目录；如存在多个，本轮只考虑不同协议类型，不考虑同协议重复目录。

**为什么选 CAS 打样而不是 OIDC**：CAS 协议最简单（重定向带 ticket、服务端换用户信息，无需处理 JWT/签名），用来验证 `SsoProtocolAdapter` 抽象是否好用、`TenantUserDirectory.extProps` 是否够表达协议配置，比一开始就啃 OIDC 的 Authorization Code + JWKS 校验风险更低、反馈更快。

**回归验证点**：
- 现有 LDAP 登录、LDAP 目录管理（CRUD、同步）功能零回归，SSO 由独立 `SsoManagerImpl`/`SsoController` 承载，不改 LDAP 登录调用链；
- 已有 CAS 响应解析、URL 构造和 SSO 用户稳定标识单元测试；真实 CAS Server 端到端联调放到首个客户触发的 D1 阶段。

**回滚方式**：`directoryType` 新增值不影响现有 `"LDAP"` 记录；代码层面新增分支可整体回退，LDAP 分支不受影响。

---

## P5：OIDC/OAuth2 适配器（已完成）

**实际交付**：新增 `OidcProtocolAdapter`，用现有 `RestTemplate` 实现"授权码 → access token → userinfo"流程，端点、scope 和用户字段映射全部由租户目录 `extProps` 提供，未引入新依赖。`SsoManagerImpl` 无需修改即能按 `directoryType=OIDC` 自动路由。

**能力边界**：适用于 token 表单交换和 Bearer userinfo 调用形状兼容的 OIDC/OAuth2 IdP。后续安全加固已实现默认 `id_token` 严格验签（JWKS 签名、issuer、audience、有效期、nonce），仅显式配置 `requireIdToken=false` 时允许纯 OAuth2 userinfo 形态，字段规范见 [目录扩展参数](../../Description/tenant-user-directory-ext-props.md)。企业微信/钉钉只在实际协议兼容"授权码 + 表单换 token + Bearer userinfo"时才能纯配置接入；否则等真实客户需求出现后新增独立厂商适配器。

**回归验证点**：已有授权 URL、token 响应、标准/自定义字段映射和 `id_token` 验签单元测试。真实 Keycloak/Auth0 等 IdP 端到端回归属于 D1 生产化阶段，不属于 P5 打样已完成范围。

**回滚方式**：禁用/删除 `directoryType=OIDC` 的租户目录即可停用；适配器本身不影响 LDAP/CAS 路径。

### P5 之后的 SSO 后端研发触发路径

- **D0（当前）**：保留 P4/P5 打样和本技术规范，无明确客户时不继续投入。
- **D1（首个 CAS/标准 OIDC 客户触发）**：目录 DTO 脱敏、敏感字段保留原值、state 与 `directoryId` 绑定和 OIDC `id_token` 验签已随 P4/P5 安全加固完成；剩余为配置校验/连通性测试接口（只对租户管理员开放并防 SSRF）和真实 IdP 后端回归，粗估 5–9 人天。
- **D2（企业微信/钉钉客户触发）**：先核对厂商协议，无法复用 `OidcProtocolAdapter` 时新增独立适配器和后端集成测试，每个厂商粗估 3–6 人天，另加客户联调。

以上路径只包含后端支持能力，前端不在当前范围内。

---

## P6：SAML2 适配器（视需求触发，不预设排期）

**范围**：引入 `com.onelogin:java-saml`，新增 `Saml2ProtocolAdapter`。SAML2 涉及 XML 签名验证、证书轮换（IdP 证书到期需要更新 `extProps` 里存的证书），协议本身复杂度高于前两者，**建议只有出现明确客户需求（对接的企业 IdP 只支持 SAML2）时才启动**，避免为假设的需求预先投入。

---

## P7：JWT 基础设施 + M2M client_credentials（已完成）

**实际交付**：

- 精确锁定 `com.nimbusds:nimbus-jose-jwt:10.5`，新增 `JwtTokenService`，用 HS256 签发/校验 JWT；Base64 密钥解码后必须至少 32 字节，issuer 不得为空，有效期必须大于 0；
- 复用 `F_API_CLIENT`，新增 `ApiClient`/`ApiClientDao`/`ApiClientManager`；只有 `STATUS=T` 且密钥正确的客户端才能换取 token；
- 新增 `POST /sys/m2m/token`，仅支持 form 格式的 `grant_type=client_credentials` + `client_id` + `client_secret`；成功返回 `access_token/token_type/expires_in`，错误返回 `error/error_description`，不进入平台通用响应包装，并禁止 token 响应缓存；
- 新增 `JwtAuthenticationFilter`，在 `FilterConfig` 中以 order=2 注册，后续 XSS/限流/Form Filter 顺延；只允许 Bearer 身份访问 `auth.m2m.resource-path-prefix`（默认 `/dde/gateway`）；
- JWT 中使用 `sub=m2mApi:{clientId}` 隔离真实用户，并签名保护 `aud/applicationId`、`topUnit`、`roleCode`；校验后的 `ApiClientPrincipal` 只写 request attribute，不创建/改写 `HttpSession`；
- `SessionDataUtils` 优先使用显式 Bearer 身份，但 `DoApiController.judgePower` 不把虚拟 API Client 当成数据库用户查角色，而是直接校验租户、应用和 `BOUND_ROLE_CODE`；这是对旧设计中“`judgePower` 无需改动”假设的有意修正；
- `/sys/m2m/token` 复用登录限流档位。`CsrfFilter` 对无 `Origin/Referer` 的服务端请求已自然放行，不需要额外豁免路径；
- 修复 `DefaultPasswordEncoder.checkPassword()` 在 BCrypt 配置下重新编码导致永远不匹配的旧问题，SHA1/SM3 等现有算法的校验语义保持不变。

**运维前置**：

1. 使用安全随机源生成至少 32 字节密钥，Base64 编码后设置 `LOCODE_M2M_JWT_SIGNING_KEY`；
2. 配置 `auth.m2m.enabled=true`，按需设置 issuer、token 有效期和资源路径；
3. `CLIENT_SECRET_HASH` 必须用当前系统 `PasswordEncoder` 生成，其中用于编码的临时 `UserInfo.userCode` 必须等于 `clientId`；
4. 为客户端填写与目标 DDE API 一致的 `TOP_UNIT`、`APPLICATION_ID` 和 `BOUND_ROLE_CODE`。

**已验证**：P7 定向测试 27 条全部通过，覆盖配置绑定/开关、密钥长度、签名篡改、issuer、过期、路径限制、Bearer 错误响应、请求作用域优先级、Session 兼容、租户/应用/角色边界、客户端密钥、OAuth 响应字段、限流和 CSRF 服务端请求。

**已知边界**：客户端状态只在签发 token 时检查；已签发 JWT 在过期前不会因 `STATUS=F` 而精确吊销。P7 不提供 client CRUD 管理端点/前端、scope、refresh token、RS256/JWKS 和代表用户的 token。

**回滚方式**：保持 `auth.m2m.enabled=false` 即不注册 token 端点、JWT 服务和 Filter。`SessionDataUtils`/`judgePower` 新分支没有 request attribute 时不会触发，普通 Session 请求等价于改造前行为；`F_API_CLIENT` 可保留。

---

## P8：平台作为 Authorization Server（代表用户场景，视需求触发）

**范围**：`grant_type=authorization_code` 完整流程、用户授权确认页、`F_API_CLIENT_AUTHORIZATION` 表、refresh_token 机制。**建议只有出现"第三方系统需要以真实用户身份调用平台 API"的明确场景时才启动**，工作量和安全复杂度（授权页面的 CSRF/重定向校验、refresh_token 的存储和吊销）明显高于 P7，不应该在需求不明确时提前投入。

---

## 每阶段通用的验证清单（Checklist）

无论具体阶段，涉及登录/认证路径的改动，上线前建议逐项确认：

- [ ] 密码登录（正常/密码错误/账号锁定三种分支）
- [ ] LDAP 登录（正常/LDAP 服务不可用/JIT 建号）
- [ ] 第三方账号登录 + 扫码登录
- [ ] 自动登录（`accessToken` 复用）
- [ ] 并发登录踢出策略（web/mobile 分别限制）
- [ ] `request.changeSessionId()` 触发时机不变（防 Session 固定攻击）
- [ ] 登出后 `LoginInfo` 自动登录关闭
- [ ] `CertificateFilter` 各 `groupRole` 分支（anonymous/logged/tenantMember/tenantAdmin 等）鉴权结果不变
- [ ] DDE 网关 Session 用户的 `judgePower`（anonymous/logged/角色交集三种分支）鉴权结果不变
- [ ] M2M 的租户、应用、绑定角色三重边界和 Bearer 路径限制通过回归
- [ ] 新增/修改的配置项都有默认值且默认关闭新功能（不因为升级配置文件缺失新 key 导致启动失败或新功能意外开启）

## 当前里程碑和后续触发关系

```
P0✓ ── P1✓ ─┬─ P2✓ ─── P3（需求触发）
             ├─ P4✓ ── P5✓ ─── P6（需求触发）
             └─ P7✓ ── P8（需求触发）
```

P0/P1/P2/P4/P5/P7 已完成。P3/P6/P8 继续保持需求触发；SSO 方向继续保持 D0，等真实客户协议确定后再启动 D1/D2。
