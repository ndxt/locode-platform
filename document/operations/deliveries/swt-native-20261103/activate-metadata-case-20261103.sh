set -euo pipefail
exec 9>/home/rthf/locode-metadata-update.lock
flock -n 9
release=/home/locode/releases/20261102-0170-r1
test "$(sudo -n readlink -f /home/locode/current)" = "$release"
test "$(sudo -n sha256sum "$release/backend.jar" | cut -d' ' -f1)" = 60b6895d9d25cceda9af2ad9fe6561fc560812361090d13b78defaf9bce0eaca
test "$(sudo -n sha256sum "$release/tasks.jar" | cut -d' ' -f1)" = b999d514b2c39a007bdfe745b0787ab958925f0958d33c72d6ab57c49c4ff76a
test "$(sha256sum /home/rthf/backend-metadata-case.jar | cut -d' ' -f1)" = 2dda0d26df813884d733ded2e04d39bc93f50ccf8b0108f2d7d4d7aa6de6e9b8
test "$(sha256sum /home/rthf/tasks-metadata-case.jar | cut -d' ' -f1)" = e43840d7c7e4c5484b1768354bdae89684a9c50b6bf9ca2ee043e6e1863abea1
backup=/home/locode/backups/updates/20261103-metadata-case-$(date +%H%M%S)
sudo -n install -d -o locode -g locode -m 750 "$backup"
sudo -n cp -a "$release/backend.jar" "$release/tasks.jar" "$backup/"
sudo -n sha256sum "$backup/backend.jar" "$backup/tasks.jar"
rollback() {
  echo 'Activation failed; restoring previous programs' >&2
  sudo -n systemctl stop locode-tasks locode-backend || true
  sudo -n cp -a "$backup/backend.jar" "$backup/tasks.jar" "$release/"
  sudo -n systemctl start locode-backend locode-tasks
}
trap rollback ERR
sudo -n systemctl stop locode-tasks locode-backend
sudo -n install -o locode -g locode -m 640 /home/rthf/backend-metadata-case.jar "$release/backend.jar"
sudo -n install -o locode -g locode -m 640 /home/rthf/tasks-metadata-case.jar "$release/tasks.jar"
sudo -n systemctl start locode-backend locode-tasks
ready=0
for i in $(seq 1 120); do
  if curl -fsS --max-time 2 http://127.0.0.1:8080/apis/sys/auth/heartbeat >/dev/null 2>&1 && curl -fsS --max-time 2 http://127.0.0.1:8081/agent/heartbeat >/dev/null 2>&1; then ready=1; break; fi
  sleep 1
done
test "$ready" = 1
trap - ERR
echo "BACKUP=$backup"
sudo -n systemctl is-active locode-backend locode-tasks locode-agent locode-redis locode-web
sudo -n sha256sum "$release/backend.jar" "$release/tasks.jar"
