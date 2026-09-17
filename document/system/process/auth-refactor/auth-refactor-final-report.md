# 认证重构阶段总结与交接报告

> 报告日期：2026-07-15
> 代码基线：`4570fe24 docs: clarify directory extensions and m2m tokens`
> 适用范围：`locode-platform-core`、`locode-background-apis`、认证相关 SQL 和 `document/authenticate`

## 1. 执行摘要

本轮工作已经把平台认证能力整理成三条相互独立、可继续扩展的主线：

1. **交互式用户认证**：密码、自动登录、LDAP、消费级第三方账号、USBKey 和企业 SSO 最终都通过统一的登录收尾逻辑写入 `UserInfo`、`LoginInfo` 和 Session。
2. **企业身份源**：`TenantUserDirectory` 负责租户级目录配置，LDAP、CAS、OIDC 由各自服务/协议适配器负责，目录配置按 `directoryType` 路由，不再把所有逻辑堆在 LDAP 类中。
3. **机器身份认证**：M2M 使用 `client_credentials + HS256 JWT`，API Client 不伪装成数据库用户，只在请求作用域保存机器身份，并在 DDE 网关入口单独校验租户、应用和绑定角色。

基础阶段已完成：P0、P1、P2、P4、P5、P7。P3（生物识别）、P6（SAML2）、P8（平台作为 Authorization Server）仍保持需求触发，不建议在没有真实客户协议或业务场景时提前实现。

当前最重要的结论是：

- 普通用户登录不要求指定租户或应用。用户可以先登录平台，再创建租户和应用；登录流程不应强制校验用户是否已经属于某个租户。
- M2M JWT 已有有效期，默认 `7200` 秒；`ApiClientAuthenticationContext` 只保存当前请求中已经校验通过的身份，不负责过期判断。
- `client_credentials` 不需要 `refresh_token` 接口。令牌过期后，客户端重新调用现有 `/sys/m2m/token` 即可换取新令牌。

本轮相关提交（按功能顺序）包括：

| 提交 | 内容 |
| --- | --- |
| `3d1f7d72` | P4 SSO 适配器抽象和 CAS 打样 |
| `eda3a84f` | P5 OIDC/OAuth2 适配器和统一认证配置 |
| `c9154491` | P7 M2M JWT 基础设施 |
| `8d094d6d` | 用户目录与 LDAP 职责拆分 |
| `0d819451` | 统一租户用户目录路由 |
| `614cdb4b` | 认证安全加固、配置默认值、状态和 URL 校验 |
| `4570fe24` | 目录扩展参数和 M2M 生命周期文档 |

## 2. 分阶段完成情况

| 阶段 | 状态 | 完成内容 | 当前边界 |
| --- | --- | --- | --- |
| P0 | 已完成 | 抽取统一登录收尾逻辑 | 尚需更多真实环境端到端回归 |
| P1 | 已完成 | `AuthenticationMethod` 抽象；密码、LDAP、第三方认证包装；目录与 LDAP 职责拆分 | Controller 仍保留原有兼容入口 |
| P2 | 已完成/打样 | USBKey 挑战-应答、绑定管理、RSA/ECDSA 验签 | 没有真实 UKey 驱动联调；SM2 尚未接入 |
| P3 | 需求触发 | 生物识别 | 需要厂商、合规和数据存储方案 |
| P4 | 已完成/打样 | SSO 适配器抽象、CAS 登录、state 防重放、JIT 建号 | 真实 CAS 联调仍待客户触发 |
| P5 | 已完成/打样 | 通用 OIDC/OAuth2 授权码登录、userinfo、可选/默认启用的 `id_token` 验签 | 尚未完成多家真实 IdP 的端到端验证 |
| P6 | 需求触发 | SAML2 适配器 | 当前没有 `Saml2ProtocolAdapter` |
| P7 | 已完成 | API Client、M2M JWT、Bearer 过滤器、DDE 机器权限分支 | 无客户端 CRUD、scope、精确吊销或 refresh token |
| P8 | 需求触发 | 平台作为 OAuth2 Authorization Server，代表用户调用 | 需要完整授权码、用户同意、refresh token 和吊销模型 |

## 3. 已完成的代码和设计工作

### 3.1 统一登录收尾和认证方式抽象

新增 `LoginContext` 和 `LoginSessionHelper`，统一完成：

- 创建/更新 `LoginInfo`；
- 写入 Session；
- 保存登录记录；
- 设置 `loginType` 和 `authLevel`。

统一收尾已用于密码、自动登录、LDAP、第三方账号、扫码登录和程序化登录。新增的 `AuthenticationMethod<C>` / `AuthenticatedPrincipal` 作为后续认证方式的统一形状，但当前 Controller 仍调用原有 Manager，以保持现有接口兼容。

关键入口：

- `system/utils/LoginSessionHelper.java`
- `framework/certification/AuthenticationMethod.java`
- `system/auth/PasswordAuthenticationMethod.java`
- `system/auth/LdapAuthenticationMethod.java`
- `system/auth/ThirdPartyAuthenticationMethod.java`
- `system/auth/UsbKeyAuthenticationMethod.java`

### 3.2 普通密码登录和自动登录

- 密码校验集中在 `UserAuthManagerImpl.validatePasswordCredential`，不写 Session、不落登录记录，方便其它认证入口复用。
- 登录时 `topUnit` 和 `applicationId` 都是可选上下文，不强制要求用户已经属于租户或应用。
- 未提供 `topUnit` 时使用平台系统租户上下文，便于平台级操作；不能再添加“必须已经属于目标租户”的登录前置校验。
- 自动登录通过 `userCode + accessToken` 查出的 `LoginInfo` 确定用户，不再信任客户端额外提交的 `username`，避免有效自动登录凭证被用于切换到另一个用户。
- 修复 BCrypt 配置下密码校验重新编码导致永远不匹配的问题。

### 3.3 用户目录和 LDAP

通用目录维护与 LDAP 专属操作已拆开：

- 通用目录 CRUD：`/sys/user-directory/*`；
- LDAP 登录：`/sys/ldap/login`；
- LDAP 同步：`/sys/ldap/sync/{directoryId}`；
- 登录目录发现：`/sys/user-directory/listCanLogin/{directoryType}`。

安全和边界处理包括：

- 目录更新按持久化记录校验租户管理员，禁止通过请求体改变目录所属租户；
- LDAP 登录/同步拒绝非 LDAP 目录；
- LDAP 用户查询使用 JNDI 参数化过滤器，避免把登录名直接拼入 LDAP filter；
- 公开目录发现使用 SQL 投影，不返回 `userPwd`、`extProps` 等敏感配置；
- 查询/更新接口对 `clientSecret`、`appSecret` 等敏感扩展字段做脱敏和保留原值处理。

`TenantUserDirectory.extProps` 的完整字段规范已经单独维护在：

- [`tenant-user-directory-ext-props.md`](../../Description/tenant-user-directory-ext-props.md)

该文档覆盖 LDAP、CAS、OIDC、SAML2 预留格式以及 WX/DD/QQ/FS 与用户目录配置的边界。

### 3.4 USBKey

已实现并默认关闭：

- `POST /sys/auth/usbkey/challenge`；
- `POST /sys/auth/usbkey/login`；
- `/bind`、`/unbind`、`/bindInfo` 绑定管理；
- Redis challenge key：`usbkey:challenge:{userCode}`；
- challenge 使用原子 `getAndDelete` 防重放；
- `F_USER_BIND_INFO` 使用 `infoType=UK`，公钥放在可空 `PUBLIC_KEY VARCHAR(1024)`；
- JDK `Signature` 支持 RSA/ECDSA，算法由 `auth.usb-key.default-algorithm` 配置。

默认配置：

```yaml
auth:
  usb-key:
    enabled: false
```

必须执行的数据库脚本：

- [`p2_usbkey_bind_info_public_key.sql`](../../../platform/sql/p2_usbkey_bind_info_public_key.sql)

当前仍缺少真实 UKey 客户端/驱动联调、证书吊销策略、SM2 适配和多 UKey 元数据模型。

### 3.5 企业 SSO

SSO 由 `SsoManagerImpl` 按目录的 `directoryType` 查找协议适配器：

- `CAS`：`CasProtocolAdapter`；
- `OIDC`：`OidcProtocolAdapter`；
- `SAML2`：仅保留类型和文档，当前没有适配器。

SSO 流程已经包含：

- Redis state，带过期时间；
- state 原子消费，防止回调重放；
- state 与 `directoryId`、发起 Session 绑定；
- 回调地址和前端回跳地址校验；
- CAS `service` 地址精确绑定；
- OIDC `redirect_uri` 去除 state 参数，保持与 IdP 注册地址稳定一致；
- OIDC token endpoint、userinfo endpoint、JWKS endpoint 的 URL 校验；
- 首次登录 JIT 创建用户、租户根机构关系和默认角色。

OIDC 当前实际行为以代码为准：默认要求 token 响应包含 `id_token`，如果存在则验证 JWKS 签名、issuer、audience、有效期和 nonce；只有明确配置 `requireIdToken=false` 时才允许纯 OAuth2 userinfo 形态。企业微信/钉钉只有在实际接口兼容“授权码 + 表单换 token + Bearer userinfo”时才能复用 OIDC 适配器，否则应新增独立厂商适配器。

### 3.6 第三方账号登录

消费级第三方账号（WX/DD/QQ/FS）仍由 `ThirdAuthManager` 负责，与企业 SSO 保持边界：

- 第三方账号是现有平台账号的附加登录方式，不负责企业组织架构；
- 企业 SSO 才是租户级身份权威，可 JIT 建号；
- state、二维码状态和回调地址增加过期、清理和白名单校验；
- 定时清理任务清理过期 `ThirdAuthState`；
- `F_USER_BIND_INFO` 增加唯一约束脚本，避免同一第三方绑定重复占用。

### 3.7 M2M API Client 和 JWT

M2M 仅在 `auth.m2m.enabled=true` 时注册：

```yaml
auth:
  m2m:
    enabled: false
    issuer: locode
    signing-key-base64: ${LOCODE_M2M_JWT_SIGNING_KEY:}
    access-token-seconds: 7200
    resource-path-prefix: /dde/gateway
```

签发接口：

```http
POST /sys/m2m/token
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials&client_id=<id>&client_secret=<secret>
```

签发时检查：

- `F_API_CLIENT.STATUS=T`；
- client secret 与当前 `PasswordEncoder` 匹配；
- `APPLICATION_ID`、`TOP_UNIT`、`BOUND_ROLE_CODE` 完整。

JWT 包含并签名保护：

- `iss`、`sub=m2mApi:{clientId}`；
- 唯一 `aud=applicationId`；
- `iat`、`exp`、`jti`；
- `topUnit`、`roleCode`。

请求校验路径：

```text
Authorization: Bearer JWT
        ↓
JwtAuthenticationFilter
        ↓
JwtTokenService.validateToken()
        ├─ HS256 签名
        ├─ issuer
        ├─ exp / iat
        └─ client/application/tenant/role 声明
        ↓
ApiClientAuthenticationContext（仅当前 request attribute）
        ↓
SessionDataUtils / DoApiController.judgePower
```

`ApiClientAuthenticationContext` 不判断令牌过期；真正的 `exp` 判断发生在 `JwtTokenService.validateToken()`。过滤器只允许配置的资源路径使用 Bearer，其他路径携带 Bearer 直接返回 403；令牌校验失败返回 401，且不会回落到浏览器 Session。

令牌有效期和换发规则见：

- [`m2m-token.md`](../../Description/m2m-token.md)

当前设计不签发 `refresh_token`。M2M 令牌到期后，客户端重新调用同一个 `/token` 接口即可。精确吊销、scope、客户端管理界面、RS256/JWKS 和代表用户令牌属于后续需求。

## 4. 配置、数据库和发布变更

### 4.1 配置入口

认证配置已经集中到 `AuthProperties`：

- `auth.usb-key`：USBKey；
- `auth.sso`：SSO 回调、state 有效期和默认回跳；
- `auth.third-party`：WX/DD/QQ/FS、二维码和重定向安全；
- `auth.m2m`：M2M 开关、issuer、密钥、有效期和资源路径。

安全默认值已经收紧：

- Cookie Secure 默认从环境变量读取，生产默认开启；
- CSRF 默认开启；
- Rate Limit 默认开启；
- 第三方二维码默认关闭；
- 第三方回调 redirect URI 默认启用白名单校验；
- USBKey 和 M2M 默认关闭。

部署时应复核旧环境变量和 YAML key，特别是 `auth.usb-key.*`、`auth.m2m.*` 和第三方 redirect whitelist。

### 4.2 数据库脚本

脚本不会由 Hibernate 自动执行，发布前必须备份并按数据库类型审核：

| 脚本 | 用途 | 处理方式 |
| --- | --- | --- |
| [`p2_usbkey_bind_info_public_key.sql`](../../../platform/sql/p2_usbkey_bind_info_public_key.sql) | `F_USER_BIND_INFO.PUBLIC_KEY` | 按目标数据库执行对应语句 |
| [`p3_third_auth_bind_unique.sql`](../../../platform/sql/p3_third_auth_bind_unique.sql) | 第三方绑定唯一约束 | 先检查历史重复数据，再加索引 |
| [`p4_sso_directory_type.sql`](../../../platform/sql/p4_sso_directory_type.sql) | CAS/OIDC/SAML2 取值和示例 | 无结构变更，按需参考示例 |

`F_API_CLIENT` 需要确认目标环境已有表结构；当前代码提供实体、DAO 和服务，但没有通用跨数据库建表迁移脚本。正式开放 M2M 前应补齐版本化 DDL 或由部署平台明确管理表结构。

## 5. 验证结果

### 5.1 已完成验证

- 后端跳过测试编译：`mvn -q -DskipTests compile` 已通过；
- 本轮定向测试已通过：

  ```text
  mvn -q -pl locode-platform-core \
    -Dtest=JwtTokenServiceTest,ApiClientManagerImplTest,OAuthTokenControllerTest test
  ```

- P7 定向测试覆盖配置绑定、开关、密钥长度、签名篡改、issuer、过期、资源路径、Bearer 错误响应、Session 优先级、租户/应用/角色边界、client secret、OAuth 响应字段、限流和 CSRF；路线图记录为 27 条。
- 认证相关单元测试包括：登录收尾、认证包装器、USBKey 签名、CAS/OIDC URL 和字段解析、JWT 服务、JWT Filter、M2M 权限和 API Client。

### 5.2 当前测试限制

完整 `mvn -q test` 在当前 JDK 21 环境下无法稳定完成，主要失败原因不是认证断言，而是 Mockito inline mock maker 无法通过 Byte Buddy 自动 attach：

```text
Could not self-attach to current VM using external process
Could not initialize inline Byte Buddy mock maker
```

后续 CI 应选择以下方案之一：

1. 为 Mockito/Byte Buddy 配置显式 `-javaagent`；
2. 使用允许 attach 的 JDK/运行参数；
3. 对不需要 inline mock 的测试改用普通 mock maker。

不能把当前“全量测试失败”直接解释为认证代码失败；发布前仍需要在标准 CI JDK 和真实数据库/Redis 环境执行完整回归。

## 6. 已知问题和技术债

### P0：上线前必须处理

1. **OIDC 文档与代码存在历史表述不一致**：路线图旧段落仍写“未做 `id_token`/JWKS 严格验签”，但当前代码已实现默认 `id_token` 校验。后续应统一路线图、设计文档和配置示例，以代码行为为准。
2. **SSO 生产化验证不足**：尚未完成真实 CAS、Keycloak、Azure/Entra、Auth0 等 IdP 的端到端联调。需要验证反向代理、回调 URL、证书/JWKS 轮换、异常响应和时钟偏差。
3. **敏感配置保护仍需加强**：`clientSecret` 等字段已脱敏和保留原值，但生产环境仍需确认数据库加密、日志脱敏、备份访问控制和密钥轮换方案。
4. **M2M 客户端管理仍需生产化完善**：后端已提供租户管理员 API Client CRUD，创建时会编码客户端密钥；仍缺少密钥轮换和管理界面。
5. **数据库发布流程是手工的**：USBKey、第三方绑定唯一约束和 API Client 表结构需要在部署流水线中版本化、可回滚、可审计。
6. **全量测试环境问题**：CI 必须解决 Mockito/Byte Buddy agent attach，否则每次认证改动都无法获得可靠的全量回归结论。

### P1：有明确需求后优先处理

1. **SAML2**：引入合适协议库，补 XML 签名、metadata、证书轮换和属性映射。
2. **厂商企业登录**：根据真实企业微信/钉钉协议决定是否新增独立适配器，不能假设所有厂商都兼容通用 OIDC。
3. **USBKey 生产化**：真实设备联调、证书吊销、多设备绑定、SM2、客户端错误码和运维工具。
4. **SSO 配置校验和连通性测试接口**：按 `directoryType` 检查必填字段、URL、证书和 endpoint，测试接口只对租户管理员开放并防 SSRF。
5. **M2M 吊销和密钥轮换**：如果客户要求客户端禁用立即生效，需要 token version、denylist、短有效期或集中 introspection 方案。

### P2：只有业务场景出现时启动

1. **生物识别**：先完成厂商选型、个人信息保护合规评估和“只保存不可逆模板引用”的确认，再设计 provider。
2. **P8 代表用户授权**：实现 Authorization Code、redirect URI 精确校验、scope、用户同意、授权码一次性消费、refresh token 轮换和吊销。
3. **RS256/JWKS**：只有需要独立网关/第三方独立验签时才从 HS256 升级，避免提前引入密钥发布和轮换复杂度。

## 7. 下一步行动计划

### 立即行动

1. 在 CI 中修复 Mockito/Byte Buddy agent 配置，重新运行完整 `mvn test`。
2. 修正 `auth-refactor-roadmap.md` 中 OIDC 验签的过时描述，并把本报告和两份专项文档加入认证文档索引。
3. 在部署环境检查三类 DDL：历史重复第三方绑定、`PUBLIC_KEY` 列、`F_API_CLIENT` 表及索引。
4. 对 `application.yaml` 的认证安全默认值做一次环境差异检查，尤其是 Cookie Secure、CSRF、Rate Limit、redirect whitelist 和 M2M/USBKey 开关。

### 首个真实 CAS/OIDC 客户触发时（D1）

1. 锁定 IdP 厂商、协议版本、issuer、回调地址和证书/JWKS 轮换策略；
2. 补目录配置校验和连通性测试；
3. 补真实 IdP 集成测试，覆盖成功、取消授权、重复回调、过期 state、错误 issuer、密钥轮换和反向代理；
4. 复核 JIT 用户的默认角色、租户根机构和重复登录行为；
5. 完成前端目录配置和登录入口后再打开对应 `canLogin` 数据。

### 企业微信/钉钉客户触发时（D2）

1. 先拿到厂商完整接口文档和企业实际配置；
2. 判断是否真的是标准 OAuth2/OIDC userinfo 形状；
3. 不兼容时新增独立 `WeComProtocolAdapter` / `DingTalkProtocolAdapter`，不要污染 `OidcProtocolAdapter`；
4. 为厂商签名、token、用户字段和异常响应增加集成测试。

### 生物识别、SAML2 或代表用户授权触发时

在开始编码前先完成需求确认、数据合规、协议和密钥生命周期评审，再按路线图 P3/P6/P8 拆分实现；不要把这些场景直接塞入现有密码、SSO 或 M2M 分支。

## 8. 发布和回滚清单

### 发布前

- [ ] 生产环境生成至少 32 字节随机 M2M HS256 密钥，并通过 `LOCODE_M2M_JWT_SIGNING_KEY` 注入；
- [ ] 确认 `auth.m2m.enabled=false`、`auth.usb-key.enabled=false`，除非完成对应联调；
- [ ] 确认 M2M `resource-path-prefix` 与实际 DDE 网关路径一致；
- [ ] 复核 `TOP_UNIT`、`APPLICATION_ID`、`BOUND_ROLE_CODE` 三重边界；
- [ ] 备份数据库并执行经过审核的 DDL；
- [ ] 配置 Redis TTL、state 清理任务和限流；
- [ ] 验证反向代理下的 `auth.sso.callback-base-url`；
- [ ] 执行完整单元测试和至少一轮真实 HTTP/Redis/数据库集成测试；
- [ ] 确认日志不输出 client secret、OIDC token、LDAP 密码、公钥私钥或完整回调凭证。

### 回滚

- M2M：设置 `auth.m2m.enabled=false` 并重启，停止注册 token 端点和 JWT Filter；紧急失效全部旧 JWT 时轮换签名密钥；
- USBKey：设置 `auth.usb-key.enabled=false`，不影响密码/LDAP/第三方登录；
- SSO：禁用对应目录的 `canLogin` 或删除 CAS/OIDC 目录记录，不影响 LDAP 目录；
- 代码回滚：优先回滚对应阶段提交，不要删除仍被其它认证类型使用的 `UserBindInfo`、Session 或通用目录字段；
- 数据库：DDL 执行前必须准备各数据库对应的逆向脚本和备份恢复方案。

## 9. 交接入口和关键文件

### 设计与路线图

- [`auth-refactor-design.md`](./auth-refactor-design.md)：整体架构、边界和设计决策；
- [`auth-refactor-roadmap.md`](./auth-refactor-roadmap.md)：P0～P8 阶段和触发条件；
- [`tenant-user-directory-ext-props.md`](../../Description/tenant-user-directory-ext-props.md)：目录扩展参数规范；
- [`m2m-token.md`](../../Description/m2m-token.md)：M2M 有效期、换发和不使用 refresh token 的说明；
- [`thirdpartauth.md`](../../Description/thirdpartauth.md)：消费级第三方账号绑定和扫码登录。

### 代码地标

- 登录收尾：`system/utils/LoginSessionHelper.java`；
- 认证抽象：`framework/certification/AuthenticationMethod.java`；
- 目录维护：`system/controller/TenantUserDirectoryController.java`；
- LDAP：`system/service/impl/LdapUserManagerImpl.java`；
- SSO 编排：`system/service/impl/SsoManagerImpl.java`；
- CAS/OIDC：`system/sso/CasProtocolAdapter.java`、`OidcProtocolAdapter.java`；
- OIDC URL 校验：`system/sso/SsoUrlValidator.java`；
- M2M 签发/校验：`framework/certification/JwtTokenService.java`；
- M2M 请求过滤：`framework/filter/JwtAuthenticationFilter.java`；
- M2M 请求身份：`framework/certification/ApiClientAuthenticationContext.java`；
- DDE 机器权限：`dde/controller/DoApiController.java`；
- M2M 令牌接口：`system/controller/OAuthTokenController.java`；
- 配置：`config/AuthProperties.java` 和 `locode-background-apis/src/main/resources/application.yaml`。

## 10. 重要设计决策记录

1. **普通登录不绑定租户前置资格**：平台用户可能尚未加入任何租户，必须能先登录平台并创建租户/应用；租户和应用是登录后的授权上下文，不是密码凭证校验条件。
2. **企业 SSO 与消费级第三方账号分离**：前者是租户级身份权威并可 JIT 建号，后者是已有平台账号的附加绑定方式。
3. **M2M API Client 不是数据库用户**：使用 `m2mApi:*` 主体和请求作用域身份，避免污染普通用户角色和 Session。
4. **M2M 不使用 refresh token**：`client_credentials` 通过重复调用 `/token` 换发；只有代表用户场景才进入 P8 的 refresh token 设计。
5. **不预先实现低概率协议**：SAML2、生物识别、厂商私有企业登录和代表用户授权都必须由真实需求触发，以免提前引入协议、合规和密钥生命周期复杂度。
6. **不引入 Spring Security 全家桶**：继续使用现有 Filter、Session、权限模型，只在 JWT 场景引入 Nimbus 做签名和解析。
