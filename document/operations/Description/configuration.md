# 配置来源与环境参数

配置真源为 [后台application.yaml](../../../locode-background-apis/src/main/resources/application.yaml)、local-h2/local-mysql profile，以及AuthProperties和相关@ConfigurationProperties类；前端与Node由现有启动脚本及locode-www本机环境配置读取。

会话仓库配置与 HTTP 会话解析器由 `locode-platform-core` 共享，主 API 与独立定时任务服务使用同一装配。`framework.session-redis.enabled` 缺省或为 `true` 时启用带用户索引的 Redis 会话仓库，只有显式为 `false` 才使用 H2 JDBC 会话仓库。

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

IDE/appplications代理核查实际/apis前缀、目标后台和rewrite，Node核查Agent health与模型可选项。登录成功、接口code0与代理实际请求分别验证；首页200不证明受保护API可用。

## 平台统一配置与扩展

平台、租户、应用、用户配置分层应明确所有者/覆盖顺序/更新权限。已有AuthProperties和运行profile不等于历史统一配置服务候选已全部实施；业务应用政策与组件配置随现有应用/页面管理，不把业务工具目录复制成项目缓存文件。
