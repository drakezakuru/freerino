# freerino native messaging host

Локальный stdio-хост для Chrome/Firefox. Связывает расширение с app-сервером без доступа
к странице Twitch.

## Установка

```bash
# Chrome unpacked extension ID можно посмотреть в chrome://extensions
EXTENSION_ID=your_extension_id ./native-host/install.sh
```

Для кастомного `--user-data-dir` (например Playwright) Chrome ищет манифест внутри профиля:

```bash
NATIVE_PROFILE=/path/to/profile EXTENSION_ID=... ./native-host/install.sh
```

Ставит манифесты:

- Chrome: `~/.config/google-chrome/NativeMessagingHosts/com.freerino.host.json`
- Chromium: `~/.config/chromium/NativeMessagingHosts/com.freerino.host.json`
- Firefox: `~/.mozilla/native-messaging-hosts/com.freerino.host.json`

Для Firefox используется addon id `freerino@local` из `extension/manifest.firefox.json`.
После установки перезапусти браузер.

## Протокол

Стандартный native messaging: 4-байтовая little-endian длина + JSON.

- `{"id":1,"type":"ping"}` → `{"id":1,"ok":true,"pong":true,"app":"..."}`
- `{"id":2,"type":"watching","channel":"xqc"}` → POST `/api/watching`
- `{"id":3,"type":"get-state"}` → GET `/api/watching`

## Проверено

- `ping` и `get-state` через stdio: OK.
- End-to-end в Chromium: extension отправила `watching`, хост обновил `/api/watching`.
  Причина прежней ошибки `host not found` — Chrome с кастомным `--user-data-dir` ищет
  `NativeMessagingHosts` внутри профиля, а не только в `~/.config`.

## Ограничения

- Это собственный мост, не native messaging Chatterino+.
- Нужен запущенный app-сервер (3124).
- Chrome extension ID зависит от пути/ключа; при переустановке extension ID может измениться.
