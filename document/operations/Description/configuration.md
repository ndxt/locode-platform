# 配置来源与环境参数

配置真源为 [后台application.yaml](../../../locode-background-apis/src/main/resources/application.yaml)、local-h2/local-mysql profile，以及AuthProperties和相关@ConfigurationProperties类；前端与Node由现有启动脚本及locode-www本机环境配置读取。

会话仓库配置与 HTTP 会话解析器由 `locode-platform-core` 共享，主 API 与独立定时任务服务使用同一装配。`framework.session-redis.enabled` 缺省或为 `true` 时启用带用户索引的 Redis 会话仓库，只有显式为 `false` 才使用 H2 JDBC 会话仓库。

## Java 配置归属

| 模块 | 配置及使用方 |
| --- | --- |
| 主 API（`locode-background-apis`） | `SpecialtyConfiguration` 按开关装配领域中心，并在指定环境调用 `SpecialtyCatalogStartup` 同步知识仓。`LlmPlatformProperties` 绑定 `platform.llm`，供主 API 的模型配置管理和 Agent 连接解析接口使用。 |
| 共享核心（`locode-platform-core`） | `ApplicationProperties` 供主 API、独立定时服务和离线安装器读取平台参数。`AuthProperties` 及 USBKey、M2M、MCP 令牌的启用条件由 core 中的认证实现直接引用。 |
| 两个进程的会话配置（`locode-platform-core`） | `SessionPersistenceConfig` 提供 HTTP 会话解析器，`H2SessionPersistenceConfig` 和 `RedisSessionPersistenceConfig` 按配置提供会话仓库，Redis 使用 `SafeRedisSessionMapper` 处理不完整的会话。定时服务装配的 DDE `sessionData` 算子依赖会话管理器。 |

## 通用分组

| 分组 | 关注内容 |
| --- | --- |
| 数据库/资源 | framework.jdbc、目标DataService；平台库与业务资源不同，连接池名/容量/超时以代码配置为准 |
| 会话/缓存 | framework.session-redis、Redis实例、Cookie Secure、JWT/PAT与租户作用域 |
| 认证 | auth.login-captcha、SSO回调/目录、M2M/USBKey开关与密钥注入 |
| 文件/项目 | framework.app.home、文件服务、项目Git专用配置、归档限制和临时产物生命周期 |
| 限流/任务 | framework.rate-limit、platform.timed-tasks、独立任务agent筛选/轮询 |
| Node模型/技能 | 实际模型接口、搜索provider、技能根、应用入口代理与持久化路径 |

具体键、默认值和绑定类型以代码为真源，文档不复制部署secret。通用验收工具使用显式环境变量/配置文件，不能用Markdown中的“测试用户登录”“开发库”等标题抓取密码。

## 登录与代理

LOCODE_LOGIN_CAPTCHA_ENABLED映射auth.login-captcha.enabled，默认true；false只改变普通/目录登录图形验证码策略，改密与注册有独立规则。修改部署参数需对应容器更新，不由文件编辑自动影响已运行服务。

IDE 与 applications 的代理要核对实际 `/apis` 前缀、目标后端和路径重写。Node 服务检查 Agent 健康接口和模型选项；用登录态访问目标应用的受保护接口，核对实际代理请求和业务返回码。

## 平台统一配置与扩展

平台、租户、应用、用户配置分层应明确所有者/覆盖顺序/更新权限。已有AuthProperties和运行profile不等于历史统一配置服务候选已全部实施；业务应用政策与组件配置随现有应用/页面管理，不把业务工具目录复制成项目缓存文件。
