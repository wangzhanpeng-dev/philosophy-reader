#!/usr/bin/env bash
set -euo pipefail
umask 077
root="$(cd "$(dirname "$0")" && pwd)"
out="$root/build"
bt="${ATLAS_BUILD_TOOLS:-${ANDROID_HOME:-}/build-tools/35.0.0}"
jar="${ATLAS_ANDROID_JAR:-${ANDROID_HOME:-}/platforms/android-35/android.jar}"
keys="${ATLAS_SIGNING_DIR:?Set ATLAS_SIGNING_DIR to a private directory outside the checkout}"
name="PhilosophyAtlas-v15.0.0.apk"
for f in "$bt"/{aapt2,zipalign,d8,apksigner} "$jar" "$keys/atlas-release.p12" "$keys/atlas.pass"; do
    if [[ ! -f "$f" ]]; then echo "Missing: $f" >&2;exit 1;fi
done
mkdir -p "$out"
stage="$(mktemp -d "$out/temp.XXXXXXXX")"
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/classes" "$stage/dex"
node "$root/prepare.mjs" "$stage/assets"
"$bt/aapt2" compile --dir "$root/res" -o "$stage/resources.zip"
"$bt/aapt2" link -I "$jar" --manifest "$root/AndroidManifest.xml" -A "$stage/assets" \
  -0 bin -o "$stage/resources.apk" "$stage/resources.zip"
java com.sun.tools.javac.Main -source 8 -target 8 -Xlint:-options -encoding UTF-8 \
  -classpath "$jar" -d "$stage/classes" "$root/src/dev/wangzhanpeng/philosophyatlas/"*.java
"$bt/d8" --release --min-api 26 --lib "$jar" --output "$stage/dex" \
  "$stage/classes/dev/wangzhanpeng/philosophyatlas/"*.class
python3 - "$stage" <<'PY'
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
import sys
root=Path(sys.argv[1])
with ZipFile(root/'resources.apk','a') as apk:
    apk.write(root/'dex/classes.dex','classes.dex',compress_type=ZIP_DEFLATED)
PY
"$bt/zipalign" -P 16 -f 4 "$stage/resources.apk" "$stage/aligned.apk"
"$bt/apksigner" sign --ks "$keys/atlas-release.p12" --ks-key-alias atlas-release \
  --ks-pass "file:$keys/atlas.pass" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --v4-signing-enabled false --out "$stage/$name" "$stage/aligned.apk"
"$bt/apksigner" verify --verbose --print-certs "$stage/$name"
"$bt/zipalign" -c -P 16 4 "$stage/$name"
mv "$stage/$name" "$out/$name"
sha256sum "$out/$name"
