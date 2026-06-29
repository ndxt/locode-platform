FROM node:22-bookworm-slim AS frontend-build

WORKDIR /workspace/locode-www

ENV NODE_OPTIONS=--max-old-space-size=8192
ENV COREPACK_ENABLE_PROJECT_SPEC=0

RUN npm install -g pnpm@11.9.0

COPY locode-www/ ./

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
ENV SERVER_PORT=8080
ENV LOCODE_APP_HOME=/data/locode
ENV JAVA_BACKEND_ORIGIN=http://127.0.0.1:8080

LABEL org.opencontainers.image.title="locode-cloud-allinone"
LABEL org.opencontainers.image.description="Locode cloud frontend, backend API, and agent API"
LABEL org.opencontainers.image.version="${RELEASE_VERSION}"
LABEL org.opencontainers.image.revision="${RELEASE_COMMIT}"
LABEL org.opencontainers.image.created="${RELEASE_CREATED}"
LABEL locode.cloud.tag="${RELEASE_TAG}"

RUN apt-get update \
  && apt-get install -y --no-install-recommends openjdk-17-jre-headless nginx gettext-base ca-certificates bash \
  && rm -rf /var/lib/apt/lists/* \
  && rm -f /etc/nginx/sites-enabled/default /etc/nginx/conf.d/default.conf

COPY locode-www/docker/allinone/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY locode-www/docker/allinone/entrypoint.sh /usr/local/bin/locode-cloud-allinone-entrypoint
COPY --from=frontend-build /workspace/locode-www/apps/preview/dist/ /usr/share/nginx/html/locode2/
COPY --from=frontend-build /workspace/locode-www/apps/applications/dist/ /usr/share/nginx/html/locode2/applications/
COPY --from=frontend-build /workspace/locode-www/vendor/claude-lib/apps/web-api/dist/server.cjs /app/agent/server.cjs
COPY --from=frontend-build /workspace/locode-www/vendor/claude-lib/apps/web-api/dist/server.mjs /app/agent/server.mjs
COPY --from=frontend-build /workspace/locode-www/vendor/claude-lib/apps/web-api/dist/skills /app/agent/skills
COPY locode-background-apis/target/locode-background-apis-1.0-SNAPSHOT.jar /app/locode.jar
COPY locode-www/.cloud-release/release.json /usr/share/nginx/html/release.json

RUN sed -i 's/\r$//' /usr/local/bin/locode-cloud-allinone-entrypoint \
  && chmod +x /usr/local/bin/locode-cloud-allinone-entrypoint \
  && mkdir -p /data/locode

EXPOSE 80

ENTRYPOINT ["locode-cloud-allinone-entrypoint"]
