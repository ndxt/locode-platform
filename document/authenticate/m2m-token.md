# M2M 访问令牌有效期与换发

当前 M2M 接口是 OAuth 2.0 `client_credentials` 模式：

```http
POST /sys/auth/oauth/token
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials&client_id=<clientId>&client_secret=<clientSecret>
```

## 有效期已经存在

访问令牌是 JWT，`JwtTokenService` 在签发时写入：

- `iat`：签发时间；
- `exp`：当前时间加 `auth.m2m.access-token-seconds`；
- `iss`、`aud`、租户、应用和绑定角色等签名保护的身份声明。

服务端校验签名、issuer 和 `exp`；过期令牌返回 HTTP 401。响应同时返回标准 OAuth 字段：

```json
{
  "access_token": "<JWT>",
  "token_type": "Bearer",
  "expires_in": 7200
}
```

`expires_in` 的单位是秒，来源是 `auth.m2m.access-token-seconds`，默认值为 `7200`。启动时
会拒绝小于等于 0 的配置。生产环境应根据调用方风险和请求频率设置较短的值，例如 300～3600 秒，
并通过环境变量注入签名密钥。

## 不需要 refresh_token 换发接口

`client_credentials` 代表机器身份，不代表用户授权会话。按照 OAuth 2.0 的常见实践，服务端不向
该模式签发 `refresh_token`：

1. 客户端在 `expires_in` 到期前继续使用当前 Bearer token；
2. 到期或提前准备轮换时，客户端使用原有 `client_id` + `client_secret` 再次调用
   `/sys/auth/oauth/token`，获得一个新的 access token；
3. 服务端不保存 refresh token 状态，也不额外引入 refresh token 的轮换、重放检测和吊销存储。

因此当前没有单独的“令牌换发/刷新”接口；重复调用现有 `/token` 就是 M2M token 的换发流程。
`grant_type=refresh_token` 会返回 `unsupported_grant_type`。

## 何时才需要 refresh token

只有在后续实现“代表用户调用”的 OAuth Authorization Code 流程（路线图 P8）时，才考虑
`refresh_token`。那时需要另外设计用户主体、scope、授权码一次性消费、用户同意、refresh token
轮换、吊销和重放检测，不能直接复用当前 `m2mApi:*` 的机器 JWT。

## 当前边界

- `/sys/auth/oauth/token` 仅在 `auth.m2m.enabled=true` 时注册；
- 仅允许 `grant_type=client_credentials`；
- `F_API_CLIENT.STATUS` 只在签发时检查；已签发 JWT 在 `exp` 到期前不会因客户端被禁用而立即失效；
- 如需紧急使全部 M2M token 失效，轮换 `auth.m2m.signing-key-base64` 对应的密钥并重启服务。
