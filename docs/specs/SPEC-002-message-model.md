# SPEC-002. Модель сообщения

| Поле | Значение |
|---|---|
| ID | SPEC-002 |
| Версия | 0.1 (draft) |
| Приоритет | P0 |
| Автор | комната А |
| Источники | Twitch IRC docs, наблюдение чата Chatterino, публичные примеры тегов |
| Уверенность | высокая по PRIVMSG; средняя по отдельным msg-id (проверить) |

## 1. Цель

Превратить сырые события Twitch в единую модель `Message`, которую можно фильтровать, искать, хранить и рендерить. Модель не должна зависеть от IRC-строки: UI получает нормализованные данные.

## 2. Границы

Входит: PRIVMSG, USERNOTICE, NOTICE, CLEARCHAT, CLEARMSG, ROOMSTATE, USERSTATE, reply, shared chat, системные сообщения, удаления, порядок, дедупликация.

Не входит: рендер (SPEC-004), эмоуты (SPEC-003), модерация (отдельная спека).

## 3. Поля сообщения

| Поле | Тип | Обязательно | Описание |
|---|---|---|---|
| `id` | string | да | ID сообщения Twitch; для системных — синтетический |
| `channelId` | string | да | ID канала |
| `channelLogin` | string | да | login канала |
| `user` | User | да | автор (или система) |
| `text` | string | да | исходный текст без тегов |
| `spans` | Span[] | да | разметка: text/emote/emoji/link/mention |
| `timestamp` | int | да | `tmi-sent-ts` или локальное время |
| `receivedAt` | int | да | локальное время получения |
| `flags` | Flags | да | action, cheer, first, reply, shared, … |
| `reply` | Reply? | нет | контекст ответа |
| `shared` | Shared? | нет | источник shared chat |
| `reward` | Reward? | нет | баллы канала |
| `hype` | Hype? | нет | Hype Chat |
| `deleted` | bool | да | удалено |
| `deletedBy` | string? | нет | кто удалил |
| `moderation` | Moderation? | нет | бан/таймаут/clear |
| `systemType` | string? | нет | тип системного сообщения |

### 3.1 Флаги

`action`, `automod`, `cheer`, `firstMessage`, `highlighted`, `pointsRedeemed`, `reply`, `restricted`, `monitored`, `rewardMessage`, `shared`, `subMessage`, `systemMessage`, `whisper`, `similar`, `watchStreak`.

Правила:
- флаги вычисляются один раз при нормализации;
- фильтры/поиск/хайлайты используют только флаги, не пересчитывают;
- при обновлении сообщения (например, удаление) флаги не теряются.

### 3.2 Span

| Тип | Поля | Примечание |
|---|---|---|
| `text` | start, end, text | обычный текст |
| `emote` | start, end, emote | Twitch/third-party |
| `emoji` | start, end, emoji | Unicode |
| `link` | start, end, url | http/https |
| `mention` | start, end, login | `@user` |

Индексы — в Unicode code points, конец включительный. Спаны не пересекаются, покрывают весь текст или явно оставляют промежутки (текст между ними).

## 4. Входы

### 4.1 PRIVMSG

Обязательные теги: `id`, `room-id`, `user-id`, `display-name`, `tmi-sent-ts`.
Опциональные: `color`, `badges`, `badge-info`, `emotes`, `bits`, `flags`, `first-msg`, `returning-chatter`, `reply-parent-*`, `source-*`, `pinned-chat-paid-*`.

Правила:
- если `display-name` пуст — использовать login;
- если `color` пуст — «нет цвета» (не подставлять случайный);
- `emotes` может отсутствовать;
- `bits` = 0/отсутствует — не cheer;
- `first-msg=1` — флаг первого сообщения.

### 4.2 USERNOTICE

Определяется `msg-id`. Обязательные: `id`, `room-id`, `user-id` (может отсутствовать у анонимных), `tmi-sent-ts`, `msg-id`.
Параметры `msg-param-*` — в соответствующие поля.

Типы (минимум):
- sub, resub, subgift, submysterygift, giftpaidupgrade, anongiftpaidupgrade;
- raid;
- announcement (цвет);
- bitsbadgetier;
- watchstreak;
- hype chat / reward (уточнить msg-id).

Если `msg-id` неизвестен — показать как системное сообщение с текстом из `system-msg`, не терять.

### 4.3 NOTICE

- Не показывать в общем чате, кроме важных ошибок (бан, таймаут, лимит).
- Ошибки логина → статус сессии.
- Ошибки команд → сообщение в контексте команды.

### 4.4 CLEARCHAT / CLEARMSG

- `CLEARCHAT` без `target-user-id` — очистка всего чата: пометить все сообщения канала как удалённые (или скрыть, по настройке).
- `CLEARCHAT` с `target-user-id` — бан/таймаут: пометить сообщения пользователя, добавить системное сообщение.
- `CLEARMSG` с `target-msg-id` — удалить конкретное сообщение.
- Удаление не должно удалять запись из БД физически; ставить `deleted=1`, хранить `deletedBy`.

### 4.5 ROOMSTATE / USERSTATE

- `ROOMSTATE`: emote-only, slow (секунды), subs-only, r9k, followers-only (минуты).
- `USERSTATE`: права/статус текущего пользователя в канале.
- Изменения — обновлять статус канала, не создавать сообщения (кроме системного «режим изменён» — по настройке).

## 5. Reply

Условие: есть `reply-parent-msg-id`.

Поля:
- `parentId`, `parentUserId`, `parentLogin`, `parentDisplayName`, `parentText` (может быть усечён Twitch);
- флаг `reply`.

Поведение:
- в сообщении показывается строка «Replying to @user: text»;
- клик по строке — переход к родителю (если он есть в истории);
- ответ в тред — отправка с `reply-parent-msg-id`;
- если родитель удалён — показать «сообщение удалено»;
- если родителя нет в локальной истории — не падать, показать текст из тега.

## 6. Shared Chat

Условие: есть `source-*` теги.

Поля:
- `sourceChannelId`, `sourceChannelLogin`, `sourceDisplayName`;
- `sourceBadges`, `sourceBadgeInfo`;
- флаг `shared`.

Поведение:
- бейджи и роли — от источника;
- в UI показывать бейдж/метку источника (настройка);
- фильтр `flags.shared`, поиск `is:shared`;
- не дублировать хайлайт, если открыты оба канала (дедуп по `id` + source);
- модерация — по правилам канала-источника.

## 7. Channel Points / Hype / Power-ups

- Reward: `reward.title`, `reward.cost`, `reward.id`; флаг `rewardMessage`; `pointsRedeemed` — для «Highlight my Message».
- Hype Chat: `pinned-chat-paid-amount`, `currency`, `exponent`, `level`, `is-system-message`; флаг `hype`.
- Power-ups: «Gigantify an Emote», «Message Effects», «On-Screen Celebration» — определять по тексту/полям, флаг `rewardMessage` + подтип.
- Суммы/валюты — хранить как число + код, форматировать в UI.

## 8. Системные сообщения

Типы:
- join/part (если включено);
- stream live/offline;
- host/raid;
- sub/resub/gift;
- announcement;
- timeout/ban/unban;
- clear chat;
- mode change;
- message deleted;
- «you are banned»;
- reconnect.

Правила:
- системные сообщения не имеют автора-пользователя (или имеют системного);
- не участвуют в mention-хайлайтах;
- могут фильтроваться `flags.systemMessage`;
- локализуются (i18n), а не хранят английский текст навсегда.

## 9. Порядок и время

- Сортировка по `timestamp` (сервер), при равенстве — по `receivedAt`, при равенстве — по порядку получения.
- Часы могут расходиться: не переставлять уже показанные сообщения из-за Small Clock Skew; буфер 2–5 с для сортировки.
- Сообщение без `tmi-sent-ts` — `receivedAt`.
- При реконнекте история может прийти позже — вставлять по времени, не дублировать.

## 10. Дедупликация

Ключ: `id` + `channelId` (+ `sourceChannelId` для shared).
Правила:
- повторный `id` игнорировать;
- после реконнекта не показывать дубликаты;
- при истории/реалтайме — объединять, не создавать два сообщения;
- optimistic-сообщение и подтверждённое сервером — сопоставлять по `id` (если сервер вернул) или по тексту+времени (fallback).

## 11. Удаление и редактирование

- Удаление — soft delete, не физическое.
- `CLEARMSG` — одно сообщение.
- `CLEARCHAT` — все/пользователь.
- Удалённое сообщение: зачёркивание/пометка, текст может скрываться (настройка), длина текста ограничивается (`deletedMessageLengthLimit`).
- Редактирования сообщений в Twitch IRC нет (кроме плагинов); не выдумывать.

## 12. Краевые случаи

| # | Ситуация | Ожидание |
|---|---|---|
| 1 | Тег содержит `\s`, `\:`, `\\` | корректно раскодировать |
| 2 | Ник с эмодзи | не ломать индексы |
| 3 | `emotes` с эмодзи до эмоута | правильные code point индексы |
| 4 | 500+ символов | показать индикатор |
| 5 | Пустой текст, только эмоут | валидное сообщение |
| 6 | Reply на удалённое | «сообщение удалено» |
| 7 | Shared chat дубль | одно сообщение |
| 8 | Сообщение без `id` | синтетический ID, не дедуплицировать по нему |
| 9 | Огромный `msg-param-*` | обрезать в UI, не в модели |
| 10 | Битый тег | пропустить тег, сообщение показать |

## 13. Критерии приёмки

- [ ] ACC-002-01: обычное сообщение со всеми полями.
- [ ] ACC-002-02: сообщение без цвета/бейджей.
- [ ] ACC-002-03: reply-контекст.
- [ ] ACC-002-04: удаление одного сообщения.
- [ ] ACC-002-05: clear chat.
- [ ] ACC-002-06: бан/таймаут пользователя.
- [ ] ACC-002-07: shared chat с бейджами источника.
- [ ] ACC-002-08: sub/resub/gift.
- [ ] ACC-002-09: announcement с цветом.
- [ ] ACC-002-10: Hype Chat.
- [ ] ACC-002-11: reward с title/cost.
- [ ] ACC-002-12: дедупликация после реконнекта.
- [ ] ACC-002-13: порядок при разнице часов.
- [ ] ACC-002-14: неизвестный USERNOTICE не теряется.

## 14. Открытые вопросы

1. Точные msg-id для watch streak, reward, shared chat, hype.
2. Хранить ли исходную IRC-строку (для отладки) — и сколько.
3. Как показывать историю: с пометкой или без.
4. Редактирование сообщений плагинами — отдельная модель?
5. Локализация системных сообщений: на клиенте или сервере.

## 15. Подпись

| Роль | Имя | Дата |
|---|---|---|
| Автор | комната А | |
| Ревьюер | | |
