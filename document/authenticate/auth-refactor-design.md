# 认证框架重构设计方案

> 配套文档：《auth-refactor-roadmap.md》给出分阶段实施计划；本文给出架构设计。
> 前置阅读：`auth-framework-analysis.md`（现状安全分析）、`thirdpartauth.md`（第三方账号绑定实现）、`todolist.md`（本次三个需求的原始任务书）。

## 一、现状问题总结

结合源码逐条核对后，当前框架能满足现有需求，但存在三个结构性问题，直接决定了本次重构的切入点：

1. **登录流程"重复三次"而不共享编排逻辑**。本地密码登录（`UserAuthManagerImpl.userLogin`）、企业 LDAP 登录（`EnterpriseUserManagerImpl.enterpriseLogin`）、第三方账号登录（`ThirdAuthManagerImpl.thirdPartyLogin` / `completeQrCodeLogin`）三处各自手写"构建 `LoginInfo` → `sessionDataManager.setSessionData` → `loginInfoDao.saveLoginInfo`"的尾部逻辑，并已经出现实现漂移：
   - `LoginUtil.createLoginInfo` 默认把 `loginType` 写死成 `ConstValueRepo.USER_LOGIN_TYPE_ENTERPRISE`("E")，四个调用方都要自己再覆盖一次，容易漏改；
   - `ThirdAuthManagerImpl.thirdPartyLogin` 直接用字符串字面量 `"T"` 而不是常量；
   - `completeQrCodeLogin` 甚至没有走 `LoginUtil.createLoginInfo`，是第三份手写的 `LoginInfo` 构建代码；
   - `authLevel` 字段目前只会被写成 1 或 2，`ConstValueRepo` 里为 USB-Key(`K`)/生物识别(`B`) 预留的登录类型从未真正对应过认证强度，`authLevel` 字段本身也没有任何下游消费者（仅在 `AuthController.getClientInfo` 里展示），是一个"占位但未生效"的设计。

   这意味着**每新增一种认证方式，都要在多处手写一份几乎相同又容易出错的胶水代码**——这正是需求一（USBKey/生物识别/实名认证）要解决的根本矛盾。

2. **第三方平台适配是三处平行的 `switch`**（`ThirdAuthManagerImpl` 中 `buildAuthUrl` / `fetchThirdUserInfo` / `getPlatformName`），新增一个平台必须同时改三处，没有任何接口隔离，也没法单独写单测。这是需求二（SSO 接入更多平台）要解决的扩展性问题。

3. **平台完全没有"服务于第三方调用者"的机制**。DDE 网关（`DoApiController.judgePower`）虽然有一套独立于 `@CertificateFilter` 的基于角色的鉴权逻辑，但判断"当前是谁"仍然只认 `SessionDataUtils.getSessionUser(request)`，即只认交互式 HTTP Session（Cookie 或 `x-auth-token`）。外部系统如果没有登录 Session，唯一的路径是把接口标注成 `anonymous`——这不是"认证"，是"放弃认证"。这是需求三要从零建设的部分。

**好消息**：认证（Authentication，"你是谁"）与授权（Authorization，"你能做什么"）在现有代码里已经很干净地分离——`CertificateFilterAspect` / `SecurityMetadata` / `judgePower` 全部只依赖 `SessionDataUtils.getSessionUser(request)` 拿到的 `UserInfo`，与"这个 `UserInfo` 是通过密码、LDAP、第三方 OAuth 还是将来的 USBKey 登录得到的"完全无关。**这条边界是本次重构能做到低风险的关键——本方案只重构"如何产出一个已认证的 UserInfo 并写入上下文"这一步，完全不触碰授权模型（角色、租户、`CertificateFilter` 枚举值、`judgePower`）。**

## 二、总体设计原则

1. **认证内核统一、认证方式插件化**：引入 `AuthenticationMethod` 抽象把三条现有路径"收编"到同一个编排器（Strangler Fig 模式），对外的 Controller 方法签名、返回结构、错误码全部不变，纯内部重构。
2. **只重构认证，不触碰授权**：`CertificateFilter`、`SecurityMetadata`、`judgePower`、角色模型（`GROUP_ROLE_*`/`ROLE_CODE_*`）保持原样。新认证方式落地的目标始终是"产出一个 `UserInfo` 并写入 `SessionDataUtils` 能读到的上下文"，下游鉴权代码零改动。
3. **优先复用已有表结构和机制**，减少迁移面：
   - `TenantUserDirectory.extProps`（已有的 `JSONObject` 通用扩展字段）用来承载 OIDC/SAML/CAS 等新协议的配置，不需要新建"身份源"表；
   - `ThirdAuthState` 表（已有的 OAuth state/二维码状态机）复用为企业 SSO 的 state/nonce 存储；
   - 新增表全部是新增（USBKey/生物识别凭证、实名认证记录、API 客户端），不对现有表做破坏性 `ALTER`。
4. **不引入重型框架**：延续 `auth-framework-analysis.md` 已有结论——不引入 Spring Security/Shiro 全家桶。必要处只引入单一职责的小库（如 `nimbus-jose-jwt` 做 JWT 签发/校验），这一点分析文档里已经作为 P2 待办列出，本次刚好把它纳入统一设计。
5. **每个阶段独立可发布、独立可回滚**，新能力都通过配置开关（`enabled: false` 默认关闭）控制，不与现有登录路径强耦合，出问题可单独关闭而不影响其他路径。

## 三、需求一：认证方式扩展框架（USBKey / 生物识别 / 实名认证）

### 3.1 关键发现：扩展"插槽"其实已经预留，但从未真正打通

`ConstValueRepo` 里早就定义了：

```java
public static final String USER_LOGIN_TYPE_USB_KEY = "K";
public static final String USER_LOGIN_TYPE_BIOLOGICAL = "B";
```

以及 `LoginInfo.authLevel`（1=密码，2=设备绑定，3/4 预期留给更强的凭证）。也就是说前人已经预见到这个需求并占了位，只是从未有代码真正写入 `"K"`/`"B"`，`authLevel` 也没有任何下游消费者去读它。本次设计要做的是**把这些占位常量真正接上**，而不是设计一套全新命名。

### 3.2 先做一次"零风险"的抽取：统一登录收尾逻辑

在动手加新认证方式之前，先把第一节指出的"三处重复且已经漂移"的收尾代码抽成一个共享方法——这是纯行为保持的重构（Strangler Fig 的第一步），本身就修掉了 `thirdPartyLogin` 里 `loginType` 硬编码字符串 `"T"`、`completeQrCodeLogin` 跳过 `LoginUtil.createLoginInfo` 手写 `LoginInfo` 这两个已发现的代码异味，且不改变任何外部行为：

```java
// net.locode.platform.system.utils.LoginSessionHelper（新增，与 LoginUtil 同目录）
public final class LoginSessionHelper {
    public static UserInfo completeLogin(HttpServletRequest request, UserInfo userInfo,
            LoginContext ctx, SessionDataManager sessionDataManager, LoginInfoDao loginInfoDao) {
        LoginInfo loginInfo = LoginUtil.createLoginInfo(request, userInfo, ctx.getLoginSource(),
                ctx.isAutoLogin(), ctx.getTopUnit(), ctx.getApplicationId());
        loginInfo.setLoginType(ctx.getMethodCode());   // 用 ConstValueRepo 常量，不再是字面量
        loginInfo.setAuthLevel(ctx.getAuthLevel());
        sessionDataManager.setSessionData(request, userInfo, loginInfo);
        loginInfoDao.saveLoginInfo(loginInfo);
        return userInfo;
    }
}

// LoginContext：登录上下文参数对象，替代四个管理器里散落的同名局部变量
public class LoginContext {
    private String loginSource;
    private boolean autoLogin;
    private String topUnit;
    private String applicationId;
    private String methodCode;   // 对应 ConstValueRepo.USER_LOGIN_TYPE_*
    private int authLevel;
}
```

`UserAuthManagerImpl.userLogin/userAutoLogin`、`EnterpriseUserManagerImpl.enterpriseLogin`、`ThirdAuthManagerImpl.thirdPartyLogin/completeQrCodeLogin` 五处调用点，把各自构建 `LoginInfo` 之后的三行代码替换成 `LoginSessionHelper.completeLogin(...)` 即可，方法签名、Controller、返回结构完全不变，可以作为一个独立、极低风险的 PR 先行落地并回归测试。

### 3.3 认证方式插件接口：`AuthenticationMethod`

新增统一接口，每种认证方式（密码、LDAP、第三方 OAuth、USBKey、生物识别、实名认证）实现一个：

```java
// net.locode.platform.framework.certification.AuthenticationMethod
public interface AuthenticationMethod<C, R> {
    String methodCode();          // 对应 ConstValueRepo.USER_LOGIN_TYPE_*
    int authLevel();              // 认证强度，供未来"敏感操作需要 authLevel>=N"之类的策略使用
    R authenticate(C credential, HttpServletRequest request);  // 校验凭证，返回已认证的用户标识
}
```

- `C` 是凭证类型（密码登录是 `LoginDto`，USBKey 是签名挑战应答，生物识别是活体校验结果的回调 token）；
- `R` 统一为 `AuthenticatedPrincipal { UserInfo userInfo; Map<String,Object> claims; }`，`claims` 用来携带方式特有的附加信息（比如实名认证核验通过的身份证号掩码），不强行塞进 `UserInfo`；
- 每个实现只关心"怎么证明这是谁"，**不关心 Session 怎么写**——写 Session 统一交给 3.2 节的 `LoginSessionHelper`，从而保证新认证方式天然不会绕过并发登录检查、Session 固定攻击防护等已有安全机制。

现有三条路径按这个接口重新包一层（不改变内部实现，只是把已有逻辑套进统一形状），新增两条按接口新写：

| methodCode | 认证方式 | 实现类 | 状态 |
|---|---|---|---|
| `P` | 用户名密码 | `PasswordAuthenticationMethod`（包装现有 `UserAuthManagerImpl.userLogin` 核心逻辑） | 现有能力包装 |
| `E` | 企业 LDAP | `LdapAuthenticationMethod`（包装现有 `EnterpriseUserManagerImpl.enterpriseLogin`） | 现有能力包装 |
| `T` | 第三方 OAuth | `ThirdPartyAuthenticationMethod`（包装现有 `ThirdAuthManagerImpl.thirdPartyLogin`） | 现有能力包装 |
| `K` | USBKey/UKey | `UsbKeyAuthenticationMethod`（新增） | 需求一新增 |
| `B` | 生物识别 | `BiometricAuthenticationMethod`（新增） | 需求一新增 |
| — | 实名认证 | 见 3.5（不是登录方式，是身份核验，见下方说明） | 需求一新增 |

**为什么现有三条路径"包装"而不是"重写"**：`UserAuthManagerImpl`/`EnterpriseUserManagerImpl`/`ThirdAuthManagerImpl` 各自的 Controller、DTO、异常码已经在生产上跑了很久，前端也已经按现有接口契约对接。包装意味着新建的 `PasswordAuthenticationMethod` 只是把这几个 Manager 的核心校验逻辑抽出来复用，Manager 本身、Controller 接口路径、请求/响应结构完全不动——这是本次重构"低风险"承诺的核心手段：不做一次性大迁移，而是在现有实现之上新长出一层薄的统一编排，旧代码原地继续跑。

### 3.4 USBKey / 生物识别怎么接入

两者的共性是：都需要**预先绑定**（用户在受信任的会话里把一个 UKey 序列号/公钥或一份生物特征模板与账号关联），登录时再做一次"挑战-应答"或"活体核验回调"。这和现有 `UserBindInfo`（`F_USER_BIND_INFO`：`userCode` + `infoType` + `bindId`）的语义高度重合——`infoType` 已经在文档注释里写了 "PC 电脑，CP 手机" 这类设备绑定用途，USBKey/生物识别的绑定信息完全可以复用这张表，只是新增两个 `infoType` 取值：

- `infoType = "UK"`：`bindId` 存 UKey 的证书序列号或设备公钥指纹；
- `infoType = "BM"`：`bindId` 存生物识别服务商返回的模板 ID（**绝不在本地存原始生物特征数据**，这是强制要求——生物特征属于敏感个人信息，本地只存第三方核验服务返回的不可逆模板引用）。

登录时序（USBKey 为例，生物识别把"签名挑战"换成"调用第三方活体核验 SDK/API"即可，流程形状一致）：

```
1. 前端请求挑战码：POST /sys/auth/usbkey/challenge?userCode=xxx
   → 后端生成随机 nonce，存 Redis（key: authchallenge:{userCode}，TTL 60s），返回 nonce
2. USBKey 客户端用设备私钥对 nonce 签名，前端提交：
   POST /sys/auth/usbkey/login { userCode, nonce, signature }
3. UsbKeyAuthenticationMethod.authenticate():
   - 查 UserBindInfo(userCode, "UK") 拿到已绑定的证书/公钥
   - 用公钥验签 signature 是否为 nonce 的合法签名
   - 校验通过 → 返回 AuthenticatedPrincipal，methodCode="K", authLevel=3
4. LoginSessionHelper.completeLogin(...) 写 Session（与其它认证方式完全一致）
```

生物识别通常涉及厂商 SDK/云端核验服务（如公安一所、腾讯天御、阿里云 ID 等），设计上把"调用哪个厂商做活体核验"抽成独立的 `BiometricVerifyProvider` 接口（策略模式，呼应 4.2 节第三方 SSO 适配器的设计手法），`BiometricAuthenticationMethod` 只负责"核验通过后怎么登录"，不关心具体厂商协议：

```java
public interface BiometricVerifyProvider {
    String providerCode();                       // 如 "ALIYUN_ID", "TENCENT_FACE"
    BiometricVerifyResult verify(String bindId, String verifyToken);  // verifyToken 由前端 SDK 核验后拿到
}
```

新增表：`F_USER_UKEY_INFO`（如果 UKey 场景需要比 `UserBindInfo` 更多元数据，比如证书有效期、吊销状态，则单独建表；如果只是"一个序列号对应一个用户"，直接复用 `UserBindInfo` 即可，不建议一开始就建表，等真实需求明确再拆）。**本方案默认先复用 `UserBindInfo`，只有当元数据确实超出 `bindId` 单字段能表达时才拆分新表**——这是"最小变更面"原则的体现。

### 3.5 实名认证：不是登录方式，是身份属性

需要澄清一个容易混淆的点：USBKey/生物识别是"登录时如何证明是你"（认证方式），而实名认证是"这个账号对应的自然人身份是否经过核验"（身份属性），二者正交，不应该合并成同一个抽象。实名认证的落地方式：

1. 新增 `UserInfo` 的核验状态字段（通过 `extProps` 风格的扩展表 `F_USER_REALNAME_INFO` 承载，不直接改 `UserInfo` 表结构——`UserInfo` 目前没有任何 `JSONObject` 扩展列，新增专表比给核心表加列风险更低、更好审计）：
   ```sql
   CREATE TABLE F_USER_REALNAME_INFO (
       USER_CODE VARCHAR(32) PRIMARY KEY,
       REAL_NAME VARCHAR(64),                 -- 建议加密存储或仅存掩码+核验服务侧引用
       ID_CARD_NO_MASK VARCHAR(32),           -- 掩码展示用，不存明文（UserInfo.idCardNo 现状已有明文字段，属历史债务，本次不处理，见"不做事项"）
       VERIFY_PROVIDER VARCHAR(32),           -- 核验服务商
       VERIFY_STATUS VARCHAR(8),              -- P待核验/S成功/F失败
       VERIFY_TIME DATETIME,
       VERIFY_REF VARCHAR(128)                -- 核验服务商返回的核验单号，用于留痕追溯
   );
   ```
2. 实名核验通过后**不改变登录流程**，只是给 `UserPowerInfo`/业务逻辑提供一个可查询的"是否已实名"标志。需要强制实名才能登录/才能使用某功能的场景，用现有 `CertificateFilter` 机制之外新增一个轻量判断（例如在需要强制实名的 Controller 方法里显式调用 `RealnameAuthManager.assertVerified(userCode)`），不需要也不应该塞进 `AuthenticationMethod` 体系。
3. 核验服务商同样走策略接口 `RealnameVerifyProvider`（结构与 `BiometricVerifyProvider` 一致），对接实名认证 API（如支付宝实名认证、公安身份核验接口）。

## 四、需求二：第三方单点登录（SSO）接入框架

### 4.1 现状与目标的差距

现有 `ThirdAuthManagerImpl` 只针对**消费级账号打通**（微信/QQ/钉钉/飞书扫码登录+账号绑定），核心特征是"先有本地账号，第三方账号是附加登录方式"。企业级单点登录（SSO）的语义不同：**第三方 IdP（Identity Provider）是身份的权威来源**，登录时可能需要 Just-In-Time 建立本地账号（类似现有 LDAP 的 `createUserFromLdap` 逻辑），并且协议是标准化的（OAuth2/OIDC、SAML2、CAS），不是像微信/钉钉那样各自定义的私有协议。

主流 SSO 协议三分天下：
- **OIDC (OpenID Connect)**：基于 OAuth2 的身份层，是目前企业 SSO 的主流选择（Azure AD/Entra ID、Okta、Auth0、Keycloak、企业微信/钉钉的"扫码登录第三方系统"模式都支持或首选 OIDC）；
- **SAML 2.0**：传统企业 IdP（ADFS、部分 Okta/OneLogin 部署）仍大量使用，基于 XML + 数字签名，协议复杂度明显高于 OIDC；
- **CAS**：国内高校/部分传统企业机构常见的轻量 SSO 协议。

三种协议的报文格式、握手步骤完全不同，**不可能复用 `ThirdAuthManagerImpl` 现在的"switch 三处硬编码"模式**——每接入一个新 IdP 就要重复实现一遍协议细节，这正是现状"新增平台要同时改三处"问题的放大版。

### 4.2 设计：协议适配器 + 租户级身份源配置

#### 4.2.1 协议适配器接口

```java
// net.locode.platform.system.service.sso.SsoProtocolAdapter
public interface SsoProtocolAdapter {
    String protocol();  // "OIDC" / "SAML2" / "CAS"

    // 生成跳转到 IdP 的登录 URL（OIDC/CAS）或 AuthnRequest（SAML2 会返回一个需要表单自动提交的 HTML/URL）
    String buildAuthUrl(SsoIdentityProvider idp, String state, String frontRedirectUri);

    // 处理 IdP 回调，统一解析出标准化的用户属性
    SsoUserPrincipal handleCallback(SsoIdentityProvider idp, HttpServletRequest request);
}
```

`SsoUserPrincipal`（跨协议统一的用户属性，类似现有 `ThirdUserInfoDto` 但字段更贴近企业身份场景）：
```java
public class SsoUserPrincipal {
    private String subject;      // IdP 侧唯一标识（OIDC sub / SAML NameID / CAS user）
    private String username;
    private String displayName;
    private String email;
    private String mobile;
    private Map<String, Object> rawAttributes;  // 保留原始属性，供 JIT 建号时按需取用（如部门、工号）
}
```

三个初始实现：`OidcProtocolAdapter`（基于标准 Authorization Code 流程，用 JDK `HttpClient` 或已有 `RestTemplate` 即可，核心是 JWT 校验——这里与需求三共享同一个 JWT 校验能力，见 5.3 节的"能力复用"）、`Saml2ProtocolAdapter`（需要引入 SAML 库，见下方依赖说明）、`CasProtocolAdapter`（协议最简单，基于 CAS 官方 `cas-client-core` 或手写 ticket 校验，工作量最小，建议第一个落地打样）。

#### 4.2.2 身份源配置：复用 `TenantUserDirectory`，而不是新建表

企业 SSO 天然是"每个租户对接自己的 IdP"，这与现有 `TenantUserDirectory`（租户级用户目录，目前只支持 LDAP）的语义完全一致，只是 `directoryType` 需要从只支持 `"LDAP"` 扩展为 `"LDAP"/"OIDC"/"SAML2"/"CAS"`，协议特定的配置（OIDC 的 `clientId`/`clientSecret`/`issuer`/`authorizationEndpoint`，SAML2 的 `idpEntityId`/`idpSsoUrl`/`idpCertificate`，CAS 的 `casServerUrl`）全部塞进已有的 `extProps`（`JSONObject`，本来就是为了这种可变结构预留的字段）。

**不新建"身份源"表的理由**：`TenantUserDirectory` 已经承担"租户级、可登录、可同步用户、按目录类型区分协议"的职责，SSO 身份源在业务语义上就是"另一种用户目录"，新建一张几乎同构的表只会造成两套并行的租户身份源管理界面/API，增加维护面。这是本方案里"最大化复用现有表结构"原则的典型应用。

`EnterpriseUserManagerImpl` 需要做的改动：
- `directoryType` 从当前隐含的"只处理 LDAP"改为按类型分发：LDAP 走现有 `authenticateUserByLdap`，其它类型走对应的 `SsoProtocolAdapter`；
- Controller 层（`LdapUserController`，考虑到职责已经超出"LDAP"，重构阶段建议增加 `/sys/sso/callback/{directoryId}` 等新端点专门处理 SSO 回调，`LdapUserController` 原有的 LDAP 专属端点不变，避免破坏现有前端调用）；
- JIT 建号逻辑（`createUserFromLdap`）已经存在，SSO 场景直接复用同一套"按目录的 `defaultRank`/`defaultStation`/`defaultUserRole` 配置新建本地用户"逻辑，只是数据源从 LDAP 属性换成 `SsoUserPrincipal.rawAttributes`。

#### 4.2.3 登录收尾同样接入 `LoginSessionHelper`

SSO 登录成功后，`methodCode` 复用 `ConstValueRepo.USER_LOGIN_TYPE_ENTERPRISE`("E")——从用户侧看，"企业 IdP 登录"和"LDAP 登录"是同一类事情（由租户管理的企业身份源代替本地密码），没有必要新增登录类型常量，这也符合"最小化改动面"的原则。`authLevel` 沿用 1（等价于密码强度，除非未来需要按 IdP 返回的 AMR/ACR 声明动态调整，那是更细粒度的增强，本次不做）。

### 4.3 依赖引入评估

| 协议 | 建议依赖 | 备注 |
|---|---|---|
| OIDC | 不引入完整 Spring Security OAuth2 Client，只引入 `com.nimbusds:oauth2-oidc-sdk`（Nimbus 官方 OIDC SDK，标准的 Authorization Code + JWT 校验实现） | 与需求三的 JWT 校验能力共享同一底层库（Nimbus 系），减少依赖种类 |
| SAML2 | `com.onelogin:java-saml`（轻量，专注 SP 侧 SAML2，不像 OpenSAML 那样重） | SAML2 需求出现频率通常低于 OIDC，建议放到后续阶段，视是否有明确客户需求再引入 |
| CAS | 手写（协议本身只是"重定向带 ticket → 服务端拿 ticket 换用户名"，几十行 HTTP 调用即可，没必要引入客户端库） | 建议作为第一个协议适配器打样，验证 `SsoProtocolAdapter` 抽象是否合理 |

这里延续 `auth-framework-analysis.md` 已有的结论——**不引入 Spring Security 全家桶**，只引入协议层面的最小 SDK，登录成功后的收尾仍然是自研的 `LoginSessionHelper` + Session 体系，与现有架构风格保持一致。

## 五、需求三：现有认证如何为第三方提供认证服务

### 5.1 先厘清问题：这是"平台反过来当 IdP/资源服务器"，不是既有功能的重构

调研已经确认：当前代码里**没有任何机制**让一个没有交互式登录 Session 的外部系统调用平台 API——DDE 网关的 `judgePower` 鉴权虽然独立于 `@CertificateFilter`，但"当前是谁"仍然只能来自 `SessionDataUtils.getSessionUser(request)`，也就是仍然要求先有 Cookie/`x-auth-token` Session。唯一的"逃生舱"是把接口标成 `ROLE_CODE_ANONYMOUS`，这是放弃认证而不是提供认证。所以本节是**新建能力**，不是重构——但新建的落点必须严格对齐现有认证/授权分层，否则会绕开 `SecurityMetadata`/`judgePower` 已有的角色体系，重新制造一套平行的权限逻辑（这是要极力避免的反模式）。

第三方系统调用平台 API 有两类场景，需要两种不同的凭证机制：

1. **机器对机器（M2M）**：第三方后端系统直接调用 DDE 网关暴露的业务 API，没有终端用户参与，需要的是"客户端凭证"（Client Credentials）。
2. **代表用户**：第三方系统希望"以某个平台用户的身份"调用 API（例如第三方系统内嵌了本平台的功能，需要以登录用户身份读写数据），需要的是"平台作为 OAuth2 Authorization Server，向第三方系统签发访问令牌"。

### 5.2 M2M 场景：API 客户端 + JWT 访问令牌

新增概念 `ApiClient`（对应业务系统 `ApplicationInfo` 下的"服务账号"），复用现有 `ApplicationInfo` 的应用/租户边界，而不是脱离应用体系单独建一套客户端管理：

```sql
CREATE TABLE F_API_CLIENT (
    CLIENT_ID VARCHAR(32) PRIMARY KEY,
    CLIENT_SECRET_HASH VARCHAR(128) NOT NULL,   -- 与 DefaultPasswordEncoder 同一套编码器，不单独造一个密钥体系
    APPLICATION_ID VARCHAR(32) NOT NULL,        -- 归属应用，决定这个客户端能访问哪些 OptApiInfo（沿用现有应用边界）
    TOP_UNIT VARCHAR(32) NOT NULL,
    CLIENT_NAME VARCHAR(64),
    BOUND_ROLE_CODE VARCHAR(32) NOT NULL,       -- 该客户端等价于哪个角色，直接接入现有 RolePower/judgePower 体系
    STATUS VARCHAR(8) DEFAULT 'T',              -- T有效/F禁用
    CREATE_TIME DATETIME,
    LAST_UPDATE_TIME DATETIME
);
```

关键设计决策：**`ApiClient` 不是一种新的用户类型，而是映射到一个既有角色（`BOUND_ROLE_CODE`）**。这样 `judgePower` 完全不需要改动——它已经会拿"当前身份对应的角色列表"去跟 `OptApiInfo` 需要的角色做交集，只要认证阶段把 `ApiClient` 解析出的角色正确地放进 `SecurityMetadata` 能识别的结构即可。具体接入点：

```
1. POST /sys/auth/oauth/token
   Body: grant_type=client_credentials, client_id=xxx, client_secret=xxx
   → 校验 client_secret（复用 PasswordEncoder），生成 JWT：
     { sub: clientId, aud: applicationId, topUnit, roleCode: BOUND_ROLE_CODE, exp: now+2h }
   → 用 nimbus-jose-jwt 签名（HS256 或 RS256，建议 RS256 便于未来把校验能力下放到网关层）

2. 第三方系统调用网关: GET /dde/gateway/{applicationId}/xxx
   Header: Authorization: Bearer {jwt}

3. 新增 JwtAuthenticationFilter（Servlet Filter，order 排在现有 CsrfFilter(0)/SecurityHeadersFilter(1) 之后，
   XssFilter(2) 之前或之后均可，建议排在 order=1.5 的位置，即插入 SecurityHeadersFilter 和 XssFilter 之间）：
   - 若请求带 Authorization: Bearer，校验 JWT 签名/过期时间
   - 校验通过后，构造一个"虚拟" UserInfo（userCode = "apiclient:" + clientId 前缀区分，避免和真实用户 userCode 撞码）
     和等价的角色上下文，写入与 SessionDataUtils 相同的请求作用域（不写 HttpSession，只写 request attribute，
     因为 M2M 调用不应该产生有状态 Session）
   - CertificateFilterAspect / judgePower 读取用户身份的地方需要"顺便"改成优先读请求作用域再回退到 Session
     ——这是本节唯一需要touch鉴权代码的地方，但改动是纯增量的兼容性扩展（新增一个身份来源，不改变原有 Session 来源的行为）
```

**为什么选 JWT 而不是复用 Session 体系**：M2M 调用是无状态、高频、通常没有浏览器参与的场景，用 Session（依赖 Cookie 或需要客户端自己维护 `x-auth-token`）会强迫第三方系统先"登录"再拿 Session，语义上不匹配"客户端凭证"这种标准 OAuth2 语义，也会把机器调用和真实用户挤在同一个 Session 存储和并发登录限制策略里。JWT 无状态、有标准的签发/校验/过期机制，也是 `auth-framework-analysis.md` 里 P2 阶段本就规划好的方向（"考虑 JWT 作为 API Token 补充"），本次刚好落地。

**关于 `SessionDataUtils`/`CertificateFilterAspect` 改动范围的风险控制**：把"当前身份来源"从"只认 Session"扩展为"Session 优先，JWT 兜底"，只需要修改 `SessionDataUtils.getSessionUser`（或在其内部之前插入一层新的 `ApiClientContextHolder.getCurrentPrincipal()` 判断）这一个方法内部，`CertificateFilterAspect`、`judgePower`、所有 Controller 都不需要感知这个变化，因为它们统一通过这一个方法拿身份。这是当初"认证与授权分离"这个设计良好边界带来的直接收益。

### 5.3 代表用户场景：平台作为 OAuth2 Authorization Server

如果第三方系统需要的是"以某个平台用户的身份"调用（而不是一个固定角色的服务账号），需要标准的 OAuth2 Authorization Code 流程，此时平台扮演的角色和 4.2 节里平台作为 OIDC **Client**（去接第三方 IdP）恰好相反——平台变成 **Authorization Server**：

```
1. 第三方系统跳转用户到: GET /sys/auth/oauth/authorize?client_id=xxx&redirect_uri=yyy&scope=xxx&state=zzz
2. 若用户未登录，走现有登录流程（不新增登录方式，复用 3.3 节的 AuthenticationMethod 体系）
3. 登录后展示"xxx 请求访问您的 yyy 权限"授权确认页（新增，一次性同意/已同意列表可存 F_API_CLIENT_AUTHORIZATION 表）
4. 用户同意 → 重定向回 redirect_uri，带 authorization code
5. 第三方后端: POST /sys/auth/oauth/token  grant_type=authorization_code&code=xxx&client_id&client_secret
   → 换取 access_token（JWT，sub=真实 userCode）+ refresh_token
6. 后续第三方系统带着 access_token 调用网关，JwtAuthenticationFilter 解析出真实 userCode，
   judgePower 按这个 userCode 在对应租户下的真实角色做鉴权（不是 5.2 节里映射到固定角色，而是这个用户本来就有的角色）
```

这一部分协议复杂度和工作量明显高于 5.2 节的 client_credentials，**建议作为独立的、需求明确后再启动的阶段**（见路线图文档的 P8），不与本次三个需求的前两个绑定在一起交付。5.2 节的 JWT 基础设施（签发、校验、`JwtAuthenticationFilter`）在 5.3 节可以直接复用，只是多一个 `authorization_code` 授权类型和一个用户同意页面，边际成本可控。

### 5.4 与现有安全基线的衔接

- `RateLimitFilter` 现有的分级限流需要为 `/sys/auth/oauth/token` 端点新增一个限流档位（防止暴力破解 `client_secret`），复用现有 Redis 滑动窗口实现，不需要新机制；
- `CsrfFilter` 的白名单排除路径（`csrf.exclude-paths`）需要把 `/sys/auth/oauth/token`、`/dde/gateway/**` 在携带合法 `Authorization: Bearer` 时纳入豁免逻辑——注意现有 `CsrfFilter` 的豁免设计本身就是"来源缺失放行（非浏览器客户端）"，M2M 调用天然没有 `Origin`/`Referer`，理论上已经能通过，只需要针对性补充测试用例确认，不一定需要改代码；
- `client_secret` 存储和校验复用 `PasswordEncoder`（已支持 BCrypt/SM3），不新增密钥管理体系；
- JWT 签名密钥的管理：初期用配置文件里的对称密钥（HS256）即可满足内部/可信第三方场景；如果未来需要把 JWT 校验能力下放到独立网关或允许第三方独立校验签名，再升级成 RS256 非对称签名并暴露 JWKS 端点（`/.well-known/jwks.json`），这是标准 OIDC/OAuth2 Authorization Server 的惯例做法，为后续升级预留空间但本次不强制实现。

## 六、整体架构示意

```
                          ┌─────────────────────────────────────┐
                          │      AuthenticationMethod 体系        │
                          │  P(密码) E(LDAP/SSO) T(第三方OAuth)   │
                          │  K(USBKey) B(生物识别)                │
                          └──────────────┬────────────────────────┘
                                         │ 统一收尾
                                         ▼
                          ┌─────────────────────────────────────┐
                          │   LoginSessionHelper.completeLogin    │
                          │  → SessionDataManager.setSessionData  │  ← 需求一、二 落点
                          │  → LoginInfoDao.saveLoginInfo         │
                          └──────────────┬────────────────────────┘
                                         │
                                         ▼
                          ┌─────────────────────────────────────┐
                          │        SessionDataUtils                │
                          │  getSessionUser()  ← 新增 JWT 兜底分支  │  ← 需求三 落点（唯一改动点）
                          └──────────────┬────────────────────────┘
                                         │ 授权层完全不变
                                         ▼
                          ┌─────────────────────────────────────┐
                          │ CertificateFilterAspect / judgePower  │
                          │       SecurityMetadata（角色/租户）    │
                          └─────────────────────────────────────┘
```

三个需求分别在三个不同的层面动手，且都汇聚到同一个既有的"身份读取"收口点（`SessionDataUtils.getSessionUser`），这保证了改动始终是增量叠加，而不是三条互相打架的并行分支。

## 七、明确不做的事项（避免范围蔓延）

1. **不引入 Spring Security / Shiro**：沿用 `auth-framework-analysis.md` 的既有结论，本次三个需求都可以在自研框架上以适配器/策略模式满足，不构成"必须换框架"的理由。
2. **不改动 `UserInfo.idCardNo` 现状明文存储的历史债务**：这是本次需求之外的独立安全问题，不在本次范围内一并处理，避免把认证框架重构和数据加密治理两个话题混在一个变更里。
3. **不重新设计角色/租户模型**：`GROUP_ROLE_*`、`ROLE_CODE_*`、`topUnit` 的语义和现有 `CertificateFilter`/`judgePower` 鉴权逻辑保持不变，所有新认证方式和新身份来源最终都收敛成"一个能被现有角色体系识别的身份"。
4. **SAML2、平台作为完整 Authorization Server（5.3 节）默认不在本轮实施范围**，仅在设计上预留接口，等真实客户需求出现再启动，避免过度设计。

