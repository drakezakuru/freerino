#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${FREERINO_PORT:-3124}"
COMMUNITY_PORT="${FREERINO_COMMUNITY_PORT:-3125}"
DATA="${FREERINO_DATA:-$HOME/.local/share/freerino}"
URL="http://127.0.0.1:${PORT}/"
COMMUNITY_URL="http://127.0.0.1:${COMMUNITY_PORT}/api/health"

mkdir -p "$DATA/history" "$DATA/badges" "$DATA/community"
if [ -d "$ROOT/app/data" ]; then
  cp -rn "$ROOT/app/data/." "$DATA/" 2>/dev/null || true
fi

if ! curl -fsS --max-time 1 "$URL" >/dev/null 2>&1; then
  if [ -x "$ROOT/desktop/freerino-server" ]; then
    nohup env FREERINO_DATA="$DATA" PORT="$PORT" "$ROOT/desktop/freerino-server" >>"$DATA/server.log" 2>&1 &
  elif command -v bun >/dev/null 2>&1; then
    (cd "$ROOT/app" && nohup env FREERINO_DATA="$DATA" PORT="$PORT" bun run server.ts >>"$DATA/server.log" 2>&1 &)
  else
    echo "Нет desktop/freerino-server и нет bun. Собери: desktop/build.sh" >&2
    exit 1
  fi
  for _ in $(seq 1 60); do
    if curl -fsS --max-time 1 "$URL" >/dev/null 2>&1; then break; fi
    sleep 0.25
  done
fi

if ! curl -fsS --max-time 1 "$URL" >/dev/null 2>&1; then
  echo "freerino не поднялся. Лог: $DATA/server.log" >&2
  exit 1
fi

if ! curl -fsS --max-time 1 "$COMMUNITY_URL" >/dev/null 2>&1 \
  && [ -f "$ROOT/community/server.ts" ] \
  && command -v bun >/dev/null 2>&1; then
  (cd "$ROOT/community" && nohup env PORT="$COMMUNITY_PORT" FREERINO_COMMUNITY_DATA="$DATA/community" bun run server.ts >>"$DATA/community.log" 2>&1 &)
fi

open_app() {
  if command -v google-chrome-stable >/dev/null 2>&1; then
    google-chrome-stable --app="$URL" --class=freerino
  elif command -v google-chrome >/dev/null 2>&1; then
    google-chrome --app="$URL" --class=freerino
  elif command -v chromium >/dev/null 2>&1; then
    chromium --app="$URL" --class=freerino
  elif command -v chromium-browser >/dev/null 2>&1; then
    chromium-browser --app="$URL" --class=freerino
  elif command -v flatpak >/dev/null 2>&1 && flatpak info com.google.Chrome >/dev/null 2>&1; then
    flatpak run com.google.Chrome --app="$URL" --class=freerino
  elif command -v firefox >/dev/null 2>&1; then
    firefox --new-window "$URL"
  else
    xdg-open "$URL"
  fi
}

open_app
