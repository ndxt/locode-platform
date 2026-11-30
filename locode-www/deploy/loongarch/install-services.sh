#!/usr/bin/env bash
# Install service definitions after unpacking the reviewed release and private config.
set -euo pipefail
test "$(uname -m)" = loongarch64
test -f /home/locode/current/backend.jar
test -f /home/locode/config/backend.env
for page in index.html 404.html documents/index.html documents/404.html applications/index.html applications/404.html; do
  test -s "/home/locode/current/web/$page"
done
# The delivered application defaults retain the legacy /locode/logo.png URL.
if [[ ! -f /home/locode/current/web/logo.png ]]; then
  mapfile -t logos < <(find /home/locode/current/web/assets -maxdepth 1 -name 'locode-logo-*.png' -type f)
  test "${#logos[@]}" = 1
  install -o locode -g locode -m 644 "${logos[0]}" /home/locode/current/web/logo.png
fi
install -d -o locode -g locode -m 750 /home/locode/{config,data/backend,data/agent,data/redis,logs,backups}
install -d -o locode -g locode -m 750 /home/locode/data/backend/{temp,files,dbs,repo,logs}
if [[ -e /home/locode/current/agent/.agent-runtime && ! -L /home/locode/current/agent/.agent-runtime ]]; then
  echo 'Existing Agent state directory must be migrated explicitly before installing services' >&2
  exit 1
fi
ln -sfn /home/locode/data/agent /home/locode/current/agent/.agent-runtime
chown -h locode:locode /home/locode/current/agent/.agent-runtime
if [[ -e /home/locode/current/.agent-runtime && ! -L /home/locode/current/.agent-runtime ]]; then
  echo 'Existing working-directory Agent state requires explicit migration' >&2
  exit 1
fi
ln -sfn /home/locode/data/agent /home/locode/current/.agent-runtime
chown -h locode:locode /home/locode/current/.agent-runtime
install -d -o locode -g locode -m 750 /home/locode/data/nginx/{client,proxy,fastcgi,uwsgi,scgi}
chmod 600 /home/locode/config/*.env /home/locode/config/server.key /home/locode/config/redis.conf
for item in redis backend agent tasks web; do
  case "$item" in
    redis) command='/home/locode/tools/redis/bin/redis-server /home/locode/config/redis.conf'; dependency='network.target'; envfile='';;
    backend) command='/usr/local/jdk17/bin/java -Xms256m -Xmx1536m -Djava.awt.headless=true -jar /home/locode/current/backend.jar'; dependency='vastbase.service locode-redis.service'; envfile='EnvironmentFile=/home/locode/config/backend.env';;
    agent) command='/home/locode/tools/node /home/locode/current/agent/server.cjs'; dependency='locode-backend.service'; envfile='EnvironmentFile=/home/locode/config/agent.env';;
    tasks) command='/usr/local/jdk17/bin/java -Xms128m -Xmx512m -Djava.awt.headless=true -jar /home/locode/current/tasks.jar --server.port=8081 --server.servlet.context-path=/agent --spring.application.name=locode-tasks --framework.jdbc.pool-name=HikariPool-locode-tasks --framework.jdbc.maximum-pool-size=4 --platform.timed-tasks.flow-enabled=false'; dependency='locode-backend.service'; envfile='EnvironmentFile=/home/locode/config/backend.env';;
    web) command='/usr/sbin/nginx -p /home/locode/ -c /home/locode/config/nginx.conf -g "daemon off;"'; dependency='locode-backend.service locode-agent.service'; envfile='';;
  esac
  success=''
  if [[ "$item" = backend || "$item" = tasks ]]; then success='SuccessExitStatus=143'; fi
  cat > "/etc/systemd/system/locode-$item.service" <<EOF
[Unit]
Description=Locode lab $item (LoongArch Vastbase)
After=$dependency
Wants=$dependency
[Service]
Type=simple
User=locode
Group=locode
WorkingDirectory=/home/locode/current
Environment=TZ=Asia/Shanghai
$envfile
ExecStart=$command
Restart=on-failure
$success
RestartSec=10
TimeoutStopSec=90
LimitNOFILE=65536
UMask=0027
NoNewPrivileges=true
StandardOutput=journal
StandardError=journal
[Install]
WantedBy=multi-user.target
EOF
done
systemctl daemon-reload
systemctl enable locode-redis locode-backend locode-agent locode-tasks locode-web
systemctl start locode-redis
echo 'Service definitions installed; initialize the database before starting application services.'
