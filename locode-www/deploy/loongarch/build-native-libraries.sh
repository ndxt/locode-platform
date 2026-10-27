#!/usr/bin/env bash
# Run on this Kylin/LoongArch old-ABI host, using the reviewed source bundle.
set -euo pipefail
test "$(uname -m)" = loongarch64
test "$(id -un)" = locode
sources=$(realpath "${1:?Usage: build-native-libraries.sh SOURCE_DIRECTORY}")
build=/home/locode/tools/native-build/reproducible
test ! -e "$build"
mkdir -p "$build/deps" /home/locode/tools/native
(cd "$sources"; sha256sum -c <<'SUMS'
97b53f39ed68a30ca5a005af8dc515f21762c4aab80bb349b3a206301d56b612  sqlite-jdbc-3.49.1.0.tar.gz
6cebd1d8403fc58c30e93939b246f3e6e58d0765a5cd50546f16c00fd805d2c3  sqlite-amalgamation-3490100.zip
72243a44b7eb3f2f3ef54ec77a53b5520a1b1ad870f3a1582b491b6ebfb189b9  truffle_attach.c
SUMS
)
# Upstream source also declares a JDK21 virtual-thread hook; that hook is not used
# on JDK17. Supply its standard JVMTI version constant missing from JDK17 headers.
gcc -shared -fPIC -O2 -DJVMTI_VERSION_21=0x30150000 -I/usr/local/jdk17/include -I/usr/local/jdk17/include/linux \
  "$sources/truffle_attach.c" -o "$build/libtruffleattach.so"
tar -xzf "$sources/sqlite-jdbc-3.49.1.0.tar.gz" -C "$build"
python3 - "$build/deps" <<'PY'
from zipfile import ZipFile
from pathlib import Path
import sys
root = Path(sys.argv[1])
with ZipFile('/home/locode/current/backend.jar') as archive:
    jars = [n for n in archive.namelist() if n.startswith('BOOT-INF/lib/slf4j-api-') and n.endswith('.jar')]
    if len(jars) != 1:
        raise SystemExit('Expected one delivery SLF4J API dependency')
    (root / 'slf4j-api.jar').write_bytes(archive.read(jars[0]))
PY
cd "$build/sqlite-jdbc-3.49.1.0"
mkdir -p target
cp "$sources/sqlite-amalgamation-3490100.zip" target/sqlite-3.49.1-amal.zip
JAVA_HOME=/usr/local/jdk17 PATH=/usr/local/jdk17/bin:$PATH make -j2 native \
  OS_NAME=Linux OS_ARCH=loongarch64 JAVA_CLASSPATH="$build/deps/slf4j-api.jar"
install -m 750 "$build/libtruffleattach.so" /home/locode/tools/native/libtruffleattach.so.new
install -m 750 target/sqlite-3.49.1-Linux-loongarch64/libsqlitejdbc.so /home/locode/tools/native/libsqlitejdbc.so.new
# Atomic replacement keeps already-running JVM mappings intact.
mv /home/locode/tools/native/libtruffleattach.so.new /home/locode/tools/native/libtruffleattach.so
mv /home/locode/tools/native/libsqlitejdbc.so.new /home/locode/tools/native/libsqlitejdbc.so
sha256sum /home/locode/tools/native/libtruffleattach.so /home/locode/tools/native/libsqlitejdbc.so
