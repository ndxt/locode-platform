#!/usr/bin/env bash
set -euo pipefail
target=$(realpath "${1:?Usage: stop-isolated.sh RESTORED_DIRECTORY}")
[[ "$target" =~ ^/home/locode/restore/[a-z][a-z0-9_]{0,23}$ ]] || exit 2
suffix=$(basename "$target")
for service in web agent backend redis; do
  unit="locode-restore-$suffix-$service.service"
  # Completed transient units may already have been collected by systemd.
  if [[ "$(systemctl show "$unit" -p LoadState --value)" != not-found ]]; then
    systemctl stop "$unit"
  fi
done
