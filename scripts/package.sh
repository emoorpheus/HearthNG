#!/bin/sh
# Packages dist/ into an .ipk in build/ using the webOS CLI (installed as a dev dependency).
# `--no-minify` because ares' legacy minifier cannot parse modern bundler output.
set -e
cd "$(dirname "$0")/.."
npm run build >/dev/null || { echo "build failed" >&2; exit 1; }
# Ship this project's own licence next to the third-party ones (public/licenses/).
mkdir -p dist/licenses
cp LICENSE dist/licenses/LICENSE.txt
# Strip macOS metadata files so they are never bundled into the .ipk.
find dist services/com.hearthng.launcher.ssap toast \( -name '.DS_Store' -o -name '._*' \) -type f -exec rm -f {} + 2>/dev/null || true
mkdir -p build
rm -f build/*.ipk
ARES="./node_modules/.bin/ares-package"
[ -x "$ARES" ] || ARES="npx --no-install ares-package"
$ARES dist services/com.hearthng.launcher.ssap --no-minify -o build
echo "Packaged: $(ls build/*.ipk)"
# HearthNG's own notifications (toast/, com.hearthng.toast): a second small package, installed next to the launcher.
# The helper uses it only when it is installed; without it the TV's own notifications are shown.
mkdir -p build/toast
rm -f build/toast/*.ipk
cp LICENSE toast/LICENSE.txt
$ARES toast --no-minify -o build/toast
rm -f toast/LICENSE.txt
echo "Packaged: $(ls build/toast/*.ipk)"
