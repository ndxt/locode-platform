#!/usr/bin/env bash
set -euo pipefail

export AGENT_API_ORIGIN="${AGENT_API_ORIGIN:-http://127.0.0.1:3100}"
export LOCODE_BACKEND_ORIGIN="${LOCODE_BACKEND_ORIGIN:-https://cloud.centit.com}"
export WEB_API_PORT="${WEB_API_PORT:-3100}"

envsubst '${AGENT_API_ORIGIN} ${LOCODE_BACKEND_ORIGIN}' \
  < /etc/nginx/templates/default.conf.template \
  > /etc/nginx/conf.d/default.conf

node /app/server.cjs &
agent_pid=$!

nginx -g 'daemon off;' &
nginx_pid=$!

shutdown() {
  kill -TERM "$agent_pid" "$nginx_pid" 2>/dev/null || true
}

trap shutdown INT TERM

wait -n "$agent_pid" "$nginx_pid"
status=$?
shutdown
wait "$agent_pid" "$nginx_pid" 2>/dev/null || true
exit "$status"
