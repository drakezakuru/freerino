#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf firefox
mkdir -p firefox
cp manifest.firefox.json firefox/manifest.json
cp background.js content.js options.html options.js popup.html popup.js firefox/

mkdir -p dist
rm -f "dist/freerino-firefox-0.2.0.zip" "dist/freerino-chrome-0.2.0.zip"
(cd firefox && python3 -m zipfile -c "../dist/freerino-firefox-0.2.0.zip" manifest.json background.js content.js options.html options.js popup.html popup.js)
python3 -m zipfile -c "dist/freerino-chrome-0.2.0.zip" manifest.json background.js content.js options.html options.js popup.html popup.js

echo "firefox/ ready"
ls -lh dist
