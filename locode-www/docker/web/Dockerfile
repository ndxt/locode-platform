# syntax=docker/dockerfile:1.6
# =============================================================================
# LoCode Web - 前端静态资源服务（preview + applications + nginx 反代）
# 构建上下文：locode-www/
# 构建命令：docker build -f docker/web/Dockerfile -t locode-web:latest .
# =============================================================================

ARG NODE_IMAGE=node:22-alpine
ARG NGINX_IMAGE=nginx:1.27-alpine
FROM ${NODE_IMAGE} AS build

# 可选：指定 npm registry（国内构建可传 --build-arg NPM_REGISTRY=https://registry.npmmirror.com）
ARG NPM_REGISTRY=
ENV npm_config_registry=${NPM_REGISTRY:-https://registry.npmjs.org} \
    COREPACK_NPM_REGISTRY=${NPM_REGISTRY:-https://registry.npmjs.org}

WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@11.9.0 --activate

ENV NODE_OPTIONS=--max-old-space-size=8192

# 完整 workspace（preview 依赖 vendor 中的 locode-bridge，需要全量解析）
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/preview/package.json ./apps/preview/
COPY apps/documents/package.json ./apps/documents/
COPY apps/applications/package.json ./apps/applications/
COPY apps/locode-shell/package.json ./apps/locode-shell/
COPY packages/ ./packages/
COPY vendor/claude-lib/packages/ ./vendor/claude-lib/packages/
COPY vendor/claude-lib/apps/web-api/package.json ./vendor/claude-lib/apps/web-api/

RUN --mount=type=cache,id=pnpm-web,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

COPY . .

# Vite 构建时配置；运行容器时再传环境变量不会改变已生成的静态资源。
ARG VITE_SHOW_BRAND_FOOTER=true
ENV VITE_SHOW_BRAND_FOOTER=${VITE_SHOW_BRAND_FOOTER}

ARG VITE_APPLICATIONS_DEFAULT_LOGIN_MODE=password
ENV VITE_APPLICATIONS_DEFAULT_LOGIN_MODE=${VITE_APPLICATIONS_DEFAULT_LOGIN_MODE}

RUN pnpm --filter @shenbi/applications... --filter @shenbi/preview... build

FROM ${NGINX_IMAGE}

ARG RELEASE_VERSION=dev
ARG RELEASE_TAG=dev
ARG RELEASE_COMMIT=unknown
ARG RELEASE_CREATED=unknown

LABEL org.opencontainers.image.title="locode-web"
LABEL org.opencontainers.image.description="LoCode frontend (preview + applications) with nginx"
LABEL org.opencontainers.image.version="${RELEASE_VERSION}"
LABEL org.opencontainers.image.revision="${RELEASE_COMMIT}"
LABEL org.opencontainers.image.created="${RELEASE_CREATED}"
LABEL shenbi.standalone.tag="${RELEASE_TAG}"

# 模板变量（容器启动时由 /docker-entrypoint.d/20-envsubst-on-templates.sh 替换）
ENV NGINX_ENVSUBST_OUTPUT_DIR=/etc/nginx/conf.d
ENV LOCODE_BACKEND_ORIGIN=http://backend:8080
ENV LOCODE_AGENT_ORIGIN=http://agent:3100

COPY docker/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /workspace/apps/preview/dist/ /usr/share/nginx/html/
COPY --from=build /workspace/apps/applications/dist/ /usr/share/nginx/html/applications/

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/health >/dev/null 2>&1 || exit 1
