#!/usr/bin/env bash
# Run in ubuntu:24.04, with /output mounted to the package host-packages directory.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
test "$(dpkg --print-architecture)" = amd64
. /etc/os-release
test "$ID:$VERSION_ID" = ubuntu:24.04
mkdir -p /output/debs /etc/apt/keyrings
apt-get update -qq
apt-get install -y --no-install-recommends ca-certificates curl gnupg >/dev/null
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
printf '%s\n' 'deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu noble stable' > /etc/apt/sources.list.d/docker.list
apt-get update -qq
# Empty status forces APT to collect the dependency closure, even if installed in this collector.
touch /tmp/locode-empty-status
apt-get -y --download-only --no-install-recommends \
  -o Dir::State::status=/tmp/locode-empty-status \
  -o Dir::Cache::archives=/output/debs \
  install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin curl ca-certificates openssl gzip tar >/dev/null
find /output/debs -type f ! -name '*.deb' -delete
find /output/debs -mindepth 1 -type d -empty -delete
printf 'Ubuntu 24.04 amd64\nAPT signed repositories: Ubuntu noble and download.docker.com noble stable\n' > /output/README.txt
for package in /output/debs/*.deb; do dpkg-deb -f "$package" Package Version Architecture; done > /output/packages.txt
cd /output
sha256sum README.txt packages.txt debs/*.deb > SHA256SUMS
