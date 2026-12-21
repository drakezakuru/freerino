#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -x node_modules/electron/dist/electron ]; then
  bun install
  bun node_modules/electron/install.js
fi
exec node_modules/electron/dist/electron . "$@"
