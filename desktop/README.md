# freerino desktop

Два варианта запуска freerino как отдельного окна:

- **Electron** — настоящее десктопное окно со своим runtime (`desktop/electron/`);
- **app-mode** — Chromium/Chrome без вкладок вокруг локального сервера (`desktop/freerino.sh`).

## Electron

```bash
cd desktop/electron
./run.sh
```

`run.sh` при первом запуске делает `bun install` и скачивает бинарник Electron; дальше запускает `main.js`. Main process:
1. поднимает `desktop/freerino-server` (или `bun run server.ts`, если бинарника нет) на `127.0.0.1:3124`;
2. ждёт HTTP 200;
3. открывает `BrowserWindow`;
4. при закрытии окна останавливает сервер.

Особенности: single-instance lock, меню Reload/DevTools/zoom, внешние ссылки открываются в системном браузере, `contextIsolation` + `sandbox`. Если рядом есть `community/server.ts`, Electron также поднимает community backend на `3125` (paints/shared bans) и останавливает его при закрытии.

Если Electron не стартует в Wayland-сессии, запусти через XWayland/`--ozone-platform=x11` или используй app-mode.

## App-mode

```bash
./desktop/freerino.sh
```

Скрипт поднимает локальный сервер на `127.0.0.1:3124`, если он ещё не запущен, и открывает его в отдельном окне браузера (`--app=...`), без вкладок и адресной строки.

Используется `desktop/freerino-server` — скомпилированный Bun-бинарник со встроенным фронтендом. Если бинарника нет, скрипт запустит `bun run server.ts` из `app/`. Community backend (`community/server.ts`) запускается на `3125`, если ещё не запущен.

## Сборка бинарника

```bash
./desktop/build.sh
```

Получается `desktop/freerino-server` (~106 МБ, внутри Bun runtime, сервер и React-бандл).

## Установка в меню приложений

```bash
./desktop/install.sh
```

Создаёт `~/.local/share/applications/freerino.desktop` и иконку. После этого freerino появится в меню.

## Данные и настройки

- Данные: `~/.local/share/freerino` (кэш истории/бейджей/логи, `server.log`).
- Порт: `FREERINO_PORT=3125 ./desktop/freerino.sh` или `FREERINO_PORT=3125 ./desktop/electron/run.sh`.
- Каталог данных: `FREERINO_DATA=/path ...`.
- App-mode не выключает сервер после закрытия окна — следующий запуск переиспользует его. Остановить: `pkill -f freerino-server`.
- Electron-версия останавливает сервер при закрытии окна.

## Ограничения

- App-mode — не настоящее native-приложение; Electron-вариант лежит в `desktop/electron/` и требует ~274 МБ `node_modules/electron/dist`.
- Flatpak Chrome определяется через `flatpak run com.google.Chrome`.
- Бинарник собран под Linux x64; Electron-пакет платформозависимый.
