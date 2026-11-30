# 线上聊天连接排查

2026-11-11 对 `https://cloud.centit.com/locode/v2/api` 的只读检查：`/ws/info` 返回 200，确认 SockJS 入口存在且声明支持 WebSocket；携带标准 Upgrade 头访问 `/ws/websocket` 返回 400，正文为 `Can "Upgrade" only to "WebSocket".`。浏览器聊天同样显示未连接。这个响应表明后端握手处理时未收到正确的 Upgrade 头，需要检查代理链路，而非更换 API 路径。

网页入口在 `apps/preview/src/App.tsx` 将 `${resolveLocodeApiPrefix()}/ws` 交给共享 STOMP 客户端；SockJS 自动请求 `/ws/info` 和它的 WebSocket 传输路径。移动壳在同一 API 前缀下直接连接 `/ws/websocket`，握手头携带当前 `x-auth-token`。二者最终均进入后台 `WebSocketConfig` 注册的 `/ws`。不应把手机地址改成 `/im/chat`（它是 STOMP 消息目的地），也不需要将令牌放进手机连接 URL。

## 线上现有 Nginx 的改法

在**现有负责 `/locode/v2/api/` 转发的 location 内**添加以下配置，保留原有 `proxy_pass`、`rewrite`、Host 和鉴权头：

```nginx
proxy_http_version 1.1;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection $connection_upgrade;
proxy_read_timeout 3600s;
proxy_send_timeout 3600s;
```

`$connection_upgrade` 在 `http` 作用域定义一次；若已存在，不要重复添加：

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}
```

有外层 HTTPS 代理、内层容器 Nginx 时，每个实际承接 WebSocket 的转发层都必须透传升级头。仅修改 `/agents/` 或 AI 助手代理不会影响 IM。仓库中的 `docker/web`、`docker/cloud` 和 `docker/allinone` API 代理模板已补齐这两项头；线上自有 `/locode/v2/api/` location 也需要同步，更新仓库本身不代表线上配置已生效。

修改后先执行 `nginx -t`，通过后平滑重载。使用有效登录身份验证 HTTP **101 Switching Protocols** 和 STOMP **CONNECTED**，再检查浏览器连接状态与 APK 前后台返回。`/ws/info` 返回 200、REST 会话列表可加载，都不能替代这个检查。无需关闭认证、放宽 Origin 或清空应用数据。
