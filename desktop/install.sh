#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APPS="${HOME}/.local/share/applications"
ICONS="${HOME}/.local/share/icons/hicolor/scalable/apps"
mkdir -p "$APPS" "$ICONS"
cp "$ROOT/desktop/freerino.svg" "$ICONS/freerino.svg"
sed "s|@ROOT@|$ROOT|g" "$ROOT/desktop/freerino.desktop.in" > "$APPS/freerino.desktop"
chmod +x "$ROOT/desktop/freerino.sh"
echo "Установлено: $APPS/freerino.desktop"
