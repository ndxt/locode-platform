# syntax=docker/dockerfile:1.6
# =============================================================================
# LoCode Agent - AI Agent API（自包含 Node 服务）
# 构建上下文：locode-www/
# 构建命令：docker build -f docker/agent/Dockerfile -t locode-agent:latest .
#
# 依赖链（4 个 workspace 包）：
#   web-api -> runtime(packages/node) -> core(packages/core)
#   web-api -> @shenbi/locode-mcp-activity（纯 TS，esbuild 直接打包 src）
# 产物经 esbuild bundle:true 全量打包，运行时无需 node_modules
# =============================================================================

FROM node:22-alpine AS build

# 可选：指定 npm registry（国内构建可传 --build-arg NPM_REGISTRY=https://registry.npmmirror.com）
ARG NPM_REGISTRY=
ENV npm_config_registry=${NPM_REGISTRY:-https://registry.npmjs.org} \
    COREPACK_NPM_REGISTRY=${NPM_REGISTRY:-https://registry.npmjs.org}

WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@11.9.0 --activate

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
# packages/locode-mcp-activity 的 tsconfig extends 仓库根 tsconfig.json
COPY tsconfig.json ./
# vendor/claude-lib 各包的 tsconfig extends 其根 tsconfig.base.json
COPY vendor/claude-lib/tsconfig.base.json ./vendor/claude-lib/tsconfig.base.json
COPY vendor/claude-lib/packages/core/package.json ./vendor/claude-lib/packages/core/
COPY vendor/claude-lib/packages/node/package.json ./vendor/claude-lib/packages/node/
COPY vendor/claude-lib/apps/web-api/package.json ./vendor/claude-lib/apps/web-api/
COPY packages/locode-mcp-activity/package.json ./packages/locode-mcp-activity/

RUN --mount=type=cache,id=pnpm-agent,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

COPY vendor/claude-lib/packages/core/ ./vendor/claude-lib/packages/core/
COPY vendor/claude-lib/packages/node/ ./vendor/claude-lib/packages/node/
COPY vendor/claude-lib/apps/web-api/ ./vendor/claude-lib/apps/web-api/
COPY packages/locode-mcp-activity/ ./packages/locode-mcp-activity/
# build.mjs 会将 locode-www/skills 拷入 web-api 的 dist/skills
COPY skills/ ./skills/

RUN pnpm --filter @local/claude-code-agent-web-api... build

FROM node:22-alpine

ARG RELEASE_VERSION=dev
ARG RELEASE_TAG=dev
ARG RELEASE_COMMIT=unknown
ARG RELEASE_CREATED=unknown

LABEL org.opencontainers.image.title="locode-agent"
LABEL org.opencontainers.image.description="LoCode AI Agent API"
LABEL org.opencontainers.image.version="${RELEASE_VERSION}"
LABEL org.opencontainers.image.revision="${RELEASE_COMMIT}"
LABEL org.opencontainers.image.created="${RELEASE_CREATED}"
LABEL shenbi.standalone.tag="${RELEASE_TAG}"

ENV NODE_ENV=production
ENV WEB_API_PORT=3100

WORKDIR /app

COPY --from=build /workspace/vendor/claude-lib/apps/web-api/dist/server.cjs ./server.cjs
COPY --from=build /workspace/vendor/claude-lib/apps/web-api/dist/server.mjs ./server.mjs
COPY --from=build /workspace/vendor/claude-lib/apps/web-api/dist/skills ./skills

EXPOSE 3100

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${WEB_API_PORT}/health >/dev/null 2>&1 || exit 1

CMD ["node", "server.cjs"]
