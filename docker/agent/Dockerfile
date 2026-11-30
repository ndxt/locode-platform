# syntax=docker/dockerfile:1.7
# =============================================================================
# LoCode Agent —— AI Agent API（自包含 Node 服务）
#
# 构建（构建上下文 = 仓库根目录）：
#   docker build -f docker/agent/Dockerfile -t locode-agent:dev .
#
# 参数说明与快速开始见 docker/agent/README.md。
# =============================================================================

ARG NODE_IMAGE=node:22-bookworm-slim

# -----------------------------------------------------------------------------
# 构建阶段：最小依赖闭包 + esbuild 打包
# -----------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS build

# 可选：指定 npm registry（国内可传 --build-arg NPM_REGISTRY=https://registry.npmmirror.com）
ARG NPM_REGISTRY=
ENV npm_config_registry=${NPM_REGISTRY:-https://registry.npmjs.org} \
    COREPACK_NPM_REGISTRY=${NPM_REGISTRY:-https://registry.npmjs.org} \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NODE_OPTIONS=--max-old-space-size=8192

WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@11.9.0 --activate

WORKDIR /workspace/locode-www

# 清单先行：仅拷入 Agent 闭包所需的 workspace 清单，命中依赖层缓存。
COPY locode-www/pnpm-workspace.yaml locode-www/pnpm-lock.yaml locode-www/package.json ./
# packages/locode-mcp-activity、packages/schema 的 tsconfig 继承仓库根 tsconfig.json
COPY locode-www/tsconfig.json ./
# vendor/claude-lib 各包 tsconfig 继承其自己的 tsconfig.base.json
COPY locode-www/vendor/claude-lib/tsconfig.base.json ./vendor/claude-lib/tsconfig.base.json
COPY locode-www/vendor/claude-lib/packages/core/package.json ./vendor/claude-lib/packages/core/
COPY locode-www/vendor/claude-lib/packages/node/package.json ./vendor/claude-lib/packages/node/
COPY locode-www/vendor/claude-lib/apps/web-api/package.json ./vendor/claude-lib/apps/web-api/
COPY locode-www/packages/locode-mcp-activity/package.json ./packages/locode-mcp-activity/
COPY locode-www/packages/schema/package.json ./packages/schema/

RUN --mount=type=cache,id=locode-pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

COPY locode-www/vendor/claude-lib/packages/core/ ./vendor/claude-lib/packages/core/
COPY locode-www/vendor/claude-lib/packages/node/ ./vendor/claude-lib/packages/node/
COPY locode-www/vendor/claude-lib/apps/web-api/ ./vendor/claude-lib/apps/web-api/
COPY locode-www/packages/locode-mcp-activity/ ./packages/locode-mcp-activity/
# schema 只拷 tsconfig/types/contracts/validation；tests 下的独立预览 workspace 依赖完整前端，不拷。
COPY locode-www/packages/schema/tsconfig.json ./packages/schema/
COPY locode-www/packages/schema/types/ ./packages/schema/types/
COPY locode-www/packages/schema/validation/ ./packages/schema/validation/
COPY locode-www/packages/schema/contracts/ ./packages/schema/contracts/
# web-api/src/server.ts 直接引用 ../../../../../scripts/locode-dev-config.mjs
COPY locode-www/scripts/locode-dev-config.mjs locode-www/scripts/locode-dev-config.d.mts ./scripts/
# web-api/scripts/build.mjs 把 locode-www/skills 拷进 dist/skills
COPY locode-www/skills/ ./skills/

RUN pnpm --filter @local/claude-code-agent-web-api... build \
 && node vendor/claude-lib/apps/web-api/scripts/prepare-runtime.mjs /runtime

# -----------------------------------------------------------------------------
# 运行阶段：只带 bundle + 原生运行时依赖
# -----------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime

ARG RELEASE_TAG=dev
ARG RELEASE_COMMIT=unknown

LABEL org.opencontainers.image.title="locode-agent" \
      org.opencontainers.image.description="Locode AI Agent API" \
      org.opencontainers.image.revision="${RELEASE_COMMIT}" \
      com.centit.locode.release-tag="${RELEASE_TAG}"

ENV NODE_ENV=production \
    # 默认时区；需要时可 -e TZ=Asia/Shanghai
    TZ=UTC \
    # 监听地址/端口（容器内必须 0.0.0.0）
    WEB_API_HOST=0.0.0.0 \
    WEB_API_PORT=3100

# 运行期状态落在工作目录下的 .agent-runtime/（runtime-agent-state.json、attachments、
# webfetch、traces），因此 WORKDIR 固定 /app；只读根文件系统时把 /app/.agent-runtime
# 挂 emptyDir/PVC。traces 目录可另用 AGENT_TRACE_DIR 单独指定。

# TZ 支持（bookworm-slim 不带 tzdata）
RUN apt-get update \
  && apt-get install -y --no-install-recommends tzdata ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 非 root 运行；状态目录先建好并授权（COPY 用 --chown，避免 chown -R 额外铺一层镜像）
RUN mkdir -p /app/.agent-runtime && chown node:node /app/.agent-runtime

COPY --chown=node:node --from=build /workspace/locode-www/vendor/claude-lib/apps/web-api/dist/server.cjs ./server.cjs
COPY --chown=node:node --from=build /workspace/locode-www/vendor/claude-lib/apps/web-api/dist/server.mjs ./server.mjs
COPY --chown=node:node --from=build /workspace/locode-www/vendor/claude-lib/apps/web-api/dist/skills ./skills
COPY --chown=node:node --from=build /runtime/node_modules ./node_modules
COPY --chown=node:node --from=build /runtime/runtime-dependencies.json ./runtime-dependencies.json

USER node

EXPOSE 3100

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.WEB_API_PORT + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

STOPSIGNAL SIGTERM

CMD ["node", "server.cjs"]
