#!/usr/bin/env bash
# Only creates new directories/databases. Never overwrites the live installation.
set -euo pipefail
test "$(id -u)" = 0
backup=${1:?Usage: restore-isolated.sh BACKUP_DIRECTORY UNIQUE_SUFFIX}
suffix=${2:?A unique lowercase suffix is required}
[[ "$suffix" =~ ^[a-z][a-z0-9_]{0,23}$ ]] || exit 2
target="/home/locode/restore/$suffix"
platform="locode_restore_${suffix}_p"
business="locode_restore_${suffix}_b"
test ! -e "$target" || { echo 'Restore directory already exists' >&2; exit 1; }
(cd "$backup"; sha256sum -c SHA256SUMS)
sql() { runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; exec vsql -v ON_ERROR_STOP=1 -d "$1" -Atc "$2"' bash "$1" "$2"; }
for database in "$platform" "$business"; do
  test "$(sql postgres "SELECT count(*) FROM pg_database WHERE datname='$database'")" = 0 || { echo "Database already exists: $database" >&2; exit 1; }
done
install -d -m 700 "$target"
umask 077
tar -xzf "$backup/files.tar.gz" -C "$target"
test "$(sql postgres "SELECT datcompatibility FROM pg_database WHERE datname='template1'")" = PG || { echo 'PG template1 required' >&2; exit 1; }
sql postgres "CREATE DATABASE $platform OWNER locode_app ENCODING 'UTF8'"
sql postgres "CREATE DATABASE $business OWNER locode_biz ENCODING 'UTF8'"
for kind in platform business; do
  if [[ $kind = platform ]]; then database=$platform; role=locode_app; else database=$business; role=locode_biz; fi
  temporary=$(runuser -u vastbase -- mktemp /home/vastbase/locode-restore.XXXXXX)
  install -o vastbase -g vastbase -m 600 "$backup/locode_$kind.dump" "$temporary"
  # Restore as the installation administrator, then transfer only restored public
  # user objects. No password is placed in argv or SET ROLE.
  runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; exec vb_restore --exit-on-error --no-owner --no-privileges --no-password -d "$1" "$2"' bash "$database" "$temporary"
  sql "$database" "SELECT 'ALTER ' || CASE relkind WHEN 'S' THEN 'SEQUENCE' WHEN 'v' THEN 'VIEW' ELSE 'TABLE' END || ' public.' || quote_ident(relname) || ' OWNER TO $role;' FROM pg_class WHERE relnamespace=(SELECT oid FROM pg_namespace WHERE nspname='public') AND relkind IN ('r','S','v') AND oid>=16384" | runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; exec vsql -v ON_ERROR_STOP=1 -d "$1"' bash "$database"
  rm -f -- "$temporary"
done
sql "$platform" "UPDATE f_data_service SET service_url=replace(service_url,'/locode_business','/$business') WHERE service_id='loonglab_vastbase' AND service_url='jdbc:postgresql://127.0.0.1:5432/locode_business'"
release=$(basename "$(cat "$backup/release.txt")")
ln -sfn "$target/releases/$release" "$target/current"
# No restored process may use the live app files or Agent persistence directory.
rm -f "$target/releases/$release/agent/.agent-runtime"
ln -s "$target/data/agent" "$target/releases/$release/agent/.agent-runtime"
rm -f "$target/releases/$release/.agent-runtime"
ln -s "$target/data/agent" "$target/releases/$release/.agent-runtime"
python3 - "$target" "$platform" <<'PY'
import pathlib, sys
root, database = pathlib.Path(sys.argv[1]), sys.argv[2]
for name in ['application-native.yaml', 'backend.env', 'agent.env', 'redis.conf', 'nginx.conf']:
    file = root / 'config' / name
    if file.exists():
        value = file.read_text().replace('/home/locode', str(root)).replace('/locode_platform', '/' + database)
        file.write_text(value)
PY
chown -R locode:locode "$target"
printf '{"status":"restored","directory":"%s","platformDatabase":"%s","businessDatabase":"%s","servicesStarted":false}\n' "$target" "$platform" "$business" > "$target/restore-receipt.json"
echo "$target/restore-receipt.json"
