#!/usr/bin/env bash
# Coordinated cold application backup. The existing Vastbase/MySQL remain online.
set -euo pipefail
test "$(id -u)" = 0
exec 9>/run/locode-backup.lock
flock -n 9 || { echo 'Another backup is running' >&2; exit 1; }
base=/home/locode
stamp=$(date +%Y%m%dT%H%M%S)
destination="$base/backups/$stamp"
test ! -e "$destination"
install -d -m 700 "$destination"
active=()
for name in locode-redis locode-backend locode-agent locode-tasks locode-web; do
  if systemctl is-active --quiet "$name"; then active+=("$name"); fi
done
resume() {
  result=$?
  if [[ $result != 0 ]]; then printf '{"status":"failed","exitCode":%s}\n' "$result" > "$destination/receipt.json"; fi
  if ((${#active[@]})); then systemctl start "${active[@]}"; fi
  return "$result"
}
trap resume EXIT
systemctl stop locode-web locode-tasks locode-agent locode-backend locode-redis
umask 077
for database in locode_platform locode_business; do
  temporary=$(runuser -u vastbase -- mktemp /home/vastbase/locode-backup.XXXXXX)
  # G100 requires an explicit -f for custom archives; stdout redirection is insufficient.
  runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; exec vb_dump --format=custom --no-owner --no-privileges -f "$2" "$1"' bash "$database" "$temporary"
  mv "$temporary" "$destination/$database.dump"
  chown root:root "$destination/$database.dump"
done
release=$(readlink -f "$base/current")
case "$release" in "$base"/releases/*) ;; *) echo 'Unexpected release path' >&2; exit 1;; esac
tar -C "$base" -czf "$destination/files.tar.gz" config data current "releases/$(basename "$release")" tools/node tools/redis tools/native tools/deploy
tar -C /etc/systemd/system -czf "$destination/units.tar.gz" locode-{redis,backend,agent,tasks,web}.service
systemctl show -p FragmentPath -p ExecStart vastbase > "$destination/vastbase-service.txt"
printf '%s\n' "$release" > "$destination/release.txt"
(cd "$destination"; sha256sum ./*.dump files.tar.gz units.tar.gz > SHA256SUMS)
printf '{"status":"complete","createdAt":"%s","applicationWritesStopped":true,"databases":["locode_platform","locode_business"]}\n' "$(date --iso-8601=seconds)" > "$destination/receipt.json"
echo "$destination"
