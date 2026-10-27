#!/usr/bin/env bash
set -euo pipefail
services=(locode-redis locode-backend locode-agent locode-tasks locode-web)
wait_ready() {
  for attempt in $(seq 1 60); do
    if curl --fail --silent --max-time 3 --output /dev/null --cacert /home/locode/config/lab-ca.crt \
         https://192.168.137.12:8088/locode2/api/sys/auth/loginConfig \
       && curl --fail --silent --max-time 3 --output /dev/null http://127.0.0.1:3100/api/agent/health; then
      return 0
    fi
    sleep 2
  done
  echo 'Application readiness timed out; inspect service logs.' >&2
  return 1
}
case "${1:-status}" in
  start) systemctl start "${services[@]}"; wait_ready;;
  stop) systemctl stop locode-web locode-tasks locode-agent locode-backend locode-redis;;
  restart) "$0" stop; "$0" start; exec "$0" check;;
  status) systemctl --no-pager --full status "${services[@]}";;
  check)
    systemctl is-active vastbase "${services[@]}"
    curl --fail --silent --show-error --max-time 15 --cacert /home/locode/config/lab-ca.crt \
      https://192.168.137.12:8088/locode2/api/sys/auth/loginConfig
    echo
    curl --fail --silent --show-error --max-time 15 http://127.0.0.1:3100/api/agent/health
    echo
    /usr/sbin/nginx -t -p /home/locode/ -c /home/locode/config/nginx.conf
    ;;
  *) echo 'Usage: control.sh start|stop|restart|status|check' >&2; exit 2;;
esac
