# syntax=docker/dockerfile:1.6
# =============================================================================
# LoCode Agent - AI Agent API（自包含 Node 服务）
# 构建上下文：locode-www/
# 构建命令：docker build -f docker/agent/Dockerfile -t locode-agent:latest .
#
# 依赖链：
#   web-api -> runtime(packages/node) -> core(packages/core)
#   web-api -> @shenbi/schema / @shenbi/locode-mcp-activity
# PDF.js 必须保留已安装的 pdf-parse、worker 和目标 Linux 原生 canvas。
# 构建与运行使用同一 glibc Node 镜像，生产依赖从锁定的 workspace 部署。
# =============================================================================

ARG NODE_IMAGE=node:22-bookworm-slim
FROM ${NODE_IMAGE} AS build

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
COPY packages/schema/package.json ./packages/schema/

RUN --mount=type=cache,id=pnpm-agent,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

COPY vendor/claude-lib/packages/core/ ./vendor/claude-lib/packages/core/
COPY vendor/claude-lib/packages/node/ ./vendor/claude-lib/packages/node/
COPY vendor/claude-lib/apps/web-api/ ./vendor/claude-lib/apps/web-api/
COPY packages/locode-mcp-activity/ ./packages/locode-mcp-activity/
# 不复制 schema/tests 下的独立预览 workspace，它依赖完整前端。
COPY packages/schema/tsconfig.json ./packages/schema/
COPY packages/schema/types/ ./packages/schema/types/
COPY packages/schema/contracts/ ./packages/schema/contracts/
COPY scripts/locode-dev-config.mjs scripts/locode-dev-config.d.mts ./scripts/
# build.mjs 会将 locode-www/skills 拷入 web-api 的 dist/skills
COPY skills/ ./skills/

RUN pnpm --filter @local/claude-code-agent-web-api... build
RUN node vendor/claude-lib/apps/web-api/scripts/prepare-runtime.mjs /runtime

FROM ${NODE_IMAGE}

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
COPY --from=build /runtime/node_modules ./node_modules
COPY --from=build /runtime/runtime-dependencies.json ./runtime-dependencies.json

EXPOSE 3100

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.WEB_API_PORT + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.cjs"]
