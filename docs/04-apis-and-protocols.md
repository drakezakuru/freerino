# 04. API и протоколы

Здесь — конкретика: куда ходить, что приходит, какие лимиты. Всё, что помечено «проверить», должно быть подтверждено комнатой А через официальную документацию/Twitch CLI и зафиксировано в спеке.

---

## 1. Авторизация Twitch

### 1.1 Поток для десктопа

```
Пользователь → freerino → браузер → Twitch OAuth (authorize)
                                  ↓ redirect с code
freerino ← code ← loopback (127.0.0.1:random)
freerino → POST https://id.twitch.tv/oauth2/token
           client_id, code, grant_type=authorization_code,
           redirect_uri, code_verifier (PKCE)
← access_token, refresh_token, expires_in, scope[]
```

- `client_id` — публичный, хранится в приложении.
- `client_secret` — **нельзя** хранить в десктопном приложении.
- PKCE: `code_challenge = BASE64URL(SHA256(code_verifier))`, `code_challenge_method=S256`.
- Refresh: `POST /oauth2/token` с `grant_type=refresh_token`, `refresh_token`, `client_id`.
- Validate: `GET https://id.twitch.tv/oauth2/validate` (или локально по `expires_at`).
- Revoke: `POST /oauth2/revoke`.

### 1.2 Scopes по фичам (проверить актуальные имена)

| Фича | Scopes |
|---|---|
| Чтение чата | `chat:read` |
| Отправка сообщений | `chat:edit` |
| Whispers | `whispers:read`, `whispers:edit` |
| Баны/таймауты | `moderator:manage:banned_users` |
| Удаление сообщений/clear | `moderator:manage:chat_messages` |
| Режимы чата | `moderator:manage:chat_settings` |
| Announcements | `moderator:manage:announcements` |
| Shoutout | `moderator:manage:shoutouts` |
| Viewer list | `moderator:read:chatters` |
| Модераторы/VIP | `moderator:read:moderators`, `moderator:read:vips` (и manage-аналоги) |
| AutoMod | `moderator:read:automod_settings`, `moderator:manage:automod_settings` |
| Blocked terms | `moderator:read:blocked_terms`, `moderator:manage:blocked_terms` |
| Suspicious users | `moderator:read:suspicious_users`, `moderator:manage:suspicious_users` |
| Unban requests | `moderator:read:unban_requests`, `moderator:manage:unban_requests` |
| Title/game | `channel:manage:broadcast` |
| Polls | `channel:read:polls`, `channel:manage:polls` |
| Predictions | `channel:read:predictions`, `channel:manage:predictions` |
| Channel points | `channel:read:redemptions`, `channel:manage:redemptions` |
| Подписки канала | `channel:read:subscriptions` |
| Hype Train | `channel:read:hype_train` |
| Clips | `clips:edit` |
| Блокировки | `user:read:blocked_users`, `user:manage:blocked_users` |
| Подписки пользователя | `user:read:subscriptions` |
| Followage | `user:read:follows` |
| EventSub chat | `user:read:chat`, `user:write:chat` |
| EventSub follows | `moderator:read:followers` |

Правило: запрашивать минимальный набор; повышать права по мере включения фич; объяснять пользователю, зачем.

---

## 2. Twitch IRC

- URL: `wss://irc-ws.chat.twitch.tv:443`.
- Первые строки:
  ```
  CAP REQ :twitch.tv/tags twitch.tv/commands twitch.tv/membership
  PASS oauth:<token>
  NICK <login>
  ```
- Ответы: `:tmi.twitch.tv CAP * ACK :...`, `:tmi.twitch.tv 001 <login> :Welcome...`, `@... :tmi.twitch.tv GLOBALUSERSTATE`.
- JOIN: `JOIN #channel`; PART: `PART #channel`.
- Сообщение: `PRIVMSG #channel :text`.
- PING: `PING :tmi.twitch.tv` → `PONG :tmi.twitch.tv`.
- Реконнект: `RECONNECT` → закрыть и подключиться заново.
- Ограничения: 20 JOIN/10s, 20 сообщений/30s (моды ~100/30s), whisper-лимиты.

**Важно:** IRC не даёт историю. Для «Recent messages» используется отдельный сервис (см. §7).

---

## 3. Helix API

База: `https://api.twitch.tv/helix`. Заголовки: `Authorization: Bearer <token>`, `Client-Id: <client_id>`.

| Задача | Endpoint |
|---|---|
| Профиль текущего | `GET /users` |
| Профиль по login/id | `GET /users?login=...` / `?id=...` |
| Канал (title/game) | `GET /channels?broadcaster_id=...` |
| Стрим | `GET /streams?user_login=...` / `?user_id=...` |
| Поиск категорий | `GET /search/categories?query=...` |
| Глобальные эмоуты | `GET /chat/emotes/global` |
| Эмоуты канала | `GET /chat/emotes?broadcaster_id=...` |
| Набор эмоутов | `GET /chat/emotes/set?emote_set_id=...` |
| Глобальные бейджи | `GET /chat/badges/global` |
| Бейджи канала | `GET /chat/badges?broadcaster_id=...` |
| Отправить сообщение | `POST /chat/messages` (новый API) |
| Announcement | `POST /chat/announcements` |
| Clear chat | `DELETE /chat/clear` |
| Ban/timeout | `POST /moderation/bans` |
| Unban/untimeout | `DELETE /moderation/bans` |
| Удалить сообщение | `DELETE /moderation/chat` |
| Режимы чата | `GET/PUT /chat/settings` |
| Модераторы | `GET /moderation/moderators`, `POST/DELETE` |
| VIP | `GET /channels/vips`, `POST/DELETE` |
| Чаттеры | `GET /chat/chatters` |
| AutoMod settings | `GET/PUT /moderation/automod/settings` |
| Blocked terms | `GET/POST/DELETE /moderation/blocked_terms` |
| Suspicious users | `GET /moderation/suspicious_users` |
| Unban requests | `GET /moderation/unban_requests`, `PATCH` |
| Шёпот | `POST /whispers` (проверить актуальность) |
| Followage | `GET /channels/followers?broadcaster_id=&user_id=` |
| Подписки | `GET /subscriptions?broadcaster_id=` |
| Клипы | `POST /clips`, `GET /clips` |
| Маркеры | `POST /streams/markers` |
| Polls | `POST/GET/PATCH /polls` |
| Predictions | `POST/GET/PATCH /predictions` |
| Rewards | `GET/POST/PATCH/DELETE /channel_points/custom_rewards` |
| Redemptions | `GET/PATCH /channel_points/custom_rewards/redemptions` |
| Hype Train | `GET /hypetrain/events` |
| Stream tags | `GET /streams/tags` |

Пагинация: `after`/`before` + `pagination.cursor`. Лимиты: 800 запросов/мин на client_id (общий bucket), отдельные лимиты у endpoint'ов. Кэшировать агрессивно.

---

## 4. EventSub

### 4.1 WebSocket

1. `GET https://api.twitch.tv/helix/eventsub/subscriptions` — список.
2. Подключиться к `wss://eventsub.wss.twitch.tv/ws` (или URL из ответа).
3. Получить `session_welcome` → `session.id`.
4. `POST /eventsub/subscriptions` с `type`, `version`, `condition`, `transport={method:"websocket", session_id}`.
5. Держать keepalive; при `session_reconnect` — переподключиться на новый URL.
6. Лимит подписок на соединение (проверить; обычно 300).

### 4.2 События, которые нужны

| Область | События |
|---|---|
| Чат | `channel.chat.message`, `channel.chat.notification`, `channel.chat.clear`, `channel.chat.clear_user_messages`, `channel.chat.message_delete`, `channel.chat_settings.update` |
| AutoMod | `channel.chat.user_message_hold`, `channel.chat.user_message_update`, `channel.moderate` (v2) |
| Follow/sub | `channel.follow`, `channel.subscribe`, `channel.subscription.end`, `channel.subscription.gift`, `channel.subscription.message` |
| Bits | `channel.cheer` |
| Raid | `channel.raid` |
| Модерация | `channel.ban`, `channel.unban`, `channel.moderator.add`, `channel.moderator.remove` |
| VIP | `channel.vip.add`, `channel.vip.remove` |
| Баллы | `channel.channel_points_custom_reward_redemption.add/update`, `channel.channel_points_automatic_reward_redemption.add` |
| Опросы | `channel.poll.begin/progress/end` |
| Предикты | `channel.prediction.begin/progress/lock/end` |
| Hype Train | `channel.hype_train.begin/progress/end` |
| Shoutout | `channel.shoutout.create`, `channel.shoutout.receive` |
| Shield | `channel.shield_mode.begin/end` |
| Suspicious | `channel.suspicious_user.message/update` |
| Unban requests | `channel.unban_request.create/resolve` |
| Стрим | `stream.online`, `stream.offline`, `channel.update` |
| Прочее | `user.update`, `channel.goal.*`, `channel.ad_break.begin` |

Условия (`condition`) зависят от типа: `broadcaster_user_id`, `user_id`, `moderator_user_id`, `to_broadcaster_user_id` и т.д. Точные поля — в документации EventSub.

### 4.3 PubSub

Старый транспорт. Chatterino исторически использовал его для некоторых событий. Для freerino **не нужен**: всё, что можно, берём через EventSub. Если EventSub не покрывает фичу — фиксируем исключение в спеке.

---

## 5. Эмоуты: провайдеры

| Провайдер | Endpoint | Ответ | CDN |
|---|---|---|---|
| Twitch global | `GET /helix/chat/emotes/global` | `data[]` с `images` | `static-cdn.jtvnw.net/emoticons/v2/{id}/default/dark/{size}` |
| Twitch channel | `GET /helix/chat/emotes?broadcaster_id=` | `data[]`, `template` | то же |
| BTTV global | `https://api.betterttv.net/3/cached/emotes/global` | массив | `cdn.betterttv.net/emote/{id}/{1x,2x,3x}` |
| BTTV channel | `https://api.betterttv.net/3/cached/users/twitch/{id}` | `channelEmotes`, `sharedEmotes` | то же |
| FFZ global | `https://api.frankerfacez.com/v1/set/global` | `sets` | `cdn.frankerfacez.com` |
| FFZ channel | `https://api.frankerfacez.com/v1/room/id/{id}` | `sets` | то же |
| 7TV global | `https://7tv.io/v3/emote-sets/global` | `emotes[]` | `cdn.7tv.app/emote/{id}/{size}.{webp,avif}` |
| 7TV channel | `https://7tv.io/v3/users/twitch/{id}` | `emote_set.emotes[]` | то же |

Live:
- BTTV: `wss://sockets.betterttv.net/ws`.
- 7TV: `wss://events.7tv.io/v3`.
- FFZ: live-обновлений нет.

Кэш:
- метаданные — память + диск (JSON), TTL 1–24 ч;
- картинки — диск LRU, max size настраиваемый;
- ETag/If-None-Match, если провайдер поддерживает;
- fallback на последний снимок при ошибке.

---

## 6. Бейджи

| Источник | Endpoint |
|---|---|
| Twitch global | `GET /helix/chat/badges/global` |
| Twitch channel | `GET /helix/chat/badges?broadcaster_id=` |
| FFZ | `https://api.frankerfacez.com/v1/badges` + данные комнаты |
| 7TV | косметика в `/v3/users/twitch/{id}` |
| BTTV Pro | данные пользователя BTTV (проверить) |
| Chatterino | `https://api.chatterino.com/badges` (не обязателен для freerino) |

Правила: кэш + локальный снимок global badges; при ошибке — старый снимок; не анимировать бейджи; не дублировать.

---

## 7. Recent Messages API

- Публичный сервис: `https://recent-messages.robotty.de/api/v2/recent-messages/{channel}?limit=100`.
- Отдаёт последние сообщения в сыром IRC-виде (с тегами), включая удаления? (проверить).
- Ограничения: не все каналы, лимит глубины, rate limit.
- Альтернатива: собственный self-hosted сервис; Chatterino умеет менять URL.
- Зачем: при входе в канал показать контекст, а не пустоту.
- В freerino: опционально + локальная SQLite-история (свои логи) для поиска.

---

## 8. Прочие источники

| Данные | Источник | Примечание |
|---|---|---|
| Pronouns | `https://pronouns.alejo.io/api/users/{login}` (проверить) | опционально, кэш |
| Link previews | свой resolver или Chatterino API `link_resolver/:url` | не зависеть от чужого API в v1 |
| Twitch emote set resolver | `api.chatterino.com` (исторически) | лучше Helix |
| Badge pages | `click_url` из Helix | если пусто — не показывать ссылку |
| Клипы | Helix clips | создание/редактирование |
| Маркеры | Helix streams/markers | editor scope |
| Погода/курсы? | нет | не нужно |

### Link resolver (свой)

Простой сервис:
1. Принимает URL.
2. Проверяет схему (http/https), запрещает localhost/private IP (SSRF).
3. Делает HEAD/GET с таймаутом, лимитом размера, User-Agent.
4. Парсит Open Graph (`og:title`, `og:description`, `og:image`), для известных доменов — кастомные парсеры.
5. Проксирует картинку (или отдаёт подписанный URL), чтобы не светить IP пользователя.
6. Кэширует ответ.

---

## 9. Twitch-расширения и браузерное расширение

- Официального «Chatterino extension» для чата нет; есть **браузерное расширение** (Firefox/Chrome), которое через **native messaging** передаёт клиенту:
  - текущий просматриваемый канал;
  - `attach`/`detach` к окну браузера (Windows);
  - координаты/размер окна, pixel ratio, fullscreen.
- Это включает `/watching` split и (на Windows) встраивание чата поверх Twitch.
- Настройки Chatterino: `attachExtensionToAnyProcess`, `additionalExtensionIDs`, `customManifestPath`, `customManifestFormat`.
- Для freerino: своё расширение + native messaging host; не использовать ID/манифест Chatterino.

---

## 10. Кэширование, лимиты, устойчивость

| Что | TTL / стратегия |
|---|---|
| Global emotes | 6–24 ч + live-обновления |
| Channel emotes | 5–30 мин + live-обновления |
| Badges global | 24 ч + локальный снимок |
| Badges channel | 1–6 ч |
| Stream info | 30–60 с |
| User profile | 1–24 ч |
| Followage/subage | 5–15 мин |
| Link previews | 1–24 ч |
| Emoji data | версия в бандле, обновление с релизом |

Общие правила:
- один HTTP-клиент с пулом соединений, таймаутами, retry (429/5xx, exponential backoff + jitter);
- уважать `Retry-After`;
- не делать N запросов на N каналов, если есть batch endpoint;
- дедуплицировать одновременные запросы (single-flight);
- circuit breaker на упавший провайдер, чтобы не тормозить чат;
- все сетевые ошибки — в лог без токенов.

---

## 11. Безопасность

- Токены — только keyring; в памяти минимизировать.
- CSP в webview: без inline-скриптов из чата, без `eval`.
- Ссылки из чата — только http/https, открывать через ОС, не в приложении.
- Картинки — из allowlist CDN; не грузить произвольные URL без прокси.
- Плагины — отдельный процесс/песочница, permissions, лимит CPU/RAM.
- Логи — без токенов и приватных сообщений (или с явным opt-in).
- Обновления — подпись, HTTPS, проверка хэша.

---

## 12. Что проверить перед реализацией

- [ ] Актуальные scopes и их названия.
- [ ] Формат `POST /chat/messages` vs старый IRC-путь.
- [ ] Полный список EventSub-событий и условий.
- [ ] Лимиты EventSub на соединение/подписки.
- [ ] Формат whisper.
- [ ] `emotes`-тег: code points vs UTF-16.
- [ ] Точные msg-id для всех USERNOTICE.
- [ ] Shared chat теги.
- [ ] Hype Chat теги.
- [ ] Лимиты Recent Messages API.
- [ ] Условия использования BTTV/FFZ/7TV для клиента.
