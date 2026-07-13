# 认证框架重构 —— 分阶段实施计划

> 架构设计见《auth-refactor-design.md》。本文只关注"怎么分批、低风险地落地"，每个阶段给出范围、交付物、回归验证点、回滚方式。

## 分阶段总览

| 阶段 | 目标 | 对应需求 | 风险等级 | 是否需要新依赖 |
|---|---|---|---|---|
| P0 | 抽取登录收尾逻辑，修复已发现的代码漂移 | 为需求一、二打基础 | 低（纯内部重构，行为保持） | 无 |
| P1 | `AuthenticationMethod` 抽象 + 包装现有三条登录路径 | 需求一（框架部分） | 低（不改外部契约） | 无 |
| P2 | USBKey 认证方式落地（打样，验证抽象） | 需求一 | 中 | 无（签名验证用 JDK 自带） |
| P3 | 生物识别 + 实名认证（复用 P2 的 Provider 模式） | 需求一 | 中 | 视选定厂商 SDK |
| P4 | SSO 协议适配器抽象 + CAS 打样 | 需求二（框架部分） | 中 | 无（CAS 手写） |
| P5 | OIDC 适配器落地 | 需求二 | 中 | `oauth2-oidc-sdk` |
| P6 | SAML2 适配器（视需求触发） | 需求二 | 中高 | `java-saml` |
| P7 | JWT 基础设施 + M2M client_credentials | 需求三 | 中高（新增对外攻击面） | `nimbus-jose-jwt` |
| P8 | 平台作为 Authorization Server（代表用户场景，视需求触发） | 需求三 | 高 | 复用 P7 依赖 |

**建议执行顺序**：P0 → P1 必须先做（是后面所有阶段的地基）。P2~P3、P4~P6、P7~P8 三组内部有顺序依赖，但三组之间彼此独立，可以按业务优先级并行排期（比如客户明确要 SSO 但暂不需要 USBKey，可以先做 P4/P5，把 P2/P3 往后放）。

---

## P0：抽取登录收尾逻辑（地基，必须先做）

**范围**：新增 `LoginSessionHelper` + `LoginContext`（设计文档 3.2 节），改造 5 个调用点：
- `UserAuthManagerImpl.userLogin`
- `UserAuthManagerImpl.userAutoLogin`
- `EnterpriseUserManagerImpl.enterpriseLogin`
- `ThirdAuthManagerImpl.thirdPartyLogin`
- `ThirdAuthManagerImpl.completeQrCodeLogin`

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

## P1：`AuthenticationMethod` 抽象

**范围**：新增接口 `AuthenticationMethod<C,R>`、`AuthenticatedPrincipal`，把 P0 之后的三条现有路径（密码/LDAP/第三方）分别包一层 `PasswordAuthenticationMethod`/`LdapAuthenticationMethod`/`ThirdPartyAuthenticationMethod`。

**关键约束**：这一步*只做包装*，`UserAuthManagerImpl`/`EnterpriseUserManagerImpl`/`ThirdAuthManagerImpl` 内部实现不删除、不搬家，`AuthenticationMethod` 实现类内部直接调用这三个 Manager 现有的私有校验逻辑（可能需要把校验逻辑从 `private` 提升为 package-private 或抽出一个小方法，但方法内容不变）。**不要求 Controller 改成统一调用 `AuthenticationMethod`**——三个 Controller 继续调用各自的 Manager，`AuthenticationMethod` 包装层此阶段的价值在于"提供统一形状供 P2 起的新认证方式对齐"，而不是立即替换现有调用链路。这样即使 P1 完成后发现抽象设计不合适，回滚成本也极低（删掉包装类即可，不影响任何已在跑的登录路径）。

**回归验证点**：新增的包装类需要单元测试覆盖，验证包装前后行为一致（`methodCode()`/`authLevel()` 返回值与之前硬编码的值一致）。不需要额外的端到端回归，因为没有改动任何调用链路。

**回滚方式**：删除新增类文件，无其它影响。

---

## P2：USBKey 认证方式（打样）

**范围**：
- 新增 `UsbKeyAuthenticationMethod implements AuthenticationMethod`；
- `UserBindInfo` 新增 `infoType="UK"` 用法（不改表结构，纯新增数据语义）；
- 新增 Controller 端点：`POST /sys/auth/usbkey/challenge`、`POST /sys/auth/usbkey/login`；
- 新增 Redis key 前缀 `authchallenge:{userCode}`（复用现有 cache-redis，不新增基础设施）；
- 绑定管理接口（用户在已登录状态下上传 UKey 公钥/证书完成绑定）——可参考 `ThirdPartAuthController` 的 `/bind`/`/unbind`/`/bindList` 三个端点模式新增一组 `/sys/auth/usbkey/bind` 等价端点。
- 默认通过配置开关 `framework.auth.usbkey.enabled=false` 关闭，避免未接入真实 UKey SDK/驱动前误暴露端点。

**依赖**：签名验证用 JDK 自带 `java.security.Signature`（RSA/ECDSA 均可，取决于 UKey 厂商证书类型），不需要额外三方库。若目标 UKey 走国密 SM2 证书，复用现有已经在项目里的国密支持（`DefaultPasswordEncoder` 已经用到国密库，具体依赖以现有 `pom.xml` 里已引入的国密库为准，避免引入第二套国密实现）。

**回归验证点**：
- 新增端点的单测（挑战码生成、过期、签名校验通过/失败分支）；
- 验证 `judgePower`/`CertificateFilter` 对通过 USBKey 登录产生的 `UserInfo` 鉴权结果与密码登录一致（因为下游读的是同一个 `UserInfo`，理论上零差异，但建议补一条端到端测试固化这个假设）；
- 确认默认关闭时现有登录流程零影响（功能开关本身的回归测试）。

**回滚方式**：关闭 `framework.auth.usbkey.enabled` 配置即可下线，无需代码回滚；如需彻底移除，删除新增类和端点，`UserBindInfo` 里遗留的 `"UK"` 数据行不影响其它 `infoType` 的查询逻辑（`getBindInfoByID` 按 `infoType` 精确匹配）。

---

## P3：生物识别 + 实名认证

**范围**：
- `BiometricVerifyProvider` 接口 + 至少一个真实厂商实现（厂商选型取决于业务需求，需要用户/采购确认后再开始编码，避免对接一个后续不用的 SDK）；
- `BiometricAuthenticationMethod`；
- 实名认证新增表 `F_USER_REALNAME_INFO` + `RealnameVerifyProvider` 接口 + `RealnameAuthManager.assertVerified(userCode)`；
- 两者都通过配置开关默认关闭。

**注意事项（需要用户决策，不能由工程侧单方面决定）**：
- 生物识别涉及采集/存储人脸/指纹等敏感个人信息，**必须先明确是否需要走个人信息保护合规评估**（国内需符合《个人信息保护法》对敏感个人信息的单独同意、影响评估要求），建议这一步作为独立的产品/法务确认事项，不与工程排期绑定；
- 本设计强制"不在本地存储原始生物特征数据，只存第三方核验服务返回的模板引用"，如果最终选型的厂商方案要求本地留存原始数据，需要重新评估存储加密方案，这会影响 P3 的工作量估算。

**回归验证点**：与 P2 类似，重点是"核验通过后产出的 `UserInfo` 走既有鉴权路径零差异"这条端到端断言。

**回滚方式**：配置开关关闭；数据表可保留（不影响其它功能）或按需清空。

---

## P4：SSO 协议适配器抽象 + CAS 打样

**范围**：
- 新增 `SsoProtocolAdapter` 接口、`SsoUserPrincipal`；
- `TenantUserDirectory.directoryType` 支持新增值（当前只有 LDAP，需求二要求扩展为 LDAP/OIDC/SAML2/CAS，本阶段先加 CAS）；
- `EnterpriseUserManagerImpl` 按 `directoryType` 分发到 LDAP 校验或 SSO 适配器（新增 `if/switch` 分支，不改动 LDAP 分支现有代码）；
- 新增 `CasProtocolAdapter`（手写 ticket 校验，几十行 HTTP 调用）；
- 新增端点 `GET /sys/sso/authUrl/{directoryId}`、`GET /sys/sso/callback/{directoryId}`（新增 Controller 或在现有 `LdapUserController` 基础上新增方法，建议新增独立 `SsoController` 避免 `LdapUserController` 职责继续膨胀）。

**为什么选 CAS 打样而不是 OIDC**：CAS 协议最简单（重定向带 ticket、服务端换用户信息，无需处理 JWT/签名），用来验证 `SsoProtocolAdapter` 抽象是否好用、`TenantUserDirectory.extProps` 是否够表达协议配置，比一开始就啃 OIDC 的 Authorization Code + JWKS 校验风险更低、反馈更快。

**回归验证点**：
- 现有 LDAP 登录、LDAP 目录管理（CRUD、同步）功能零回归（这是本阶段唯一的"老功能不能坏"验证点，因为改动点在 `EnterpriseUserManagerImpl` 内部新增分支）；
- 新增 CAS 登录端到端测试（需要一个测试用的 CAS Server，可用开源 `apereo/cas-overlay-template` 起一个本地测试实例）。

**回滚方式**：`directoryType` 新增值不影响现有 `"LDAP"` 记录；代码层面新增分支可整体回退，LDAP 分支不受影响。

---

## P5：OIDC 适配器

**范围**：引入 `com.nimbusds:oauth2-oidc-sdk`，新增 `OidcProtocolAdapter`。**新增依赖需要走一次安全依赖评估**（检查 CVE 历史、版本锁定策略——遵循项目现有约定，精确锁版本号，不用版本区间）。

**回归验证点**：同 P4，另外需要验证 JWT/JWKS 校验逻辑本身的正确性（建议用一个真实的免费 OIDC 测试 IdP，如 Auth0 免费额度或本地 Keycloak 容器，做一次完整的端到端登录验证，不要只靠 mock）。

**回滚方式**：同 P4。移除依赖前需确认没有其它模块间接用到（预期不会，因为是新引入的单一用途库）。

---

## P6：SAML2 适配器（视需求触发，不预设排期）

**范围**：引入 `com.onelogin:java-saml`，新增 `Saml2ProtocolAdapter`。SAML2 涉及 XML 签名验证、证书轮换（IdP 证书到期需要更新 `extProps` 里存的证书），协议本身复杂度高于前两者，**建议只有出现明确客户需求（对接的企业 IdP 只支持 SAML2）时才启动**，避免为假设的需求预先投入。

---

## P7：JWT 基础设施 + M2M client_credentials

**范围**：
- 引入 `nimbus-jose-jwt`（如果 P5 已经引入了 `oauth2-oidc-sdk`，这个依赖通常已经作为其传递依赖存在，需要核实版本冲突问题，理论上可以只维护一个 Nimbus 系版本）；
- 新增表 `F_API_CLIENT`；
- 新增 `JwtIssuer`/`JwtValidator` 工具类；
- 新增端点 `POST /sys/auth/oauth/token`（仅支持 `grant_type=client_credentials`）；
- 新增 `JwtAuthenticationFilter`（Servlet Filter），在 `FilterConfig` 里注册，`order` 建议插在 `SecurityHeadersFilter(1)` 和 `XssFilter(2)` 之间；
- 改造 `SessionDataUtils.getSessionUser`（或其内部实现），新增"若请求作用域已有 JWT 解析出的身份，优先使用；否则回退到 Session"的逻辑——**这是整个重构里唯一一处需要 touch 现有鉴权代码读取路径的改动，必须单独、仔细地做回归测试**；
- `RateLimitFilter` 为 `/sys/auth/oauth/token` 新增限流档位；
- 复核 `CsrfFilter` 豁免规则是否已自然覆盖 M2M 调用（见设计文档 5.4 节），必要时补充豁免路径配置。

**回归验证点（本阶段风险最高，验证要最充分）**：
- **现有所有基于 Session 的接口鉴权行为必须零回归**——写一组测试专门验证"没有携带 `Authorization: Bearer` 的请求，`getSessionUser` 行为与改造前完全一致"；
- 新增 JWT 路径的测试：签名校验失败、过期、`aud`/`topUnit` 不匹配、`BOUND_ROLE_CODE` 对应的角色鉴权是否正确接入 `judgePower`；
- 安全测试：确认 JWT 无法被用来伪造成任意 `userCode`（`sub` 必须是 `apiclient:` 前缀 + `clientId`，与真实用户 `userCode` 空间隔离，防止 `judgePower`/`SecurityMetadata` 里任何按 `userCode` 精确匹配的逻辑被冒用）；
- 限流、CSRF 豁免的针对性测试。

**回滚方式**：`JwtAuthenticationFilter` 可通过配置开关整体禁用（不注册该 Filter Bean），`getSessionUser` 的新增分支在 Filter 未启用时也不会被触发（因为请求作用域不会有 JWT 身份），等价于完全回退到改造前行为。数据库新表不影响其它功能，可保留。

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
- [ ] DDE 网关 `judgePower`（anonymous/logged/角色交集三种分支）鉴权结果不变
- [ ] 新增/修改的配置项都有默认值且默认关闭新功能（不因为升级配置文件缺失新 key 导致启动失败或新功能意外开启）

## 里程碑建议（时间线交给排期，这里只给顺序和依赖关系）

```
P0 ─┬─ P1 ─┬─ P2 ─── P3
    │      │
    │      └─ P4 ─┬─ P5 ─── P6（触发式）
    │             │
    └─────────────┴─ P7 ─── P8（触发式）
```

P0/P1 是唯一的强制前置阶段；P2/P3、P4~P6、P7/P8 三条线在 P1 完成后即可并行推进，具体先做哪条线，取决于业务侧优先级（先接哪个客户的 SSO、先满足哪个客户的强认证要求、是否已有第三方系统等待接入 API）。
