#!/usr/bin/env bash
set -euo pipefail
test "$(id -u)" = 0
target=${1:?Usage: start-isolated.sh RESTORED_DIRECTORY}
target=$(realpath "$target")
[[ "$target" =~ ^/home/locode/restore/[a-z][a-z0-9_]{0,23}$ ]] || exit 2
test -f "$target/restore-receipt.json"
test -f "$target/current/backend.jar"
test -f "$target/current/agent/server.cjs"
suffix=$(basename "$target")
install -d -o locode -g locode -m 750 "$target/logs" "$target/data/nginx/"{client,proxy,fastcgi,uwsgi,scgi}
python3 - "$target" <<'PY'
import pathlib, re, sys
root = pathlib.Path(sys.argv[1])
for name in ['application-native.yaml', 'backend.env', 'agent.env', 'redis.conf', 'nginx.conf']:
    file = root / 'config' / name
    value = file.read_text()
    for before, after in [(8088, 18088), (8080, 18080), (3100, 13100), (6379, 16379)]:
        value = re.sub(r'\b' + str(before) + r'\b', str(after), value)
    if name == 'nginx.conf':
        value = re.sub(r'listen\s+18088\s+ssl', 'listen 127.0.0.1:18088 ssl', value)
    file.write_text(value)
PY
systemd-run --unit="locode-restore-$suffix-redis" --uid=locode --gid=locode --working-directory="$target" \
  "$target/tools/redis/bin/redis-server" "$target/config/redis.conf"
systemd-run --unit="locode-restore-$suffix-backend" --uid=locode --gid=locode --working-directory="$target/current" \
  --property=SuccessExitStatus=143 \
  --property="EnvironmentFile=$target/config/backend.env" --setenv=TZ=Asia/Shanghai \
  /usr/local/jdk17/bin/java -Xms128m -Xmx768m -Djava.awt.headless=true -jar "$target/current/backend.jar" --platform.timed-tasks.flow-enabled=false --spring.quartz.auto-startup=false
systemd-run --unit="locode-restore-$suffix-agent" --uid=locode --gid=locode --working-directory="$target/current" \
  --property="EnvironmentFile=$target/config/agent.env" --setenv=TZ=Asia/Shanghai \
  "$target/tools/node" "$target/current/agent/server.cjs"
systemd-run --unit="locode-restore-$suffix-web" --uid=locode --gid=locode --working-directory="$target" \
  /usr/sbin/nginx -p "$target/" -c "$target/config/nginx.conf" -g 'daemon off;'
echo 'Restored stack uses HTTPS 18088, backend 18080, Agent 13100, Redis 16379. No restored scheduler is started.'
