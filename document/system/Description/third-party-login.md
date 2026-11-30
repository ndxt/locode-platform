# 第三方账号绑定、OAuth 回调与扫码登录

Locode 支持微信（WX）、钉钉（DD）、QQ 和飞书（FS）账号与已有平台用户绑定，另提供由已登录设备确认的扫码登录。企业目录的 CAS、OIDC 和 LDAP 有各自的接入合同。[企业目录](user-directories.md)

## 账号授权与绑定

以下路径相对于后台 API 根路径，统一位于 `/sys/third`。除 GET 回调执行浏览器重定向外，调用方按控制器返回的业务信封核对结果。[控制器](../../../locode-platform-core/src/main/java/net/locode/platform/system/controller/ThirdPartAuthController.java) · [授权与登录实现](../../../locode-platform-core/src/main/java/net/locode/platform/system/service/impl/ThirdAuthManagerImpl.java)

| 操作 | 接口 | 调用结果与条件 |
| --- | --- | --- |
| 发起授权 | `POST /authUrl` | 填写 `platform` 和 `action`（LOGIN 或 BIND），按需提供 `clientType`、`frontRedirectUri`、`topUnit` 和 `applicationId`。服务端返回授权 URL，并将 state 与发起浏览器的 Session 关联。BIND 要求当前用户已登录。 |
| 接收回调 | `GET /callback/{platform}` 或 `POST /callback/{platform}` | 校验平台、授权码、state 的时效与待处理状态，以及发起会话。GET 将结果带回前端，POST 返回结构化结果。 |
| 绑定与登录 | 同一回调 | BIND 为发起绑定的用户保存关系，已有绑定返回 `BINDEXIST`。LOGIN 根据平台与第三方标识查找已有绑定，成功后按平台账号状态完成登录。未绑定时返回 `NOTBOUND` 和短期 `tempToken`。 |
| 使用临时令牌绑定 | `POST /bind` | 已登录用户提交 `tempToken` 和 `platform`。后台核查有效期、原浏览器 Session、平台及已有绑定，然后消费临时状态。 |
| 查询与解除绑定 | `GET /bindList`、`POST /unbind?platform=…` | 对象是当前会话的用户，解绑只作用于指定平台的绑定。 |

授权回调本身由各平台的 `redirect-uri` 配置。授权完成后回到前端的 `frontRedirectUri` 单独校验。站内相对路径可用，绝对地址需开启校验，并满足白名单的协议、主机、端口和路径条件。GET 回调在缺少可用前端地址时返回站内根路径。[回跳地址校验与配置类型](../../../locode-platform-core/src/main/java/net/locode/platform/config/AuthProperties.java)

## 扫码登录

1. 浏览器调用 `POST /qrcode/generate`，得到 `qrToken`、`qrContent`、过期时间和初始状态。后台把二维码绑定到这个浏览器的 Session。
2. 已登录的移动端调用 `POST /qrcode/scan` 和 `POST /qrcode/confirm`，均传 `qrToken`。确认必须由同一扫码用户执行。浏览器用 `GET /qrcode/status?qrToken=…` 轮询。返回状态为 `PENDING`、`SCANNED`、`CONFIRMED`、`CANCELLED` 或 `EXPIRED`。
3. 浏览器在已确认时调用 `POST /qrcode/complete`。后台核对原 Session、已确认状态、一次性消费和账号状态，然后走平台登录收尾。原浏览器也可在待扫描或已扫描时调用 `POST /qrcode/cancel`，取消本次登录。

**有效期边界。** 原浏览器完成登录时，数据库只允许仍在有效期内的已确认扫码记录从 `C` 变为 `U`。成功更新一行后才进入账号检查和登录收尾。到期或缺少失效时间的扫码记录，轮询返回 `EXPIRED`，完成时保持未消费。定时清理只负责移除旧记录。[状态 DAO](../../../locode-platform-core/src/main/java/net/locode/platform/system/dao/ThirdAuthStateDao.java) · [SYS-08](../backlog.md)

## 部署与验证

- `auth.third-party.{wx,dd,qq,fs}` 分别配置 `enabled`、`app-id`、`app-secret`、`redirect-uri`、`scope`。随包配置默认关闭四家适配；密钥支持从 `WX_APP_SECRET`、`DD_APP_SECRET`、`QQ_APP_SECRET`、`FS_APP_SECRET` 注入。启用时需在实际厂商应用上核对授权范围及回调地址。[配置样例](../../../locode-background-apis/src/main/resources/application.yaml)
- 扫码登录独立使用 `auth.third-party.qrcode.enabled`、`base-url`、`expire-minutes`，缺省有效期 3 分钟。OAuth state 的 `security.state-expire-minutes` 缺省 5 分钟。API 服务的 Spring 定时任务按 `platform.timed-tasks.third-auth-cleanup-cron` 清理过期记录。[后台清理任务](../../../locode-background-apis/src/main/java/net/locode/platform/config/PlatformTimedTasks.java)
- 状态和绑定分别使用现有 `F_THIRD_AUTH_STATE` 与 `F_USER_BIND_INFO`。字段及索引见[后台建库资源](../../../locode-background-apis/src/main/resources/db/bootstrap/createTables.sql)。
- 现场联调须有对应厂商的应用、回调地址和账号，分别验证成功、用户取消、过期、绑定冲突、回跳白名单及扫码一次性消费。仓库有四家适配代码，实际厂商验收范围见[SYS-07](../backlog.md)。应用登记可从[微信开放平台](https://open.weixin.qq.com/)、[钉钉开放平台](https://open.dingtalk.com/)、[QQ 互联](https://connect.qq.com/)和[飞书开放平台](https://open.feishu.cn/)进入。
