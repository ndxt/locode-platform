#!/usr/bin/env bash
# Run inside a clean ubuntu:24.04 container with --network none and /packages mounted read-only.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
cd /packages
sha256sum --check --quiet SHA256SUMS
printf '#!/bin/sh\nexit 101\n' > /usr/sbin/policy-rc.d
chmod 755 /usr/sbin/policy-rc.d
dpkg --install /packages/debs/*.deb > /tmp/locode-deb-install.log 2>&1 || {
  tail -n 60 /tmp/locode-deb-install.log
  exit 1
}
docker --version
docker compose version
containerd --version
printf 'HOST_PACKAGES_OK: Ubuntu 24.04 amd64, no network, all packages configured. Daemon/systemd boot requires a host VM check.\n'
