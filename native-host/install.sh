#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="$ROOT/native-host"
CHROME_ID="${EXTENSION_ID:-dcpfcidabciobnopgpbldejioaeoiecj}"
FIREFOX_ID="${FIREFOX_EXTENSION_ID:-freerino@local}"

chmod +x "$HOST/run.sh"
mkdir -p "$HOME/.config/google-chrome/NativeMessagingHosts"
mkdir -p "$HOME/.config/chromium/NativeMessagingHosts"
mkdir -p "$HOME/.mozilla/native-messaging-hosts"

cat > "$HOME/.config/google-chrome/NativeMessagingHosts/com.freerino.host.json" <<JSON
{
  "name": "com.freerino.host",
  "description": "freerino native bridge",
  "path": "$HOST/run.sh",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$CHROME_ID/"]
}
JSON
cp "$HOME/.config/google-chrome/NativeMessagingHosts/com.freerino.host.json" "$HOME/.config/chromium/NativeMessagingHosts/com.freerino.host.json"

if [ -n "${NATIVE_PROFILE:-}" ]; then
  mkdir -p "$NATIVE_PROFILE/NativeMessagingHosts"
  cp "$HOME/.config/chromium/NativeMessagingHosts/com.freerino.host.json" "$NATIVE_PROFILE/NativeMessagingHosts/com.freerino.host.json"
  echo "installed native host into profile: $NATIVE_PROFILE/NativeMessagingHosts"
fi

cat > "$HOME/.mozilla/native-messaging-hosts/com.freerino.host.json" <<JSON
{
  "name": "com.freerino.host",
  "description": "freerino native bridge",
  "path": "$HOST/run.sh",
  "type": "stdio",
  "allowed_extensions": ["$FIREFOX_ID"]
}
JSON

echo "installed native host for Chrome ($CHROME_ID) and Firefox ($FIREFOX_ID)"
