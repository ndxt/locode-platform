# 登录验证码与自助改密

部署环境变量 `LOCODE_LOGIN_CAPTCHA_ENABLED` 映射到
`auth.login-captcha.enabled`，缺省为 `true`。设为 `false` 只关闭普通账号和
活动目录登录的图形验证码；密码、账号保护和限流仍执行。改密、注册的校验独立。

匿名 `GET /sys/auth/loginConfig` 通过正常响应包装返回
`{ "captchaEnabled": true }`，响应禁止缓存。Applications 登录宿主先读取策略，
失败或格式异常时按开启处理。关闭时不请求验证码图片，不显示输入，也不发送 `checkCode`。

`GET /sys/auth/captcha` 将验证码保存在匿名 Session 中。共享前端客户端在验证码图片读取成功后，
保存响应头 `x-auth-token`，后续刷新验证码和提交登录沿用该令牌；登录成功后采用服务端轮换的新令牌。
因此通过 HTTP 局域网 IP 访问、浏览器拒收 Secure Cookie 时，验证码仍可通过请求头接续同一会话。
图片失败或取消，以及退出、切换账号或令牌更新后的迟到响应，不得覆盖当前认证缓存。
匿名验证码令牌变化不视为跨标签页登录身份变化；登录成功保存用户身份后再通知其他标签页恢复登录。
新标签页探测到仅有匿名 Session 时保留其令牌，避免清掉其他标签页正在使用的验证码；显式退出仍清除会话。
后台 Cookie Secure 默认开启；HTTP 部署的显式配置仍见[部署手册](../../operations/Description/jituo-offline-installation.md)。

`PUT /sys/person/changePassword` 仍接收 `password`、`newPassword` 和 `checkCode`。
已登录操作以真实浏览器 Session 的身份为准，无需提交用户编号；提交其他用户身份会被拒绝。
API Client 或 MCP PAT 不能代替浏览器 Session 授权自助改密。

登录旧密码正确但已过期时，服务端只签发绑定匿名 Session 的五分钟单用途改密许可，
不建立登录态。改密重新核验旧密码和验证码后原子消费许可；过期、重放和并发重复消费被拒绝。
许可只存用户编号和会话 ID，不存密码或散列；匿名用户不能仅凭用户名改密。

许可存储跟随 `framework.session-redis.enabled`：开启时使用 `sessionRedisTemplate`，
关闭时使用现有 H2 会话数据源中的 `LOCODE_PASSWORD_CHANGE_CHALLENGE`，与缓存 Redis 开关独立。
H2 按会话唯一替换许可，使其他实例持有的旧 nonce 也失效；消费检查 nonce、会话、用户及过期时间，
以独立事务原子删除，后续改密事务回滚不会恢复许可。存储不可用时拒绝，不自动切换到进程内存。

密码更新与当前自动登录凭据撤销共用数据库事务。撤销条件同时匹配用户、来源和 token，
其他设备及同来源的新凭据保持有效。提交后清理用户缓存，失效当前 Session 并清除 Cookie。
结果为 `{ "passwordChanged": true, "logoutCompleted": true }`；退出异常时后者为 `false`，
客户端仍提示密码已修改、清除本机认证缓存并返回登录页，避免用旧密码重复提交。

Redis 许可回归测试可在本机隔离 Redis 启动后设置 `LOCODE_TEST_REDIS_PORT` 运行，
测试仅连接 `127.0.0.1`，不读取部署凭据，也不清空整个数据库。
`PasswordChangeChallengePersistenceTest` 使用独立临时 H2，覆盖四种缓存/会话开关组合、
跨管理器重签撤销、错误身份、五分钟边界、并发一次消费、独立事务回滚及持久库重开。

Docker 使用 `-e LOCODE_LOGIN_CAPTCHA_ENABLED=false` 关闭登录验证码；
Kubernetes 在后台容器的 `env` 中设置同名变量（`value: "false"`）。
未配置时保持开启，修改后需重新创建容器或滚动重启 Pod。
Applications、平台登录页面和 IDE 的普通登录共用这一策略；
测试与调试专用的 `testLogin` 入口固定免验证码，具体约定见下文。


## 测试与调试专用免验证码登录

`POST /sys/auth/testLogin`（`AuthController.loginTest`）是为测试和调试保留的特殊登录入口。
该入口固定不校验验证码，不受 `LOCODE_LOGIN_CAPTCHA_ENABLED`（`auth.login-captcha.enabled`）
配置影响，调用方无需提供 `checkCode`；维护该入口时应保留这一免验证码行为。

允许的账号为 `codefan`、`zk`、`tr`、`UserA`、`UserB`、`UserD`、`UserU`、`UserM`、`UserO`，
其它账号会被拒绝。登录仍调用 `userAuthManager.userLogin` 校验真实账号密码，
认证后的租户、应用和 API 权限仍独立核验。

## 身份和授权分开

普通平台用户可以尚未加入任何租户；登录不预先要求租户成员关系。浏览器会话中的 `LoginInfo.topUnit` 和 `LoginInfo.applicationId` 记录登录当时的租户和应用，供登录审计使用。它们可以为空，也可以与本次访问目标不同，不能据此授予或拒绝访问。

M2M、开发PAT和浏览器Session各有调用范围，不能用合法开发PAT代替普通业务角色或自助改密的Session。

开发 PAT 按 HTTP 方法和完整路径进入项目版本服务。`GET` 支持公开 Git 配置、状态、历史、当前对象、固定提交清单及文件、发布记录和原操作回执。`POST` 支持项目快照预览与保存、已保存单文件创建 Git 版本、应用发布预览与执行。Git 配置写入、手动同步、原操作重试或放弃、项目完整恢复和归档下载均由过滤器拒绝。

固定提交的文件读取使用 40 位小写 SHA。服务端只在已核验为当前项目的归档文件集合中按路径取值，MCP 文件工具再根据对象原生身份选择清单中的 BODY。PAT 只建立原用户身份，项目开发权限、回执所有者及各项写入条件由原服务继续核验。工具参数见[项目 Git 与单文件版本](../../mcp/Description/contracts.md#项目-git-与单文件版本)。
