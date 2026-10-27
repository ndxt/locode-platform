#!/usr/bin/env bash
set -euo pipefail
test "$(id -u)" = 0
test "$(uname -m)" = loongarch64
test -r /etc/os-release
test -x /usr/local/jdk17/bin/java
test -x /home/locode/tools/node
test -x /home/locode/tools/redis/bin/redis-server
command -v nginx >/dev/null
command -v pdftotext >/dev/null
systemctl is-active --quiet vastbase
pid=$(systemctl show vastbase --property=MainPID --value)
executable=$(readlink -f "/proc/$pid/exe")
case "$executable" in /home/vastbase/local/vastbase*/bin/vastbase) ;; *) echo 'Unexpected database server executable' >&2; exit 1;; esac
version=$(runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; vb_ctl --version')
[[ "$version" = *Vastbase* ]] || exit 1
echo "$version"
for kind in platform business; do
  if [[ "$kind" = platform ]]; then role=locode_app; else role=locode_biz; fi
  facts=$(runuser -u vastbase -- bash -c 'source /home/vastbase/.Vastbase; exec vsql -X -v ON_ERROR_STOP=1 -At -d "$1" -c "$2"' bash "locode_$kind" \
    "SELECT datcompatibility,pg_get_userbyid(datdba),has_schema_privilege('$role','public','USAGE'),has_schema_privilege('$role','public','CREATE') FROM pg_database WHERE datname=current_database()")
  test "$facts" = "PG|$role|t|t" || { echo "Dedicated PG ownership/schema permissions failed: locode_$kind" >&2; exit 1; }
done
for path in /home/locode/config /home/locode/data /home/locode/backups; do test -d "$path"; done
/usr/local/jdk17/bin/java -version
/home/locode/tools/node -p 'JSON.stringify({version:process.version,arch:process.arch})'
/home/locode/tools/redis/bin/redis-server --version
nginx -v
pdftotext -v
df -h /home/locode
umask 022
cat /proc/sys/kernel/random/boot_id > /run/locode-db-preflight.ok
chown root:root /run/locode-db-preflight.ok
chmod 644 /run/locode-db-preflight.ok
echo 'Native Vastbase/PG/ownership/schema preflight passed; bootstrap also checks UTF8, existing objects and installation locks.'
