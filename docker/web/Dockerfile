# syntax=docker/dockerfile:1.7
# =============================================================================
# Locode Web — 前端静态资源（preview + applications）+ nginx 反向代理
#
# 构建上下文必须是仓库根目录：
#   docker build -f docker/web/Dockerfile -t locode-web:dev .
#
# 参数说明与快速开始见 docker/web/README.md。
# =============================================================================

ARG NODE_IMAGE=node:22-bookworm
ARG NGINX_IMAGE=nginx:1.27-alpine

# -----------------------------------------------------------------------------
# 构建阶段：pnpm 安装 → Vite 构建 preview 与 applications
# -----------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS build

# 可选：依赖源（国内可传 --build-arg NPM_REGISTRY=https://registry.npmmirror.com）
ARG NPM_REGISTRY=
ENV npm_config_registry=${NPM_REGISTRY:-https://registry.npmjs.org} \
    COREPACK_NPM_REGISTRY=${NPM_REGISTRY:-https://registry.npmjs.org} \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NODE_OPTIONS=--max-old-space-size=8192

WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@11.9.0 --activate

WORKDIR /workspace/locode-www

# 先只拷 workspace 清单，命中依赖层缓存。
# specialty/ 必须在 install 前存在：apps/preview 依赖 "@locode/specialty": "workspace:*"。
COPY locode-www/pnpm-workspace.yaml locode-www/pnpm-lock.yaml locode-www/package.json ./
COPY locode-www/specialty/ ./specialty/
COPY locode-www/packages/ ./packages/
COPY locode-www/apps/preview/package.json ./apps/preview/
COPY locode-www/apps/applications/package.json ./apps/applications/
COPY locode-www/vendor/claude-lib/packages/ ./vendor/claude-lib/packages/
COPY locode-www/vendor/claude-lib/apps/web-api/package.json ./vendor/claude-lib/apps/web-api/

RUN --mount=type=cache,id=locode-pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# 全量源码（apps/preview 直接从 apps/documents 引入源码，必须一起进去）
COPY locode-www/ ./

# ---- 构建期参数（固化进产物，改动必须重建）---------------------------------
ARG VITE_SHOW_BRAND_FOOTER=true
ARG RELEASE_COMMIT=unknown
# 浏览器侧 API / Agent 前缀。留空则用前端默认值 /locode2/api、/locode2/agents。
# 运行期必须用相同的 LOCODE_API_PREFIX / LOCODE_AGENT_PREFIX，否则入口脚本会拒绝启动。
ARG VITE_LOCODE_API_PREFIX=
ARG VITE_LOCODE_AGENT_PREFIX=

ENV VITE_SHOW_BRAND_FOOTER=${VITE_SHOW_BRAND_FOOTER} \
    VITE_LOCODE_CLIENT_BUILD_ID=${RELEASE_COMMIT} \
    VITE_LOCODE_API_PREFIX=${VITE_LOCODE_API_PREFIX} \
    VITE_LOCODE_AGENT_PREFIX=${VITE_LOCODE_AGENT_PREFIX}

# 记录本次构建实际使用的前缀，供运行期校验（前缀是编译期常量，运行期无法更改）。
RUN api_prefix="${VITE_LOCODE_API_PREFIX:-/locode2/api}"; \
    api_prefix="/${api_prefix#/}"; api_prefix="${api_prefix%/}"; \
    agent_prefix="${VITE_LOCODE_AGENT_PREFIX:-/locode2/agents}"; \
    agent_prefix="/${agent_prefix#/}"; agent_prefix="${agent_prefix%/}"; \
    printf 'api=%s\nagent=%s\n' "$api_prefix" "$agent_prefix" > /tmp/locode-build-prefixes; \
    cat /tmp/locode-build-prefixes

# 构建期需要 git，原因两处（都不要用改源码的方式绕过）：
#   1) apps/documents/homepage/specialty-mcp-artifact.ts -> scripts/cloud-release-utils.mjs
#      在 import 时执行 `git rev-parse --show-toplevel`；
#   2) apps/documents 的 vitepress 配置 lastUpdated: true，会 `git log` 读文件时间戳。
# 因此构建阶段用自带 git 的 node:22-bookworm（不是 -slim）；.git 被 .dockerignore 排除，
# 这里再建一个空仓库标记，让 rev-parse 能解析出仓库根。
RUN git init -q .

RUN pnpm --filter @shenbi/applications... --filter @shenbi/preview... build

# -----------------------------------------------------------------------------
# 运行阶段：nginx 只持有静态资源 + 反代配置
# -----------------------------------------------------------------------------
FROM ${NGINX_IMAGE} AS runtime

ARG RELEASE_TAG=dev
ARG RELEASE_COMMIT=unknown

LABEL org.opencontainers.image.title="locode-web" \
      org.opencontainers.image.revision="${RELEASE_COMMIT}" \
      com.centit.locode.release-tag="${RELEASE_TAG}"

# ---- 运行期配置（全部可被 -e / env_file / ConfigMap 覆盖）-------------------
# 两个前缀用于生成 nginx 的 location / rewrite，必须与构建期一致（入口脚本会校验）。
# NGINX_RESOLVER 故意不设默认值：Docker 是 127.0.0.11、K8s 是 CoreDNS ClusterIP，
# 写死任一个都会在另一种环境里让所有 API 请求挂死。留空时由 15-locode-env.envsh
# 从 /etc/resolv.conf 自动探测。
# NGINX_ENVSUBST_FILTER 让官方 entrypoint 只替换这些前缀的变量，
# nginx 自身的 $host / $uri / $args 等不受影响。
ENV LOCODE_BACKEND_ORIGIN=http://locode-backend:8080 \
    LOCODE_AGENT_ORIGIN=http://locode-agent:3100 \
    LOCODE_API_PREFIX=/locode2/api \
    LOCODE_AGENT_PREFIX=/locode2/agents \
    CLIENT_MAX_BODY_SIZE=50m \
    PROXY_READ_TIMEOUT=3600s \
    NGINX_ENVSUBST_FILTER='^(LOCODE_|NGINX_RESOLVER|CLIENT_MAX_BODY_SIZE|PROXY_READ_TIMEOUT)'

COPY --from=build /tmp/locode-build-prefixes /etc/locode-build-prefixes

COPY docker/web/default.conf.template /etc/nginx/templates/default.conf.template
COPY docker/web/snippets/ /etc/nginx/snippets/
# 官方 entrypoint 顺序：15 校验并归一化变量 → 20 渲染模板 → 99 校验配置 → exec nginx
COPY docker/web/15-locode-env.envsh /docker-entrypoint.d/15-locode-env.envsh
COPY docker/web/99-locode-nginx-check.sh /docker-entrypoint.d/99-locode-nginx-check.sh
COPY --from=build /workspace/locode-www/apps/preview/dist/ /usr/share/nginx/html/
COPY --from=build /workspace/locode-www/apps/applications/dist/ /usr/share/nginx/html/applications/

RUN rm -f /etc/nginx/conf.d/default.conf \
 && chmod +x /docker-entrypoint.d/15-locode-env.envsh \
             /docker-entrypoint.d/99-locode-nginx-check.sh

EXPOSE 80

# 只读根文件系统部署时，需要给以下路径挂 emptyDir：
#   /etc/nginx/conf.d  /var/cache/nginx  /var/run
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/health >/dev/null 2>&1 || exit 1

STOPSIGNAL SIGQUIT

# 不覆盖 ENTRYPOINT / CMD：沿用官方 /docker-entrypoint.sh（含 /docker-entrypoint.d 钩子）
# 与 nginx -g 'daemon off;'。
