# 认证修复云端发布：后台 52 / cloud-v0.1.65

发布日期：2026-10-12。仅更新公司云端，济拓交付分支、维护版镜像及运行环境未修改。

## 源码与制品

| 项目               | 记录                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 后台功能提交       | `210fa198e`：登录验证码策略、安全自助改密                                                                                                         |
| 前台功能提交       | `5dc7cfc34`：Applications、平台登录宿主及 IDE 策略统一                                                                                            |
| 前台发布提交 / Tag | `2f3c347250454ce7e9324178706f09978d45c74a` / `cloud-v0.1.65`                                                                                      |
| 后台镜像           | `hub.centit.com/locode/locode-background-apis:52`                                                                                                 |
| 镜像摘要           | `sha256:5d717932a5584a0e5c66bfc3dbbe06ef7611b040f9100a6b49183d6e86d670dc`                                                                         |
| 后台源码提交       | `5dc7cfc342f1348a6aca9b597ce6d8fef69ea8a4`                                                                                                        |
| JAR SHA256         | `2497c61aa750dc205c6c8b3c6f73ad2ead7291277ee844b690f2b3a8b09b8265`                                                                                |
| OpenJDK 基础镜像   | `hub.centit.com/library/openjdk:17.0.2`，摘要 `sha256:98f0304b3a3b7c12ce641177a99d1f3be56f532473a528fda38d53d519cafb13`                           |
| 数据库依赖         | 官方 `com.centit.support:centit-database:JDK17-20261009.071350-10`，JAR SHA256 `dddfdf63f9ade3914683820a68ef7a0fc6e6fb44e26431b17c1b05bd0b72a817` |

功能从维护版窄范围回补，未回补维护版的依赖固定、版本信息或发布记录。
本机旧 Maven SNAPSHOT 缓存已备份并以官方发布制品更新，仓库依赖声明未修改。

本机 Docker Desktop 因 IPC 文件异常未能启动。本次通过校验过的 regctl 构建 OCI 镜像，
保持 Dockerfile 的基础层、JAR 复制、入口和端口语义；所有层摘要、解压摘要及打包认证类均已核验。
上传后独立回读 manifest 和 `/locode.jar`，与本地候选完全一致。

## 部署与策略

- Kubernetes：`default/platform-prev/locode-backgound-apis`，容器 `container-yw0bhe`。
- 镜像由 `51` 更新到 `52`，Deployment generation 为 `103`，`1/1` 就绪。
- 新运行 Pod 摘要与 Harbor 摘要一致；部署只改变镜像，配置、环境变量、卷、资源和探针保留。
- Applications、IDE 和 Agent 通过 `publish:cloud` 发布；入口及关键静态资源逐项 SHA256 匹配，Agent 服务为 `active`，配套服务健康检查通过。
- `LOCODE_LOGIN_CAPTCHA_ENABLED` 默认 `true`，映射 `auth.login-captcha.enabled`。设为 `false` 仅关闭普通账号及活动目录登录验证码，需重新创建容器或滚动重启。
- 线上 `/locode/v2/api/sys/auth/loginConfig` 返回 `captchaEnabled=true` 和 `Cache-Control: no-store`。
- 自助改密和注册的验证码规则独立；会话继续使用 Redis，未改用 H2。
- 本轮未发布 MCP / Skills npm 包。

## 验证与边界

后台认证相关 30 项测试通过，其中 3 项许可过期、重放及并发消费测试连接本机隔离 Redis；
后台会话与 Redis 保护相关 13 项测试通过。Applications 完整测试 320 项通过，
随后补充的退出异常测试和修改后的登录组件定点测试均通过；认证客户端及宿主 65 项、运行组件 5 项测试通过。
相关类型、修改文件格式及 TSX lint 检查通过，后台干净打包及云端全量前台构建通过。

隔离浏览器以模拟 API 验证验证码策略、普通账号/活动目录、错误改密刷新、成功退出及新密码登录。
真实云端浏览器验证匿名 IDE 登录页面、验证码显示和新策略接口；未提交生产账号密码，也未修改生产用户密码。
已登录身份、旧密码、弱密码、伪造身份、当前凭据事务及过期改密许可由后台测试覆盖。

发布期间远端新增两条 Agent 文档提交，已合并保留；运行源码没有差异，发布 Tag 保持已验收的制品来源。

## 回滚与备份

后台可通过既有部署脚本恢复 `hub.centit.com/locode/locode-background-apis:51`，
旧镜像摘要为 `sha256:6e0e32eaeb0e45baa9294008061447a5b7f71ed748aff57e149deffed416a482`。
Deployment、ConfigMap、前台及 Agent 资源均已备份。包含凭据的配置、镜像工具配置和本地备份仅存于忽略目录，未提交 Git。
恢复远端资源前必须检查并发修改；不直接覆盖发布之后的用户变更。
