# freerino-community

Self-hosted backend для freerino: заменяет серверные функции Chatterino+ (общие paints и
общие списки банов) собственной реализацией. Один процесс, один файл SQLite, никаких
npm-зависимостей и внешних сервисов кроме проверки Twitch-токена.

- Runtime: [Bun](https://bun.sh) 1.1+ (проверено на 1.4.4), `Bun.serve` + `bun:sqlite`.
- Порт по умолчанию: `3125`.
- База: `community/data/community.db` (создаётся автоматически).
- CORS: `http://localhost:3124`, `http://127.0.0.1:3124`, `https://www.twitch.tv`.

## Запуск

```bash
cd community
bun run start
```

Или без package.json:

```bash
bun run community/server.ts
```

Сервер создаст каталог `data/`, файл `community.db`, таблицы и индексы при первом старте.
Готовность проверяется через `GET /api/health`.

### Переменные окружения

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `PORT` | `3125` | HTTP-порт. Некорректное значение игнорируется. |
| `FREERINO_COMMUNITY_DATA` | `<community>/data` | Каталог для `community.db`. Если значение оканчивается на `.db`, `.sqlite` или `.sqlite3`, оно воспринимается как путь к самому файлу БД. |

```bash
PORT=8080 FREERINO_COMMUNITY_DATA=/var/lib/freerino-community bun run start
# база: /var/lib/freerino-community/community.db

PORT=8080 FREERINO_COMMUNITY_DATA=/var/lib/freerino-community/custom.db bun run start
# база: /var/lib/freerino-community/custom.db
```

## Аутентификация

Чтение (`GET`) публичное. Изменяющие запросы (`POST`, `DELETE`) требуют заголовок:

```
Authorization: Bearer <twitch OAuth access token>
```

Токен — обычный Twitch OAuth access token (тот же, что использует клиент для чата).
Сервер проверяет его через `https://id.twitch.tv/oauth2/validate` и берёт оттуда
`login`, `user_id` и `scopes`. Результат кэшируется на 5 минут (или меньше, если срок
жизни токена истекает раньше). Токен не записывается в БД и не попадает в логи.

Особые scopes не нужны: достаточно любого валидного токена. При этом сервер не проверяет,
какому приложению выдан токен, — см. «Модель доверия».

Ошибки аутентификации:

- `401 unauthorized` — нет заголовка или он не в формате `Bearer <token>`;
- `401 invalid_token` — Twitch отклонил токен;
- `502 auth_unavailable` — Twitch недоступен или вернул неожиданный ответ.

## API

Базовый URL: `http://localhost:3125`. Все ответы — JSON. Формат ошибки:

```json
{ "error": "invalid_colors", "message": "colors must be an array of 2-4 hex strings" }
```

### `GET /api/health`

```bash
curl -s http://localhost:3125/api/health
```

```json
{ "ok": true, "service": "freerino-community" }
```

### Paints

Paint — это градиент для ника: 2–4 цвета `#RRGGBB` и угол `0..360`. Один paint на login;
login определяется токеном, подставить чужой нельзя.

#### `GET /api/paints`

Все включённые paints, публично.

```bash
curl -s http://localhost:3125/api/paints
```

```json
{
  "paints": [
    {
      "login": "someuser",
      "colors": ["#FF0000", "#00FF00", "#0000FF"],
      "angle": 45,
      "updatedAt": "2026-12-01T20:15:00.000Z"
    }
  ]
}
```

#### `GET /api/paints/:login`

Один paint. Если paint нет — `404 paint_not_found`.

```bash
curl -s http://localhost:3125/api/paints/someuser
```

```json
{
  "login": "someuser",
  "colors": ["#FF0000", "#00FF00"],
  "angle": 90,
  "updatedAt": "2026-12-01T20:15:00.000Z"
}
```

#### `POST /api/paints`

Создать или обновить paint своего login. Цвета нормализуются в верхний регистр.

```bash
curl -s -X POST http://localhost:3125/api/paints \
  -H "Authorization: Bearer $TWITCH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"colors":["#ff0000","#00ff00","#0000ff"],"angle":45}'
```

```json
{
  "ok": true,
  "paint": {
    "login": "someuser",
    "colors": ["#FF0000", "#00FF00", "#0000FF"],
    "angle": 45,
    "updatedAt": "2026-12-01T20:15:00.000Z"
  }
}
```

Валидация: `colors` — массив из 2–4 строк `#RRGGBB`; `angle` — конечное число `0..360`.
Иначе `400 invalid_colors` / `400 invalid_angle`.

#### `DELETE /api/paints`

Удалить paint своего login.

```bash
curl -s -X DELETE http://localhost:3125/api/paints \
  -H "Authorization: Bearer $TWITCH_TOKEN"
```

```json
{ "ok": true }
```

Если paint не было — `404 paint_not_found`.

### Shared bans

Бан привязан к каналу (`scope: "channel"`) или действует глобально (`scope: "global"`,
хранится с `channel: "*"`). Уникальность: `(channel, targetLogin, scope)`; повторный
`POST` обновляет `reason`/`targetUserId`, сохраняет исходные `createdBy`/`createdAt` и снова
включает запись (`active = 1`).

#### `GET /api/shared-bans`

Активные баны. Без `channel` — все. С `channel=login` — только баны этого канала
(глобальные баны хранятся с `channel: "*"`; их можно получить через `?channel=*` или без
фильтра). `GET /api/shared-bans/check` при проверке учитывает и глобальные баны.

```bash
curl -s "http://localhost:3125/api/shared-bans"
curl -s "http://localhost:3125/api/shared-bans?channel=somechannel"
```

```json
{
  "bans": [
    {
      "id": 1,
      "channel": "somechannel",
      "targetLogin": "baduser",
      "targetUserId": "123456789",
      "reason": "spam",
      "createdBy": "moderator_login",
      "createdAt": "2026-12-01T20:20:00.000Z",
      "scope": "channel"
    }
  ]
}
```

`targetUserId` может быть `null`. `reason` — строка (возможно пустая).

#### `POST /api/shared-bans`

Создать или обновить бан. Требуется авторизация. `channel` — логин канала; для
`scope: "global"` можно передать `*` (сервер всё равно нормализует глобальный бан в `*`).
`targetLogin` — логин нарушителя. `targetUserId` — необязательные цифры. `reason` —
необязательная строка до 300 символов. `scope` обязателен.

```bash
# бан в канале
curl -s -X POST http://localhost:3125/api/shared-bans \
  -H "Authorization: Bearer $TWITCH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "channel": "somechannel",
    "targetLogin": "baduser",
    "targetUserId": "123456789",
    "reason": "spam",
    "scope": "channel"
  }'

# глобальный бан
curl -s -X POST http://localhost:3125/api/shared-bans \
  -H "Authorization: Bearer $TWITCH_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"channel":"*","targetLogin":"baduser","reason":"global spam","scope":"global"}'
```

```json
{
  "ok": true,
  "ban": {
    "id": 1,
    "channel": "somechannel",
    "targetLogin": "baduser",
    "targetUserId": "123456789",
    "reason": "spam",
    "createdBy": "moderator_login",
    "createdAt": "2026-12-01T20:20:00.000Z",
    "scope": "channel"
  }
}
```

Валидация: логины (`channel`, `targetLogin`) — `/^[a-z0-9_]{1,25}$/`; `reason` — до 300
символов, управляющие символы заменяются пробелами; `targetUserId` — цифры до 25 символов.

#### `DELETE /api/shared-bans/:id`

Удалить (деактивировать) бан. Разрешено создателю бана или пользователю, чей login совпадает
с `channel` записи (для глобального бана `channel = "*"`, поэтому им может только создатель).
Иначе `403 forbidden`. Если записи нет — `404 ban_not_found`.

```bash
curl -s -X DELETE http://localhost:3125/api/shared-bans/1 \
  -H "Authorization: Bearer $TWITCH_TOKEN"
```

```json
{ "ok": true }
```

Запись не стирается физически: выставляется `active = 0`, чтобы сохранить историю. Все
чтения отдают только активные баны; повторный `POST` с теми же `(channel, targetLogin,
scope)` снова включает запись.

#### `GET /api/shared-bans/check`

Проверка для клиента: забанен ли логин в канале (учитываются и глобальные баны).

```bash
curl -s "http://localhost:3125/api/shared-bans/check?channel=somechannel&login=baduser"
```

```json
{ "banned": true, "ban": { "id": 1, "channel": "somechannel", "targetLogin": "baduser", "targetUserId": "123456789", "reason": "spam", "createdBy": "moderator_login", "createdAt": "2026-12-01T20:20:00.000Z", "scope": "channel" } }
```

Если бана нет:

```json
{ "banned": false }
```

## Коды ошибок

| Код | Когда |
| --- | --- |
| `400` | битый JSON, неверные `colors`/`angle`/логины/`scope`/`reason`/`id` |
| `401` | нет токена, он неверного формата или Twitch его отклонил |
| `403` | попытка удалить чужой бан без прав |
| `404` | неизвестный маршрут, нет paint или бана |
| `405` | метод не поддерживается для маршрута (заголовок `Allow`) |
| `500` | внутренняя ошибка |
| `502` | Twitch token validation недоступен |

Тело ошибки всегда `{ "error": "<code>", "message": "<text>" }`.

## Модель доверия и ограничения

Это **community-сервер для self-hosted развёртывания**, а не глобальная сеть и не
официальный сервис Twitch.

- **Любой валидный Twitch-токен может писать.** Проверяется только то, что токен выдан
  Twitch и ещё жив. Не проверяются scopes, client_id приложения, роли и принадлежность
  канала пользователю.
- **Paints**: сервер берёт login из токена. Чужой paint создать, изменить или удалить
  нельзя.
- **Баны**: любой аутентифицированный пользователь может создать или перезаписать бан для
  любого канала, включая глобальный `*`. Удалить бан может его создатель или пользователь,
  чей login совпадает с `channel`. Владение каналом не доказывается: для этого понадобился
  бы Twitch Helix и `Client-Id`, чего этот сервер сознательно не делает. Если список банов
  должен быть доверенным, ставьте сервер за собственный reverse proxy с авторизацией или
  ограничьте доступ к `POST /api/shared-bans`.
- **CORS — не защита.** Заголовки нужны только браузеру. Любой не-браузерный клиент может
  обращаться к API с любого адреса, если порт доступен.
- **Нет rate limiting, пагинации, ролей и модерации содержимого.** `reason` — обычный
  текст; клиент обязан экранировать его при отображении. Для публичного развёртывания
  добавьте rate limit и reverse proxy.
- **SQLite — один узел.** WAL включён, но несколько процессов на одну базу не
  поддерживаются как кластер. Для бэкапа остановите сервер и скопируйте `community.db`
  (или хотя бы `.db`, `-wal`, `-shm` вместе).
- **Глобальный бан** нормализуется в `channel = "*"`. `GET /api/shared-bans?channel=login`
  возвращает только баны этого канала, `?channel=*` — глобальные, без фильтра — всё.
  `GET /api/shared-bans/check` учитывает глобальные баны для любого канала.
- **Ограничения полей**: `colors` — 2–4 цвета `#RRGGBB`; `angle` — `0..360`; `reason` —
  до 300 символов; `targetUserId` — цифры до 25 символов; логины — `a-z`, `0-9`, `_`,
  до 25 символов.
- **Внешняя зависимость**: `id.twitch.tv` нужен только для проверки токена. Если Twitch
  недоступен, чтения работают, а авторизованные операции отвечают `502`.

## Схема БД

Создаётся автоматически при старте (`CREATE TABLE IF NOT EXISTS`).

`paints`

| Колонка | Тип | Смысл |
| --- | --- | --- |
| `login` | TEXT PK | Twitch-логин |
| `colors` | TEXT | JSON-массив `#RRGGBB` |
| `angle` | REAL | угол градиента |
| `enabled` | INTEGER | `1` — отдавать в API |
| `updated_at` | TEXT | ISO-время обновления |

`shared_bans`

| Колонка | Тип | Смысл |
| --- | --- | --- |
| `id` | INTEGER PK AUTOINCREMENT | идентификатор |
| `channel` | TEXT | логин канала или `*` |
| `target_login` | TEXT | логин забаненного |
| `target_user_id` | TEXT NULL | Twitch user id, если известен |
| `reason` | TEXT | причина (до 300 символов) |
| `created_by` | TEXT | login автора |
| `created_at` | TEXT | ISO-время |
| `scope` | TEXT | `channel` или `global` |
| `active` | INTEGER | `1` — активен, `0` — удалён |

Уникальный ключ: `(channel, target_login, scope)`.

## Kick read-only

В `community/kick/` лежит самостоятельный мост к публичному Kick-чату:

```bash
cd community/kick
KICK_CHANNEL=xqc bun run probe.ts
```

`kick.ts` умеет `resolveKickChannel()` и `connectKickChat()`: guest JWT из
`https://web.kick.com/api/v1/realtime/auth/connection`, Centrifugo
`wss://realtime.us-west-2.platform.kick.com/connection/websocket`, подписка
`chatrooms.<chatroomId>.v2`. Это **read-only**; отправка и модерация требуют Kick OAuth.
Подробности и ограничения — `community/kick/README.md`.
