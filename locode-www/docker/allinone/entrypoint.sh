#!/usr/bin/env bash
set -euo pipefail

export WEB_API_PORT="${WEB_API_PORT:-3100}"
export SERVER_PORT="${SERVER_PORT:-8080}"
export LOCODE_APP_HOME="${LOCODE_APP_HOME:-/data/locode}"
export JAVA_BACKEND_ORIGIN="${JAVA_BACKEND_ORIGIN:-http://127.0.0.1:8080}"
export AGENT_SKILL_DIRS="${AGENT_SKILL_DIRS:-/app/agent/skills}"
export AGENT_INSTRUCTION_FILES="${AGENT_INSTRUCTION_FILES:-/app/agent/skills/AGENTS.md:/app/agent/skills/AGENTS.txt}"

mkdir -p "$LOCODE_APP_HOME"

for java_env_name in \
  FRAMEWORK_JDBC_DRIVER \
  FRAMEWORK_JDBC_URL \
  FRAMEWORK_JDBC_USERNAME \
  FRAMEWORK_JDBC_PASSWORD \
  FRAMEWORK_CACHE_REDIS_HOST \
  FRAMEWORK_CACHE_REDIS_PORT \
  FRAMEWORK_CACHE_REDIS_PASSWORD \
  FRAMEWORK_CACHE_REDIS_DATABASE \
  FRAMEWORK_SESSION_REDIS_HOST \
  FRAMEWORK_SESSION_REDIS_PORT \
  FRAMEWORK_SESSION_REDIS_PASSWORD \
  FRAMEWORK_SESSION_REDIS_DATABASE
do
  if [ -z "${!java_env_name:-}" ]; then
    unset "$java_env_name"
  fi
done

envsubst '${JAVA_BACKEND_ORIGIN}' \
  < /etc/nginx/templates/default.conf.template \
  > /etc/nginx/conf.d/default.conf

java ${JAVA_OPTS:-} -jar /app/locode.jar &
java_pid=$!

node /app/agent/server.cjs &
agent_pid=$!

nginx -g 'daemon off;' &
nginx_pid=$!

shutdown() {
  kill -TERM "$java_pid" "$agent_pid" "$nginx_pid" 2>/dev/null || true
}

trap shutdown INT TERM

wait -n "$java_pid" "$agent_pid" "$nginx_pid"
status=$?
shutdown
wait "$java_pid" "$agent_pid" "$nginx_pid" 2>/dev/null || true
exit "$status"
