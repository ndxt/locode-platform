# 认证方案分析：自研框架 vs Spring Security vs Shiro

## 1. 当前认证方案概述

### 1.1 架构全貌

当前平台采用**全自研的认证与授权体系**，不依赖 Spring Security 或 Shiro，由以下层次组成：

```
HTTP 请求
    │
    ▼
Filter 链（Servlet Filter 层）
    ├── SecurityHeadersFilter   安全响应头（X-Frame-Options, X-XSS-Protection 等）
    ├── RateLimitFilter         Redis 滑动窗口限流（登录/短信/通用接口分级限制）
    └── XssFilter               XSS 防护（表单参数 & Header 转义）
    │
    ▼
Session 解析（SmartHttpSessionResolver）
    ├── Cookie 模式（JSESSIONID）
    └── Header 模式（x-auth-token）    ← 移动端/API 客户端
    │
    ▼
Controller 层
    └── @CertificateFilter 注解 + CertificateFilterAspect (AOP Before)
            ├── ANONYMOUS          直接放行
            ├── LOGGED_IN_USER     检查 session 中有无 UserInfo
            ├── TENANT_MEMBER      检查用户是否属于该租户
            ├── TENANT_ADMIN       检查用户是否为租户管理员/所有者
            ├── PROJECT_DEVELOP    检查项目开发者权限（兼容项目管理员）
            ├── PROJECT_MANAGER    检查项目管理员权限
            └── ANY_TEAM_MEMBER    检查是否有任意工作组角色
    │
    ▼
业务层（UserAuthManager / SecurityMetadata）
    ├── 登录验证：验证码 → 解密账号密码 → 密码哈希比对 → 写入 Session
    ├── 密码编码：SHA1+salt / SM3 / SM3+salt / BCrypt（可配置）
    └── 权限元数据：SecurityMetadata（Caffeine 缓存，900s TTL）
```

### 1.2 关键设计决策

- **Session 存储**：Redis 分布式 Session，支持多实例部署
- **双模式认证**：Cookie（Web 端）+ `x-auth-token` Header（移动端/API），由 `SmartHttpSessionResolver` 统一处理
- **权限粒度**：租户级 + 应用级，多租户体系下的角色层次（平台管理员 → 租户所有人 → 租户管理员 → 项目管理员 → 开发人员 → 成员）
- **密码安全**：支持 BCrypt 和国密 SM3，默认为 SHA1+userCode 盐
- **登录入口多样**：用户名/手机/邮箱登录、Token 自动登录、第三方认证接口预留

---

## 2. 优点

### 2.1 轻量，无重型框架开销
Spring Security 的 Filter Chain 有 25+ 个过滤器（默认配置），Shiro 也有多层 Filter。当前方案仅 3 个 Servlet Filter + 1 个 AOP Aspect，启动快、链路清晰、问题定位容易。

### 2.2 与多租户模型天然契合
Spring Security 的 `UserDetails` / `GrantedAuthority` 模型是单租户设计，要支持多租户权限（同一用户在不同租户有不同角色）需要大量定制，反而增加复杂度。当前基于 `topUnit + groupRole` 的模型直接映射业务语义。

### 2.3 完全掌控认证流程
验证码、限流、密码解密、并发登录策略等细节全在自己的代码里，无需绕过框架的内置行为（Spring Security 的很多默认行为在定制时反而是障碍）。

### 2.4 密码哈希方案较合理
支持 BCrypt（工业标准）和国密 SM3，满足国产化合规要求。密码编码类型可配置，具备一定的前瞻性。

### 2.5 已实现的安全基础设施
- Redis 滑动窗口限流（分接口分级）
- 安全响应头
- XSS 过滤（参数/Header 层面）
- 并发登录控制（SessionDataManager，支持 web/mobile 分别限制）

---

## 3. 缺点与安全风险

### 3.1 【已防护】CSRF（双重防线）
经核对，CSRF 防护已通过**两层机制**覆盖：

1. **第一道防线（浏览器层）**：`application.yaml` 配置 `session.cookie-same-site: Lax` + `cookie-http-only: true`。SameSite=Lax 会阻止跨站 POST/PUT/DELETE 请求携带 Cookie，封堵了 CSRF 的主要攻击向量。CORS 默认严格（仅允许 localhost，生产需显式配置），且全平台无"GET 做状态修改"的反 REST 接口，故 SameSite=Lax 的残留缝隙不存在。

2. **第二道防线（应用层）**：新增 `CsrfFilter`，对状态修改请求（POST/PUT/DELETE/PATCH）校验 `Origin`/`Referer` 来源。合法来源白名单复用 `cors.allowed-origins`（支持 `*` 通配符）。来源缺失放行（非浏览器客户端如移动端 x-auth-token、服务端调用；基于 Cookie 的 CSRF 必带 Origin）；来源非空但不在白名单则返回 403。登录、验证码、第三方回调等无 session 公开接口在 `csrf.exclude-paths` 豁免。

   实现：`framework/filter/CsrfFilter.java`、`FilterConfig` 注册（order=0）、`ApplicationProperties.CsrfConfig`、`application.yaml` 的 `framework.csrf` 配置块。

两道防线互补：SameSite 防现代浏览器，Origin 校验防不支持 SameSite 的老浏览器及 CORS 放宽场景。

### 3.2 【中风险】XSS 过滤器覆盖不完整
`XssFilter` 只对 `request.getParameter()` 和 `Header` 做转义，**不处理 JSON 请求体**（`@RequestBody`）。而该平台绝大多数接口是 JSON REST API，这意味着 XSS 过滤几乎形同虚设。
- **修复方向**：在 `XssHttpServletRequestWrapper` 中覆写 `getInputStream()` / `getReader()`，对 JSON 字符串内容进行转义；或在前端输出时做转义（输出转义比输入过滤更可靠）

### 3.3 【中风险】登录凭证的自定义解密
`AuthController.login()` 中对用户名和密码调用 `SecurityOptUtils.decodeSecurityString()` 进行解密，说明前端用了自定义加密传输凭证。这是一种"安全感"而非真正的安全：
- 如果 HTTPS 已就绪，这层加密是多余的
- 如果仅靠这层加密而没有 HTTPS，密钥一旦泄露则完全无效
- **修复方向**：强制要求 HTTPS（生产环境），移除自定义凭证加密，依赖 TLS 做传输层保护

### 3.4 【中风险】默认密码哈希为 SHA1
`DefaultPasswordEncoder` 的 `switch` 语句中，`default` 分支是 `encodePasswordUsShaCodeAsSalt`（SHA1 + userCode 盐）。SHA1 已被认为不安全（2017 年被碰撞破解），即使加盐也不满足现代密码存储标准。
- **修复方向**：将默认值改为 BCrypt，在配置文件中明确 `pswEncryptType: bcrypt`；为老账号密码提供升级迁移路径

### 3.5 【低风险】无账号锁定机制
`RateLimitFilter` 对 IP 做了限流，但不是针对账号的。攻击者可以通过多个 IP 对同一账号暴力破解。
- **修复方向**：登录失败 N 次后对账号加冷却期（记录到 Redis），独立于 IP 限流

### 3.6 AOP 授权只覆盖 Controller 层
`@CertificateFilter` 通过 AOP Before 拦截，只能作用于 Controller 方法。Service 层直接调用时不受保护。对于低代码平台的 DDE 动态执行路径，如果绕过 Controller 直接调用 Service，权限检查会失效。
- **修复方向**：高敏感操作（如 DDE 动态 API 执行）在 Service 层也加权限断言

### 3.7 Session 固定攻击保护不明确
认证成功后未见显式调用 `request.changeSessionId()` 或 `session.invalidate() + 重新创建 session`，存在 Session Fixation 的潜在风险。

---

## 4. 与 Spring Security 的对比

| 维度 | 当前自研方案 | Spring Security |
|------|------------|----------------|
| **学习成本** | 低（读源码即可） | 高（概念多：FilterChain、AuthenticationManager、SecurityContext、GrantedAuthority…） |
| **迁移成本** | — | 极高（需重写整个认证流程、权限模型映射） |
| **CSRF 防护** | ❌ 无 | ✅ 内置，开箱即用 |
| **OAuth2/OIDC** | ❌ 无 | ✅ 完整实现（Resource Server、Authorization Server） |
| **JWT 支持** | ❌ 无 | ✅ 内置 JWT decoder |
| **多租户适配** | ✅ 天然契合 | ⚠️ 需大量定制，UserDetails 是单租户模型 |
| **方法级安全** | ⚠️ 仅 Controller | ✅ @PreAuthorize 作用于任意 Bean 方法 |
| **Session 管理** | ✅ 自定义双模式 | ✅ 但默认行为多，配置复杂 |
| **密码编码** | ✅ BCrypt/SM3 可选 | ✅ DelegatingPasswordEncoder（支持多种） |
| **国密支持** | ✅ SM3 内置 | ❌ 需额外集成 |
| **运行时开销** | 低（3 Filter + 1 AOP） | 较高（25+ 默认 Filter） |
| **社区与生态** | — | 极强（Spring 官方，大量三方集成） |
| **安全审计** | 需自行保障 | 定期 CVE 扫描，版本修复快 |

### 结论：Spring Security 引入价值分析

**不建议全面引入 Spring Security**，原因：
1. 迁移成本极高，需重写认证入口、Session 处理、权限模型
2. 多租户权限模型与 Spring Security 标准模型不匹配，反而引入大量 workaround
3. 当前功能需求（Session 认证 + RBAC）并不复杂，Spring Security 是杀鸡用牛刀
4. Spring Boot 3 + Spring Security 6 的 Lambda DSL 配置虽有改进，但学习和维护成本依然偏高

**例外情况（可局部引入 Spring Security）**：
- 如果需要对接标准 OAuth2 / OpenID Connect（如企业微信、钉钉、Keycloak），可以只引入 `spring-security-oauth2-resource-server` 模块，处理 JWT 验证，不改动现有 Session 体系

---

## 5. 与 Shiro 的对比

| 维度 | 当前自研方案 | Shiro |
|------|------------|-------|
| **概念复杂度** | 低 | 中（Subject/Principal/Realm/Permission） |
| **迁移成本** | — | 高（需实现 Realm，重写登录流程） |
| **多租户支持** | ✅ 原生 | ❌ 无，需自行扩展 |
| **Spring Boot 3 适配** | ✅ | ⚠️ Shiro 对 Spring Boot 3 适配滞后，社区活跃度下降 |
| **功能增益** | — | 有限（注解式权限 @RequiresRoles，不如当前 @CertificateFilter 贴合业务） |
| **OAuth2/JWT** | ❌ | ❌ 需扩展 |

### 结论：不建议引入 Shiro
Shiro 能提供的（注解式权限、Session 管理）当前方案已经有了，而 Shiro 对 Spring Boot 3 的支持不如 Spring Security 成熟，引入收益为负。

---

## 6. 改进建议（不引入框架的前提下）

按优先级排序：

~~**CSRF 防护**~~ **已实现**（双重防线）

- 第一道：`session.cookie-same-site: Lax`（浏览器层）
- 第二道：`CsrfFilter` Origin/Referer 校验（应用层），见 3.1 节

~~**P0 - XSS 过滤器不覆盖 JSON 请求体**~~ **已关闭，无需处理**

经逐字段分析，该项不构成实际风险：

| 字段 | 内容性质 | 结论 |
|---|---|---|
| `pageDefinition` / `appPageDefinition` | 页面 Schema（含 JSFunction） | 低代码平台的**设计意图**，开发者有意写入可执行代码；防护边界是接口权限（`@CertificateFilter`），与 XSS 无关 |
| `dataOptDescJson` / `flowJsonDesc` | DDE/流程 Schema（JSON） | 同上，引擎解析执行，不走 `innerHTML` |
| `tableDesignJson` | 表结构设计（JSON） | 仅用于读取结构元数据，无执行路径 |
| `requirementDesc` | 纯文本描述 | `Input.TextArea` 展示原始文本，无渲染路径 |
| `docFile` | **Markdown 纯文本** | Markdown 是标记语言不是 HTML；Vditor 渲染时默认开启 sanitize；帮助文档是开发者自用，不存在"A 写入攻击 B"的场景 |

`application.yaml` 中 `exclude-paths` 的配置是正确的，强行对 Schema 字段做 HTML 转义会破坏 JSON 结构。

### P1 - 近期修复

~~**3. 添加 CSRF 防护**~~ **已实现**（见 3.1 节，CsrfFilter）

**4. 将默认密码哈希改为 BCrypt**（暂缓，低优先级）

> **背景**：该平台企业客户主要通过 LDAP 第三方登录，本地密码哈希路径基本不走，实际风险可控。待本地登录用户量增加或有合规要求时再处理。

修改 `application.yaml`：
```yaml
framework:
  security:
    password-encrypt-type: bcrypt
```

并为 `DefaultPasswordEncoder` 的 `default` case 改为 BCrypt，为老账号密码提供透明升级（首次登录时用旧算法验证通过后自动 rehash）。

**5. 账号级登录失败锁定**（已接线启用）

`CheckFailLogs` 已实现登录失败锁定逻辑，`UserAuthManagerImpl.userLogin()` 已调用。原问题：`setMaxTryTimes()` 从未被调用，`maxTryTimes` 恒为 `-1`，功能形同未启用。

**已修复**（2026-06-25）：
- `ApplicationProperties.SessionConfig` 新增 `maxTryTimes`（默认 -1）、`lockMinutes`（默认 15）
- `application.yaml` 配置 `session.max-try-times: 5`、`session.lock-minutes: 15` 启用
- 在 `ServiceBeanPostProcessor.initCheckFailLogs()`（`ContextRefreshedEvent` 启动钩子）中读取配置，调用 `CheckFailLogs.setLockMinutes()` / `setMaxTryTimes()`，功能真正生效

> **已知限制**：CheckFailLogs 基于 JVM 本地内存（ConcurrentHashMap），多实例部署下账号锁定状态不共享（实例 A 锁定，请求落到实例 B 仍可登录）。单实例或对暴力破解容忍度较高时可接受；如需严格防护，应改为 Redis 实现（复用 `cache-redis`，key `auth:fail:{userCode}`）。

### P2 - 中期规划

~~**6. Session 固定攻击防护**~~ **已实现**

`SessionDataManagerImpl.setSessionData()` 在第 90 行已调用 `request.changeSessionId()`，所有登录入口（普通登录、自动登录、第三方登录、企业用户登录）均通过此方法统一处理，无需额外改动。

**7. 敏感 Service 层加权限断言**

DDE 动态 API 执行、用户数据导出等高危操作，在 Service 层加 `SecurityMetadata.assert*` 断言，不完全依赖 Controller 层的 AOP。

**8. 考虑 JWT 作为 API Token 补充**

为 API 调用场景（机器人、集成、第三方）提供 JWT 访问令牌，与 Session 并行，无需改变现有登录体系。可仅引入 `nimbus-jose-jwt` 库，不引入 Spring Security。

---

## 7. 总结

| 建议 | 结论 |
|------|------|
| 是否引入 Spring Security？ | **不建议**。迁移成本 >> 收益；多租户模型不匹配 |
| 是否引入 Shiro？ | **不建议**。对 Spring Boot 3 适配差，无增益 |
| 是否局部引入 Spring Security OAuth2？ | **视需求而定**。如需对接 SSO/OAuth2 第三方，可局部引入 Resource Server 模块 |
| 当前方案主要风险？ | 经核对，原列风险多数已防护或无路径：CSRF 已双重防护（SameSite=Lax + CsrfFilter）、XSS 无实际风险、凭证加密由 HTTPS 覆盖、SHA1 因 LDAP 主导风险可控。**唯一实质缺陷是账号锁定（CheckFailLogs 代码已写但从未接线启用 + 本地内存多实例不共享），经决策暂不处理**（LDAP 主导，暴力破解面有限） |
| 推荐行动 | CSRF 已实现。其余按"暂缓"标注处理；保持当前自研架构不变 |

当前方案在**架构清晰度**和**与业务模型的契合度**上是合理的选择，主要需要补强的是几个具体的安全漏洞，而非重写整个认证体系。
