#!/usr/bin/env bash
set -euo pipefail
test "$(id -un)" = locode
receipt=/run/locode-db-preflight.ok
test -f "$receipt" && test "$(stat -c %u "$receipt")" = 0 \
  || { echo 'Run the root Vastbase preflight before initialization.' >&2; exit 1; }
test "$(cat "$receipt")" = "$(cat /proc/sys/kernel/random/boot_id)"
age=$(( $(date +%s) - $(stat -c %Y "$receipt") ))
((age >= 0 && age <= 900)) || { echo 'Database preflight is older than 15 minutes; refresh it as root.' >&2; exit 1; }
exec 9>/home/locode/data/bootstrap-command.lock
flock -n 9 || { echo 'Another initialization command is running' >&2; exit 1; }
# Private file is provisioned by the operator, never included in public artifacts.
test "$(stat -c %a /home/locode/config/backend.env)" = 600
set -a
source /home/locode/config/backend.env
set +a
test "${LOCODE_BOOTSTRAP_DATABASE:-}" = vastbase
exec /usr/local/jdk17/bin/java -Xmx768m -Djava.awt.headless=true \
  -jar /home/locode/current/backend.jar --locode.bootstrap.enabled=true
