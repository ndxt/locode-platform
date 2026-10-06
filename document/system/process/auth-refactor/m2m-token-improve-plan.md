# M2M Token 认证设计反省与改进方案

> 本文回应 [`todolist.md`](./todolist.md) 中"m2m-token 设计反省"的三个疑问，结论以当前代码与
> [`auth-refactor-design.md`](./auth-refactor-design.md)（P7 已落地）为准。写作日期 2026-08-13。
>
> 关联文档：[`m2m-token.md`](../../Description/m2m-token.md)（有效期与换发）、
> [`auth-framework-analysis.md`](./auth-framework-analysis.md)（自研框架 vs Spring Security）。

---

## 0. 先对齐现状：平台当前有三条认证链路

读完代码后必须先纠正一个前提——平台目前**不止两种**认证方式，而是三种，且它们的"身份载体"和"权限来源"各不相同：

| 链路 | 身份载体 | 状态存储 | 权限来源 | 适用主体 |
|---|---|---|---|---|
| **① 人工登录** | Session（Cookie / `x-auth-token`） | `session-redis.enabled=true` 时使用 Redis，`false` 时使用 H2 | `SecurityMetadata.getUserRolesByTopUnit()` **实时查库**的多角色集合 | 人（用户名密码 / LDAP / SSO / USBKey / 第三方扫码） |
| **② M2M** | OAuth2 `client_credentials` 签发的 JWT | **无状态**（不写 Session） | JWT 自带的**单一** `roleCode` + 租户/应用边界 | 机器（第三方后端系统） |
| **③ MCP PAT** | `loc_pat_` 个人访问令牌 | 与 Session 使用相同存储后端，Redis 独立键空间 / H2 独立表（可撤销） | **代表的真实用户**的角色集合 | 人（开发者 CLI / AI 工具） |

Session 与 PAT 都由 `framework.session-redis.enabled` 选择存储：`true` 时使用 Session Redis
连接，`false` 时使用现有 `${framework.app.file-db-dir}/locode-sessions` H2 文件数据库。
PAT 只保存 secret hash 与令牌元数据，不保存明文。共享存储后端不意味着共享生命周期：
浏览器退出或 Session 过期不会撤销 PAT；PAT 按自身有效期、撤销状态和真实用户状态校验。

M2M 的完整链路（代码已核实）：

```
第三方系统                         locode 服务端
    │
    │  POST /sys/m2m/token                       ← M2MClientController.token()
    │  grant_type=client_credentials               （注：m2m-token.md 误写为 /sys/auth/oauth/token）
    │  client_id / client_secret
    │ ───────────────────────────────────────────►
    │                                              ApiClientManagerImpl.issueClientCredentialsToken()
    │                                                · 查 F_API_CLIENT，校验 STATUS=T
    │                                                · PasswordEncoder.checkPassword 校验 secret
    │                                                · 组装 ApiClientPrincipal(clientId/topUnit/applicationId/roleCode)
    │                                                · JwtTokenService.issueToken() 签发 HS256 JWT
    │ ◄───────────────────────────────────────────
    │  { access_token, token_type:"Bearer", expires_in }
    │
    │  GET /dde/gateway/...  Authorization: Bearer <jwt>
    │ ───────────────────────────────────────────►
    │                                              JwtAuthenticationFilter
    │                                                · 仅放行 resourcePathPrefix(/dde/gateway)
    │                                                · 验签名 + issuer + exp + iat
    │                                                · ApiClientAuthenticationContext.setPrincipal() ← 写 request attribute，不写 Session
    │                                              DoApiController.judgePower()
    │                                                · ApiClientAuthorization.isAllowed()
    │                                                  匹配 topUnit + applicationId + 单一 roleCode
```

理解这一链路后，三个疑问可以逐一回答。

---

## 1. 疑问一：OAuth2 验证的必要性？是 M2M 的标准吗？

**结论：是必要的，且当前做法是正确且克制的。但需要先澄清一个概念混淆——"OAuth2"和"JWT"不是一回事。**

### 1.1 概念澄清：OAuth2 ≠ JWT

- **OAuth2**（RFC 6749）是**授权框架**，定义了"如何获取令牌"的协议：`/token` 端点、`grant_type`、`client_id`/`client_secret`、标准错误码（`invalid_client`、`unsupported_grant_type`）等。其中 **`client_credentials` 这个 grant 专门为"客户端以自己的名义访问资源、不关联任何用户"而设计——这正是 M2M 的定义**。
- **JWT**（RFC 7519）是**令牌格式**，定义了令牌长什么样：自包含、签名、有 `exp`/`iat`/`iss`/`aud` 声明。

当前实现是两者的组合：**用 OAuth2 的 `client_credentials` 协议来"获取"令牌，用 JWT 格式来"承载"令牌**。这是业界事实标准，不是过度设计。

### 1.2 为什么 `client_credentials` 是 M2M 的标准答案

| 候选方案 | 是否适合 M2M | 原因 |
|---|---|---|
| OAuth2 `client_credentials` + JWT ✅ | **是** | 无状态、自包含、有标准生命周期与错误码；任何第三方都能用标准库（Spring OAuth2 client、Python `requests-oauthlib`、`curl`）对接，零学习成本 |
| 复用人工登录的 Session | 否 | 强迫机器先"登录"再维护 Session，语义错位（见第 2 节） |
| HTTP Basic Auth（固定账号密码） | 勉强 | 无令牌过期、无轮换、密码泄露即永久失守；已属淘汰做法 |
| 自研 API Key | 否 | 每家一套私有协议，集成方需单独适配，违背"低代码平台要方便被集成"的初衷 |

### 1.3 关键：当前是"OAuth2 兼容的轻量自实现"，不是 Spring Security 重框架

`auth-framework-analysis.md` 的结论是**不全面引入 Spring Security**（迁移成本 >> 收益、多租户模型不匹配）。M2M 的实现忠实于这个结论：

- 只用了一个 `nimbus-jose-jwt` 库做 JWT 签名验签（`JwtTokenService`）；
- 自己实现了 `/token` 端点的 `client_credentials` 语义（`M2MClientController`），没有引入 Spring Authorization Server；
- 拿到了"标准化"的全部好处（标准端点、标准字段、标准错误码），却没有背上 Spring Security 的 Filter Chain 包袱。

**所以这个选择既标准又克制，没有问题。** 真正值得反省的不是"要不要 OAuth2"，而是下面两个问题。

---

## 2. 疑问二：能否在 JWT 里存 session-id，统一走 Session 控制权限？

**结论：不建议。这会把"无状态机器令牌"退化成"借用某个人的有状态会话"，是一个反模式。但你的痛点（两套权限获取逻辑）是真实的，应该用"统一授权匹配层"来解决，而不是统一认证载体。**

### 2.1 当前为什么是两套权限逻辑

| | 人工用户（`judgeUserPower`） | M2M Client（`ApiClientAuthorization.isAllowed`） |
|---|---|---|
| 角色获取 | `SecurityMetadata.getUserRolesByTopUnit()` 查库，**多角色集合** | JWT 自带 `principal.getRoleCode()`，**单一角色** |
| 匹配方式 | needRoles 与 userRoles 排序后双指针比对 | `needRoles.contains(roleCode)` |
| 边界检查 | 隐含在角色体系里 | 显式校验 `topUnit` + `applicationId` |
| 是否查库 | 是（带 Caffeine 缓存） | 否（纯 JWT 声明） |

这是**有意的隔离**，不是疏漏。[`auth-refactor-design.md`](./auth-refactor-design.md) 第 351 行已明确论述：

> **为什么选 JWT 而不是复用 Session 体系**：M2M 调用是无状态、高频、通常没有浏览器参与的场景，用 Session（依赖 Cookie 或需要客户端自己维护 `x-auth-token`）会强迫第三方系统先"登录"再拿 Session，语义上不匹配"客户端凭证"这种标准 OAuth2 语义，也会把机器调用和真实用户挤在同一个 Session 存储和并发登录限制策略里。

### 2.2 "在 JWT 里塞 session-id"为什么不可行

这个想法有两种理解，两种都有问题：

**理解 A：JWT 里存一个真实已登录用户的 session-id**

- M2M 是机器身份，**没有"登录"动作**。谁来创建这个 session？
- 若由某管理员"代登录"后把 session-id 交给机器 → 机器继承了该管理员的**全部**权限，违反最小权限原则；
- Session 会过期、会被并发登录策略踢掉（`SessionDataManager` 的 web/mobile 并发限制），机器调用会莫名 401；
- Session 的生命周期语义（交互会话）和 M2M（长效服务凭证）根本不匹配。

**理解 B：JWT 里存 clientId，服务端把它当"用户"去 `getUserRolesByTopUnit` 查角色**

- 这本质上是问题三（把 ApiClient 合并成 UserInfo）的变体，见第 3 节分析；
- 即便如此，M2M 的**应用边界**（`applicationId` 作为 audience 限定访问范围）和**路径前缀限制**（只允许 `/dde/gateway`）仍需保留，无法完全等同人工用户。

代码里有个直接证据（`DoApiController.makeDataOptContext()` 第 274-280 行）：M2M 时安全上下文 token 是 `m2mApi:<clientId>`，人工用户是 `request.getSession().getId()`——**M2M 本来就没有真实 session**，硬塞 session-id 反而要伪造一个。

### 2.3 有状态 vs 无状态：为什么 M2M 必须无状态

| 维度 | Session（有状态） | JWT（无状态） |
|---|---|---|
| 验证开销 | 每次查 Redis 一次往返 | 仅本地验签名 |
| 高频服务间调用 | 网络往返成瓶颈 | 天然适合 |
| 分布式 | 依赖共享 Redis | 无依赖 |
| 吊销 | 直接删 session（即时） | 难（需等 exp 或轮换密钥） |
| 生命周期 | 会话语义（可过期/可踢） | 令牌语义（exp 前稳定有效） |

M2M 是高频、无浏览器、跨系统调用，每一行都指向"必须无状态"。

### 2.4 ✅ 正确的"统一"方式：统一授权匹配，而非统一认证载体

痛点是真的——`judgeUserPower` 的排序双指针匹配和 `ApiClientAuthorization` 的 `contains` 匹配是**重复逻辑**，且对"匿名/登录"常量的处理分散在两处。建议：

1. **抽取共用的 `RoleMatcher`**（见第 4 节 P1），把"needRoles 是否被满足"的判定收敛成一处；
2. 认证载体（Session vs JWT）保持分离，这是对的；
3. 顺便补一个当前的真实限制：**M2M 只支持单一 `roleCode`**（`BOUND_ROLE_CODE`），如果一个 client 需要调用要求不同角色的多个 API，现在做不到。这点在第 4 节 P2 讨论。

---

## 3. 疑问三：F_API_CLIENT 是否多余？用 UserInfo + USER_TYPE=C 更简洁？

**结论：F_API_CLIENT 不多余，建议保留。合并进 UserInfo 会引入 6 类隐性风险，得不偿失。但"复用现有角色体系、支持多角色"这个诉求是合理的，可以用"保留表 + 接入角色体系"的折中方案满足，不必合并表。**

### 3.1 字段映射：合并看似顺理成章

| F_API_CLIENT | 映射到 f_user_info | 说明 |
|---|---|---|
| `CLIENT_ID` | `user_code` | 已有（生成规则 `7:U`，可改前缀） |
| `CLIENT_SECRET_HASH` | `user_pin` | 已有（密码哈希） |
| `CLIENT_NAME` | `user_name` | 已有 |
| `TOP_UNIT` | （通过 UserUnit 关联） | 已有 |
| `BOUND_ROLE_CODE` | 改用 F_ROLE_INFO + F_USER_UNIT | **可多角色，这正是合并的吸引力** |
| `APPLICATION_ID` | **❌ 无对应字段** | UserInfo 是跨应用用户，不绑定单一应用 |
| `STATUS` | `user_status` | 已有 |

你的直觉对了一半：合并后"配置角色、维护都不需要额外开发"——能复用现成的用户管理 UI/Service/DAO，还能自动多角色。但代价被低估了。

### 3.2 合并的 6 个风险

[`auth-refactor-design.md`](./auth-refactor-design.md) 第 328 行当初已明确否决合并：

> **`ApiClient` 不是数据库用户，而是绑定到一个 DDE 角色代码（`BOUND_ROLE_CODE`）的机器身份**。不能让 `SecurityMetadata.getUserRolesByTopUnit()` 用 `m2mApi:*` 去查用户角色表，否则既查不到真实角色，也会模糊机器身份与用户身份的边界。

展开成 6 个具体风险：

1. **身份混淆 / 字段冗余**：UserInfo 有 `phoneNumber`/`emailId`/`idCardNo`/`userSex`/`userBirthday`/`avatarImage`/`jobNumber` 等字段，对机器全无意义；机器的 `applicationId`/`clientSecret` 对人无意义。合并后大量空字段，领域模型变脏。

2. **登录路径污染（最危险）**：UserInfo 会被所有"登录"逻辑遍历（用户名密码登录、LDAP、SSO 账号匹配）。机器账号混入后，要么人在登录时可能匹配到机器账号，要么机器账号被人用 client_secret 当密码登录进来。必须在每一处登录入口加 `userType != 'C'` 过滤——这是遍布代码库的隐蔽 bug 源，漏一处就是越权。

3. **密码策略互相污染**：人的 `user_pin` 有"密码过期（`pwd_expired_time`）、修改密码、强度策略、登录失败锁定（`CheckFailLogs`）"等机制；机器的 `client_secret` 是固定长效凭证，不该过期也不该走失败锁定。混在一起，要么机器 secret 被密码过期策略误伤失效，要么为迁就机器而削弱人的安全策略。

4. **OAuth2 领域模型错位**：`client_id`/`client_secret` 是 OAuth2 协议概念，本就独立于"用户"。未来若要支持多 grant type、scope、client metadata、PKCE 等，UserInfo 模型撑不住。

5. **生命周期/审计语义不同**：人是"入职/离职/调岗"，机器是"注册/轮换密钥/禁用"，操作日志和审计语义不同。

6. **并发登录策略冲突**：`SessionDataManager` 的 web/mobile 并发登录限制对机器账号无意义，甚至会误杀（虽然 M2M 不走 session，但合并后一旦某处误用 session 读取就会踩雷）。

### 3.3 三种方案对比

| 方案 | 做法 | 收益 | 代价 | 何时选 |
|---|---|---|---|---|
| **A. 保留表 + 接入角色体系**（推荐） | F_API_CLIENT 保留，去掉 `BOUND_ROLE_CODE`，改用关联表（如复用 `F_USER_UNIT` 把 `m2mApi:<clientId>` 作为 userCode 挂载多角色） | 保留身份隔离；获得多角色；`getUserRolesByTopUnit` 自然能为 clientId 返回角色集合，授权入口统一 | 需建关联 + 改 `judgePower` 让 M2M 也走角色集合匹配 | M2M client 开始有多角色/多 API 需求时 |
| **B. 合并 UserInfo（USER_TYPE=C）** | 删 F_API_CLIENT，机器账号进 f_user_info | 复用全部用户管理设施；最"简洁" | 上述 6 个风险，尤其登录路径过滤 | **不建议** |
| **C. 维持现状 + 抽共用匹配工具** | 不动表，只把角色匹配逻辑抽成 `RoleMatcher` | 消除重复代码，零结构风险 | M2M 仍是单角色 | 当前 M2M 场景简单（client 少、单应用单角色） |

### 3.4 务实判断：现在该不该动？

> 平台 M2M 目前是 **P7 已落地、默认关闭**（`auth.m2m.enabled=false`）的特性，实际 client 数量预计很少。

- 若 client 数量 < 10、都是**单应用单角色**：**维持现状 + 方案 C**（抽 `RoleMatcher`）即可，方案 A/B 都是过度设计；
- 一旦出现"一个 client 要调多个要求不同角色的 API"（即单 `BOUND_ROLE_CODE` 不够用），再上**方案 A**；
- 方案 B（合并 UserInfo）在任何场景下都不建议。

---

## 4. 改进建议（按优先级）

### P0 — 文档与实现不一致 ✅ 已修复（2026-08-13）

~~[`m2m-token.md`](../../Description/m2m-token.md) 与 [`auth-refactor-design.md`](./auth-refactor-design.md) 都把 token 端点写成 `/sys/auth/oauth/token`，但实际代码是 `/sys/m2m/token`。~~

**已修复**：所有文档中的 `/sys/auth/oauth/token` 已统一为实际端点 `/sys/m2m/token`，覆盖 `m2m-token.md`、`auth-refactor-design.md`（5.2/5.3/5.4 节）、`auth-refactor-final-report.md`、`auth-refactor-roadmap.md`；Java 代码侧（含测试）的路径不一致已同步修正。`RateLimitFilter` 代码中本就是 `/sys/m2m/token`，M2M token 端点限流正常生效。

> 附带收紧：本轮同时把 `ApiClientAuthorization` 的 M2M 放行条件从 `anonymous || logged_in || roleCode` 收紧为只匹配绑定角色（见代码注释与 `ApiClientAuthorizationTest`），即 M2M 不再因"匿名/登录"宽松放行。

### P1 — 抽取共用的 `RoleMatcher`（低成本、零风险）

`judgeUserPower`（排序双指针）与 `ApiClientAuthorization.isAllowed`（contains）是重复逻辑，且对 `ROLE_CODE_ANONYMOUS`/`ROLE_CODE_LOGGED_IN` 的处理分散。收敛成一个工具方法：

```java
// 伪代码：net.locode.platform.framework.certification.RoleMatcher
public static boolean rolesSatisfied(List<String> needRoles, Collection<String> havingRoles) {
    if (needRoles == null || needRoles.isEmpty()) return false; // 机器身份不应兜底
    if (needRoles.contains(ROLE_CODE_ANONYMOUS)) return true;
    if (havingRoles == null) return false;
    if (needRoles.contains(ROLE_CODE_LOGGED_IN) && !havingRoles.isEmpty()) return true;
    // 复用现有排序双指针或 contains 交集判定
}
```

收益：`judgeUserPower` 与 `ApiClientAuthorization` 都委托给它，消除重复，统一语义。**不改表、不改认证载体、不影响运行时行为**，符合"重构只优化结构"的原则。

### P2 — 按需：M2M 多角色支持（方案 A）

仅当真实出现"单 client 多角色"需求时再做：
- 去掉 `F_API_CLIENT.BOUND_ROLE_CODE`，改用关联表挂载多角色；
- `judgePower` 的 M2M 分支改为查 `SecurityMetadata.getUserRolesByTopUnit(topUnit, "m2mApi:"+clientId)`，与人工用户共用 P1 的 `RoleMatcher`；
- 保留 `applicationId` 边界与 `/dde/gateway` 路径前缀限制（这是 M2M 区别于人工用户的安全边界，不可丢）。

### ❌ 明确不建议

- **在 JWT 里塞 session-id 把 M2M 并入 Session**（语义错位、性能、生命周期、安全均不匹配）；
- **把 F_API_CLIENT 合并进 UserInfo（USER_TYPE=C）**（6 类风险，尤以登录路径污染最严重）。

---

## 5. 结论速览

| 疑问 | 一句话结论 |
|---|---|
| **① OAuth2 必要性** | **必要且正确**。`client_credentials` 是 M2M 的事实标准（RFC 6749）；当前是兼容 OAuth2 的轻量自实现，未引入 Spring Security 重框架，恰到好处。注意 OAuth2（协议）≠ JWT（令牌格式）。 |
| **② JWT 存 session-id 统一权限** | **不建议**。M2M 必须无状态，塞 session-id 是反模式。两套权限逻辑的统一应发生在"授权匹配层"（抽 `RoleMatcher`），而非"认证载体层"。 |
| **③ F_API_CLIENT vs UserInfo+C** | **保留 F_API_CLIENT**。合并会引入登录路径污染、密码策略冲突等 6 类风险。多角色诉求用"保留表 + 接入角色体系"满足。 |
| **真正该做的事** | **P0** 修正文档端点路径 `/sys/m2m/token` ✅ 已完成；**P1** 抽 `RoleMatcher` 消除重复（暂缓）；**P2** 按需支持多角色。 |

> 三个疑问中，②③ 在当初 P7 设计时已论证并否决（见 design 文档第 328/351 行），**当初的决策经重新审视依然成立**。这次反省的真正产出是发现并修复了一个文档 bug（P0）、收紧了 M2M 授权语义，以及为未来多角色需求预留了方案 A；P1（`RoleMatcher`）暂缓。
