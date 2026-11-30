# backend-config —— 后端外部化配置（可选）

本目录以只读方式挂载到后端容器的 `/config`，并已通过
`SPRING_CONFIG_ADDITIONAL_LOCATION=optional:file:/config/` 注册。

## 用法

如需覆盖 `application.yaml` 中的任意配置（如连接池大小、会话策略、XSS 白名单等），
在本目录新建 `application.yaml`，只写需要覆盖的片段即可，例如：

```yaml
framework:
  jdbc:
    maximum-pool-size: 50
  session:
    web-max-concurrent-login: 3
```

优先级：外部文件 > 环境变量（FRAMEWORK_*）> 镜像内置配置。

## 注意

- 数据库 / Redis / ES 地址推荐用 `.env` 中的环境变量配置，无需在此重复。
- Spring 环境变量宽松绑定为「去连字符」形式：`framework.cache-redis.host`
  对应 `FRAMEWORK_CACHEREDIS_HOST`（已实测；`FRAMEWORK_CACHE_REDIS_HOST` 不生效）。
- 修改本目录配置后需 `docker compose restart backend` 生效。
