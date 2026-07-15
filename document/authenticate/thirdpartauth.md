# 第三方账号绑定与登录实现文档

## 一、功能概述

在 `ThirdPartAuthController` 中实现第三方账号（微信、QQ、钉钉、飞书）的绑定和登录功能，包括扫码登录。

## 二、数据库表

### 新增表：F_THIRD_AUTH_STATE

用于存储 OAuth state 参数和扫码登录状态。

```sql
CREATE TABLE F_THIRD_AUTH_STATE (
    STATE_ID VARCHAR(64) PRIMARY KEY COMMENT '状态ID',
    AUTH_TYPE VARCHAR(8) NOT NULL COMMENT '认证类型: WX/DD/QQ/FS/SCAN',
    AUTH_ACTION VARCHAR(8) NOT NULL COMMENT '操作类型: BIND/LOGIN',
    USER_CODE VARCHAR(32) COMMENT '用户ID(绑定时必填)',
    CLIENT_TYPE VARCHAR(8) DEFAULT 'WEB' COMMENT '客户端类型: WEB/APP/H5',
    REDIRECT_URI VARCHAR(512) COMMENT '前端回调地址',
    AUTH_STATUS VARCHAR(8) DEFAULT 'P' COMMENT '状态: P(待处理)/S(已扫描)/C(已确认)/E(过期)/F(失败)',
    THIRD_USER_ID VARCHAR(128) COMMENT '第三方用户ID',
    THIRD_USER_INFO TEXT COMMENT '第三方用户信息JSON',
    SESSION_ID VARCHAR(64) COMMENT '关联会话ID',
    TOP_UNIT VARCHAR(32) COMMENT '登录租户',
    APPLICATION_ID VARCHAR(32) COMMENT '登录应用',
    CREATE_TIME DATETIME NOT NULL COMMENT '创建时间',
    EXPIRE_TIME DATETIME NOT NULL COMMENT '过期时间',
    LAST_UPDATE_TIME DATETIME COMMENT '更新时间',
    INDEX idx_expire_time (expire_time)
) COMMENT '第三方认证状态表';
```

### 现有表：F_USER_BIND_INFO

已支持的 `infoType` 类型：
- `WX` - 微信
- `DD` - 钉钉
- `QQ` - QQ
- `FS` - 飞书
- `PC` - 电脑
- `CP` - 手机

## 三、文件清单

### 3.1 DTO 类

| 文件 | 路径 | 用途 |
|------|------|------|
| ThirdAuthRequestDto | system/dto/ | 授权请求参数 |
| ThirdAuthCallbackDto | system/dto/ | OAuth回调参数 |
| ThirdAuthResultDto | system/dto/ | 授权结果 |
| ThirdUserInfoDto | system/dto/ | 第三方用户信息 |
| QrCodeLoginDto | system/dto/ | 扫码登录信息 |
| BindThirdAccountDto | system/dto/ | 绑定请求参数 |

### 3.2 PO 类

| 文件 | 路径 | 用途 |
|------|------|------|
| ThirdAuthState | system/po/ | 认证状态实体 |

### 3.3 DAO 类

| 文件 | 路径 | 用途 |
|------|------|------|
| ThirdAuthStateDao | system/dao/ | 认证状态数据访问 |

### 3.4 Service 类

| 文件 | 路径 | 用途 |
|------|------|------|
| ThirdAuthManager | system/service/ | 第三方认证服务接口 |
| ThirdAuthManagerImpl | system/service/impl/ | 第三方认证服务实现 |
| ThirdAuthCleanupTask | system/service/ | 过期状态清理定时任务接口 |
| ThirdAuthCleanupTaskImpl | system/service/impl/ | 过期状态清理定时任务实现 |

### 3.5 Controller 类

| 文件 | 路径 | 用途 |
|------|------|------|
| ThirdPartAuthController | system/controller/ | 第三方认证接口 |

### 3.6 配置类

| 文件 | 路径 | 用途 |
|------|------|------|
| AuthProperties.ThirdParty | config/ | 统一认证配置中的第三方账号配置 |

### 3.7 修改的文件

| 文件 | 修改内容 |
|------|----------|
| UserBindInfoDao | 新增 getByBindId、listThirdBindings、isAlreadyBound 方法 |

## 四、接口设计

### 4.1 OAuth 授权相关

#### 获取第三方授权URL

```
POST /sys/third/authUrl
Content-Type: application/json

{
    "platform": "WX",           // 平台类型: WX/DD/QQ/FS
    "action": "LOGIN",          // 操作类型: BIND/LOGIN
    "clientType": "WEB",        // 客户端类型: WEB/APP/H5
    "frontRedirectUri": "https://example.com/callback",  // 前端回调地址
    "topUnit": "xxx",           // 登录租户(可选)
    "applicationId": "xxx"      // 登录应用(可选)
}

Response: 授权URL字符串
```

#### OAuth回调处理

```
GET /sys/third/callback/{platform}?code=xxx&state=xxx

Response: 重定向到前端页面，携带结果参数
```

```
POST /sys/third/callback/{platform}
Content-Type: application/json

{
    "code": "授权码",
    "state": "状态参数"
}

Response:
{
    "success": true,
    "action": "LOGIN",
    "status": "SUCCESS",
    "message": "登录成功",
    "userInfo": {...},
    "tempToken": "xxx",
    "redirectUri": "xxx"
}
```

### 4.2 账号绑定相关

#### 绑定第三方账号

```
POST /sys/third/bind
Content-Type: application/json

{
    "tempToken": "临时令牌",
    "platform": "WX"
}

Response: { "code": 0, "message": "绑定成功" }
```

#### 解绑第三方账号

```
POST /sys/third/unbind?platform=WX

Response: { "code": 0, "message": "解绑成功" }
```

#### 获取绑定列表

```
GET /sys/third/bindList

Response:
[
    {
        "userCode": "xxx",
        "infoType": "WX",
        "bindId": "openid_xxx",
        "bindTime": "2024-01-01 12:00:00"
    }
]
```

### 4.3 扫码登录相关

#### 生成扫码登录二维码

```
POST /sys/third/qrcode/generate

Response:
{
    "qrToken": "xxx",
    "qrContent": "locode://scan-login?token=xxx",
    "status": "PENDING",
    "expireTime": 1704067200000
}
```

#### 查询扫码状态

```
GET /sys/third/qrcode/status?qrToken=xxx

Response:
{
    "qrToken": "xxx",
    "status": "PENDING|SCANNED|CONFIRMED|EXPIRED|CANCELLED",
    "expireTime": 1704067200000,
    "scannedUserName": "张三",  // 已扫描时返回
    "userInfo": {...}           // 已确认时返回
}
```

#### 扫描二维码（移动端）

```
POST /sys/third/qrcode/scan?qrToken=xxx

Response: { "code": 0, "message": "扫描成功" }
```

#### 确认扫码登录（移动端）

```
POST /sys/third/qrcode/confirm?qrToken=xxx

Response: { "code": 0, "message": "确认成功" }
```

#### 取消扫码登录

```
POST /sys/third/qrcode/cancel?qrToken=xxx

Response: { "code": 0, "message": "已取消" }
```

#### 完成扫码登录（Web端）

```
POST /sys/third/qrcode/complete?qrToken=xxx

Response: 用户信息JSON
```

## 五、核心流程

### 5.1 第三方登录流程

```
1. 前端调用 /authUrl 获取授权URL
2. 重定向到第三方授权页面
3. 用户授权后回调 /callback/{platform}
4. 后端用 code 换取 access_token
5. 获取第三方用户信息
6. 查询 F_USER_BIND_INFO 是否已绑定
   - 已绑定：直接登录，设置 Session
   - 未绑定：返回第三方用户信息，提示绑定或注册
```

### 5.2 绑定第三方账号流程

```
1. 用户已登录状态下调用 /authUrl (action=BIND)
2. 完成第三方授权
3. 回调后检查该第三方账号是否已被其他用户绑定
   - 已绑定其他用户：返回错误
   - 未绑定：保存绑定关系到 F_USER_BIND_INFO
```

### 5.3 扫码登录流程

```
Web端：
1. 调用 /qrcode/generate 生成二维码
2. 轮询 /qrcode/status 查询状态
3. 状态为 CONFIRMED 时调用 /qrcode/complete 完成登录

移动端：
1. 扫描二维码获取 qrToken
2. 调用 /qrcode/scan 标记已扫描
3. 调用 /qrcode/confirm 确认登录
```

## 六、配置说明

### 6.1 配置类

配置统一由 `net.locode.platform.config.AuthProperties` 管理，第三方账号配置对应其 `ThirdParty` 内部类和 `auth.third-party` 配置块。

### 6.2 配置项

在 `application.yaml` 中添加第三方平台配置：

```yaml
auth:
  third-party:
    # 微信配置
    wx:
      enabled: false                    # 是否启用
      app-id: your_wx_app_id
      app-secret: ${WX_APP_SECRET:}     # 建议使用环境变量
      redirect-uri: https://your-domain.com/apis/sys/third/callback/WX
      scope: snsapi_userinfo

    # 钉钉配置
    dd:
      enabled: false
      app-id: your_dd_app_id
      app-secret: ${DD_APP_SECRET:}
      redirect-uri: https://your-domain.com/apis/sys/third/callback/DD
      scope: openid

    # QQ配置
    qq:
      enabled: false
      app-id: your_qq_app_id
      app-secret: ${QQ_APP_SECRET:}
      redirect-uri: https://your-domain.com/apis/sys/third/callback/QQ
      scope: get_user_info

    # 飞书配置
    fs:
      enabled: false
      app-id: your_fs_app_id
      app-secret: ${FS_APP_SECRET:}
      redirect-uri: https://your-domain.com/apis/sys/third/callback/FS
      scope:

    # 扫码登录配置
    qrcode:
      base-url: https://your-domain.com/apis/sys/third/qrcode/scan
      expire-minutes: 3                 # 二维码过期时间（分钟）

    # 第三方授权回调安全配置
    security:
      state-expire-minutes: 5
      validate-redirect-uri: false
      redirect-uri-whitelist: []
```

### 6.3 环境变量

敏感信息建议通过环境变量配置：

| 环境变量 | 说明 |
|----------|------|
| WX_APP_SECRET | 微信应用密钥 |
| DD_APP_SECRET | 钉钉应用密钥 |
| QQ_APP_SECRET | QQ应用密钥 |
| FS_APP_SECRET | 飞书应用密钥 |

## 七、第三方平台接入指南

### 7.1 微信开放平台

#### 准备材料
- 企业营业执照
- 法人身份证正反面照片
- 应用图标（108x108 PNG格式）
- 应用官网地址（需备案）
- 隐私政策链接
- 用户服务协议链接

#### 申请步骤
1. 访问 [微信开放平台](https://open.weixin.qq.com/)
2. 注册开发者账号并完成企业认证（需缴纳300元认证费）
3. 创建网站应用或移动应用
4. 填写应用信息，提交审核
5. 审核通过后获取 `AppID` 和 `AppSecret`
6. 在"接口权限"中申请"网页授权获取用户基本信息"权限
7. 配置"授权回调域名"为你的域名（如 `your-domain.com`）

#### 配置示例
```yaml
wx:
  enabled: true
  app-id: wx1234567890abcdef
  app-secret: ${WX_APP_SECRET:}
  redirect-uri: https://your-domain.com/apis/sys/third/callback/WX
  scope: snsapi_userinfo
```

#### 注意事项
- 回调域名必须与备案域名一致
- `snsapi_base` 静默授权，只能获取 openid
- `snsapi_userinfo` 需要用户确认，可获取昵称、头像等信息

---

### 7.2 钉钉开放平台

#### 准备材料
- 企业钉钉管理员账号
- 应用图标
- 应用简介

#### 申请步骤
1. 访问 [钉钉开放平台](https://open.dingtalk.com/)
2. 使用钉钉扫码登录
3. 进入"应用开发" -> "企业内部开发" 或 "第三方企业应用"
4. 创建应用，选择"H5微应用"或"小程序"
5. 在"应用信息"中获取 `AppKey`（即 app-id）和 `AppSecret`
6. 在"登录与分享"中配置回调域名
7. 在"权限管理"中申请"个人手机号信息"、"通讯录个人信息读权限"等

#### 配置示例
```yaml
dd:
  enabled: true
  app-id: dingxxxxxxxxx
  app-secret: ${DD_APP_SECRET:}
  redirect-uri: https://your-domain.com/apis/sys/third/callback/DD
  scope: openid
```

#### 注意事项
- 企业内部应用只能本企业员工使用
- 第三方企业应用需要上架钉钉应用市场
- 新版钉钉使用 OAuth 2.0 协议

---

### 7.3 QQ互联平台

#### 准备材料
- 个人或企业开发者资质
- 应用图标（100x100 PNG格式）
- 应用官网地址（需备案）
- ICP备案号

#### 申请步骤
1. 访问 [QQ互联](https://connect.qq.com/)
2. 注册成为开发者（个人或企业）
3. 创建应用，选择"网站应用"
4. 填写网站信息，包括网站名称、域名、备案号等
5. 提交审核，审核通过后获取 `APP ID` 和 `APP Key`
6. 在"网站回调域"中配置回调地址

#### 配置示例
```yaml
qq:
  enabled: true
  app-id: 101234567
  app-secret: ${QQ_APP_SECRET:}
  redirect-uri: https://your-domain.com/apis/sys/third/callback/QQ
  scope: get_user_info
```

#### 注意事项
- 网站必须已完成ICP备案
- 回调地址必须与申请时填写的域名一致
- `get_user_info` 可获取用户昵称、头像、性别等

---

### 7.4 飞书开放平台

#### 准备材料
- 飞书企业管理员账号
- 应用图标
- 应用描述

#### 申请步骤
1. 访问 [飞书开放平台](https://open.feishu.cn/)
2. 使用飞书账号登录
3. 进入"开发者后台" -> "创建企业自建应用"
4. 填写应用名称、描述、图标等信息
5. 在"凭证与基础信息"中获取 `App ID` 和 `App Secret`
6. 在"安全设置"中配置"重定向URL"
7. 在"权限管理"中申请所需权限：
   - `contact:user.base:readonly` - 获取用户基本信息
   - `contact:user.phone:readonly` - 获取用户手机号（可选）
   - `contact:user.email:readonly` - 获取用户邮箱（可选）
8. 发布应用版本

#### 配置示例
```yaml
fs:
  enabled: true
  app-id: cli_xxxxxxxxxx
  app-secret: ${FS_APP_SECRET:}
  redirect-uri: https://your-domain.com/apis/sys/third/callback/FS
  scope:
```

#### 注意事项
- 企业自建应用只能本企业成员使用
- 应用商店应用需要审核上架
- 飞书使用 OAuth 2.0 协议，scope 在权限管理中配置

---

### 7.5 各平台对比

| 平台 | 认证费用 | 审核周期 | 适用场景 |
|------|----------|----------|----------|
| 微信 | 300元/年 | 1-7个工作日 | 面向C端用户的应用 |
| 钉钉 | 免费 | 1-3个工作日 | 企业内部应用、B端应用 |
| QQ | 免费 | 1-5个工作日 | 面向C端用户的应用 |
| 飞书 | 免费 | 1-3个工作日 | 企业内部应用、B端应用 |

## 八、API 调用实现

各平台的用户信息获取已在 `ThirdAuthManagerImpl` 中实现，具体调用流程如下：

### 8.1 微信 (WX)

```
1. 用 code 换取 access_token
   POST https://api.weixin.qq.com/sns/oauth2/access_token
   参数: appid, secret, code, grant_type=authorization_code
   返回: access_token, openid, unionid

2. 用 access_token 获取用户信息
   GET https://api.weixin.qq.com/sns/userinfo
   参数: access_token, openid, lang=zh_CN
   返回: nickname, headimgurl, sex(1男/2女/0未知)
```

### 8.2 钉钉 (DD)

```
1. 用 code 换取 user_access_token
   POST https://api.dingtalk.com/v1.0/oauth2/userAccessToken
   Body: { clientId, clientSecret, code, grantType: "authorization_code" }
   返回: accessToken

2. 用 access_token 获取用户信息
   GET https://api.dingtalk.com/v1.0/contact/users/me
   Header: x-acs-dingtalk-access-token
   返回: openId, unionId, nick, avatarUrl, email, mobile
```

### 8.3 QQ

```
1. 用 code 换取 access_token
   GET https://graph.qq.com/oauth2.0/token
   参数: grant_type, client_id, client_secret, code, redirect_uri, fmt=json
   返回: access_token

2. 用 access_token 获取 openid
   GET https://graph.qq.com/oauth2.0/me
   参数: access_token, fmt=json
   返回: openid

3. 用 access_token 和 openid 获取用户信息
   GET https://graph.qq.com/user/get_user_info
   参数: access_token, oauth_consumer_key, openid
   返回: nickname, figureurl_qq_2, gender(男/女)
```

### 8.4 飞书 (FS)

```
1. 获取 app_access_token
   POST https://open.feishu.cn/open-apis/auth/v3/app_access_token/internal
   Body: { app_id, app_secret }
   返回: app_access_token

2. 用 code 换取 user_access_token
   POST https://open.feishu.cn/open-apis/authen/v1/oidc/access_token
   Header: Authorization: Bearer {app_access_token}
   Body: { grant_type: "authorization_code", code }
   返回: access_token, open_id, union_id

3. 获取用户信息
   GET https://open.feishu.cn/open-apis/authen/v1/user_info
   Header: Authorization: Bearer {user_access_token}
   返回: name, avatar_url, email, mobile
```

## 九、待完成事项

1. ~~**实现各平台API调用**~~ - ✅ 已完成

2. ~~**定时清理过期状态**~~ - ✅ 已完成，由 `ServiceBeanPostProcessor`
   通过 Quartz 每小时调用 `ThirdAuthCleanupTask.cleanExpiredStates()`

3. **申请第三方平台应用** - 根据上述指南到各平台申请应用，获取 app-id 和 app-secret

## 十、安全增强

### 10.1 已实现的安全措施

1. **State 重放攻击防护**
   - State 使用后会标记为已使用状态（C/U/F）
   - 只有状态为 P（待处理）的 State 才能被使用
   - State 有过期时间限制

2. **授权码验证**
   - 验证授权码不为空
   - 验证授权码长度不超过 1024 字符

3. **重定向 URI 白名单**
   - 支持配置重定向 URI 白名单
   - 防止开放重定向攻击

4. **HTTP 超时配置**
   - RestTemplate 配置了连接超时（5秒）和读取超时（10秒）
   - 防止第三方 API 调用阻塞

### 10.2 安全配置示例

```yaml
auth:
  third-party:
    security:
      state-expire-minutes: 5              # State 过期时间（分钟）
      validate-redirect-uri: true          # 是否验证重定向 URI
      redirect-uri-whitelist:              # 重定向 URI 白名单
        - https://your-domain.com/
        - https://app.your-domain.com/
```

## 十一、状态码说明

### ThirdAuthResultDto.status

| 状态码 | 说明 |
|--------|------|
| SUCCESS | 操作成功 |
| BINDABLE | 可以绑定 |
| BINDEXIST | 已被绑定 |
| NOTBOUND | 未绑定 |
| ERROR | 错误 |

### ThirdAuthState.authStatus

| 状态码 | 说明 |
|--------|------|
| P | 待处理 (Pending) |
| S | 已扫描 (Scanned) |
| C | 已确认/已完成 (Confirmed/Completed) |
| U | 已使用 (Used) - 临时令牌已被使用 |
| E | 已过期 (Expired) |
| F | 失败/已取消 (Failed/Cancelled) |

### QrCodeLoginDto.status

| 状态码 | 说明 |
|--------|------|
| PENDING | 待扫描 |
| SCANNED | 已扫描 |
| CONFIRMED | 已确认 |
| EXPIRED | 已过期 |
| CANCELLED | 已取消 |
