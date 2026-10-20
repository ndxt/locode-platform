#!/usr/bin/env bash
set -euo pipefail
umask 077
ROOT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
note() { printf '%s\n' "$*"; }
random_secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
read_env() {
  local file=$1 line key value
  test -f "$file" && ! test -L "$file" || fail "Configuration must be a regular file: $file"
  while IFS= read -r line || test -n "$line"; do
    line=${line%$'\r'}
    [[ -z "$line" || "$line" == \#* ]] && continue
    [[ "$line" =~ ^([A-Z][A-Z0-9_]*)=(.*)$ ]] || fail "Invalid configuration line (expected KEY=value)."
    key=${BASH_REMATCH[1]}; value=${BASH_REMATCH[2]}
    case "$key" in
      LOCODE_*|MYSQL_*|REDIS_*|OPENAI_*|MODEL_*|BACKEND_IMAGE|WEB_IMAGE|AGENT_IMAGE|RELEASE_*|UBUNTU_*|TARGET_*) ;;
      *) fail "Unsupported configuration key: $key" ;;
    esac
    if [[ "$value" == \'*\' || "$value" == \"*\" ]]; then value=${value:1:${#value}-2}; fi
    # Do not source shell code from .env; even dollar signs remain data.
    export "$key=$value"
  done < "$file"
}
configured() {
  read_env "$ROOT/.env"
  [[ "${LOCODE_PROJECT_NAME:-}" =~ ^[a-z][a-z0-9_-]{2,50}$ ]] || fail 'Invalid LOCODE_PROJECT_NAME.'
  [[ "${MYSQL_DATABASE:-}" =~ ^[a-z][a-z0-9_]{1,40}$ ]] || fail 'Invalid MYSQL_DATABASE.'
  [[ "${LOCODE_HTTP_PORT:-}" =~ ^[0-9]+$ ]] && ((LOCODE_HTTP_PORT > 0 && LOCODE_HTTP_PORT < 65536)) || fail 'Invalid HTTP port.'
}
dc() { docker compose --env-file "$ROOT/.env" -p "$LOCODE_PROJECT_NAME" -f "$ROOT/compose.yml" "$@"; }
verify_package() {
  test -f "$ROOT/SHA256SUMS" || fail 'SHA256SUMS is missing; use a completed release package.'
  (cd "$ROOT" && sha256sum --check --quiet SHA256SUMS) || fail 'Package integrity check failed.'
}
configure() {
  if test -e "$ROOT/.env" || test -L "$ROOT/.env"; then
    test -f "$ROOT/.env" && ! test -L "$ROOT/.env" || fail '.env must be a regular file.'
    note '.env already exists; credentials and site settings were preserved.'
    return
  fi
  test -f "$ROOT/release.env" || fail 'release.env is missing; run the package builder first.'
  local temporary
  temporary=$(mktemp "$ROOT/.env.XXXXXX")
  {
    cat "$ROOT/release.env"
    cat "$ROOT/env.example"
    printf '\nMYSQL_ROOT_PASSWORD=%s\nMYSQL_PASSWORD=%s\nREDIS_PASSWORD=%s\nLOCODE_INSTALL_ID=%s\n' \
      "$(random_secret)" "$(random_secret)" "$(random_secret)" "$(random_secret)"
  } > "$temporary"
  chmod 600 "$temporary"
  # Atomic create avoids replacing credentials if configure is run concurrently.
  if ! ln -- "$temporary" "$ROOT/.env" 2>/dev/null; then
    rm -f -- "$temporary"
    test -f "$ROOT/.env" && ! test -L "$ROOT/.env" || fail 'Cannot create private .env.'
    note '.env already exists; credentials and site settings were preserved.'
    return
  fi
  rm -f -- "$temporary"
  mkdir -p "$ROOT/state" "$ROOT/data" "$ROOT/backups"
  chmod 700 "$ROOT/state" "$ROOT/data" "$ROOT/backups"
  note 'Created private .env with random database/Redis credentials. Review origin, quotas and model settings before install.'
}
validate_host_profile() {
  # The checksummed release manifest, not editable site settings, selects the supported host.
  unset TARGET_HOST_PROFILE
  read_env "$ROOT/release.env"
  local ID VERSION_ID expected_version
  . /etc/os-release
  case "${TARGET_HOST_PROFILE:-}" in
    ubuntu22.04-existing-docker) expected_version=22.04 ;;
    ubuntu24.04-offline) expected_version=24.04 ;;
    ubuntu26.04-existing-docker) expected_version=26.04 ;;
    *) fail 'Missing or unsupported TARGET_HOST_PROFILE in release.env.' ;;
  esac
  test "$ID:$VERSION_ID" = "ubuntu:$expected_version" || fail "This release profile requires Ubuntu $expected_version; detected $ID $VERSION_ID."
}
validate_existing_versions() {
  # This delivery is qualified against the customer-provided 28.3.2 / 2.24.7 baseline.
  test "${TARGET_HOST_PROFILE:-}" = ubuntu22.04-existing-docker || return 0
  local client server compose value
  client=$(docker version --format '{{.Client.Version}}') || fail 'Cannot read Docker client version.'
  server=$(docker version --format '{{.Server.Version}}') || fail 'Cannot read Docker server version.'
  compose=$(docker compose version --short) || fail 'Cannot read Docker Compose plugin version.'
  for value in "$client" "$server" "$compose"; do
    [[ "${value#v}" =~ ^[0-9]+\.[0-9]+\.[0-9]+(\+[a-zA-Z0-9.-]+)?$ ]] || fail 'Unsupported Docker/Compose version format; use a stable release.'
  done
  dpkg --compare-versions "${client#v}" ge 28.3.2 || fail 'This delivery requires Docker client >= 28.3.2; do not replace the customer runtime automatically.'
  dpkg --compare-versions "${server#v}" ge 28.3.2 || fail 'This delivery requires Docker Engine >= 28.3.2; do not replace the customer runtime automatically.'
  dpkg --compare-versions "${compose#v}" ge 2.24.7 || fail 'This delivery requires Docker Compose >= 2.24.7; legacy docker-compose is not used.'
  note "EXISTING_ENGINE_OK: Docker client $client / server $server; Compose $compose (tested baseline 28.3.2 / 2.24.7)."
}
preflight() {
  test "$(uname -s)" = Linux || fail 'Install on Ubuntu Linux, not Windows or macOS.'
  test "$(uname -m)" = x86_64 || fail 'This release is for amd64/x86_64 only.'
  test -r /etc/os-release || fail 'Cannot identify the operating system.'
  validate_host_profile
  if ! command -v docker >/dev/null; then
    case "$TARGET_HOST_PROFILE" in
      *-existing-docker) fail 'Existing Docker Engine and Compose are required; this delivery contains no host installation packages.' ;;
      *) fail 'Docker is missing. Run bin/locode.sh install-engine as root first.' ;;
    esac
  fi
  docker info >/dev/null 2>&1 || fail 'Docker is not ready or the current user cannot access it.'
  docker compose version >/dev/null || fail 'Docker Compose plugin is missing.'
  validate_existing_versions
  local free_kb
  free_kb=$(df -Pk "$ROOT" | awk 'NR==2 {print $4}')
  ((free_kb >= 10 * 1024 * 1024)) || fail 'At least 10 GiB free space is required for installation (additional workload capacity must be planned).'
  test "$(stat -c '%a' "$ROOT/.env")" = 600 || fail 'Set .env permissions to 600.'
  configured
  # A release using host networking would expose database/Redis ports; this package never does so.
  dc config --quiet
  note "PREFLIGHT_OK: $TARGET_HOST_PROFILE, architecture, disk, Docker, Compose, permissions and configuration."
}
install_engine() {
  test "$EUID" = 0 || fail 'Run install-engine with sudo.'
  test "$(dpkg --print-architecture)" = amd64 || fail 'This release requires amd64.'
  validate_host_profile
  if [[ "$TARGET_HOST_PROFILE" = *-existing-docker ]]; then
    command -v docker >/dev/null || fail 'This delivery requires existing Docker Engine and Compose; no host packages are supplied.'
    docker info >/dev/null || fail 'The existing Docker daemon is not ready or cannot be accessed.'
    docker compose version
    validate_existing_versions
    note 'Existing Docker installation verified. No host packages or system services were changed.'
    return
  fi
  if command -v docker >/dev/null; then
    docker version --format '{{.Client.Version}}'
    docker compose version
    note 'An existing Docker installation was preserved. No host packages were changed.'
    return
  fi
  local package
  for package in docker.io docker-compose docker-compose-v2 containerd runc podman-docker; do
    if dpkg-query -W -f='${db:Status-Status}' "$package" 2>/dev/null | grep -qx installed; then
      fail "Conflicting package $package exists; no automatic removal will be attempted."
    fi
  done
  test -f "$ROOT/host-packages/SHA256SUMS" || fail 'Offline Ubuntu host packages are missing.'
  (cd "$ROOT/host-packages" && sha256sum --check --quiet SHA256SUMS)
  # dpkg never downloads. Preserve any newer Ubuntu base libraries already present on the host.
  local candidate name version installed
  local packages=()
  for candidate in "$ROOT"/host-packages/debs/*.deb; do
    name=$(dpkg-deb -f "$candidate" Package)
    version=$(dpkg-deb -f "$candidate" Version)
    installed=$(dpkg-query -W -f='${Version}' "$name" 2>/dev/null || true)
    if test -n "$installed" && dpkg --compare-versions "$installed" gt "$version"; then continue; fi
    packages+=("$candidate")
  done
  dpkg --install "${packages[@]}"
  systemctl enable --now docker
  docker info >/dev/null
  docker compose version
}
check_images() {
  local ref expected extra actual image_variable required platform image_count=0 descriptor_count=0
  local -A images=() descriptors=()
  test -f "$ROOT/images.tsv" || fail 'images.tsv is missing.'
  while IFS=$'\t' read -r ref expected extra || test -n "$ref$expected$extra"; do
    [[ -z "$ref" || "$ref" == \#* ]] && continue
    expected=${expected%$'\r'}
    [[ "$ref" =~ ^[a-zA-Z0-9][a-zA-Z0-9./:_@-]*$ && "$expected" =~ ^sha256:[a-f0-9]{64}$ && -z "$extra" ]] || fail 'Invalid image manifest entry.'
    test -z "${images[$ref]+present}" || fail 'Duplicate image manifest entry.'
    images[$ref]=$expected
    image_count=$((image_count + 1))
  done < "$ROOT/images.tsv"
  test "$image_count" -eq 5 || fail 'Image manifest must contain the five release images.'
  test -f "$ROOT/image-descriptors.tsv" || fail 'image-descriptors.tsv is missing.'
  while IFS=$'\t' read -r ref expected extra || test -n "$ref$expected$extra"; do
    [[ -z "$ref" || "$ref" == \#* ]] && continue
    expected=${expected%$'\r'}
    [[ "$ref" =~ ^[a-zA-Z0-9][a-zA-Z0-9./:_@-]*$ && "$expected" =~ ^sha256:[a-f0-9]{64}(,sha256:[a-f0-9]{64})*$ && -z "$extra" ]] || fail 'Invalid image descriptor manifest entry.'
    test -z "${descriptors[$ref]+present}" || fail 'Duplicate image descriptor manifest entry.'
    descriptors[$ref]=$expected
    descriptor_count=$((descriptor_count + 1))
  done < "$ROOT/image-descriptors.tsv"
  test "$descriptor_count" -eq 5 || fail 'Image descriptor manifest must contain the five release images.'
  for image_variable in BACKEND_IMAGE WEB_IMAGE AGENT_IMAGE MYSQL_IMAGE REDIS_IMAGE; do
    required=${!image_variable:-}
    test -n "$required" && test -n "${images[$required]+present}" && test -n "${descriptors[$required]+present}" || fail "Image manifest is missing $image_variable."
  done
  test "${1:-inspect}" = validate && return
  for ref in "${!images[@]}"; do
    expected=${images[$ref]}
    actual=$(docker image inspect --format '{{.Id}}' "$ref" 2>/dev/null) || fail "Offline image is not loaded: $ref"
    [[ "$actual" = "$expected" || ",${descriptors[$ref]}," == *",$actual,"* ]] || fail "Image content does not match release: $ref"
    platform=$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$ref" 2>/dev/null) || fail "Cannot verify image platform: $ref"
    test "$platform" = linux/amd64 || fail "Image must be linux/amd64: $ref"
  done
}
load_images() {
  verify_package
  check_images validate
  local image
  for image in "$ROOT"/images/*.tar; do
    test -f "$image" || fail 'No image archive found.'
    docker load --input "$image"
  done
  check_images
}
initialize() {
  configured
  check_images
  mkdir -p "$ROOT/state" "$ROOT/data/backend" "$ROOT/data/agent" "$ROOT/data/mysql" "$ROOT/data/redis"
  chmod 700 "$ROOT/state"
  dc up -d --pull never --wait --wait-timeout 300 mysql redis
  # Bootstrap itself refuses a populated/unrecognized database and preserves completed account credentials.
  dc run --rm --no-deps -T --interactive=false bootstrap </dev/null
  test -s "$ROOT/state/credentials.json" || fail 'Initialization returned without a credential receipt.'
  chmod 600 "$ROOT/state/credentials.json"
}
start_services() {
  configured
  check_images
  test -s "$ROOT/state/credentials.json" || fail 'Run init before starting application services.'
  dc up -d --pull never backend agent web
  local attempt
  for attempt in $(seq 1 60); do
    if dc run --rm --no-deps -T --interactive=false --entrypoint node agent /installer/probe.mjs smoke </dev/null > "$ROOT/state/last-check.jsonl" 2>&1; then
      cat "$ROOT/state/last-check.jsonl"
      note "INSTALLATION_OK: open http://<server>:${LOCODE_HTTP_PORT}/locode2/; private accounts: state/credentials.json"
      if test -z "${OPENAI_BASE_URL:-}" || test -z "${OPENAI_MODEL:-}"; then note 'MODEL_NOT_CONFIGURED: configure it later and run check-model.'; fi
      return
    fi
    sleep 5
  done
  cat "$ROOT/state/last-check.jsonl" >&2
  fail 'Services did not pass readiness checks. Run status and doctor; existing data was preserved.'
}
backup() {
  configured
  mkdir -p "$ROOT/backups"
  local destination
  destination=$(mktemp -d "$ROOT/backups/$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
  chmod 700 "$destination"
  dc stop web agent backend
  trap 'dc start backend agent web >/dev/null 2>&1 || true' EXIT
  dc exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysqldump -u "$MYSQL_USER" --single-transaction --routines --triggers --no-tablespaces --databases "$MYSQL_DATABASE" --add-drop-database' | gzip > "$destination/database.sql.gz"
  dc exec -T redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli SAVE' >/dev/null
  # Stop Redis so its AOF and snapshot files are copied consistently; MySQL is backed up logically.
  dc stop redis
  trap 'dc start redis backend agent web >/dev/null 2>&1 || true' EXIT
  tar -czf "$destination/runtime.tar.gz" -C "$ROOT" .env config state data/backend data/agent data/redis
  cp -- "$ROOT/release.json" "$destination/release.json"
  printf '%s\n' "$LOCODE_INSTALL_ID" > "$destination/install-id"
  (cd "$destination" && sha256sum database.sql.gz runtime.tar.gz release.json install-id > SHA256SUMS)
  dc start redis backend agent web >/dev/null
  trap - EXIT
  note "BACKUP_OK: $destination (contains credentials; keep private)."
}
restore() {
  configured
  test "${1:-}" = --confirm-restore || fail 'Usage: restore --confirm-restore /absolute/backup/path (replaces this installation with the backup).'
  local archive_dir
  archive_dir=$(cd -- "${2:?Backup path required}" && pwd)
  (cd "$archive_dir" && sha256sum --check --quiet SHA256SUMS)
  test "$(cat "$archive_dir/install-id")" = "$LOCODE_INSTALL_ID" || fail 'Backup belongs to a different installation. Restore through an explicit disaster recovery procedure.'
  cmp --silent "$archive_dir/release.json" "$ROOT/release.json" || fail 'Restore requires the exact matching release package and images.'
  # Refuse traversal, unexpected paths and symlinks before extracting any runtime state.
  tar -tzf "$archive_dir/runtime.tar.gz" | awk '/(^\/|(^|\/)\.\.(\/|$))/ {invalid=1} !/^(\.env$|config(\/|$)|state(\/|$)|data\/(backend|agent|redis)(\/|$))/ {invalid=1} END {exit invalid ? 1 : 0}' || fail 'Invalid backup paths.'
  # Consume the whole listing: grep -q can mask a found symlink when tar gets SIGPIPE under pipefail.
  tar -tvzf "$archive_dir/runtime.tar.gz" | awk 'substr($0,1,1)!="-" && substr($0,1,1)!="d" {invalid=1} END {exit invalid ? 1 : 0}' || fail 'Restore archive must contain only regular files and directories; links are not allowed.'
  local path
  for path in .env config state data; do
    ! test -L "$ROOT/$path" || fail 'Restore target must not be a symlink.'
  done
  test -z "$(find "$ROOT/config" "$ROOT/state" -type l -print -quit)" || fail 'Restore target contains a symlink.'
  # Check the archived identity before stopping services or replacing data; never source its .env.
  local archived_env current_project current_install current_database current_database_user current_database_password current_database_root_password
  current_project=$LOCODE_PROJECT_NAME; current_install=$LOCODE_INSTALL_ID
  current_database=$MYSQL_DATABASE; current_database_user=$MYSQL_USER
  current_database_password=$MYSQL_PASSWORD; current_database_root_password=$MYSQL_ROOT_PASSWORD
  archived_env=$(mktemp)
  if ! tar -xOzf "$archive_dir/runtime.tar.gz" .env > "$archived_env"; then
    rm -f -- "$archived_env"; fail 'Backup configuration is missing.'
  fi
  if ! (unset LOCODE_PROJECT_NAME LOCODE_INSTALL_ID MYSQL_DATABASE MYSQL_USER MYSQL_PASSWORD MYSQL_ROOT_PASSWORD; read_env "$archived_env"; test "${LOCODE_PROJECT_NAME:-}" = "$current_project" && test "${LOCODE_INSTALL_ID:-}" = "$current_install" && test "${MYSQL_DATABASE:-}" = "$current_database" && test "${MYSQL_USER:-}" = "$current_database_user" && test "${MYSQL_PASSWORD:-}" = "$current_database_password" && test "${MYSQL_ROOT_PASSWORD:-}" = "$current_database_root_password"); then
    rm -f -- "$archived_env"; fail 'Backup installation or database credentials differ. Coordinate credential recovery before restoring; no services or data were changed.'
  fi
  rm -f -- "$archived_env"
  dc stop web agent backend redis
  # Restore replaces only this explicitly selected installation's runtime data, including files created after the backup.
  local data_path directory
  for directory in data/backend data/agent data/redis config state; do
    data_path=$(realpath -- "$ROOT/$directory")
    test "$data_path" = "$ROOT/$directory" || fail 'Data path escaped the installation directory.'
    find "$data_path" -mindepth 1 -delete
  done
  tar -xzf "$archive_dir/runtime.tar.gz" -C "$ROOT" --no-same-owner
  configured
  dc up -d --pull never --wait --wait-timeout 300 mysql redis
  gzip -dc "$archive_dir/database.sql.gz" | dc exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysql -u "$MYSQL_USER" "$MYSQL_DATABASE"'
  start_services
  note 'RESTORE_OK: matching database, files, configuration and account state were restored.'
}
doctor() {
  configured
  local destination="$ROOT/state/diagnostics-$(date -u +%Y%m%dT%H%M%SZ).txt"
  {
    date -u
    uname -sm
    docker version --format '{{.Client.Version}} / {{.Server.Version}}'
    docker compose version
    df -h "$ROOT"
    dc ps -a
    # Do not collect docker inspect, .env, account files, model payloads or raw application logs.
    dc images
  } > "$destination"
  chmod 600 "$destination"
  note "DIAGNOSTICS_OK: $destination. Inspect and redact any site identifiers before sharing."
}
case "${1:-help}" in
  configure) configure ;;
  install-engine) install_engine ;;
  preflight) configured; preflight ;;
  load-images) configured; load_images ;;
  init) initialize ;;
  start) start_services ;;
  stop) configured; dc stop web agent backend ;;
  status) configured; dc ps -a ;;
  check) configured; dc run --rm --no-deps -T --interactive=false --entrypoint node agent /installer/probe.mjs smoke </dev/null ;;
  check-model) configured; dc run --rm --no-deps -T --interactive=false --entrypoint node agent /installer/probe.mjs model </dev/null ;;
  backup) backup ;;
  restore) shift; restore "$@" ;;
  doctor) doctor ;;
  install) verify_package; configure; configured; preflight; load_images; initialize; start_services ;;
  *) note 'Usage: bash bin/locode.sh {configure|install-engine|preflight|install|load-images|init|start|stop|status|check|check-model|backup|restore|doctor}' ;;
esac
