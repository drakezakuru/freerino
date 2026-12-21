# freerino 0.2 — MVP

Рабочий вертикальный срез свободного чат-клиента Twitch. **Свой код**, без форка Chatterino/Chatterino+ и без копирования их реализации.

![screenshot](shot-grid.png)

![emote picker](shot-picker.png)

![settings](shot-settings.png)

![light theme](shot-light.png)

![login](shot-oauth.png)

![token fallback](shot-login.png)

![reply](shot-reply.png)

![mentions](shot-mention.png)

![user card](shot-usercard-mod.png)

![logs](shot-logs.png)

![Twitch emotes](shot-twitch-emotes.png)

![Kick](shot-kick.png)

![paint](shot-paint-settings.png)

## Запуск

```bash
cd app
bun install
bun run dev
```

Открой `http://localhost:3124`.

Можно сразу открыть канал:

```
http://localhost:3124/?channel=xqc
```

## Что уже работает

- Twitch-канал по имени или ссылке.
- История сообщений через Recent Messages API — **без входа**.
- Twitch-эмоуты из IRC-тега `emotes`, бейджи, цвета ников.
- BTTV, FrankerFaceZ, 7TV: глобальные и канальные эмоуты.
- Emote picker с поиском и вставкой кода в поле ввода.
- **Reply**: кнопка `↪` у сообщения, плашка «Ответ @user», отправка с IRC-тегом `reply-parent-msg-id`; у входящих reply показывается контекст.
- **Упоминания**: автокомплит по `@` из последних сообщений канала, вставка ника по Enter/Tab/клику; свои упоминания подсвечиваются.
- Сетка сплитов: несколько каналов рядом, ширина меняется перетаскиванием.
- Табы-сплиты в сайдбаре, закрытие, переключение.
- Настройки: тёмная/светлая тема, размер шрифта, масштаб эмоутов, время, бейджи, компактность.
- Адаптивная раскладка: на узком экране сплиты складываются в колонку.
- Вход по Twitch OAuth-токену, live-чат и отправка сообщений (через сервер).
- Обработка PING/PONG, reconnect-статусы, лимит 500 символов.
- Кэш истории и бейджей на диске: если Recent Messages API недоступен, показывается последний успешный снимок.
- **Live-путь проверен реальным токеном**: `validate` → `account` → `live` → входящие сообщения; расширение дополнительно проверено через свой background relay.
- **Системные события**: `CLEARMSG` (удалённые сообщения), `CLEARCHAT` (ban/timeout/clear), `ROOMSTATE` (slow/subs/emote-only/followers/r9k в хедере), `USERNOTICE` (сабы, рейды, анонсы), `WHISPER`.
- **Поиск** `Ctrl+F`: текст, `from:`, `badge:`, `has:link`, `is:reply/first/deleted/system/sub/mod/...`, `regex:`, отрицания.
- **User card** по клику на ник: аватар, бейджи, дата аккаунта, reply/mention/whisper/профиль/копирование и мод-действия (delete/timeout/ban/unban/purge загруженных).
- **Логи**: сервер пишет `data/logs/<channel>/<date>.log`, в UI есть просмотр и фильтр.
- **Упоминания и шёпот**: отдельные окна со списком, переход к сообщению, черновик `/w`.
- **Эмодзи**: Twemoji/Google/Apple/Facebook, ZWJ/скинтоны/флаги/keycap, `emoji-only` увеличенный рендер и emoji-пикер.
- **Twitch-эмоуты в picker** через Helix `/chat/emotes/global` и `/chat/emotes?broadcaster_id=`, если есть токен и Client ID.
- **Кастомные команды**: строки `триггер=текст` с `{channel.name}`, `{channel.id}`, `{my.name}`, `{my.id}`, `{input.text}`, `{1}`, `{1+}`.
- **Community backend** (`community/`): свои paints (градиент ника) и shared bans через SQLite; настройки `Community backend` и публикация paint.
- **Viewer list**: кнопка 👥 в хедере → Helix `/chat/chatters` (нужны права модератора и `moderator:read:chatters`).
- **Kick read-only**: отдельное окно Kick-чата через публичный realtime API; отправка/модерация требуют Kick OAuth.
- **Local AutoMod**: список слов, задержка сообщений в очередь и Approve/Deny; это локальный фильтр, не Twitch AutoMod.
- **Twitch AutoMod EventSub**: `automod.message.hold` / `automod.message.update` через EventSub WebSocket, Approve/Deny через Helix `/moderation/automod/message`; нужны права модератора и scope `moderator:manage:automod`.
- **Streamlink**: кнопка ▶ в хедере, путь/качество/плеер в настройках, запуск через `/api/streamlink`.
- **Плагины**: локальные JS из `app/data/plugins/*.js`, `api.onMessage((message, context) => message | null)`, Reload в настройках.
- **Кастомные JSON-темы**: переопределение CSS-переменных (`--bg`, `--panel`, `--accent`, ...) из настроек.
- **Native messaging**: `native-host/` + `native-host/install.sh`; хост принимает `ping`, `watching`, `get-state` и отправляет канал в `/api/watching`.
- **Уведомления/звук** хайлайтов, drag-and-drop табов, `Ctrl+1..9`, `Ctrl+Tab`, popup-окно сплита.
- **Electron desktop**: `desktop/electron/run.sh` — настоящее окно с меню, single-instance и остановкой сервера при закрытии.
- **Команды модератора** уходят в Twitch IRC как обычный текст: `/ban`, `/timeout`, `/unban`, `/untimeout`, `/delete`, `/clear` (нужны права модератора).

## Вход

### Вариант 1 — через Twitch (PKCE)

1. Создай приложение в [Twitch Developer Console](https://dev.twitch.tv/console/apps):
   - OAuth Redirect URL: `http://localhost:3124/auth/callback`
   - Client Type: **Public**
2. Скопируй **Client ID**.
3. В freerino нажми «Войти по токену» → вставь Client ID → «Войти через Twitch».
4. Подтверди доступ на Twitch; приложение вернётся с одноразовым кодом и получит токен.

PKCE: `code_challenge`/`code_verifier`, без `client_secret`. Токен хранится только в памяти процесса Bun и в памяти вкладки; на диск не пишется.

### Вариант 2 — вставить токен вручную

Нужен Twitch OAuth-токен с правами `chat:read` и `chat:edit`. Вставь его в поле «или токен вручную».

Без входа доступна история. Для live-чата и отправки нужен вход. Используй **тестовый** аккаунт.

## Архитектура

```
React UI (Bun HTML imports)
        │  WebSocket /ws
        ▼
Bun server
  ├── Twitch IRC (wss) — live-чат, отправка
  ├── /api/history — Recent Messages API
  ├── /api/emotes — BTTV/FFZ/7TV global + channel
  ├── /api/badges — Twitch badges via IVR API
  └── /api/validate — Twitch token validation
```

- `src/shared/irc.ts` — парсер IRC и нормализация сообщений.
- `src/shared/emotes.ts` — реестр эмоутов, Twitch-позиции, third-party парсинг.
- `server.ts` — IRC-сессия, провайдеры эмоутов, API, WebSocket.
- `src/App.tsx` — состояние каналов, сетка сплитов, вход, настройки.
- `src/styles.css` — тёмная/светлая тема, сетка сплитов, настройки.

## OAuth

- `POST /api/auth/start` → URL Twitch authorize с PKCE.
- `GET /auth/callback` → обмен кода, проверка токена, одноразовый код для UI.
- `GET /api/auth/exchange` → отдаёт токен один раз.
- Redirect URI: `http://localhost:3124/auth/callback`.
- Токен не логируется; хранится в памяти Bun/вкладки.

## Проверено в headless Chrome

- Сетка из двух сплитов (`#xqc` + `#pajlada`), разделитель отображается (drag не автоматизирован в headless).
- Настройки и светлая тема.
- Twitch-бейджи через IVR-маппинг (664 записи).
- BTTV/FFZ/7TV, picker, история, модалка входа.
- Проверено реальным токеном: live-подключение и входящие сообщения; отправка не спамилась в чужой канал.

## Ограничения MVP

- OAuth PKCE работает только с `http://localhost:3124/auth/callback`; при смене порта redirect URI нужно поменять в Twitch и в коде.
- Local AutoMod — локальная очередь; Twitch AutoMod EventSub подписывается автоматически при наличии прав/scope, но реальное held-сообщение в тестах не приходило.
- AutoMod approve/deny через Helix требует живого токена и прав модератора; на канале без прав подписка вернёт ошибку.
- Плагины — локальные JS без sandbox (доверяй только своим файлам); нет Lua-совместимости.
- Модерация в app — через user card/IRC-команды; отдельного mod view с логами действий нет.
- Нет сохранения раскладки сплитов между запусками (настройки сохраняются).
- Нет виртуализации списка: 500 сообщений на канал — комфортно, 10k — нет.
- Zero-width эмоуты рендерятся упрощённо.
- Twitch-эмоуты в picker требуют токен и Client ID; без них остаются BTTV/FFZ/7TV и эмоуты из сообщений.
- Нет кэша картинок на диске.
- Desktop: Electron-вариант в `desktop/electron/`, app-mode — в `desktop/freerino.sh`; community backend запускается вместе с desktop.
- Kick — read-only и неофициальный публичный API; отправка/модерация и точный паритет Chatterino+ требуют Kick OAuth.
- Paints/shared bans — своя реализация, не база Chatterino+; shared bans не имеют глобальной сети и требуют доверия к вашему backend.
- Внешний Recent Messages API сейчас нестабилен; для `#xqc` в `data/history` лежит кэш. Бейджи кэшируются в `data/badges`.
- `data/` — локальный кэш публичных данных чата, не для коммита (см. `.gitignore`).

## Следующие шаги

1. Настоящий Twitch AutoMod через EventSub и mod view с журналом действий.
2. Kick OAuth: отправка и модерация Kick-чата.
3. Проверка native host в реальном Chrome/Firefox и автообновления Electron.
4. Кэш эмоутов/картинок, виртуализация, SQLite-поиск по логам.
5. Followage/subage/pronouns в user card.
6. WASM-плагины и маркетплейс тем.

## Лицензия

MIT, как и весь freerino. Код написан с нуля по документации в `../docs/`; исходники Chatterino/Chatterino+ не копировались.
