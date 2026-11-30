# syntax=docker/dockerfile:1.6
# =============================================================================
# LoCode Web - 前端静态资源服务（preview + applications + nginx 反代）
# 构建上下文：locode-www/
# 构建命令：docker build -f docker/web/Dockerfile .
# =============================================================================

# Stage 1: 构建前端
FROM node:22-alpine AS build

# 可选：指定 npm registry（国内构建可传 --build-arg NPM_REGISTRY=https://registry.npmmirror.com）
ARG NPM_REGISTRY=
ENV npm_config_registry=${NPM_REGISTRY:-https://registry.npmjs.org} \
    COREPACK_NPM_REGISTRY=${NPM_REGISTRY:-https://registry.npmjs.org}

WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@11.9.0 --activate

ENV NODE_OPTIONS=--max-old-space-size=8192

# 完整 workspace（preview 依赖 vendor 中的 locode-bridge，需要全量解析）
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/preview/package.json        ./apps/preview/
COPY apps/applications/package.json   ./apps/applications/
COPY packages/                        ./packages/
COPY vendor/claude-lib/packages/      ./vendor/claude-lib/packages/
COPY vendor/claude-lib/apps/web-api/package.json ./vendor/claude-lib/apps/web-api/

RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

COPY . .

RUN pnpm --filter @shenbi/applications... --filter @shenbi/preview... build

# Stage 2: 运行（nginx 官方镜像自带 envsubst 模板机制）
FROM nginx:1.27-alpine

ARG RELEASE_VERSION=dev
ARG RELEASE_TAG=dev
ARG RELEASE_COMMIT=unknown
ARG RELEASE_CREATED=unknown

LABEL org.opencontainers.image.title="locode-web"
LABEL org.opencontainers.image.description="LoCode frontend (preview + applications) with nginx"
LABEL org.opencontainers.image.version="${RELEASE_VERSION}"
LABEL org.opencontainers.image.revision="${RELEASE_COMMIT}"
LABEL org.opencontainers.image.created="${RELEASE_CREATED}"

# 模板变量（容器启动时由 /docker-entrypoint.d/20-envsubst-on-templates.sh 替换）
ENV NGINX_ENVSUBST_OUTPUT_DIR=/etc/nginx/conf.d
ENV LOCODE_BACKEND_ORIGIN=http://backend:8080
ENV LOCODE_AGENT_ORIGIN=http://agent:3100

COPY docker/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /workspace/apps/preview/dist/       /usr/share/nginx/html/locode2/
COPY --from=build /workspace/apps/applications/dist/  /usr/share/nginx/html/locode2/applications/

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/locode2/ >/dev/null 2>&1 || exit 1
