# Kick chat (read-only)

Свободный read-only мост к публичному Kick-чату. Не использует аккаунт, не отправляет сообщения и не копирует код Chatterino+.

## Проверка

```bash
cd community/kick
KICK_CHANNEL=xqc bun run probe.ts
```

Скрипт разрешает канал через `https://kick.com/api/v2/channels/<slug>`, получает гостевой realtime-токен через `https://web.kick.com/api/v1/realtime/auth/connection` и подключается к Centrifugo:

```text
wss://realtime.us-west-2.platform.kick.com/connection/websocket
```

Протокол:

1. `{"connect":{"token":"<guest JWT>","name":"js"},"id":1}`
2. `{"subscribe":{"channel":"chatrooms.<chatroomId>.v2","flag":1},"id":2}`
3. push: `push.pub.data.event === "App\\Events\\ChatMessageEvent"`, `data` — JSON-строка с `id`, `content`, `sender`, `created_at`.

## API модуля

- `resolveKickChannel(slug)` → `{id, slug, displayName, chatroomId, live, viewers}`
- `connectKickChat(slug, onMessage, onStatus?)` → `{close(), ready}`
- `KickMessage` → `{id, login, displayName, color?, text, timestamp}`

Эмодзи Kick в тексте вида `[emote:123:catJAM]` превращаются в `catJAM`; картинки Kick-эмоутов пока не рендерятся.

## Ограничения

- Неофициальный публичный API; может сломаться после обновления Kick.
- Read-only: отправка, модерация и аккаунт требуют Kick OAuth (отдельное приложение).
- Гостевой JWT живёт ограниченно; модуль переподключается, но после долгого простоя токен нужно обновлять.
- Kick-события не интегрированы в Twitch-сплиты; это отдельный модуль/мост.
