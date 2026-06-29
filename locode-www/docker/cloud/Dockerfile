FROM node:22-bookworm-slim AS build

WORKDIR /workspace

ENV NODE_OPTIONS=--max-old-space-size=8192
ENV COREPACK_ENABLE_PROJECT_SPEC=0

RUN npm install -g pnpm@11.9.0

COPY . .

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @shenbi/applications... --filter @shenbi/preview... --filter @local/claude-code-agent-web-api... build

FROM node:22-bookworm-slim

WORKDIR /app

ARG RELEASE_VERSION
ARG RELEASE_TAG
ARG RELEASE_COMMIT
ARG RELEASE_CREATED

ENV NODE_ENV=production
ENV WEB_API_PORT=3100
ENV AGENT_API_ORIGIN=http://127.0.0.1:3100
ENV LOCODE_BACKEND_ORIGIN=https://cloud.centit.com

LABEL org.opencontainers.image.title="shenbi-cloud"
LABEL org.opencontainers.image.description="Shenbi cloud frontend and agent API"
LABEL org.opencontainers.image.version="${RELEASE_VERSION}"
LABEL org.opencontainers.image.revision="${RELEASE_COMMIT}"
LABEL org.opencontainers.image.created="${RELEASE_CREATED}"
LABEL shenbi.cloud.tag="${RELEASE_TAG}"

RUN apt-get update \
  && apt-get install -y --no-install-recommends nginx gettext-base ca-certificates bash \
  && rm -rf /var/lib/apt/lists/* \
  && rm -f /etc/nginx/sites-enabled/default /etc/nginx/conf.d/default.conf

COPY docker/cloud/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY docker/cloud/entrypoint.sh /usr/local/bin/shenbi-cloud-entrypoint
COPY --from=build /workspace/apps/preview/dist/ /usr/share/nginx/html/locode/shenbi/
COPY --from=build /workspace/apps/applications/dist/ /usr/share/nginx/html/locode/v2/applications/
COPY --from=build /workspace/vendor/claude-lib/apps/web-api/dist/server.cjs ./server.cjs
COPY --from=build /workspace/vendor/claude-lib/apps/web-api/dist/server.mjs ./server.mjs
COPY --from=build /workspace/vendor/claude-lib/apps/web-api/dist/skills ./skills
COPY .cloud-release/release.json /usr/share/nginx/html/release.json

RUN sed -i 's/\r$//' /usr/local/bin/shenbi-cloud-entrypoint \
  && chmod +x /usr/local/bin/shenbi-cloud-entrypoint

EXPOSE 80

ENTRYPOINT ["shenbi-cloud-entrypoint"]
