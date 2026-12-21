# freerino companion (Chrome MV3)

![extension live](../app/shot-extension-live.png)

Расширение-компаньон для freerino: на странице канала Twitch появляется кнопка **f**. Она открывает панель с историей чата, эмоутами и бейджами; можно войти по Twitch OAuth-токену и получить **live-чат с отправкой**. Кнопка «Открыть» запускает полный freerino с этим каналом.

Есть **dock-режим**: панель накрывает колонку нативного чата Twitch и делает её инертной, то есть работает как замена чата, а не как виджет сбоку. Плюс контекстное меню сообщения с **удалением, таймаутом, баном, разбаном и purge** через Twitch Helix/IRC, reply и автокомплит упоминаний.

> Live-путь проверен реальным Twitch-токеном: `validate` → `account` → `live` → входящие сообщения, в том числе через background relay расширения. Реальная загрузка в Chrome на `twitch.tv/xqc` тоже проверена: панель, история и live работают. Dock на этом прогоне корректно **не** активировался: Twitch в logged-out раскладке держит чат off-canvas (`left=1921` при viewport 1920), поэтому панель осталась плавающей — это ожидаемый fallback, а не ошибка. Для проверки самого dock нужен logged-in layout Twitch.
>
> Firefox-сборка: `extension/firefox/` (готово) или `./scripts/build-firefox.sh`.

## Требования

1. Запусти freerino:

```bash
cd ../app
bun run dev
```

2. Сервер должен быть на `http://localhost:3124` (или укажи другой адрес в настройках расширения).
3. Для входа по коду нужен **Twitch Client ID** (Client Type: Public). Redirect URI не нужен — используется Device Code Flow.
4. Для модерации в приложении Twitch должны быть включены scopes `moderator:manage:banned_users` и `moderator:manage:chat_messages`, а аккаунт должен быть модератором канала.

## Установка в Chrome / Chromium

1. Открой `chrome://extensions`.
2. Включи **Developer mode**.
3. **Load unpacked** → выбери папку `freerino/extension`.
4. Открой канал Twitch, например `https://www.twitch.tv/xqc`.
5. Нажми кнопку **f** справа снизу.

В Яндекс.Браузере/Edge/Opera — аналогично (Chromium MV3).

## Установка в Firefox

1. Собери папку: `./scripts/build-firefox.sh`.
2. Открой `about:debugging#/runtime/this-firefox`.
3. **Load Temporary Add-on** → выбери `firefox/manifest.json`.
4. Открой канал Twitch и нажми **f**.

Постоянная установка требует подписи через addons.mozilla.org; временное дополнение сбрасывается после перезапуска Firefox.

## Что делает

- Определяет текущий канал из URL Twitch (SPA-переходы отслеживаются).
- Плавающая кнопка **f**; панель 380×520 в shadow DOM, чтобы не конфликтовать с CSS Twitch.
- Подтягивает через локальный сервер:
  - `/api/history` — последние сообщения;
  - `/api/emotes` — BTTV/FFZ/7TV;
  - `/api/badges` — Twitch-бейджи.
- Рендерит время, бейджи, цвет ника, Twitch/third-party эмоуты.
- **Эмодзи**: Twemoji-картинки, ZWJ/скинтоны/флаги/keycap, увеличенный emoji-only рендер; в picker есть вкладка «Эмодзи» (339 курируемых).
- **Системные события**: удалённые сообщения (`CLEARMSG`), clear/ban/timeout (`CLEARCHAT`), режимы чата (`ROOMSTATE` в статусе), сабы/рейды/анонсы (`USERNOTICE`), шёпот.
- **Twitch-эмоуты в picker**: после входа подтягиваются `/api/twitch-emotes` (Helix global + channel) через background; нужен Client ID из токена или настроек.
- **Emote picker**: кнопка `☺` открывает поиск и сетку эмоутов канала/глобалов; клик вставляет код в composer. Работает и в плавающей панели, и в dock-режиме.
- **Dock-режим**: панель находит колонку чата Twitch, встаёт ровно по её bounding box, накрывает её и ставит `inert` + `aria-hidden`; при закрытии панели нативный чат возвращается. Позиция обновляется по `resize`, `scroll` и `ResizeObserver`.
- **Live-чат**: вход по коду Twitch или по токену прямо в панели.
- **Вход по коду** (Device Code Flow): вставь Client ID → «Войти по коду» → открой Twitch и введи код. Без redirect URI и client_secret. Запрашиваются scopes `chat:read`, `chat:edit`, `moderator:manage:banned_users`, `moderator:manage:chat_messages`.
- Токен хранится в `chrome.storage.session` service worker; content script получает его через runtime messaging. В page storage и sync токена нет.
- Отправка сообщений из панели; эхо приходит через локальный freerino.
- **Reply**: кнопка `↩` у сообщения → плашка «Ответ @user»; отправка идёт с `reply-parent-msg-id`, у входящих reply показывается `↪ @user`.
- **Упоминания**: автокомплит по `@` из последних сообщений, навигация стрелками, вставка по Enter/Tab; свои упоминания подсвечиваются.
- **Модерация**: правый клик по сообщению или кнопка `⋯` → «Удалить сообщение», «Таймаут 10 минут», «Забанить» (с подтверждением), «Разбанить по логину…», «Purge загруженных сообщений». Delete/timeout/ban/unban и purge идут через service worker в Helix `moderation/chat` и `moderation/bans`; purge удаляет до 50 загруженных сообщений автора по одному. После успеха сообщения убираются из локальной ленты.
- `background.js` держит WebSocket к локальному `/ws` и проксирует кадры в content script, а также выполняет Helix-запросы (токен не уходит в страницу).
- Кнопка «Открыть» → `appUrl/?channel=<канал>`.
- Настройки: адрес freerino, Twitch Client ID, «Заменить нативный чат» и native host в options.
- **Native messaging**: при включённом чекбоксе current channel уходит в `com.freerino.host`; хост ставится `native-host/install.sh` и пишет канал в `/api/watching` app-сервера.

## Сборка content script

```bash
bun build src/content.ts --outfile content.js --target browser --format iife
```

`content.js` уже собран; после правок `src/content.ts` пересобери.

## Файлы

- `manifest.json` — Chrome MV3, content script на `www.twitch.tv`, background service worker, host permissions для `api.twitch.tv`.
- `manifest.firefox.json` — Firefox MV3-вариант с `background.scripts` и `browser_specific_settings`.
- `src/content.ts` — панель, история, live-чат, dock-режим, reply/mentions, контекстное меню, SPA-навигация.
- `content.js` — собранный bundle (~88 КБ).
- `background.js` — proxy fetch к локальному freerino, WebSocket-relay для live-чата, Device Code Flow и Helix-модерация.
- `firefox/` — готовая Firefox-сборка (генерируется `scripts/build-firefox.sh`).
- `dist/` — zip-архивы Chrome и Firefox.
- `popup.html/js` — текущий канал и кнопка открытия.
- `options.html/js` — адрес freerino, Twitch Client ID и dock-режим.

## Native messaging

```bash
EXTENSION_ID=<id из chrome://extensions> ../native-host/install.sh
```

Затем включи «Отправлять текущий канал в native host freerino» в options и перезагрузи вкладку Twitch. Firefox использует addon id `freerino@local`. E2E проверен в Chromium с `NATIVE_PROFILE`: extension → native host → `/api/watching`; для кастомного `--user-data-dir` ставь `NATIVE_PROFILE=<profile>`. Это собственный мост, не native messaging Chatterino+; нужен запущенный app-сервер.

## Ограничения

- Chrome/Chromium и Firefox MV3. Chrome-вариант использует service worker; Firefox — event page.
- Live-чат требует Twitch Client ID и подтверждения кода либо OAuth-токена с `chat:read` и `chat:edit`; без входа — только история.
- Device Code Flow требует Client ID; Client Type — Public.
- Dock-режим ищет чат по набору селекторов (`chat-room-component-layout`, `live-page-chat`, `.chat-shell`, `chat-input` и вверх по дереву). Если Twitch сменит разметку, панель останется плавающей, а не сломает страницу. `z-index` панели очень высокий — она может перекрыть всплывающие окна Twitch в колонке чата.
- Модерация работает только для модераторов/стримера; без scope или Client ID вернётся ошибка. Unban ищет user-id по логину; purge удаляет только сообщения, уже загруженные в панель (до 50), а не всю историю канала. Нет AutoMod и журнала действий. Таймаут фиксированный — 10 минут.
- Эмодзи в расширении всегда Twemoji; выбор Google/Apple/Facebook есть только в app. User card, логи и поиск есть в app, не в панели.
- Реальная загрузка в Chrome проверена на `twitch.tv/xqc` (панель + live + история). Dock в logged-out раскладке не активируется, потому что Twitch держит чат off-canvas; нужен logged-in layout. Деструктивные действия на живом канале не выполнялись.
- MV3 service worker/event page может засыпать; live-соединение может закрыться при простое (Chrome 116+ продлевает жизнь WebSocket, но не гарантирует).
- Native host E2E проверен в Chromium с кастомным профилем; в обычном Chrome/Firefox путь манифеста может отличаться, нужен `install.sh` и перезапуск браузера.
- Нет Twitch AutoMod и журнала действий; Local + EventSub AutoMod есть в app.
- Иконка не задана — браузер покажет стандартную.

## Следующие шаги

1. Живой прогон dock-режима и деструктивной модерации на реальном канале.
2. Журнал модерации, причины и произвольные таймауты, AutoMod.
3. Native messaging с десктопным freerino.
4. Настройки темы/размера панели, горячие клавиши, звук упоминаний.
5. User card, логи и поиск внутри панели (сейчас в app).
## Лицензия

MIT. Код написан с нуля; исходники расширения Chatterino+ не использовались.
