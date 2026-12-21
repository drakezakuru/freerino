#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p desktop
bun build --compile app/server.ts --outfile desktop/freerino-server
echo "Собрано: desktop/freerino-server"
ls -lh desktop/freerino-server
