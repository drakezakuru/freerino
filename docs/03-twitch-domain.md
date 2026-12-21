# 03. Twitch-домен: пользователи, сообщения, команды, модерация

Документ описывает предметную область, которую должен понимать freerino. Это не API-справочник (он в `04-apis-and-protocols.md`), а модель мира: кто есть кто, какие бывают сообщения, что можно делать и какие у Twitch странности.

---

## 1. Аккаунты и авторизация

### 1.1 Что нужно пользователю

- Войти через Twitch (OAuth), получить токен и профиль.
- Иметь несколько аккаунтов и переключать активный.
- Иметь анонимный режим (читать чат без входа).
- Видеть, какие права есть у аккаунта в конкретном канале (broadcaster/mod/vip/sub).

### 1.2 OAuth

- Десктопное приложение — **public client**, поэтому **Authorization Code + PKCE**, без client secret.
- Redirect: локальный loopback (`http://127.0.0.1:<port>/callback`) или кастомная схема — что разрешено Twitch для приложения.
- Токен: access + refresh; refresh до истечения; при 401 — обновить, при неудаче — разлогинить и попросить войти.
- Scopes запрашивать **по фичам**, а не всё сразу: пользователь должен понимать, зачем.
- Хранить токен в OS keyring (Windows Credential Manager, macOS Keychain, libsecret/KWallet). В `settings.json` — только id аккаунта и несекретные поля.
- Не логировать токены, cookie, заголовки Authorization.

### 1.3 Анонимный режим

- IRC-ник `justinfan<random>` + пустой PASS.
- Можно читать, нельзя писать, шептать, модерировать.
- Некоторые методы Helix недоступны — UI должен это показывать, а не падать.

### 1.4 Несколько аккаунтов

Модель:
- `accounts[]`: id, login, displayName, avatar, scopes, tokenRef.
- `activeAccountId`: от чьего имени отправляются сообщения и действия.
- Чтение чата не зависит от активного аккаунта (IRC-сессия на аккаунт).
- При переключении — пересоздать IRC-сессию или использовать отдельные сессии; решить в SPEC.

---

## 2. Подключение и IRC-сессия

### 2.1 Параметры

| Параметр | Значение |
|---|---|
| WebSocket URL | `wss://irc-ws.chat.twitch.tv:443` |
| TLS IRC (опционально) | `irc.chat.twitch.tv:6697` |
| Аутентификация | `PASS oauth:<access_token>`, `NICK <login>` |
| Аноним | `PASS SCHMOOPIIE`, `NICK justinfan12345` (проверить) |
| Capabilities | `twitch.tv/tags`, `twitch.tv/commands`, `twitch.tv/membership` |
| Keepalive | отвечать `PONG :tmi.twitch.tv` на `PING` |

### 2.2 Жизненный цикл

1. WebSocket connect.
2. Отправить `CAP REQ`, `PASS`, `NICK`.
3. Дождаться `001`, `CAP ACK`, `GLOBALUSERSTATE`.
4. `JOIN #channel` для каждого открытого канала.
5. Получать `ROOMSTATE`, `USERSTATE`, сообщения.
6. На `RECONNECT` — переподключиться и заново зайти в каналы.
7. На разрыв — backoff (1s, 2s, 4s… до 60s) + jitter; ручной reconnect.
8. При `NOTICE` с ошибкой логина — показать понятное сообщение, не циклить.

### 2.3 Лимиты (проверить в SPEC)

- JOIN: примерно 20 каналов за 10 секунд.
- Отправка: 20 сообщений / 30 секунд; модераторы — больше (около 100/30s).
- Whisper: отдельные лимиты.
- При превышении Twitch молча дропает или присылает NOTICE — клиент должен показывать ошибку и ставить очередь.

---

## 3. Анатомия сообщения

### 3.1 IRC-строка

```
@badge-info=subscriber/12;badges=moderator/1,subscriber/12;color=#FF0000;
display-name=User;emotes=25:0-4;flags=;id=...;mod=1;room-id=123;subscriber=1;
tmi-sent-ts=1700000000000;turbo=0;user-id=456;user-type=mod
:user!user@user.tmi.twitch.tv PRIVMSG #channel :Kappa hello
```

### 3.2 Теги, которые нужны

| Тег | Что даёт |
|---|---|
| `display-name` | Отображаемое имя (может отличаться от login) |
| `color` | Цвет ника; пусто = нет цвета |
| `badges` | Список бейджей `set/version` |
| `badge-info` | Доп. инфа: месяцы подписки |
| `emotes` | Позиции Twitch-эмоутов `id:start-end,...` |
| `bits` | Сколько бит в сообщении |
| `id` | ID сообщения (для delete/reply) |
| `room-id` | ID канала |
| `user-id` | ID автора |
| `tmi-sent-ts` | Метка времени сервера (ms) |
| `mod`, `subscriber`, `turbo`, `user-type` | Роли |
| `first-msg` | Первое сообщение пользователя в канале |
| `returning-chatter` | Вернувшийся чаттер |
| `reply-parent-msg-id`, `reply-parent-user-id`, `reply-parent-user-login`, `reply-parent-display-name`, `reply-parent-msg-body` | Reply-контекст |
| `flags` | Доп. флаги сообщения |
| `source-*` | Данные shared chat (канал-источник, бейджи, сообщение) |
| `pinned-chat-paid-*` | Hype Chat: amount/currency/exponent/level/is-system-message |
| `msg-id`, `msg-param-*` | Тип USERNOTICE и параметры |
| `target-msg-id` | ID удаляемого сообщения (CLEARMSG) |
| `login`, `target-user-id` | Для банов/таймаутов |

### 3.3 Роли и статусы пользователя

| Роль | Как определить |
|---|---|
| Broadcaster | `badges` содержит `broadcaster/1`, `room-id == user-id` |
| Moderator | `mod=1`, бейдж `moderator` |
| Lead moderator | бейдж `lead_moderator` (проверить имя set) |
| VIP | бейдж `vip` |
| Subscriber | `subscriber=1` + бейдж `subscriber/<months>` |
| Founder | бейдж `founder` |
| Prime | бейдж `premium` |
| Turbo | `turbo=1` / бейдж `turbo` |
| Staff/Admin | бейджи `staff`, `admin` |
| Bot | `user-type`? или бейдж; у FFZ — `bot` |
| Restricted/Monitored | флаги/события AutoMod |
| Returning chatter | тег `returning-chatter` |

Не полагаться на `user-type` как на единственный источник: он неполный и менялся.

---

## 4. Типы сообщений и событий

### 4.1 IRC-команды

| Команда | Что значит |
|---|---|
| `PRIVMSG` | Обычное сообщение в канал |
| `WHISPER` | Личное сообщение (формат зависит от Twitch; проверить) |
| `USERNOTICE` | Событие: sub, resub, gift, raid, announcement, watch streak, bits badge, reward и др. |
| `NOTICE` | Системное уведомление/ошибка (`msg-id=...`) |
| `CLEARCHAT` | Очистка чата или бан/таймаут пользователя |
| `CLEARMSG` | Удаление одного сообщения (`target-msg-id`) |
| `ROOMSTATE` | Состояние комнаты: emote-only, slow, subs-only, r9k, followers-only |
| `USERSTATE` | Состояние текущего пользователя в канале |
| `GLOBALUSERSTATE` | Состояние аккаунта |
| `HOSTTARGET` | Host/raid-подобное событие (устаревает) |
| `RECONNECT` | Сервер просит переподключиться |
| `PING` | Keepalive |
| `001`, `002`, … | Приветствие/служебные ответы |

### 4.2 `USERNOTICE` msg-id

Типовые (список меняется, проверять по факту):
- `sub`, `resub`, `subgift`, `submysterygift`, `giftpaidupgrade`, `anongiftpaidupgrade`
- `raid`
- `announcement` (+ `msg-param-color`)
- `bitsbadgetier`
- `watchstreak` (watch streak)
- `rewardgift` / channel points (точный msg-id уточнить)
- `hype_chat` / `pinned-chat-paid-*` (Hype Chat)
- `sharedchatnotice`? (shared chat system notice — уточнить)

### 4.3 Флаги сообщений в модели freerino

```ts
interface MessageFlags {
  action: boolean;          // /me
  automod: boolean;
  cheer: boolean;
  firstMessage: boolean;
  highlighted: boolean;
  pointsRedeemed: boolean;
  reply: boolean;
  restricted: boolean;
  monitored: boolean;
  rewardMessage: boolean;
  shared: boolean;
  subMessage: boolean;
  systemMessage: boolean;
  whisper: boolean;
  similar: boolean;
  watchStreak: boolean;
}
```

Эти флаги — основа фильтров (`flags.*`), поиска (`is:`) и хайлайтов.

---

## 5. Reply-треды

- Reply задаётся тегами `reply-parent-*`; в сообщении показывается строка «Replying to @user: text».
- `reply-parent-msg-id` позволяет открыть тред и ответить в него.
- Тред — не отдельный канал; это группировка сообщений по корневому ID.
- Подсветка: сообщения в треде, где пользователь участвовал, и ответы ему — отдельный тип хайлайта (`Participated Reply Threads`).
- Настройки: скрывать reply-контекст, убирать mention из текста, показывать кнопку Reply.
- Auto-subscribe на тред при участии (настройка).

---

## 6. Shared Chat

Twitch позволяет двум каналам объединить чат. Что меняется:

- Сообщения приходят с тегами `source-*`: канал-источник, его бейджи, display name.
- В одном сплите видны сообщения обоих каналов; часть системных сообщений скрывается, чтобы не путать.
- Бейджи и модераторские права — от канала-источника.
- Фильтр/поиск: `flags.shared`, `is:shared`.
- Хайлайт одного и того же сообщения не должен срабатывать дважды, если открыты оба канала.
- Настройка `sharedChatAlwaysShowBadge`, интервал refresh сессии.
- Модерация: действия применяются к каналу-источнику; UI должен показывать, куда именно.

---

## 7. Подписки, биты, рейды, прочие события

| Событие | Что показывать |
|---|---|
| Sub / Resub | Заголовок, тир, месяцы, streak, сообщение пользователя |
| Gift sub / mystery gift | Кто подарил, сколько, кому (анонимность) |
| Gift upgrade | Апгрейд подарочной подписки |
| Prime | Prime-подписка |
| Founder | Бейдж основателя |
| Bits / Cheer | Сумма, бит-эмоуты, tier-апгрейд |
| Raid | Кто рейдит, сколько зрителей |
| Announcement | Цвет, заголовок, текст |
| Watch streak | Стрик просмотра, сообщение |
| Hype Chat | Сумма, длительность, pinned |
| Channel points | Reward title/cost/id, highlighted message |
| Power-up | Gigantify emote, message effects, on-screen celebration |
| Poll / Prediction | Статус, варианты, проценты, победитель |
| Shoutout | Кто кому, текст |
| Warning | Предупреждение модератора |
| Shield mode | Вкл/выкл |
| Stream online/offline | Live-статус, title, game |

---

## 8. Модерация

### 8.1 Действия

| Действие | Команда | Право |
|---|---|---|
| Ban | `/ban user [reason]` | moderator |
| Timeout | `/timeout user <sec> [reason]` | moderator |
| Unban | `/unban user` | moderator |
| Untimeout | `/untimeout user` | moderator |
| Delete message | `/delete <msg-id>` | moderator |
| Clear chat | `/clear` | moderator |
| Emote-only | `/emoteonly`, `/emoteonlyoff` | moderator |
| Sub-only | `/subscribers`, `/subscribersoff` | moderator |
| Slow | `/slow [sec]`, `/slowoff` | moderator |
| R9K | `/r9kbeta`, `/r9kbetaoff` | moderator |
| Followers-only | `/followers [min]`, `/followersoff` | moderator |
| Mod/unmod | `/mod`, `/unmod` | broadcaster |
| VIP/unVIP | `/vip`, `/unvip` | broadcaster |
| Announce | `/announce[color]` | moderator |
| Warn | `/warn user reason` | moderator |
| Monitor/restrict | `/monitor`, `/restrict` | moderator |
| Shield | `/shield`, `/shieldoff` | broadcaster |
| Raid | `/raid channel` | broadcaster |
| Marker | `/marker` | editor |
| Clip | `/clip` | любой |
| Poll | `/poll ...` | broadcaster |
| Prediction | `/prediction ...` | broadcaster |
| Title/game | `/settitle`, `/setgame` | broadcaster |

### 8.2 UI модерации

- Кнопки под сообщением/в usercard: ban, timeout (набор длительностей), delete, unban, mod, vip, warn.
- Mod mode: показывать кнопки и служебные сообщения, даже если они скрыты в обычном режиме.
- Timeout-кнопки: 8 настраиваемых длительностей.
- Кастомные кнопки: иконка + команда с плейсхолдерами `{user.name}`, `{msg.id}`, `{msg.text}`, `{channel.name}`.
- AutoMod: сообщения «на проверке», permitted/blocked, цвет, скрытие blocked term текста в Streamer Mode.
- Viewer list: категории, счётчики, кнопка «открыть чат».
- Логи модерации: локальные, с таймстампом и каналом.

### 8.3 Права

- Права вычисляются по бейджам + ответам Helix (moderators/vips), а не только по `mod=1`.
- Broadcaster всегда может всё в своём канале.
- Lead moderator — отдельный бейдж, учитывать в проверках.
- В shared chat права — от канала-источника.

---

## 9. Usercard (карточка пользователя)

Что показывать:

- Аватар, display name, login, цвет.
- Бейджи.
- Pronouns (внешний провайдер, опционально).
- Followage (сколько дней подписан на канал) и subage (сколько месяцев саба).
- Дата создания аккаунта.
- Recent messages (последние сообщения в канале) — из Recent Messages API или локальной БД.
- Заметки (Markdown), локальные.
- Кнопки: whisper, mention, reply, copy name/login/id, open profile, ban/timeout/unban, mod/unmod, vip/unvip, block/unblock.
- Pin, resize, drag, авто-закрытие.
- Streamer Mode: скрывать аватар/заметки/ники.

Ограничения:
- Recent Messages API отдаёт не всё и не всегда; показывать ошибку/пустое состояние.
- Followage/subage требуют scope и могут быть недоступны для чужого канала.
- Не хранить чужие персональные данные дольше, чем нужно.

---

## 10. Команды

### 10.1 Клиентские (обрабатывает freerino)

`/ban`, `/timeout`, `/unban`, `/untimeout`, `/delete`, `/clear`, `/emoteonly`, `/emoteonlyoff`, `/subscribers`, `/subscribersoff`, `/slow`, `/slowoff`, `/r9kbeta`, `/r9kbetaoff`, `/followers`, `/followersoff`, `/mod`, `/unmod`, `/vip`, `/unvip`, `/announce`, `/warn`, `/shoutout`, `/monitor`, `/unmonitor`, `/restrict`, `/unrestrict`, `/shield`, `/shieldoff`, `/raid`, `/unraid`, `/marker`, `/clip`, `/poll`, `/cancelpoll`, `/endpoll`, `/prediction`, `/cancelprediction`, `/lockprediction`, `/completeprediction`, `/settitle`, `/setgame`, `/requests`, `/lowtrust`, `/banid`, `/block`, `/unblock`, `/chatters`, `/uptime`, `/user`, `/usercard`, `/w`, `/r`, `/popout`, `/popup`, `/streamlink`, `/openurl`, `/copy`, `/raw`, `/clearmessages`, `/watch`, `/unwatch`, `/debug-args`, `/fakemsg` (debug).

### 10.2 Twitch-команды (уходят на сервер)

`/me`, `/action`, `/announce`, `/ban`, `/unban`, `/timeout`, `/untimeout`, `/delete`, `/clear`, `/emoteonly`, `/subscribers`, `/slow`, `/r9kbeta`, `/followers`, `/mod`, `/unmod`, `/vip`, `/unvip`, `/raid`, `/unraid`, `/host`, `/unhost`, `/color`, `/disconnect`, `/help`, `/mods`, `/vips`, `/w`, `/r`, `/whisper`, `/user`, `/clip`, `/marker`, `/poll`, `/prediction`, `/settitle`, `/setgame`, `/commercial`, `/shoutout`, `/warn`, `/monitor`, `/restrict`, `/shield`.

### 10.3 Кастомные команды

- Триггер (с `/` или без), текст, плейсхолдеры.
- Хранятся в `commands.json`, бэкапы.
- Выполнение из инпута, из контекстного меню сообщения, по хоткею.
- Дубликаты триггеров — предупреждение.
- Опасные команды (ban/timeout) не должны выполняться случайно: подтверждение или явная настройка.

---

## 11. Стрим-метаданные и live-статус

- Title, game, viewers, uptime, live/offline.
- Источники: Helix `/streams`, `/channels`, EventSub `stream.online/offline`, `channel.update`.
- Live-уведомления: тост, звук, клик → канал/плеер; suppress при старте; title в тосте.
- Follower-only duration в хедере.
- Не поллить слишком часто: батчить каналы, кэшировать 30–60 с, использовать EventSub где можно.

---

## 12. Viewer list и чаттеры

- Список зрителей канала (Helix `chatters` + IRC membership, если доступно).
- Счётчик чаттеров, группировка по ролям.
- `/chatters` — количество.
- Права: модератор/broadcaster; иначе кнопку скрывать.
- Ограничения: список не гарантирует «всех» и может отставать.

---

## 13. Ошибки и краевые случаи

| Ситуация | Поведение |
|---|---|
| Токен истёк | refresh; если не вышло — разлогинить, показать «войти снова» |
| Нет прав на действие | скрыть кнопку/команду; если нажали — понятная ошибка |
| Канал забанил аккаунт | сообщение «you are banned», ссылка на reconnect/разбан |
| Канал не существует | ошибка JOIN, не ретраить бесконечно |
| Rate limit | очередь, индикатор, не терять текст |
| Сообщение удалено | пометить, не удалять из истории мгновенно |
| Пользователь сменил ник | обновить display name, не ломать mention-хайлайты |
| Shared chat | не дублировать сообщения/хайлайты |
| 7TV/BTTV упали | чат работает, эмоуты — текстом/из кэша |
| Twitch API 500 | retry с backoff, показать статус |

---

## 14. Что проверить экспериментально (для комнаты А)

- Точные лимиты JOIN/PRIVMSG/whisper на 2026 год.
- Формат whisper-сообщений и права.
- Точные имена `msg-id` для watch streak, channel points, shared chat, hype chat.
- Порядок бейджей и приоритет источников.
- Поведение `emotes`-тега с эмодзи/UTF-16.
- Какие поля реально приходят в shared chat.
- Какие scope нужны для каждого действия (через Twitch CLI).
- Ограничения Recent Messages API.

Эти пункты — не «дырки в знаниях», а задачи для приёмочных тестов: их нельзя проектировать по памяти.
