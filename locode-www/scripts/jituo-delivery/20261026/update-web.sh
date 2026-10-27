#!/usr/bin/env bash
# Only the verified 20261021 Jituo delivery is a supported update source.
set -euo pipefail
umask 077
SOURCE=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
TARGET=$(realpath -e -- "${1:?Usage: bash bin/update-web.sh /absolute/existing-installation}")
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
test "$TARGET" != "$SOURCE" || fail 'Pass the EXISTING installation directory, not this extracted package.'
test -f "$TARGET/.env" && test -s "$TARGET/state/credentials.json" || fail 'Existing installation is incomplete.'
for name in .env compose.yml config state data backups images; do
  ! test -L "$TARGET/$name" || fail "Symlink target is unsupported: $name"
done
test -z "$(find "$SOURCE" -type l -print -quit)" || fail 'Package contains symlinks.'
(cd "$SOURCE" && sha256sum --check --quiet SHA256SUMS)
EXPECTED_BASE='ed24f36f2a838f8bafe3728a835a87e8a48ea842fe5aa71026f30cfb68f21f0d'
OLD_WEB='locode-web:0.1.67-jituo-r1-g4bf723a5e54f-w5460619ac74f'
NEW_WEB='locode-web:0.1.67-jituo-r3-nobrand20261026-we4e86770ad5e'
actual=$(sha256sum "$TARGET/release.json" | cut -d ' ' -f1)
case "$actual" in
  "$EXPECTED_BASE") ;;
  '53b86aedad2cd40904b89fd4c026199a6446e35442f35da6e306d780ff619f4c') OLD_WEB='locode-web:0.1.67-jituo-r2-pwd20261023-w2dc8c61328de' ;;
  *) fail 'Only original 20261021 and password-fixed 20261023 releases are supported. No target files were changed.' ;;
esac
grep -Fxq "WEB_IMAGE=$OLD_WEB" "$TARGET/.env" || fail 'Existing WEB_IMAGE differs from the supported baseline.'
for line in 'BACKEND_IMAGE=locode-background-apis:0.1.67-jituo-r1-g4bf723a5e54f-w5460619ac74f' 'AGENT_IMAGE=locode-agent:0.1.67-jituo-r1-g4bf723a5e54f-w5460619ac74f' 'MYSQL_IMAGE=mysql:8.4-jituo-24989179f588' 'REDIS_IMAGE=redis:7.4-alpine-jituo-858f009f9709'; do
  grep -Fxq "$line" "$TARGET/.env" || fail 'Existing non-Web image differs from the supported baseline.'
done
dc() { docker compose --env-file "$TARGET/.env" -f "$TARGET/compose.yml" "$@"; }
dc config --quiet
docker load --input "$SOURCE/images/all.tar"
test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$NEW_WEB")" = linux/amd64
test "$(docker image inspect --format '{{index .Config.Labels "com.centit.locode.release-tag"}}' "$NEW_WEB")" = '0.1.67-jituo-r3-nobrand20261026-we4e86770ad5e'

# This existing backup command briefly stops this installation, then restarts it.
bash "$TARGET/bin/locode.sh" backup
BACKUP=$(mktemp -d "$TARGET/state/web-update-20261026-XXXXXX")
chmod 700 "$BACKUP"
for name in .env compose.yml release.json release.env images.tsv image-descriptors.tsv SHA256SUMS; do
  cp -p -- "$TARGET/$name" "$BACKUP/$name"
done
cp -p -- "$TARGET/images/all.tar" "$BACKUP/all.tar"
# Copy public delivery files while retaining site data, HTTPS, models and secrets.
tar -C "$SOURCE" --exclude=./config --exclude=./compose.yml --exclude=./SHA256SUMS \
  --exclude=./.env --exclude=./state --exclude=./data --exclude=./backups --exclude=./certs \
  -cf - . | tar -C "$TARGET" -xf -
temporary=$(mktemp "$TARGET/.env.web-update.XXXXXX")
awk -v image="$NEW_WEB" '/^WEB_IMAGE=/{print "WEB_IMAGE=" image; next} {print}' "$TARGET/.env" > "$temporary"
chmod 600 "$temporary"
mv -- "$temporary" "$TARGET/.env"
# Installed checksums describe the preserved site configuration; the distribution
# SHA256SUMS remains immutable in SOURCE and is verified before every update.
(cd "$TARGET"; while read -r digest file; do sha256sum -- "$file"; done < "$SOURCE/SHA256SUMS") > "$TARGET/SHA256SUMS"
dc up -d --no-deps --pull never web
passed=false
for attempt in $(seq 1 30); do
  if bash "$TARGET/bin/locode.sh" check > "$TARGET/state/web-update-check.log" 2>&1; then passed=true; break; fi
  sleep 2
done
test "$passed" = true || fail "Updated files retained. Read state/web-update-check.log. Original runtime files: $BACKUP"
printf 'WEB_UPDATE_OK: %s\nOriginal runtime files: %s\nOnly WEB_IMAGE changed; data, accounts and site configuration preserved.\n' "$NEW_WEB" "$BACKUP"
