#!/usr/bin/env bash
# Builds JS Tox's APK, for phones (arm64-v8a) and the emulator (x86_64), into
# OUT. Run it in android/shell.nix.
#
#   android/build.sh OUT.apk
#
# toxcore for each ABI comes from TOXCORE_ANDROID (TOXCORE_ANDROID/arm64-v8a,
# ...), which shell.nix sets.
#
# The binding's TypeScript must be built (npm run build in the root of this
# repository). The APK is a release build, so the bundle is in the APK and no
# dev server is needed. We still make it debuggable and sign it with the
# Android debug key.
set -euo pipefail

out=$(realpath -m "$1")
here=$(cd "$(dirname "$0")" && pwd)
app=$(dirname "$here")
abis=(arm64-v8a x86_64)

# Installs the patched nitro-ui-runtime and prepares .nitro/android.
(cd "$app" && bun install)
(cd "$here" && gradle --no-daemon :app:assembleRelease -PnitroUIAbis="$(IFS=,; echo "${abis[*]}")")
cp "$here/app/build/outputs/apk/release/app-release.apk" "$out"
