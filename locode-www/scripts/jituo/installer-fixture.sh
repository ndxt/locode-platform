#!/usr/bin/env bash
# Runs only in an isolated Ubuntu container with a read-only source mount and a fake Docker CLI.
set -euo pipefail
umask 077
workspace=$(mktemp -d /tmp/jituo-installer-tests.XXXXXX)
trap 'rm -rf -- "$workspace"' EXIT
mkdir -p "$workspace/tools"
export PATH="$workspace/tools:$PATH"
export MOCK_IMAGE_ID="sha256:$(printf 'a%.0s' {1..64})"
export MOCK_DESCRIPTOR_ID="sha256:$(printf 'b%.0s' {1..64})"
export MOCK_PLATFORM=linux/amd64
. /etc/os-release
case "$VERSION_ID" in
  22.04) fixture_profile=ubuntu22.04-existing-docker ;;
  24.04) fixture_profile=ubuntu24.04-offline ;;
  *) printf 'Unsupported fixture Ubuntu.\n' >&2; exit 1 ;;
esac
cat > "$workspace/tools/docker" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$DOCKER_LOG"
if test "${1:-}" = version; then
  if [[ "$*" = *Client.Version* ]]; then printf '%s\n' "${MOCK_DOCKER_CLIENT:-28.3.2}";
  else printf '%s\n' "${MOCK_DOCKER_SERVER:-28.3.2}"; fi
  exit
fi
if test "${1:-}:${2:-}" = compose:version; then printf '%s\n' "${MOCK_COMPOSE_VERSION:-v2.24.7}"; exit; fi
if [[ " $* " == *' run '* ]]; then
  [[ " $* " == *' --interactive=false '* ]] || { printf 'One-shot run must explicitly close interactive input.\n' >&2; exit 81; }
  test "$(readlink /proc/self/fd/0)" = /dev/null || { printf 'One-shot CLI stdin must be /dev/null.\n' >&2; exit 82; }
fi
if test -n "${MOCK_CAPTURE:-}"; then printf '%s' "${OPENAI_API_KEY:-}" > "$MOCK_CAPTURE"; fi
if test "${1:-}:${2:-}" = image:inspect; then
  if test "${4:-}" = '{{.Os}}/{{.Architecture}}'; then printf '%s\n' "$MOCK_PLATFORM";
  else printf '%s\n' "${MOCK_ACTUAL_IMAGE_ID:-$MOCK_IMAGE_ID}"; fi
  exit
fi
if [[ "$*" == *'exec mysql -u'* ]]; then cat >/dev/null; fi
printf '%s\n' 'MOCK_DOCKER_OK'
MOCK
chmod +x "$workspace/tools/docker"
counter=0
make_package() {
  counter=$((counter + 1))
  package="$workspace/package-$counter"
  mkdir -p "$package/bin" "$package/config" "$package/images" "$package/state" "$package/data/"{backend,agent,mysql,redis}
  cp /source/docker/jituo/bin/locode.sh "$package/bin/locode.sh"
  cp /source/docker/jituo/env.example "$package/env.example"
  printf '%s\n' BACKEND_IMAGE=test/backend:v1 WEB_IMAGE=test/web:v1 AGENT_IMAGE=test/agent:v1 MYSQL_IMAGE=test/mysql:v1 REDIS_IMAGE=test/redis:v1 "TARGET_HOST_PROFILE=$fixture_profile" > "$package/release.env"
  printf '{"version":"test"}\n' > "$package/release.json"
  printf 'not-a-real-docker-archive\n' > "$package/images/fixture.tar"
  export DOCKER_LOG="$workspace/docker-$counter.log"
  : > "$DOCKER_LOG"
  bash "$package/bin/locode.sh" configure > "$workspace/output"
  printf '{"private":"PRIVATE_SENTINEL"}\n' > "$package/state/credentials.json"
  for ref in test/backend:v1 test/web:v1 test/agent:v1 test/mysql:v1 test/redis:v1; do
    printf '%s\t%s\n' "$ref" "$MOCK_IMAGE_ID"
  done > "$package/images.tsv"
  for ref in test/backend:v1 test/web:v1 test/agent:v1 test/mysql:v1 test/redis:v1; do
    printf '%s\t%s\n' "$ref" "$MOCK_DESCRIPTOR_ID"
  done > "$package/image-descriptors.tsv"
}
checksums() {
  (cd "$package" && sha256sum images.tsv image-descriptors.tsv images/fixture.tar > SHA256SUMS)
}
success() {
  "$@" > "$workspace/output" 2>&1 || { cat "$workspace/output"; exit 1; }
  if grep -Fq PRIVATE_SENTINEL "$workspace/output"; then printf 'Private data leaked in command output.\n' >&2; exit 1; fi
}
failure() {
  if "$@" > "$workspace/output" 2>&1; then printf 'Expected command failure.\n' >&2; exit 1; fi
  if grep -Fq PRIVATE_SENTINEL "$workspace/output"; then printf 'Private data leaked in command output.\n' >&2; exit 1; fi
}
make_backup() {
  archive="$workspace/backup-$counter"
  content="$workspace/content-$counter"
  mkdir -p "$archive" "$content/config" "$content/state" "$content/data/"{backend,agent,redis}
  cp "$package/.env" "$content/.env"
  cp "$package/state/credentials.json" "$content/state/credentials.json"
  printf restored > "$content/data/backend/restored.txt"
  printf 'SELECT 1;\n' | gzip > "$archive/database.sql.gz"
  cp "$package/release.json" "$archive/release.json"
  sed -n 's/^LOCODE_INSTALL_ID=//p' "$package/.env" > "$archive/install-id"
}
seal_backup() {
  tar -czf "$archive/runtime.tar.gz" -C "$content" .env config state data/backend data/agent data/redis
  (cd "$archive" && sha256sum runtime.tar.gz database.sql.gz release.json install-id > SHA256SUMS)
}

make_package
original=$(sha256sum "$package/.env")
test "$(stat -c '%a' "$package/.env")" = 600
test "$(grep -E '^(MYSQL_ROOT_PASSWORD|MYSQL_PASSWORD|REDIS_PASSWORD|LOCODE_INSTALL_ID)=' "$package/.env" | cut -d= -f2 | sort -u | wc -l)" = 4
test "$(grep -Ec '^(MYSQL_ROOT_PASSWORD|MYSQL_PASSWORD|REDIS_PASSWORD|LOCODE_INSTALL_ID)=[a-f0-9]{64}$' "$package/.env")" = 4
success bash "$package/bin/locode.sh" configure
test "$(sha256sum "$package/.env")" = "$original"
printf 'PASS configure: random secrets, private permissions and rerun preservation\n'

success bash "$package/bin/locode.sh" preflight
printf 'TARGET_HOST_PROFILE=ubuntu26.04-existing-docker\n' >> "$package/.env"
success bash "$package/bin/locode.sh" preflight
sed -i 's/^TARGET_HOST_PROFILE=.*/TARGET_HOST_PROFILE=ubuntu26.04-existing-docker/' "$package/release.env"
: > "$DOCKER_LOG"
failure bash "$package/bin/locode.sh" preflight
grep -q 'requires Ubuntu 26.04' "$workspace/output"
test ! -s "$DOCKER_LOG"
sed -i '/^TARGET_HOST_PROFILE=/d' "$package/release.env"
failure bash "$package/bin/locode.sh" preflight
grep -q 'Missing or unsupported TARGET_HOST_PROFILE' "$workspace/output"
printf 'PASS host profiles: site settings cannot bypass the release OS; wrong or missing profiles stop before Docker\n'

if test "$fixture_profile" = ubuntu22.04-existing-docker; then
  make_package
  success bash "$package/bin/locode.sh" preflight
  success bash "$package/bin/locode.sh" install-engine
  for parameter in MOCK_DOCKER_CLIENT MOCK_DOCKER_SERVER MOCK_COMPOSE_VERSION; do
    export "$parameter=1.0.0"
    failure bash "$package/bin/locode.sh" preflight
    grep -q 'requires Docker' "$workspace/output"
    unset "$parameter"
  done
  export MOCK_COMPOSE_VERSION=2.24.7-rc1
  failure bash "$package/bin/locode.sh" preflight
  grep -q 'stable release' "$workspace/output"
  unset MOCK_COMPOSE_VERSION
  printf 'PASS Ubuntu22 versions: stable baseline accepted; older client/server/Compose and prerelease rejected; install-engine only verifies existing runtime\n'
fi

export MOCK_CAPTURE="$workspace/captured-model-key"
printf 'OPENAI_API_KEY=\x27$(touch %s/should-not-exist)PRIVATE_SENTINEL\x27\n' "$workspace" >> "$package/.env"
success bash "$package/bin/locode.sh" status
test ! -e "$workspace/should-not-exist"
grep -Fq '$(touch' "$MOCK_CAPTURE"
unset MOCK_CAPTURE
printf 'PATH=/untrusted\n' >> "$package/.env"
: > "$DOCKER_LOG"
failure bash "$package/bin/locode.sh" status
test ! -s "$DOCKER_LOG"
printf 'PASS env: literal values never execute; unsupported keys stop before Docker\n'

make_package
checksums
success bash "$package/bin/locode.sh" load-images
test "$(grep -c '^image inspect' "$DOCKER_LOG")" = 10
for invalid in empty truncated duplicate missing extra; do
  make_package
  case "$invalid" in
    empty) : > "$package/images.tsv" ;;
    truncated) sed -i '$s/sha256:.*/sha256:123/' "$package/images.tsv" ;;
    duplicate) head -1 "$package/images.tsv" >> "$package/images.tsv" ;;
    missing) sed -i '$d' "$package/images.tsv" ;;
    extra) printf 'test/unexpected:v1\t%s\n' "$MOCK_IMAGE_ID" >> "$package/images.tsv" ;;
  esac
  checksums
  failure bash "$package/bin/locode.sh" load-images
  test ! -s "$DOCKER_LOG"
done
make_package
checksums
printf corrupt >> "$package/images/fixture.tar"
failure bash "$package/bin/locode.sh" load-images
test ! -s "$DOCKER_LOG"
printf 'PASS images: all five pinned IDs required; invalid manifest/checksum stops before load\n'

make_package
checksums
export MOCK_ACTUAL_IMAGE_ID=$MOCK_DESCRIPTOR_ID
success bash "$package/bin/locode.sh" load-images
export MOCK_ACTUAL_IMAGE_ID="sha256:$(printf 'c%.0s' {1..64})"
failure bash "$package/bin/locode.sh" load-images
unset MOCK_ACTUAL_IMAGE_ID
export MOCK_PLATFORM=linux/arm64
failure bash "$package/bin/locode.sh" load-images
export MOCK_PLATFORM=linux/amd64
sed -i '$d' "$package/image-descriptors.tsv"
checksums
: > "$DOCKER_LOG"
failure bash "$package/bin/locode.sh" load-images
test ! -s "$DOCKER_LOG"
printf 'PASS images: known containerd descriptors accepted; unknown ID, wrong architecture and missing descriptor rejected\n'

for attack in symlink hardlink prefix traversal foreign-config rotated-database-password target-symlink checksum; do
  make_package
  make_backup
  case "$attack" in
    symlink)
      ln -s /etc/passwd "$content/config/escape"
      # Exceed the pipe buffer after the link to cover the former grep -q/SIGPIPE bug.
      for i in $(seq 1 3000); do : > "$content/config/padding-$i"; done ;;
    hardlink) ln "$content/.env" "$content/config/hardlink" ;;
    prefix) printf private > "$content/.env-extra" ;;
    foreign-config) sed -i 's/^LOCODE_PROJECT_NAME=.*/LOCODE_PROJECT_NAME=other-site/' "$content/.env" ;;
    rotated-database-password) sed -i 's/^MYSQL_PASSWORD=.*/MYSQL_PASSWORD=rotated-password/' "$content/.env" ;;
    target-symlink) ln -s "$workspace" "$package/config/escape" ;;
  esac
  seal_backup
  if test "$attack" = prefix; then
    tar -czf "$archive/runtime.tar.gz" -C "$content" .env .env-extra config state data/backend data/agent data/redis
  elif test "$attack" = traversal; then
    tar -czf "$archive/runtime.tar.gz" --transform='s#^config#../escaped#' -C "$content" .env config state data/backend data/agent data/redis
  fi
  (cd "$archive" && sha256sum runtime.tar.gz database.sql.gz release.json install-id > SHA256SUMS)
  test "$attack" != checksum || printf corrupt >> "$archive/runtime.tar.gz"
  failure bash "$package/bin/locode.sh" restore --confirm-restore "$archive"
  test ! -s "$DOCKER_LOG"
done
printf 'PASS restore: rejects traversal, links, unexpected paths, foreign identity and bad checksums before stopping services\n'

make_package
make_backup
seal_backup
printf stale > "$package/data/backend/stale.txt"
printf stale > "$package/config/stale.yaml"
printf stale > "$package/state/stale.json"
printf keep > "$package/data/mysql/keep.txt"
success bash "$package/bin/locode.sh" restore --confirm-restore "$archive"
test ! -e "$package/data/backend/stale.txt"
test ! -e "$package/config/stale.yaml"
test ! -e "$package/state/stale.json"
test "$(cat "$package/data/backend/restored.txt")" = restored
test "$(cat "$package/data/mysql/keep.txt")" = keep
printf 'PASS restore: replaces only the selected installation runtime and preserves MySQL storage\n'
