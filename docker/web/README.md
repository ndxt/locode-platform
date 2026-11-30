# locode-web

Locode 前端镜像：编辑器（`apps/preview`）与运行端（`apps/applications`）的静态产物，
外加一层 nginx 反向代理。**只有这一个对外端口**，浏览器不需要直连后端或 Agent。

- 构建产物：`/usr/share/nginx/html`（编辑器）+ `/usr/share/nginx/html/applications`
- 监听端口：`80`
- 健康检查：`GET /health` → `200 healthy`
- 需要持久化的目录：无

---

## 快速开始

构建上下文**必须是仓库根目录**，因为 Dockerfile 要读 `locode-www/`：

```bash
# 仓库根目录
docker build -f docker/web/Dockerfile -t locode-web:dev .
```

最小运行（只有一个后端，没有 Agent）：

```bash
docker run -d --name locode-web -p 8080:80 \
  -e LOCODE_BACKEND_ORIGIN=http://192.168.1.10:8080 \
  -e LOCODE_AGENT_ORIGIN=http://127.0.0.1:1 \
  locode-web:dev

curl -i http://localhost:8080/health        # 200 healthy
curl -i http://localhost:8080/home          # 200 编辑器首页
```

带有 Agent 的完整部署：

```bash
docker network create locode

docker run -d --name locode-agent --network locode \
  --env-file .env.agent -p 3100:3100 \
  -v locode-agent-state:/app/.agent-runtime \
  locode-agent:dev

docker run -d --name locode-web --network locode -p 8080:80 \
  -e LOCODE_BACKEND_ORIGIN=http://locode-backend:8080 \
  -e LOCODE_AGENT_ORIGIN=http://locode-agent:3100 \
  locode-web:dev
```

> 国内网络可加 `--build-arg NPM_REGISTRY=https://registry.npmmirror.com`。

---

## 构建参数

构建期参数会**固化进静态资源**，改动必须重建镜像。

| 参数 | 默认 | 说明 |
|---|---|---|
| `NODE_IMAGE` | `node:22-bookworm` | 构建阶段基础镜像。**必须自带 git**，前端构建链会调用 `git rev-parse` / `git log` |
| `NGINX_IMAGE` | `nginx:1.27-alpine` | 运行阶段基础镜像。需要自带 `envsubst` 与 `/docker-entrypoint.d` |
| `NPM_REGISTRY` | `https://registry.npmjs.org` | 依赖源，仅构建阶段生效 |
| `VITE_SHOW_BRAND_FOOTER` | `true` | 是否显示品牌页脚 |
| `VITE_LOCODE_API_PREFIX` | 空 → `/locode2/api` | 浏览器侧 API 前缀。改这里必须同时改运行期 `LOCODE_API_PREFIX`（见下） |
| `VITE_LOCODE_AGENT_PREFIX` | 空 → `/locode2/agents` | 浏览器侧 Agent 前缀，同上 |
| `RELEASE_COMMIT` | `unknown` | 写入 OCI `revision`，同时作为前端构建标识（错误上报可定位） |
| `RELEASE_TAG` | `dev` | 写入 `com.centit.locode.release-tag`，建议传语义版本 |

```bash
docker build -f docker/web/Dockerfile -t locode-web:0.1.75 \
  --build-arg NPM_REGISTRY=https://registry.npmmirror.com \
  --build-arg VITE_SHOW_BRAND_FOOTER=false \
  --build-arg RELEASE_TAG=0.1.75 \
  --build-arg RELEASE_COMMIT=$(git rev-parse HEAD) .
```

### 改 API / Agent 前缀

前缀是**编译期常量**，必须构建期与运行期成对修改：

```bash
docker build -f docker/web/Dockerfile -t locode-web:api-prefix \
  --build-arg VITE_LOCODE_API_PREFIX=/api \
  --build-arg VITE_LOCODE_AGENT_PREFIX=/agent .

docker run -d -p 8080:80 \
  -e LOCODE_API_PREFIX=/api \
  -e LOCODE_AGENT_PREFIX=/agent \
  -e LOCODE_BACKEND_ORIGIN=http://backend:8080 \
  locode-web:api-prefix
```

镜像会把构建期前缀写入 `/etc/locode-build-prefixes`；启动时若 `LOCODE_API_PREFIX` /
`LOCODE_AGENT_PREFIX` 与之不符，**直接拒绝启动**，避免出现「前端发新前缀、nginx 只认旧前缀」
的静默 404。

---

## 运行期环境变量

改动这些**不需要**重建镜像，重启容器即可。

| 变量 | 默认 | 必填 | 说明 |
|---|---|---|---|
| `LOCODE_BACKEND_ORIGIN` | `http://locode-backend:8080` | ✅ | 后端 origin，**只写协议+主机+端口**，不带路径。容器启动时校验，非法则退出 |
| `NGINX_RESOLVER` | 自动探测 | | 上游域名在**请求时**解析。**留空即从 `/etc/resolv.conf` 取第一个 `nameserver`**（Docker → `127.0.0.11`，K8s → CoreDNS 的 ClusterIP）。只有需要指定备用 DNS 时才显式设置 |
| `LOCODE_AGENT_ORIGIN` | `http://locode-agent:3100` | | Agent origin，同样不带路径。不部署 Agent 时设为 `http://127.0.0.1:1`，相关请求返回 502 |
| `LOCODE_API_PREFIX` | `/locode2/api` | | 浏览器侧 API 前缀，生成 nginx `location` / `rewrite`。**必须等于镜像构建时的 `VITE_LOCODE_API_PREFIX`** |
| `LOCODE_AGENT_PREFIX` | `/locode2/agents` | | 浏览器侧 Agent 前缀，同上 |
| `CLIENT_MAX_BODY_SIZE` | `50m` | | 上传体积上限。外层反代的 body-size 必须**同步放开**，否则仍会 413 |
| `PROXY_READ_TIMEOUT` | `3600s` | | SSE / 长连接超时。AI 流式回答需要长值 |

后端 context-path **固定为 `/apis`**（与 `locode-background-apis/application.yaml` 一致），
不再作为参数暴露，避免 `http://host:8080/apis` 这类重复拼路径的错误。

### 启动期行为

沿用 nginx 官方入口流程，追加两个钩子：

```
15-locode-env.envsh     校验必填变量、校验 origin 格式、自动探测 DNS、校验前缀与构建期一致
                        （.envsh 被 source，可 export）
20-envsubst（官方）      渲染 /etc/nginx/templates/*.template → /etc/nginx/conf.d/
99-locode-nginx-check.sh nginx -t
exec nginx -g 'daemon off;'
```

`NGINX_RESOLVER` 留空时会从 `/etc/resolv.conf` 取第一个 `nameserver` 并打印出来：

```
[locode-web] NGINX_RESOLVER not set; detected 127.0.0.11 from /etc/resolv.conf
```

这一步不能省。`resolver` 只在**请求期**使用，`nginx -t` 与 `/health` 都检不出错误；一旦指向
不存在的 DNS，表现是所有反代请求**挂死到客户端超时**（而非快速 502）。

`NGINX_ENVSUBST_FILTER` 限定只替换 `LOCODE_*` / `NGINX_RESOLVER` /
`CLIENT_MAX_BODY_SIZE` / `PROXY_READ_TIMEOUT`，nginx 自身的 `$host`、`$uri` 不受影响。

---

## 路由表

| 路径 | 去向 |
|---|---|
| `/` | `302 → /home` |
| `/home`、`/admin`、`/template`、`/specialty` | 编辑器 SPA（回落 `index.html`） |
| `/ide`、`/helpdoc` | 编辑器 SPA（`/ide` 无参数时给应用选择页；空 `id` 返回 404） |
| `/documents/` | 文档站（构建期内联到 `dist/documents`） |
| `/applications/` | 运行端 SPA |
| `/applications/{id}/app`、`/page/{p}`、`/helpdoc`、`/swagger` | 运行端入口路由 |
| `${LOCODE_API_PREFIX}/*` | → `${LOCODE_BACKEND_ORIGIN}/apis/*`（默认 `/locode2/api`） |
| `${LOCODE_AGENT_PREFIX}/*` | → `${LOCODE_AGENT_ORIGIN}/api/agent/*`（默认 `/locode2/agents`） |
| `/assets/*` 等静态扩展名 | 本地文件，缓存 1 小时 |
| `/health` | `200 healthy`（不走反代） |

前缀只存在于**浏览器与 nginx 之间**，转发前被 `rewrite` 剥掉，后端永远只看到 `/apis/...`。

示例（默认前缀）：`GET /locode2/api/sys/auth/loginConfig`
→ 后端 `GET /apis/sys/auth/loginConfig` → `AuthController#loginConfig`。

---

## 放在反向代理之后

本镜像只监听 `80` 且不做 TLS 终止。外层必须是**只做 TLS 与透传**的代理：

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_buffering off;          # SSE 必须
    proxy_read_timeout 3600s;
    client_max_body_size 50m;
}
```

**必须透传全部路径**，包括 `/health` 与 `/assets/*`。常见故障是外层只放行了 `/home`，
其余路径一律 `302 → /home`，表现为：首页 HTML 正常，但 JS 被重定向成 HTML，浏览器白屏，
API 全部拿不到。排查方法：

```bash
curl -sI https://your.site/assets/logo.svg   # 期望 200，而不是 302
curl -sI https://your.site/health            # 期望 200 healthy
```

---

## 验证

```bash
# 1) 静态检查（秒级）
docker build --check -f docker/web/Dockerfile .

# 2) 冒烟（不依赖真实后端）
docker run -d --rm --name web-check -p 18080:80 \
  -e LOCODE_BACKEND_ORIGIN=http://127.0.0.1:1 locode-web:dev
curl -fsS http://127.0.0.1:18080/health
for p in /home /ide /admin /specialty /documents/ /applications/x/app; do
  printf '%-24s %s\n' "$p" "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:18080$p)"
done
curl -s -o /dev/null -w 'api %{http_code}\n' http://127.0.0.1:18080/locode2/api/ping  # 502

# 3) 反向验证：故意不传必填项，确认启动失败
docker run --rm -e LOCODE_BACKEND_ORIGIN= locode-web:dev   # 期望非 0 退出 + ERROR 行

# 4) 检查渲染结果（不启动 nginx）
docker run --rm -e LOCODE_BACKEND_ORIGIN=http://x:8080 --entrypoint sh locode-web:dev -c '
  . /docker-entrypoint.d/15-locode-env.envsh
  sh /docker-entrypoint.d/20-envsubst-on-templates.sh
  grep -nE "resolver|java_backend|agent_backend" /etc/nginx/conf.d/default.conf'
```

---

## 排障

| 现象 | 原因 | 处理 |
|---|---|---|
| 容器启动即退出，`LOCODE_BACKEND_ORIGIN must start with http://` | origin 缺协议 | 补 `http://` |
| 同上，`must not contain a path` | origin 里带了 `/apis` | 只写协议+主机+端口 |
| 同上，`LOCODE_API_PREFIX='...' does not match the prefix baked into this image` | 运行期前缀与构建期不一致 | 用相同 `--build-arg VITE_LOCODE_API_PREFIX` 重建 |
| 同上，`may only contain A-Z a-z 0-9 / _ . -` | 前缀含非法字符 | 只用简单路径段 |
| **所有 API 请求挂 20 秒后超时（不是 502）** | `NGINX_RESOLVER` 指向了本环境不存在的 DNS | 本镜像会自动探测；若曾显式设置过 `127.0.0.11`（Docker 专用地址），请删除该变量 |
| 同上，日志有 `while resolving, resolver: x.x.x.x:53` | 同上 | 同上 |
| `/<prefix>/api/*` 502 | 后端不可达 | 查 `LOCODE_BACKEND_ORIGIN` |
| `/<prefix>/api/*` 502 且日志 `host not found` | **上游用了短名** | `resolver` 不使用 `/etc/resolv.conf` 的 `search` 域，必须写 FQDN，如 `locode-backend.platform-prev.svc.cluster.local` |
| `/<prefix>/api/*` 404 | 后缀与后端 context-path 不符 | 本镜像固定 `/apis`，确认后端 `server.servlet.context-path` |
| 页面 200 但 `/home` 404 | 外层代理改写了路径 | 外层原样透传，见上一节 |
| 上传 413 | `CLIENT_MAX_BODY_SIZE` 或外层限制 | 两处一起调 |
| AI 回复一次性蹦出 | 外层开了 `proxy_buffering` | 本镜像已关；Ingress / 负载均衡需各自关闭 |

---

## 已知限制

- **只能部署在域名根路径。** 资源 base 固定为 `/`，不支持 `/locode/` 这类子路径。
- **前缀必须构建期与运行期成对修改。** `VITE_LOCODE_API_PREFIX`（编译进 JS）与
  `LOCODE_API_PREFIX`（生成 nginx location）不一致时容器拒绝启动；Agent 前缀同理。
- **文档站是构建期产物。** `/documents/*` 由 `apps/preview` 构建时内联，改文档需重建镜像。
- **单架构。** 按构建机架构产出。
