#!/usr/bin/env bash
# Development acceptance harness. Run in a dedicated privileged Ubuntu 24.04
# with offline host debs, or Ubuntu 22.04 with preinstalled Docker28.3.2/Compose2.24.7.
# container, --network none, with NO host Docker socket. /bundle is read-only,
# /opt/jituo and /var/lib/docker are fresh task-specific Linux volumes.
set -euo pipefail
umask 077
test -d /bundle/images
test ! -e /var/run/docker.sock
test ! -e /opt/jituo/.env
export DEBIAN_FRONTEND=noninteractive
printf '#!/bin/sh\nexit 101\n' > /usr/sbin/policy-rc.d
chmod 755 /usr/sbin/policy-rc.d
. /etc/os-release
if test "$ID:$VERSION_ID" = ubuntu:22.04; then
  test ! -e /bundle/host-packages
  test "$(docker --version)" = 'Docker version 28.3.2, build 578ccf6'
  test "$(docker compose version --short)" = 2.24.7
  docker compose run --help | grep -q -- '--interactive'
  docker compose up --help | grep -q -- '--wait-timeout'
elif test "$ID:$VERSION_ID" = ubuntu:24.04; then
  dpkg --install /bundle/host-packages/debs/*.deb >/tmp/jituo-host-install.log 2>&1 || {
    tail -n 60 /tmp/jituo-host-install.log; exit 1;
  }
else
  printf 'Unsupported acceptance Ubuntu.\n' >&2; exit 1
fi
mkdir -p /opt/jituo /reports
cp -a /bundle/. /opt/jituo/
cd /opt/jituo
dockerd --host unix:///var/run/docker.sock > /tmp/jituo-dockerd.log 2>&1 &
daemon_pid=$!
cleanup() { kill "$daemon_pid" 2>/dev/null || true; }
trap cleanup EXIT
wait_engine() {
  local attempt
  for attempt in $(seq 1 60); do
    if docker info >/dev/null 2>&1; then return; fi
    sleep 2
  done
  tail -n 80 /tmp/jituo-dockerd.log
  exit 1
}
wait_engine
printf '{"ubuntu":"%s","architecture":"%s","kernel":"%s","dockerClient":"%s","dockerServer":"%s","clientBuild":"%s","compose":"%s","network":"none","hostDockerSocketMounted":false}\n' \
  "$VERSION_ID" "$(uname -m)" "$(uname -r)" "$(docker version --format '{{.Client.Version}}')" "$(docker version --format '{{.Server.Version}}')" "$(docker version --format '{{.Client.GitCommit}}')" "$(docker compose version --short)" > /reports/runtime-versions.json
cat /reports/runtime-versions.json
bash bin/locode.sh configure
sed -i 's/^LOCODE_PROJECT_NAME=.*/LOCODE_PROJECT_NAME=jituo-offline-e2e/' .env
# Tests use the real password login path. Captcha is disabled only temporarily
# in this isolated acceptance environment, then restored to the shipping default.
sed -i 's/^LOCODE_LOGIN_CAPTCHA_ENABLED=.*/LOCODE_LOGIN_CAPTCHA_ENABLED=false/' .env
bash bin/locode.sh preflight
if test "$VERSION_ID" = 22.04; then bash bin/locode.sh install-engine; fi
docker compose --env-file .env -f compose.yml --profile tools config --quiet
bash install.sh
credential_sha=$(sha256sum state/credentials.json | cut -d ' ' -f1)
bash bin/locode.sh init
test "$credential_sha" = "$(sha256sum state/credentials.json | cut -d ' ' -f1)"
dc() { docker compose --env-file .env -p jituo-offline-e2e -f compose.yml "$@"; }
dc exec -T agent node --input-type=module < /checks/auth-e2e.mjs
note_model=0
bash bin/locode.sh check-model || note_model=$?
test "$note_model" = 3
printf 'before-backup\n' > data/backend/installation-persistence-probe
printf 'before-backup\n' > data/agent/installation-persistence-probe
dc exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u "$MYSQL_USER" "$MYSQL_DATABASE" -e "CREATE TABLE installation_restore_probe (value INT); INSERT INTO installation_restore_probe VALUES (1)"'
bash bin/locode.sh backup
backup_path=$(find "$PWD/backups" -mindepth 1 -maxdepth 1 -type d | sort | tail -n 1)
printf 'after-backup\n' > data/backend/installation-persistence-probe
printf 'after-backup\n' > data/agent/installation-persistence-probe
printf 'after-backup\n' > config/after-backup.yaml
printf 'after-backup\n' > state/after-backup.json
dc exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u "$MYSQL_USER" "$MYSQL_DATABASE" -e "UPDATE installation_restore_probe SET value=2; CREATE TABLE installation_after_backup (id INT)"'
bash bin/locode.sh restore --confirm-restore "$backup_path"
test "$(cat data/backend/installation-persistence-probe)" = before-backup
test "$(cat data/agent/installation-persistence-probe)" = before-backup
test ! -e config/after-backup.yaml
test ! -e state/after-backup.json
test "$credential_sha" = "$(sha256sum state/credentials.json | cut -d ' ' -f1)"
test "$(dc exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u "$MYSQL_USER" "$MYSQL_DATABASE" -Nse "SELECT value FROM installation_restore_probe"')" = 1
test "$(dc exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -u "$MYSQL_USER" "$MYSQL_DATABASE" -Nse "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=CHAR(105,110,115,116,97,108,108,97,116,105,111,110,95,97,102,116,101,114,95,98,97,99,107,117,112)"')" = 0
dc exec -T agent node --input-type=module < /checks/auth-e2e.mjs
sed -i 's/^LOCODE_LOGIN_CAPTCHA_ENABLED=.*/LOCODE_LOGIN_CAPTCHA_ENABLED=true/' .env
bash bin/locode.sh start
dc exec -T agent node -e 'fetch("http://backend:8080/apis/sys/auth/loginConfig").then(r=>r.json()).then(b=>{if(b.code!==0||b.data?.captchaEnabled!==true)process.exit(1)})'
# Restart only the nested daemon belonging to this isolated test, never the host Docker service.
kill "$daemon_pid"
wait "$daemon_pid" || true
dockerd --host unix:///var/run/docker.sock > /tmp/jituo-dockerd-restart.log 2>&1 &
daemon_pid=$!
wait_engine
restart_ok=false
for attempt in $(seq 1 60); do
  if bash bin/locode.sh check > /tmp/jituo-restart-check.log 2>&1; then restart_ok=true; break; fi
  sleep 5
done
test "$restart_ok" = true || { cat /tmp/jituo-restart-check.log; exit 1; }
test "$(cat data/backend/installation-persistence-probe)" = before-backup
test "$(cat data/agent/installation-persistence-probe)" = before-backup
bash bin/locode.sh doctor
if test "$VERSION_ID" = 22.04; then
  printf '{"passed":true,"environment":"isolated Ubuntu22.04 userland amd64, Docker28.3.2, Compose2.24.7, no external network, no host socket","checks":["existing-runtime-versions-and-preservation","compose-2.24.7-config-and-cli-flags","image-import-and-identities","first-install","repeat-init-preserves-credentials","two-admin-logins-and-tenant-boundaries-test-only-captcha-disabled","model-deferred-exit-3","database-files-config-backup-restore","production-captcha-enabled","nested-docker-daemon-restart-and-persistence","diagnostics"],"deferred":["customer Ubuntu22 kernel, systemd and host reboot","customer actual web UI acceptance","customer internal model connection"],"knownBusinessDefectsFixed":false}\n' > /reports/ubuntu-e2e.json
else
  printf '{"passed":true,"environment":"isolated Ubuntu 24.04 amd64, no external network, nested Docker","checks":["offline-deb-install","image-import-and-identities","first-install","repeat-init-preserves-credentials","two-admin-logins-and-tenant-boundaries","model-deferred-exit-3","database-files-config-backup-restore","production-captcha-enabled","docker-daemon-restart-and-persistence","diagnostics"],"deferred":["real Ubuntu systemd boot/reboot","customer internal model connection"]}\n' > /reports/ubuntu-e2e.json
fi
cat /reports/ubuntu-e2e.json
