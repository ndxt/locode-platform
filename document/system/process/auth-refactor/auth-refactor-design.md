# 认证框架重构设计方案

> 配套文档：《auth-refactor-roadmap.md》给出分阶段实施计划；本文给出架构设计。
> 前置阅读：`auth-framework-analysis.md`（现状安全分析）、`thirdpartauth.md`（第三方账号绑定实现）、`todolist.md`（本次三个需求的原始任务书）。

## 一、现状问题总结

结合源码逐条核对后，当前框架能满足现有需求，但存在三个结构性问题，直接决定了本次重构的切入点：

1. **登录流程"重复三次"而不共享编排逻辑**。本地密码登录（`UserAuthManagerImpl.userLogin`）、企业 LDAP 登录（现为 `LdapUserManagerImpl.enterpriseLogin`）、第三方账号登录（`ThirdAuthManagerImpl.thirdPartyLogin` / `completeQrCodeLogin`）三处各自手写"构建 `LoginInfo` → `sessionDataManager.setSessionData` → `loginInfoDao.saveLoginInfo`"的尾部逻辑，并已经出现实现漂移：
   - `LoginUtil.createLoginInfo` 默认把 `loginType` 写死成 `ConstValueRepo.USER_LOGIN_TYPE_ENTERPRISE`("E")，四个调用方都要自己再覆盖一次，容易漏改；
   - `ThirdAuthManagerImpl.thirdPartyLogin` 直接用字符串字面量 `"T"` 而不是常量；
   - `completeQrCodeLogin` 甚至没有走 `LoginUtil.createLoginInfo`，是第三份手写的 `LoginInfo` 构建代码；
   - `authLevel` 字段目前只会被写成 1 或 2，`ConstValueRepo` 里为 USB-Key(`K`)/生物识别(`B`) 预留的登录类型从未真正对应过认证强度，`authLevel` 字段本身也没有任何下游消费者（仅在 `AuthController.getClientInfo` 里展示），是一个"占位但未生效"的设计。

   这意味着**每新增一种认证方式，都要在多处手写一份几乎相同又容易出错的胶水代码**——这正是需求一（USBKey/生物识别）要解决的根本矛盾。

2. **第三方平台适配是三处平行的 `switch`**（`ThirdAuthManagerImpl` 中 `buildAuthUrl` / `fetchThirdUserInfo` / `getPlatformName`），新增一个平台必须同时改三处，没有任何接口隔离，也没法单独写单测。这是需求二（SSO 接入更多平台）要解决的扩展性问题。

3. **平台完全没有"服务于第三方调用者"的机制**。DDE 网关（`DoApiController.judgePower`）虽然有一套独立于 `@CertificateFilter` 的基于角色的鉴权逻辑，但判断"当前是谁"仍然只认 `SessionDataUtils.getSessionUser(request)`，即只认交互式 HTTP Session（Cookie 或 `x-auth-token`）。外部系统如果没有登录 Session，唯一的路径是把接口标注成 `anonymous`——这不是"认证"，是"放弃认证"。这是需求三要从零建设的部分。

**好消息**：认证（Authentication，"你是谁"）与授权（Authorization，"你能做什么"）在现有代码里已有清晰边界。密码、LDAP、第三方 OAuth、USBKey 和企业 SSO 都只需产出同一种 `UserInfo`，下游 `CertificateFilterAspect` / `SecurityMetadata` / `judgePower` 无需感知认证方式。P7 的 API Client 是一个有意保留的例外：它不是数据库用户，没有用户角色记录，因此 DDE 网关在 `judgePower` 入口直接校验 JWT 中签名保护的租户、应用和单一绑定角色，避免把机器身份伪装成真实用户后查询不存在的用户角色。

## 二、总体设计原则

1. **认证内核统一、认证方式插件化**：引入 `AuthenticationMethod` 抽象把三条现有路径"收编"到同一个编排器（Strangler Fig 模式），对外的 Controller 方法签名、返回结构、错误码全部不变，纯内部重构。
2. **交互式认证不触碰授权，机器身份显式隔离**：面向人的新认证方式仍统一产出 `UserInfo`，保持 `CertificateFilter`、`SecurityMetadata` 和角色模型不变；M2M API Client 使用请求作用域身份，并仅在 DDE 网关的 `judgePower` 入口增加租户/应用/绑定角色校验，不进入普通用户角色查询路径。
3. **优先复用已有表结构和机制**，减少迁移面：
   - `TenantUserDirectory.extProps`（已有的 `JSONObject` 通用扩展字段）用来承载 OIDC/SAML/CAS 等新协议的配置，不需要新建"身份源"表；
   - `ThirdAuthState` 表（已有的 OAuth state/二维码状态机）复用为企业 SSO 的 state/nonce 存储；
   - 新增表全部是新增（USBKey/生物识别凭证、API 客户端），不对现有表做破坏性 `ALTER`。
4. **不引入重型框架**：延续 `auth-framework-analysis.md` 已有结论——不引入 Spring Security/Shiro 全家桶。必要处只引入单一职责的小库（如 `nimbus-jose-jwt` 做 JWT 签发/校验），这一点分析文档里已经作为 P2 待办列出，本次刚好把它纳入统一设计。
5. **每个阶段独立可发布、独立可回滚**，新能力都通过配置开关（`enabled: false` 默认关闭）控制，不与现有登录路径强耦合，出问题可单独关闭而不影响其他路径。

## 三、需求一：认证方式扩展框架（USBKey / 生物识别）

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

`UserAuthManagerImpl.userLogin/userAutoLogin`、`LdapUserManagerImpl.enterpriseLogin`、`ThirdAuthManagerImpl.thirdPartyLogin/completeQrCodeLogin` 五处调用点，把各自构建 `LoginInfo` 之后的三行代码替换成 `LoginSessionHelper.completeLogin(...)` 即可，方法签名、Controller、返回结构完全不变，可以作为一个独立、极低风险的 PR 先行落地并回归测试。

### 3.3 认证方式插件接口：`AuthenticationMethod`

新增统一接口，每种认证方式（密码、LDAP、第三方 OAuth、USBKey、生物识别）实现一个：

```java
// net.locode.platform.framework.certification.AuthenticationMethod
public interface AuthenticationMethod<C> {
    String methodCode();          // 对应 ConstValueRepo.USER_LOGIN_TYPE_*
    int authLevel();              // 认证强度，供未来"敏感操作需要 authLevel>=N"之类的策略使用
    AuthenticatedPrincipal authenticate(C credential, HttpServletRequest request); // 校验凭证
}
```

- `C` 是凭证类型（密码登录是 `LoginDto`，USBKey 是签名挑战应答，生物识别是活体校验结果的回调 token）；
- `R` 统一为 `AuthenticatedPrincipal { UserInfo userInfo; Map<String,Object> claims; }`，`claims` 用来携带方式特有的附加信息，不强行塞进 `UserInfo`；
- 每个实现只关心"怎么证明这是谁"，**不关心 Session 怎么写**——写 Session 统一交给 3.2 节的 `LoginSessionHelper`，从而保证新认证方式天然不会绕过并发登录检查、Session 固定攻击防护等已有安全机制。

现有三条路径按这个接口重新包一层（不改变内部实现，只是把已有逻辑套进统一形状），新增两条按接口新写：

| methodCode | 认证方式 | 实现类 | 状态 |
|---|---|---|---|
| `P` | 用户名密码 | `PasswordAuthenticationMethod`（包装现有 `UserAuthManagerImpl.userLogin` 核心逻辑） | 现有能力包装 |
| `E` | 企业 LDAP | `LdapAuthenticationMethod`（包装现有 `LdapUserManagerImpl.validateLdapCredential`） | 现有能力包装 |
| `T` | 第三方 OAuth | `ThirdPartyAuthenticationMethod`（包装现有 `ThirdAuthManagerImpl.thirdPartyLogin`） | 现有能力包装 |
| `K` | USBKey/UKey | `UsbKeyAuthenticationMethod`（新增） | 需求一新增 |
| `B` | 生物识别 | `BiometricAuthenticationMethod`（新增） | 需求一新增 |

**为什么现有三条路径"包装"而不是"重写"**：`UserAuthManagerImpl`/`LdapUserManagerImpl`/`ThirdAuthManagerImpl` 各自的 Controller、DTO、异常码已经在生产上跑了很久，前端也已经按现有接口契约对接。包装意味着 `AuthenticationMethod` 只复用这些 Manager 的核心校验逻辑，不改变已经投入使用的登录契约。

### 3.4 USBKey / 生物识别怎么接入

两者的共性是：都需要**预先绑定**（用户在受信任的会话里把一个 UKey 序列号/公钥或一份生物特征模板与账号关联），登录时再做一次"挑战-应答"或"活体核验回调"。USBKey/生物识别的绑定信息复用现有 `UserBindInfo`（`F_USER_BIND_INFO`：`userCode` + `infoType` + `bindId` + `bindTime`）——这张表的语义本就是"用户绑定信息，绑定客户端设备 和 第三方认证账号"，USBKey 本质是一种设备绑定，`infoType` 增加两个取值即可：

- `infoType = "UK"`：`bindId` 存 UKey 的设备/证书序列号（给人看的标识）；
- `infoType = "BM"`：`bindId` 存生物识别服务商返回的模板 ID（**绝不在本地存原始生物特征数据**，这是强制要求——生物特征属于敏感个人信息，本地只存第三方核验服务返回的不可逆模板引用）。

由于 UKey 验签需要实际的公钥材料（超出 `bindId` 单字段的承载），给 `F_USER_BIND_INFO` **新增一个可空列 `PUBLIC_KEY`**（`VARCHAR(1024)`，仅 `infoType=UK` 的行使用，其它类型该列为 NULL）。签名算法不放表里、走配置 `auth.usb-key.default-algorithm`（一个部署内 UKey 通常统一算法）。这是"复用既有绑定表 + 一个可空列"的取舍，而非新建独立表——理由是：`UserBindInfo` 已是平台唯一的绑定登记表，统一在此能保持"列出用户所有绑定""绑定/解绑"等能力的一致性，避免两套并行的绑定管理；可空列对该多用途绑定表是可接受的多态形态。若将来 UKey 需要证书有效期、吊销状态、一人多把等元数据，再拆独立表也为时不晚（从 `UserBindInfo` 拆出比反向合并容易）。

> 公钥尺寸参考（Base64 编码的 X.509 SubjectPublicKeyInfo）：RSA 2048 ≈ 392 字符、RSA 4096 ≈ 736 字符、EC P-256 ≈ 124 字符、SM2 ≈ 120–160 字符，`VARCHAR(1024)` 覆盖到 RSA 4096 且预留余量。用 `VARCHAR(1024)` 而非 `TEXT`，是为了在 MySQL/PostgreSQL/Oracle/达梦/人大金仓等多种数据库上类型语义一致（多数据库部署考量）。

登录时序（USBKey 为例，生物识别把"签名挑战"换成"调用第三方活体核验 SDK/API"即可，流程形状一致）：

```
1. 前端请求挑战码：POST /sys/auth/usbkey/challenge?userCode=xxx
   → 后端生成随机 nonce，存 Redis（key: usbkey:challenge:{userCode}，TTL 60s），返回 nonce
2. USBKey 客户端用设备私钥对 nonce 签名，前端提交：
   POST /sys/auth/usbkey/login { userCode, nonce, signature }
3. UsbKeyAuthenticationMethod.authenticate():
   - 解析 userCode（支持 loginName/手机号/邮箱），原子取出并删除挑战码（防重放）
   - 查 UserBindInfo(userCode, "UK") 拿到 bindId 中的序列号与 PUBLIC_KEY 中的公钥
   - 用公钥验签 signature 是否为 nonce 的合法签名（算法取自配置）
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

启用开关：USBKey 通过配置 `auth.usb-key.enabled`（默认 `false`）控制，未开启时不注册任何相关 Bean（`UsbKeyManager`/`UsbKeyAuthenticationMethod`/`UsbKeyController`），零运行时影响。由于 `locode-platform-core` 不依赖 `spring-boot-autoconfigure`，无法用 `@ConditionalOnProperty`，改用 spring-context 的自定义 `Condition` 等价实现。

## 四、需求二：第三方单点登录（SSO）接入框架

### 4.1 现状与目标的差距

现有 `ThirdAuthManagerImpl` 只针对**消费级账号打通**（微信/QQ/钉钉/飞书扫码登录+账号绑定），核心特征是"先有本地账号，第三方账号是附加登录方式"。企业级单点登录（SSO）的语义不同：**企业 IdP（Identity Provider）是身份的权威来源**，登录时可能需要 Just-In-Time 建立本地账号（类似现有 LDAP 的 `createUserFromLdap` 逻辑）。这里必须同时区分"协议实现"和"某个租户的身份源实例"，否则容易误把 CAS 服务器地址、企业 ID 等租户配置做成全局单例配置。

#### 4.1.1 `ThirdAuthManager`（消费级账号绑定）与 SSO 适配器（企业身份联邦）的区别

两者是**不同层面**的东西，差在两条正交的轴上，不是同一维度，且可以共存：

| 维度 | `ThirdAuthManager`（消费级账号打通） | SSO 适配器（P4 CAS / P5 OIDC） |
|---|---|---|
| **① 配置范围 / 谁来配** | 平台级（`application.yaml` 配 appid/secret），**用户自助**把个人账号绑到自己的平台账号 | **租户级**（一般每租户一个 `TenantUserDirectory`；如有多个则协议类型不同），租户管理员配置自己的 IdP 实例 |
| **② 身份权威 / 建号模型** | 平台账号是**主体**，第三方账号是**附加登录方式**；平台账号必须先存在，绑定后才能用它登录；**不建号** | 企业 IdP 是**身份权威**，平台账号由 IdP 派生——首次登录 **JIT 建号**并入租户 |

据此澄清几个容易混淆的点：

- **`ThirdAuthManager` = 个人身份绑定**：用户已登录状态下，把个人微信/钉钉账号挂上去当一种登录方式。不碰组织架构、不建号、纯自助。准确。
- **SSO 适配器 ≠ "组织架构设置"**：它确实会 touches 组织架构（JIT 建号时把用户放进租户根 + 默认角色），但本质是**企业身份联邦**——身份来源/权威从平台转移到企业 IdP。组织架构（部门/岗位）的批量同步是 LDAP 同步（`synchroniseUserDirectory`）的职责，OIDC 一般不带这些，不要混为一谈。
- **两者可共存**：一个平台完全可以同时提供"企业员工用企业微信 SSO 登录（JIT 建号入租户）"+"用户额外绑定个人微信（附加登录方式）"，服务不同诉求，不互斥、不冗余。

**企业微信/钉钉的特殊性**：同一厂商在两套里都出现，但角色完全不同——

| | 消费级/个人模式（`ThirdAuthManager`） | 企业模式（SSO 适配器） |
|---|---|---|
| 用途 | 拿用户**个人 openid**，绑到平台账号 | 企业作为 IdP，员工用**企业身份**登录 |
| 协议 | 各厂私有 OAuth 变体（`snsapi_userinfo`、`userAccessToken`…），逐个手写 | 标准 CAS/OIDC/SAML2，或企业微信/钉钉的厂商企业登录 API |
| 建号 | 不建号，只绑 | JIT 建号 |

> 协议纯度提醒：P5 已实现的 `OidcProtocolAdapter` 是"表单方式用授权码换 `access_token` + Bearer 调用 userinfo"的通用流程。它可覆盖标准 OIDC/OAuth2 身份源，但只有在企业微信/钉钉的实际接口也符合这个 token 交换和 userinfo 调用形状时，才能仅靠端点与字段映射配置接入。若厂商要求不同的签名、JSON 请求体、`corpId/agentId` 换取企业 token，就应增加独立的 `WeComProtocolAdapter` / `DingTalkProtocolAdapter`，不能把"字段可配"等同于"协议已兼容"。

主流 SSO 协议三分天下：
- **OIDC (OpenID Connect)**：基于 OAuth2 的身份层，是目前企业 SSO 的主流选择（Azure AD/Entra ID、Okta、Auth0、Keycloak 等标准 OIDC IdP；企业微信/钉钉的"企业登录"是 OAuth2 风格、非经典 OIDC，详见 4.1.1 协议纯度提醒）；
- **SAML 2.0**：传统企业 IdP（ADFS、部分 Okta/OneLogin 部署）仍大量使用，基于 XML + 数字签名，协议复杂度明显高于 OIDC；
- **CAS**：国内高校/部分传统企业机构常见的轻量 SSO 协议。

三种协议的报文格式、握手步骤完全不同，**不可能复用 `ThirdAuthManagerImpl` 现在的"switch 三处硬编码"模式**——每接入一个新 IdP 就要重复实现一遍协议细节，这正是现状"新增平台要同时改三处"问题的放大版。

### 4.2 设计：协议适配器 + 租户级身份源配置

#### 4.2.1 两层模型：适配器是协议，目录记录是实例

`SsoProtocolAdapter` 是**无租户状态的协议实现**，一个 CAS 适配器 Bean 可以服务任意数量的 CAS 服务器。`TenantUserDirectory` 是**归属某个租户的身份源实例**，每行通过 `directoryType` 选择适配器，通过 `directoryUrl/extProps` 保存该企业自己的服务地址、企业 ID、客户端 ID 和属性映射。

| 租户 | `directoryType` | 身份源实例配置 | 路由结果 |
|---|---|---|---|
| 企业 A | `LDAP` | `directoryUrl=ldap://a.example` + A 的属性映射 | 现有 LDAP 逻辑 |
| 企业 B | `WECOM`（按需新增） | `corpId/agentId/credentialRef` | `WeComProtocolAdapter` |
| 企业 C | `DINGTALK`（按需新增） | `corpId/appKey/credentialRef` | `DingTalkProtocolAdapter` |
| 企业 D | `CAS` | `casServerUrl=https://cas.d.example/cas` | 同一 `CasProtocolAdapter` |
| 企业 E | `CAS` | `casServerUrl=https://cas.e.example/cas` | 同一 `CasProtocolAdapter` |

因此，两个企业都用 CAS 但服务器不同，**不需要创建两个 CAS 适配器，也不需要在 `application.yaml` 中列出两套 CAS 配置**；只需两个租户各有一条 `TenantUserDirectory` 记录。本方案主要解决**不同租户之间的身份源差异**；一个租户通常只有一个企业目录，少数存在多个目录时也应使用不同协议类型。不考虑同一租户多个同协议服务的场景。

`auth.sso.callback-base-url` 的含义需要特别澄清：它是**本平台对外提供的回调服务地址前缀**（例如 `https://platform.example.com/apis`），`SsoManagerImpl` 会用它构造 `/sys/sso/callback/{directoryId}`。同一平台部署共用一个对外地址，因此放在 `application.yaml` 的全局 `auth.sso` 下是正确的。它**不是 CAS 服务器地址**；各企业的 `casServerUrl`、OIDC 端点、企业 ID 和客户端凭据仍保存在该租户的 `TenantUserDirectory.extProps` 中。现有配置文件结构无需因多租户 IdP 而调整。

#### 4.2.2 协议适配器接口

```java
// net.locode.platform.system.sso.SsoProtocolAdapter
public interface SsoProtocolAdapter {
    String protocol();  // "CAS" / "OIDC" / 未来的 "WECOM" / "DINGTALK" / "SAML2"

    String buildAuthUrl(JSONObject protocolConfig, String callbackServiceUrl, String state);

    SsoUserPrincipal handleCallback(JSONObject protocolConfig,
                                    String callbackServiceUrl,
                                    HttpServletRequest request);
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

当前已有 `CasProtocolAdapter` 和 `OidcProtocolAdapter`。`SsoManagerImpl` 启动时将 Spring 注入的适配器按 `protocol()` 建立索引；每次请求先用 `directoryId` 读取目录记录，再用 `directoryType` 选择适配器，最后把该行 `extProps` 传给适配器。适配器不缓存某个租户的配置，所以不同租户的同协议实例不会相互污染。

#### 4.2.3 身份源配置：复用 `TenantUserDirectory`，而不是新建表

企业 SSO 天然是"每个租户对接自己的 IdP"，这与现有 `TenantUserDirectory` 的语义一致。`directoryType` 区分 `LDAP/OIDC/CAS/SAML2` 及未来的厂商类型，协议特定的可变配置放入 `extProps`。表中 `directoryId` 是实例唯一标识，`topUnit` 是租户边界。本轮重点是让不同 `topUnit` 可以选择不同协议和配置，也可以同选 CAS 但分别配置不同服务器。一个租户一般只有一个企业目录；如业务上存在多个，本轮仅支持它们为不同协议类型，不设计同协议重复目录。

各目录类型的 `extProps` 字段、默认值和 JSON 示例统一维护在
[`tenant-user-directory-ext-props.md`](../../Description/tenant-user-directory-ext-props.md)，实体类不再内嵌某一种协议的配置说明。

**不新建"身份源"表的理由**：`TenantUserDirectory` 已经承担"租户级、可登录、可同步用户、按目录类型区分协议"的职责，SSO 身份源在业务语义上就是"另一种用户目录"，新建一张几乎同构的表只会造成两套并行的租户身份源管理界面/API，增加维护面。这是本方案里"最大化复用现有表结构"原则的典型应用。

**目录维护与协议实现必须分层**：`TenantUserDirectoryManager` / `TenantUserDirectoryController` 只负责目录记录的 CRUD、租户边界校验和安全的登录选项发现，不包含任何 LDAP 代码；`LdapUserManager` / `LdapUserController` 只负责 LDAP 凭证校验、JIT 建号和用户机构同步。CAS/OIDC 继续由 `SsoManager` / `SsoController` 负责。这样以后增加企业微信、钉钉等目录类型时，只需复用通用目录维护层并增加协议适配器，不会把非 LDAP 配置继续堆入 LDAP 类。

新目录维护接口统一使用 `/sys/user-directory/*`；`/sys/ldap/login` 和 `/sys/ldap/sync/{directoryId}` 本身就是 LDAP 专属接口。登录目录发现接口按 `directoryType` 过滤，例如 `/sys/user-directory/listCanLogin/LDAP`。目录维护和登录目录发现前端调用均使用新路径，不再保留旧目录 URL。

当前 CAS 配置只需 `casServerUrl`。标准 OIDC 需 `authorizationEndpoint/tokenEndpoint/userInfoEndpoint/clientId/clientSecret`及可选字段映射。企业微信/钉钉可以继续用同一张表存放 `corpId/agentId/appKey` 等配置，但是否能复用 `OidcProtocolAdapter` 必须以目标厂商的实际 HTTP 协议为准。

**密钥例外**：`clientSecret/corpSecret/appSecret` 不应以明文随 `extProps` 通过通用目录查询接口返回。打样阶段可先保持表结构不变，生产接入前至少要实现"写入加密，运行时解密，查询时脱敏"；如果平台后续有统一密钥管理，则 `extProps` 只保存 `credentialRef`。

#### 4.2.4 当前能力边界

| 场景 | 当前后端能力 | 是否需要新的通用架构 |
|---|---|---|
| 不同企业各用不同 LDAP 服务器/属性映射 | 已支持 | 不需要 |
| 两个企业都用 CAS，CAS URL 不同 | P4 后端路由和逐目录 `extProps` 已支持 | 不需要，只需管理与集成验证 |
| 一个企业 CAS，另一个标准 OIDC | P4/P5 后端已能按 `directoryType` 路由 | 不需要，但 OIDC 上线前应补强验签 |
| 一个企业企业微信，另一个钉钉 | 数据模型可容纳；厂商协议兼容性未确认 | 不改通用架构，有真实需求时逐个加厂商适配器 |

"P4/P5 后端已支持"指后端的协议抽象、按租户目录路由、回调和 JIT 建号链路已建立。现有 LDAP 登录页和目录管理页仅迁移接口路径；CAS/OIDC 登录分流和租户配置界面仍不纳入当前开发范围。

#### 4.2.5 登录收尾同样接入 `LoginSessionHelper`

SSO 登录成功后，`methodCode` 复用 `ConstValueRepo.USER_LOGIN_TYPE_ENTERPRISE`("E")——从用户侧看，"企业 IdP 登录"和"LDAP 登录"是同一类事情（由租户管理的企业身份源代替本地密码），没有必要新增登录类型常量，这也符合"最小化改动面"的原则。`authLevel` 沿用 1（等价于密码强度，除非未来需要按 IdP 返回的 AMR/ACR 声明动态调整，那是更细粒度的增强，本次不做）。

### 4.3 生产化缺口与安全约束

在任何真实企业开启 CAS/OIDC/厂商 SSO 前，需要根据实际范围处理以下项目：

1. **安全的目录发现接口（基线已完成）**：`/sys/user-directory/listCanLogin/{directoryType}` 只返回目录标识、名称、租户码、类型和登录开关，不再返回包含 `userPwd/extProps` 的 `TenantUserDirectory` PO。
2. **配置校验与连通性测试**：按 `directoryType` 校验必填键，限制 IdP URL 协议/主机，并提供只对租户管理员开放的"测试配置"能力，同时防范 SSRF。
3. **密钥保护**：客户端密钥写入加密、返回脱敏、日志不输出 token 响应；管理员不重新输入密钥时，更新目录不应把原密钥清空。
4. **state 与回调绑定**：一次性消费、绑定 `directoryId`、限制前端回跳地址，不接受任意外部 redirect。
5. **OIDC 身份验证强度**：当目标 IdP 提供 `id_token` 时，校验 issuer/audience/nonce/exp 和 JWKS 签名；仅在明确的 OAuth2 userinfo 场景下依赖 HTTPS + access token。
6. **后端接口契约**：保持 `/sys/sso/authUrl/{directoryId}` 和 `/sys/sso/callback/{directoryId}` 协议无关，并为调用方提供不含密钥的可登录目录摘要数据；本轮不开发前端页面。

### 4.4 按需触发的研发路径与成本收益

以下为基于当前代码的粗粒度人天估算，不包含企业 IdP 申请、网络开通、客户联调等不可控等待时间；用于决策分级，不是排期承诺。

| 层级 | 启动条件 | 工作内容 | 粗估成本 | 主要收益 |
|---|---|---|---:|---|
| D0：保持现状 | 暂无明确 SSO 客户 | 仅保留本设计和 P4/P5 打样代码 | 0 | 不为低概率场景继续投入 |
| D1：CAS/标准 OIDC 后端可交付化 | 出现首个明确 CAS 或标准 OIDC 项目 | 目录 DTO 脱敏、密钥保护、配置校验/测试、state 绑定、OIDC 验签、后端集成测试 | 约 5–9 人天 | 一次补齐后可复用于多个租户的同协议或不同协议实例 |
| D2：企业微信/钉钉后端适配 | 有确定厂商、版本和企业接口模式 | 先做协议差异验证；无法复用 OIDC 时新增一个厂商适配器、配置校验和集成测试 | 每个厂商约 3–6 人天，另加联调 | 满足明确客户；适配器可复用于后续同厂商租户 |
| D3：SAML2 | 明确客户只提供 SAML2 | 引入协议库、签名/证书轮换、元数据和联调 | 约 8–15 人天 | 覆盖传统企业 IdP，无明确客户时收益低 |

**建议决策**：目前停在 D0。你提出的"不同企业选不同协议、两个企业同用 CAS 但服务器不同"已能由当前两层模型表达，不需要再改全局配置或增加新表。等首个真实 SSO 客户确定协议后启动 D1；企业微信/钉钉只做客户实际要用的那一个 D2 适配；SAML2 仍保持明确客户触发。所有本轮估算都只包含后端工作。

### 4.5 依赖引入评估

| 协议 | 建议依赖 | 备注 |
|---|---|---|
| OIDC/OAuth2 | P5 打样已用现有 `RestTemplate`，无新依赖；D1 做严格 `id_token`/JWKS 验证时再引入 Nimbus 系库 | 可与需求三的 JWT 能力共享底层库 |
| 企业微信/钉钉 | 先用现有 HTTP/JSON 能力；仅在厂商 SDK 明显降低签名或回调验证风险时引入 | 必须锁定 SDK 版本并审核传递依赖，不为未确定需求预引入 |
| SAML2 | `com.onelogin:java-saml`（轻量，专注 SP 侧 SAML2，不像 OpenSAML 那样重） | SAML2 需求出现频率通常低于 OIDC，建议放到后续阶段，视是否有明确客户需求再引入 |
| CAS | 手写（协议本身只是"重定向带 ticket → 服务端拿 ticket 换用户名"，几十行 HTTP 调用即可，没必要引入客户端库） | 建议作为第一个协议适配器打样，验证 `SsoProtocolAdapter` 抽象是否合理 |

这里延续 `auth-framework-analysis.md` 已有的结论——**不引入 Spring Security 全家桶**，只引入协议层面的最小 SDK，登录成功后的收尾仍然是自研的 `LoginSessionHelper` + Session 体系，与现有架构风格保持一致。

## 五、需求三：现有认证如何为第三方提供认证服务

### 5.1 先厘清问题：这是"平台反过来当 IdP/资源服务器"，不是既有功能的重构

P7 实施前的调研确认：代码里**没有任何机制**让一个没有交互式登录 Session 的外部系统调用平台 API——DDE 网关的 `judgePower` 虽然独立于 `@CertificateFilter`，但"当前是谁"只能来自 Cookie/`x-auth-token` Session。唯一的"逃生舱"是把接口标注成 `ROLE_CODE_ANONYMOUS`，这是放弃认证而不是提供认证。P7 因此新增了机器身份能力，并继续复用 DDE API 已配置的角色要求，不改变普通用户的角色和租户模型。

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
    CLIENT_DESC VARCHAR(500),                    -- 客户端说明
    BOUND_ROLE_CODE VARCHAR(32) NOT NULL,       -- 该客户端等价于哪个角色，直接接入现有 RolePower/judgePower 体系
    STATUS VARCHAR(8) DEFAULT 'T',              -- T有效/F禁用
    CREATE_TIME DATETIME,
    LAST_UPDATE_TIME DATETIME
);
```

关键设计决策：**`ApiClient` 不是数据库用户，而是绑定到一个 DDE 角色代码（`BOUND_ROLE_CODE`）的机器身份**。不能让 `SecurityMetadata.getUserRolesByTopUnit()` 用 `m2mApi:*` 去查用户角色表，否则既查不到真实角色，也会模糊机器身份与用户身份的边界。P7 在 `DoApiController.judgePower` 开头增加独立分支，直接比较签名声明中的 `topUnit`、`aud/applicationId`、`roleCode` 与当前 `OptApiInfo` 的租户、应用和所需角色；普通 Session 用户仍走原有逻辑。

```
1. POST /sys/m2m/token
   Content-Type: application/x-www-form-urlencoded
   Body: grant_type=client_credentials&client_id=xxx&client_secret=xxx
   → 检查客户端状态，用当前 PasswordEncoder 校验 client_secret
   → 用 nimbus-jose-jwt + HS256 生成 JWT：
     { iss, sub: "m2mApi:"+clientId, aud: applicationId, iat, exp, jti,
       clientId, clientName, topUnit, roleCode: BOUND_ROLE_CODE }
   → 成功/失败使用 OAuth2 标准字段，不经过平台通用响应包装，并返回 no-store/no-cache

2. 第三方系统调用网关: GET /dde/gateway/{routeUrl}
   Header: Authorization: Bearer {jwt}

3. JwtAuthenticationFilter（Servlet Filter，order=2，位于 SecurityHeadersFilter 之后）：
   - 只接受 `auth.m2m.resource-path-prefix`（默认 `/dde/gateway`）下的 Bearer 身份；Bearer 出现在其他路径时直接 403，不回落到浏览器 Session；
   - 固定校验 HS256 签名、issuer、过期时间、签发时间、唯一 audience 和 `sub=m2mApi:{clientId}`；
   - 校验通过后把 `ApiClientPrincipal` 放入 request attribute，不写 `HttpSession`；
   - `SessionDataUtils.getSessionUser()` 优先读取请求作用域，仅为需要身份数据的 DDE 执行上下文生成 `m2mApi:*` 虚拟 `UserInfo`；
   - `judgePower` 检测到 API Client 后直接做租户、应用和角色判定，不调用普通用户的 `SecurityMetadata.getUserRolesByTopUnit()`。
```

**为什么选 JWT 而不是复用 Session 体系**：M2M 调用是无状态、高频、通常没有浏览器参与的场景，用 Session（依赖 Cookie 或需要客户端自己维护 `x-auth-token`）会强迫第三方系统先"登录"再拿 Session，语义上不匹配"客户端凭证"这种标准 OAuth2 语义，也会把机器调用和真实用户挤在同一个 Session 存储和并发登录限制策略里。JWT 无状态、有标准的签发/校验/过期机制，也是 `auth-framework-analysis.md` 里 P2 阶段本就规划好的方向（"考虑 JWT 作为 API Token 补充"），本次刚好落地。

**鉴权语义**：API Client 必须同时匹配当前 API 的 `topUnit`、`applicationId` 和角色要求。M2M 不复用"匿名/登录"的宽松放行——API 必须显式配置与客户端 `BOUND_ROLE_CODE` 匹配的具体角色才放行；API 未配置任何角色时拒绝 M2M，因为机器身份不应借用"开发人员"的用户角色兜底。同一请求同时带 Bearer 和 Session 时，明确的 Bearer 身份优先，避免失败的机器凭证意外借用用户 Session 放行。

**配置与运维约束**：

- 默认 `auth.m2m.enabled=false`；开启前用安全随机源生成至少 32 字节密钥，Base64 后通过 `LOCODE_M2M_JWT_SIGNING_KEY` 注入，不把真实密钥提交到 YAML；
- `CLIENT_SECRET_HASH` 必须由当前部署的 `PasswordEncoder` 生成：构造 `UserInfo`，令 `userCode=clientId`，再调用 `encodePassword(userInfo, clientSecret)`；带 salt 的 SHA1/SM3 配置会使用 `clientId` 作 salt，不能直接存明文或与当前编码器不匹配的 hash；
- token 签发时检查 `F_API_CLIENT.STATUS=T`。P7 是无状态 JWT，暂无 token 吊销列表；禁用客户端不会立即使已签发 token 失效，最迟在 `access-token-seconds`（默认 7200 秒）后失效。如需紧急全量失效可轮换签名密钥；精确吊销留给真实需求触发的后续阶段。
- M2M token 的有效期和换发约定见 [`m2m-token.md`](../../Description/m2m-token.md)：`expires_in` 来自 `auth.m2m.access-token-seconds`，`client_credentials` 到期后重复调用 `/sys/m2m/token`，不单独签发 `refresh_token`。

### 5.3 代表用户场景：平台作为 OAuth2 Authorization Server

如果第三方系统需要的是"以某个平台用户的身份"调用（而不是一个固定角色的服务账号），需要标准的 OAuth2 Authorization Code 流程，此时平台扮演的角色和 4.2 节里平台作为 OIDC **Client**（去接第三方 IdP）恰好相反——平台变成 **Authorization Server**：

```
1. 第三方系统跳转用户到: GET /sys/auth/oauth/authorize?client_id=xxx&redirect_uri=yyy&scope=xxx&state=zzz
2. 若用户未登录，走现有登录流程（不新增登录方式，复用 3.3 节的 AuthenticationMethod 体系）
3. 登录后展示"xxx 请求访问您的 yyy 权限"授权确认页（新增，一次性同意/已同意列表可存 F_API_CLIENT_AUTHORIZATION 表）
4. 用户同意 → 重定向回 redirect_uri，带 authorization code
5. 第三方后端: POST /sys/m2m/token  grant_type=authorization_code&code=xxx&client_id&client_secret
   → 换取 access_token（JWT，sub=真实 userCode）+ refresh_token
6. 后续第三方系统带着 access_token 调用网关，JwtAuthenticationFilter 解析出真实 userCode，
   judgePower 按这个 userCode 在对应租户下的真实角色做鉴权（不是 5.2 节里映射到固定角色，而是这个用户本来就有的角色）
```

这一部分协议复杂度明显高于 5.2 节的 client_credentials，**建议作为独立的、需求明确后再启动的阶段**（见路线图文档的 P8）。P8 可复用 Nimbus 依赖、签名密钥管理和 Bearer 解析框架，但不能直接把当前固定为 `m2mApi:*` 的令牌模型当成用户令牌；届时还需要引入主体类型、scope、redirect URI 严格校验、授权码一次性消费、用户同意和 refresh token/吊销策略。

### 5.4 与现有安全基线的衔接

- `RateLimitFilter` 已将 `/sys/m2m/token` 纳入登录限流档位，防止暴力破解 `client_secret`，复用现有 Redis 滑动窗口；
- `CsrfFilter` 对没有 `Origin`/`Referer` 的非浏览器请求本就放行，定向测试已确认 M2M token 请求无需新增豁免路径；如服务端客户端人为携带 `Origin`，仍必须符合已有来源白名单；
- `client_secret` 存储和校验复用 `PasswordEncoder`（已支持 BCrypt/SM3），不新增密钥管理体系；
- JWT 签名密钥的管理：P7 用环境变量注入的对称密钥（HS256）满足内部/可信第三方场景；如果未来需要把 JWT 校验能力下放到独立网关或允许第三方独立校验签名，再升级成 RS256 非对称签名并暴露 JWKS 端点（`/.well-known/jwks.json`）。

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
                          │  getSessionUser(): request 身份优先  │  ← P7 无状态身份桥接
                          └──────────────┬────────────────────────┘
                                         │
                                         ▼
                          ┌─────────────────────────────────────┐
                          │ 用户: CertificateFilter/SecurityMetadata │
                          │ M2M: judgePower 校验租户/应用/角色   │
                          └─────────────────────────────────────┘
```

面向人的认证方式继续汇聚到 `SessionDataUtils.getSessionUser`；M2M 在同一身份读取口提供 DDE 执行上下文所需的虚拟用户信息，但在 `judgePower` 保持机器身份的独立授权分支。这样既复用执行上下文，又不混淆用户角色与 API Client 绑定角色。

## 七、明确不做的事项（避免范围蔓延）

1. **不引入 Spring Security / Shiro**：沿用 `auth-framework-analysis.md` 的既有结论，本次三个需求都可以在自研框架上以适配器/策略模式满足，不构成"必须换框架"的理由。
2. **不改动 `UserInfo.idCardNo` 现状明文存储的历史债务**：这是本次需求之外的独立安全问题，不在本次范围内一并处理，避免把认证框架重构和数据加密治理两个话题混在一个变更里。
3. **不重新设计角色/租户模型**：`GROUP_ROLE_*`、`ROLE_CODE_*`、`topUnit` 的语义保持不变。面向人的认证方式继续走现有用户角色体系；M2M 仅在 DDE 网关把单一绑定角色与 API 的现有角色要求比较，不新建权限模型。
4. **SAML2、平台作为完整 Authorization Server（5.3 节）默认不在本轮实施范围**，仅在设计上预留接口，等真实客户需求出现再启动，避免过度设计。
