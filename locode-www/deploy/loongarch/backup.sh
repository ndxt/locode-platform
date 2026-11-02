#!/usr/bin/env bash
# Coordinated cold application backup. The existing Vastbase/MySQL remain online.
set -euo pipefail
test "$(id -u)" = 0
exec 9>/run/locode-backup.lock
flock -n 9 || { echo 'Another backup is running' >&2; exit 1; }
base=/home/locode
compression=${LOCODE_BACKUP_COMPRESSION:-1}
[[ "$compression" =~ ^[0-9]$ ]] || { echo 'Backup compression must be 0-9' >&2; exit 2; }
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
databases=(locode_platform locode_business)
inventory="$base/config/backup-databases.conf"
if [[ -f "$inventory" ]]; then
  databases=()
  while IFS= read -r database || [[ -n "$database" ]]; do
    [[ -z "$database" || "$database" = \#* ]] && continue
    [[ "$database" =~ ^[a-z][a-z0-9_]{0,62}$ ]] || { echo 'Invalid database backup inventory' >&2; exit 2; }
    [[ " ${databases[*]} " != *" $database "* ]] || { echo 'Duplicate database backup inventory' >&2; exit 2; }
    databases+=("$database")
  done < "$inventory"
fi
[[ " ${databases[*]} " = *' locode_platform '* && " ${databases[*]} " = *' locode_business '* ]] || { echo 'Baseline databases must be retained' >&2; exit 2; }
printf '%s\n' "${databases[@]}" > "$destination/databases.txt"
touch "$destination/database-owners.tsv"
touch "$destination/database-schemas.tsv"
for database in "${databases[@]}"; do
  role=$(runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; exec vsql -v ON_ERROR_STOP=1 -d postgres -Atc "$1"' bash "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname='$database'")
  [[ "$role" =~ ^[a-z][a-z0-9_]{0,62}$ ]] || { echo "Missing or unsupported database owner: $database" >&2; exit 2; }
  printf '%s\t%s\n' "$database" "$role" >> "$destination/database-owners.tsv"
  # Application-owned schemas must survive --no-owner/--no-privileges restores.
  schema_rows=$(runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; exec vsql -v ON_ERROR_STOP=1 -d "$1" -Atc "$2"' bash "$database" "SELECT nspname FROM pg_namespace WHERE nspname='public' OR (nspname !~ '^pg_' AND nspname<>'information_schema' AND nspowner=(SELECT oid FROM pg_roles WHERE rolname='$role')) ORDER BY nspname")
  while IFS= read -r schema; do
    [[ "$schema" =~ ^[a-z][a-z0-9_]{0,62}$ ]] || { echo 'Unsupported schema identifier' >&2; exit 2; }
    printf '%s\t%s\n' "$database" "$schema" >> "$destination/database-schemas.tsv"
  done <<< "$schema_rows"
  temporary=$(runuser -u vastbase -- mktemp /home/vastbase/locode-backup.XXXXXX)
  # G100 requires an explicit -f for custom archives; stdout redirection is insufficient.
  runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; exec vb_dump --format=custom --compress="$3" --no-owner --no-privileges -f "$2" "$1"' bash "$database" "$temporary" "$compression"
  mv "$temporary" "$destination/$database.dump"
  chown root:root "$destination/$database.dump"
done
release=$(readlink -f "$base/current")
case "$release" in "$base"/releases/*) ;; *) echo 'Unexpected release path' >&2; exit 1;; esac
tar -C "$base" -czf "$destination/files.tar.gz" config data current "releases/$(basename "$release")" tools/node tools/redis tools/native tools/deploy
tar -C /etc/systemd/system -czf "$destination/units.tar.gz" locode-{redis,backend,agent,tasks,web}.service
systemctl show -p FragmentPath -p ExecStart vastbase > "$destination/vastbase-service.txt"
printf '%s\n' "$release" > "$destination/release.txt"
python3 - "$destination" "$compression" <<'PY'
import datetime, json, pathlib, sys
root = pathlib.Path(sys.argv[1])
(root / 'receipt.json').write_text(json.dumps({'status': 'complete', 'createdAt': datetime.datetime.now().astimezone().isoformat(),
    'applicationWritesStopped': True, 'compression': int(sys.argv[2]),
    'databases': (root / 'databases.txt').read_text().splitlines()}, indent=2))
PY
(cd "$destination"; sha256sum ./*.dump files.tar.gz units.tar.gz databases.txt database-owners.tsv database-schemas.tsv receipt.json release.txt > SHA256SUMS)
echo "$destination"
