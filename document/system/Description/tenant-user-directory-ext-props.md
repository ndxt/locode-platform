# TenantUserDirectory.extProps 参数说明

`TenantUserDirectory.extProps` 是 `JSONObject`，用于保存租户用户目录的协议扩展配置。
参数名区分大小写，统一使用 lower camel case。`directoryType` 决定参数结构：

| directoryType | 用途 | 当前状态 |
| --- | --- | --- |
| `LDAP`（为空时也按 LDAP 兼容） | LDAP/Active Directory 用户和组织同步、LDAP 用户登录 | 已支持 |
| `CAS` | CAS 3.0 企业单点登录 | 已支持 |
| `OIDC` | OAuth2/OIDC 授权码登录和 userinfo | 已支持 |
| `SAML2` | SAML 2.0 企业单点登录 | 预留，当前没有适配器，配置后会提示协议不支持 |

目录的通用字段不属于 `extProps`：LDAP 的 `directoryUrl`、管理员 `userName` 和加密后的
`userPwd` 仍使用实体字段；SSO 的回调地址、state 有效期等平台级参数配置在
`application.yaml` 的 `auth.sso` 下。

## 公共规则

- URL 参数必须使用 `https`。仅在开发或内网测试时，才可在同一个 `extProps` 中设置
  `allowHttp: true`；生产环境不要开启。
- 新增或修改目录时，`clientSecret`、`secret` 等敏感字段不会由查询接口回传；更新时不传或传空值表示保留原值。
- 登录目录发现接口只返回目录标识、名称、租户、类型和可登录状态，不返回 `extProps`。
- JSON 中的未知字段会被相应适配器忽略，但不建议依赖未知字段实现业务逻辑。

## LDAP

LDAP 连接地址和管理员账号使用实体字段：

```json
{
  "directoryType": "LDAP",
  "directoryUrl": "ldaps://ldap.example.com:636",
  "userName": "CN=platform-reader,OU=Service,DC=example,DC=com",
  "userPwd": "<加密后的密码>",
  "extProps": {
    "userSearchBase": "OU=People,DC=example,DC=com",
    "userSearchFilter": "(&(objectCategory=person)(objectClass=user))",
    "unitSearchBase": "OU=Groups,DC=example,DC=com",
    "unitSearchFilter": "(objectCategory=group)",
    "userUnitField": "memberOf",
    "userFieldMap": {
      "userName": "displayName",
      "userWord": "distinguishedName",
      "loginName": "sAMAccountName",
      "emailId": "mail",
      "phoneNumber": "mobilePhone",
      "userDesc": "description",
      "userStatus": "userAccountControl"
    },
    "unitFieldMap": {
      "unitWord": "distinguishedName",
      "unitName": "description",
      "unitDesc": "name"
    },
    "userURIFormat": "{loginName}@example.com"
  }
}
```

| 参数 | 类型 | 必填 | 默认值/格式 | 说明 |
| --- | --- | --- | --- | --- |
| `userSearchBase` | string | 否 | `CN=Users,DC=com` | 用户搜索根 DN |
| `userSearchFilter` | string | 否 | `(&(objectCategory=person)(objectClass=user))` | LDAP 用户过滤器 |
| `unitSearchBase` | string | 否 | `CN=Users,DC=com` | 组织/组搜索根 DN |
| `unitSearchFilter` | string | 否 | `(objectCategory=group)` | LDAP 组过滤器 |
| `userUnitField` | string | 否 | `memberOf` | 用户记录中保存组 DN 的属性名 |
| `userFieldMap` | object | 是 | 无 | “平台字段 → LDAP 属性名”的映射；至少应提供 `userName`、`loginName` |
| `unitFieldMap` | object | 是 | 无 | “平台机构字段 → LDAP 属性名”的映射；应提供 `unitWord`、`unitName` |
| `userURIFormat` | string | 否 | `{loginName}` | LDAP 用户绑定 DN/UPN 模板，支持 `{loginName}`、`{topUnit}` |

`userFieldMap` 的常用平台字段为 `userName`、`userWord`、`loginName`、`emailId`、
`phoneNumber`、`userDesc`、`userStatus`；`unitFieldMap` 的常用字段为 `unitWord`、
`unitName`、`unitDesc`。映射值必须是 LDAP 属性名，而不是属性值。

`userStatus` 的 LDAP 属性值会按禁用值 `F`、`false`、`514`、`546`、`66050`、`66080`、
`66082` 处理，其它值视为有效。

## CAS

```json
{
  "directoryType": "CAS",
  "extProps": {
    "casServerUrl": "https://cas.example.com/cas"
  }
}
```

| 参数 | 类型 | 必填 | 默认值/格式 | 说明 |
| --- | --- | --- | --- | --- |
| `casServerUrl` | string | 是 | HTTPS URL | CAS 根地址；适配器在其后拼接 `/login` 和 `/p3/serviceValidate` |
| `allowHttp` | boolean | 否 | `false` | 仅测试环境允许 HTTP endpoint |

CAS 回调使用 CAS `service` 参数绑定完整回调地址。CAS 返回属性时，当前适配器按
`mail/email`、`displayName/cn/name`、`mobile/phoneNumber/phone` 顺序读取，不需要额外的
字段映射配置；其它属性会保留在内部原始属性中。

## OIDC / OAuth2

```json
{
  "directoryType": "OIDC",
  "extProps": {
    "authorizationEndpoint": "https://idp.example.com/oauth2/authorize",
    "tokenEndpoint": "https://idp.example.com/oauth2/token",
    "userInfoEndpoint": "https://idp.example.com/oauth2/userinfo",
    "clientId": "locode-platform",
    "clientSecret": "<密钥>",
    "scope": "openid profile email",
    "issuer": "https://idp.example.com",
    "jwksUri": "https://idp.example.com/.well-known/jwks.json",
    "requireIdToken": true,
    "subjectField": "sub",
    "usernameField": "preferred_username",
    "displayNameField": "name",
    "emailField": "email",
    "mobileField": "phone_number"
  }
}
```

| 参数 | 类型 | 必填 | 默认值/格式 | 说明 |
| --- | --- | --- | --- | --- |
| `authorizationEndpoint` | string | 是 | HTTPS URL | 授权码跳转地址 |
| `tokenEndpoint` | string | 是 | HTTPS URL | 用授权码换 access token 的地址 |
| `userInfoEndpoint` | string | 是 | HTTPS URL | 使用 Bearer access token 获取用户信息 |
| `clientId` | string | 是 | 文本 | IdP 注册的客户端 ID |
| `clientSecret` | string | 是 | 密钥文本 | IdP 注册的客户端密钥，敏感字段 |
| `scope` | string | 否 | `openid profile` | OAuth scope，按 IdP 要求使用空格分隔 |
| `requireIdToken` | boolean | 否 | `true` | 是否要求 token 响应包含 `id_token` |
| `issuer` | string | 当校验 `id_token` 时是 | HTTPS URL | `id_token.iss`，必须精确匹配 |
| `jwksUri` | string | 当校验 `id_token` 时是 | HTTPS URL | 获取签名公钥集合的地址 |
| `subjectField` | string | 否 | `sub` | userinfo 中稳定主体字段 |
| `usernameField` | string | 否 | `preferred_username` | 本地登录名字段，缺失时回退主体字段 |
| `displayNameField` | string | 否 | `name` | 本地显示名字段 |
| `emailField` | string | 否 | `email` | 邮箱字段 |
| `mobileField` | string | 否 | `phone_number` | 手机号字段 |
| `allowHttp` | boolean | 否 | `false` | 仅测试环境允许 HTTP endpoint |

默认情况下，OIDC 会验证 `id_token` 的 JWKS 签名、`issuer`、audience、有效期和 nonce。
当前实现使用登录流程中的一次性 `state` 作为 nonce 比较值；如果 IdP 只提供 OAuth2
userinfo 而不返回 `id_token`，可将 `requireIdToken` 设为 `false`，但仍必须通过 HTTPS
调用 token 和 userinfo endpoint。

企业微信、钉钉等厂商登录只有在其接口符合“授权码 + 表单换 token + Bearer userinfo”形状时，
才能使用 `OIDC` 配置。若厂商要求签名、JSON 请求体或专有 token 流程，应新增独立协议适配器，
不要仅靠字段映射强行配置。

## SAML2（预留）

当前代码没有 `Saml2ProtocolAdapter`，因此 `directoryType=SAML2` 暂不能用于登录。后续实现可沿用
以下建议结构，字段名在适配器落地前不视为稳定 API：

```json
{
  "directoryType": "SAML2",
  "extProps": {
    "idpEntityId": "https://idp.example.com/metadata",
    "idpSsoUrl": "https://idp.example.com/saml2/sso",
    "idpCertificate": "-----BEGIN CERTIFICATE-----...",
    "spEntityId": "https://platform.example.com/saml/metadata",
    "assertionConsumerServiceUrl": "https://platform.example.com/sys/sso/callback/<directoryId>",
    "nameIdFormat": "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
    "attributeMapping": {
      "subject": "uid",
      "username": "uid",
      "displayName": "displayName",
      "email": "mail",
      "mobile": "mobile"
    }
  }
}
```

## 第三方账号配置的边界

`WX`、`DD`、`QQ`、`FS` 是消费级第三方账号绑定/扫码登录的平台类型，不是
`TenantUserDirectory.directoryType`，其 `appId`、`appSecret`、回调地址等配置位于
`application.yaml.auth.third-party`，不要写入目录 `extProps`。
