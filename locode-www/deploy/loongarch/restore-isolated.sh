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
sources=(); targets=(); roles=()
if [[ -f "$backup/database-owners.tsv" ]]; then
  extra=0
  while IFS=$'\t' read -r source role || [[ -n "$source" ]]; do
    [[ "$source" =~ ^[a-z][a-z0-9_]{0,62}$ && "$role" =~ ^[a-z][a-z0-9_]{0,62}$ ]] || exit 2
    [[ " ${sources[*]} " != *" $source "* ]] || { echo 'Duplicate database inventory' >&2; exit 2; }
    case "$source" in
      locode_platform) database=$platform ;;
      locode_business) database=$business ;;
      *) extra=$((extra + 1)); database="locode_restore_${suffix}_d${extra}" ;;
    esac
    sources+=("$source"); targets+=("$database"); roles+=("$role")
  done < "$backup/database-owners.tsv"
else
  [[ ! -f "$backup/databases.txt" ]] || { echo 'Backup inventory lacks owner receipt; review before restoring' >&2; exit 2; }
  sources=(locode_platform locode_business); targets=("$platform" "$business"); roles=(locode_app locode_biz)
fi
[[ " ${sources[*]} " = *' locode_platform '* && " ${sources[*]} " = *' locode_business '* ]] || exit 2
for index in "${!sources[@]}"; do
  database=${targets[$index]}; role=${roles[$index]}
  test -f "$backup/${sources[$index]}.dump"
  test "$(sql postgres "SELECT count(*) FROM pg_database WHERE datname='$database'")" = 0 || { echo "Database already exists: $database" >&2; exit 1; }
  test "$(sql postgres "SELECT count(*) FROM pg_roles WHERE rolname='$role'")" = 1 || { echo "Required owner role is absent: $role" >&2; exit 1; }
done
install -d -m 700 "$target"
umask 077
tar -xzf "$backup/files.tar.gz" -C "$target"
test "$(sql postgres "SELECT datcompatibility FROM pg_database WHERE datname='template1'")" = PG || { echo 'PG template1 required' >&2; exit 1; }
for index in "${!sources[@]}"; do
  source=${sources[$index]}; database=${targets[$index]}; role=${roles[$index]}
  sql postgres "CREATE DATABASE $database OWNER $role ENCODING 'UTF8'"
  sql postgres "REVOKE CONNECT ON DATABASE $database FROM PUBLIC"
  temporary=$(runuser -u vastbase -- mktemp /home/vastbase/locode-restore.XXXXXX)
  install -o vastbase -g vastbase -m 600 "$backup/$source.dump" "$temporary"
  runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; exec vb_restore --exit-on-error --no-owner --no-privileges --no-password -d "$1" "$2"' bash "$database" "$temporary"
  schemas=(public)
  if [[ -f "$backup/database-schemas.tsv" ]]; then
    mapfile -t schemas < <(awk -F '\t' -v database="$source" '$1 == database {print $2}' "$backup/database-schemas.tsv")
    ((${#schemas[@]})) || { echo 'Missing schema inventory' >&2; exit 2; }
  fi
  for schema in "${schemas[@]}"; do
    [[ "$schema" =~ ^[a-z][a-z0-9_]{0,62}$ ]] || exit 2
    sql "$database" "ALTER SCHEMA $schema OWNER TO $role; GRANT USAGE, CREATE ON SCHEMA $schema TO $role"
    sql "$database" "SELECT 'ALTER ' || CASE relkind WHEN 'S' THEN 'SEQUENCE' WHEN 'v' THEN 'VIEW' ELSE 'TABLE' END || ' ' || quote_ident('$schema') || '.' || quote_ident(relname) || ' OWNER TO $role;' FROM pg_class WHERE relnamespace=(SELECT oid FROM pg_namespace WHERE nspname='$schema') AND relkind IN ('r','S','v') AND oid>=16384" | runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; exec vsql -v ON_ERROR_STOP=1 -d "$1"' bash "$database"
    sql "$database" "SELECT 'ALTER ' || CASE WHEN prokind='p' THEN 'PROCEDURE' ELSE 'FUNCTION' END || ' ' || quote_ident('$schema') || '.' || quote_ident(proname) || '(' || pg_get_function_identity_arguments(oid) || ') OWNER TO $role;' FROM pg_proc WHERE pronamespace=(SELECT oid FROM pg_namespace WHERE nspname='$schema') AND NOT proisagg AND oid>=16384 AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=pg_proc.oid AND d.deptype='e')" | runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; exec vsql -v ON_ERROR_STOP=1 -d "$1"' bash "$database"
  done
  rm -f -- "$temporary"
  printf '%s\t%s\t%s\n' "$source" "$database" "$role" >> "$target/database-map.tsv"
done
# Only loopback resources naming a backed-up database are redirected; cloud URLs are untouched.
for index in "${!sources[@]}"; do
  source=${sources[$index]}; database=${targets[$index]}
  sql "$platform" "UPDATE f_data_service SET service_url='jdbc:postgresql://127.0.0.1:5432/$database' || CASE WHEN position('?' in service_url)>0 THEN substring(service_url from position('?' in service_url)) ELSE '' END WHERE service_url ~ '^jdbc:postgresql://(127[.]0[.]0[.]1|localhost|192[.]168[.]137[.]12):5432/$source([?].*)?$'"
done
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
printf '{"status":"restored","directory":"%s","platformDatabase":"%s","businessDatabase":"%s","databaseMap":"database-map.tsv","servicesStarted":false}\n' "$target" "$platform" "$business" > "$target/restore-receipt.json"
echo "$target/restore-receipt.json"
