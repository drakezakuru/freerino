# freerino

Свободный чат-клиент для Twitch. Цель — повторить возможности **Chatterino 2** на собственной кодовой базе: без проприетарных зависимостей, с открытым кодом, бесплатно и по модели «чистой комнаты» (clean room).

> Статус: **parity-слой** — веб-клиент [`app/`](app/README.md), Chrome/Firefox-расширение [`extension/`](extension/README.md), desktop [`desktop/`](desktop/README.md), community backend [`community/`](community/README.md) и native host [`native-host/`](native-host/README.md). Закрыты системные события, поиск, user card, логи, эмодзи, Twitch-эмоуты, reply/mentions, модерация, viewer list, paints/shared bans, read-only Kick, Local + Twitch AutoMod EventSub, Streamlink, JS-плагины, JSON-темы и native messaging. Ещё нет Kick write/moderation, E2E-теста native host и реального held-сообщения AutoMod.

## MVP в `app/`

Уже можно запустить:

```bash
cd app
bun install
bun run dev
```

Открой `http://localhost:3124` или `http://localhost:3124/?channel=xqc`.

Desktop-окно: `./desktop/electron/run.sh` (Electron) или `./desktop/freerino.sh` (Chrome app-mode). Firefox-расширение: `extension/firefox/` (собирается `extension/scripts/build-firefox.sh`). Community backend: `cd community && bun run server.ts` (порт 3125).

Что работает: история канала без входа, Twitch/BTTV/FFZ/7TV-эмоуты, бейджи, emoji-рендер и emoji picker, Twitch-эмоуты через Helix, **reply и автокомплит упоминаний**, системные события (clear/ban/roomstate/user notices/whispers), **поиск Ctrl+F**, **user card с модерацией**, **логи**, **viewer list**, **кастомные команды**, **paints/shared bans**, **read-only Kick**, **Local AutoMod**, **Streamlink**, **JS-плагины**, **JSON-темы**, **native messaging**, **сетка сплитов с resize**, настройки/хайлайты/фильтры, OAuth PKCE, live-чат и отправка. Плюс **Chrome/Firefox-расширение**: dock-режим вместо нативного чата, live, emote/emoji picker, reply/mentions, модерация delete/timeout/ban/unban/purge. Подробности — [`app/README.md`](app/README.md), [`extension/README.md`](extension/README.md), [`desktop/README.md`](desktop/README.md), [`community/README.md`](community/README.md), [`native-host/README.md`](native-host/README.md).

---

## Что такое Chatterino (кратко)

**Chatterino 2** — десктопный чат-клиент Twitch. Написан на C++/Qt, лицензия **MIT**, версия **2.5.5**, платформы: Windows, Linux, macOS, FreeBSD. Умеет:

- несколько каналов в табах и произвольных сплитах;
- эмоуты Twitch, **BetterTTV**, **FrankerFaceZ**, **7TV**, включая анимированные и zero-width;
- Unicode-эмодзи с наборами Google/Twitter/Apple/Facebook;
- бейджи Twitch, BTTV Pro, FFZ, 7TV, Chatterino;
- хайлайты, звуки, тосты, фильтры, поиск, игноры, R9K-подобное скрытие повторов;
- модерацию: ban/timeout/delete, кнопки, AutoMod, режимы чата;
- логи, кэш, кастомные темы JSON, Streamer Mode, оверлей, Streamlink, загрузку картинок;
- Lua-плагины (экспериментально);
- браузерное расширение, которое отдаёт клиенту «какой стрим я смотрю».

Подробный инвентарь — в [docs/01-features.md](docs/01-features.md).

---

## Зачем freerino, если Chatterino и так бесплатный

Chatterino — **MIT**, поэтому его код можно легально форкнуть, переписать и распространять с сохранением copyright notice. Это не воровство. Clean room нужен не для обхода лицензии, а чтобы:

1. получить **независимую кодовую базу** и свою лицензию/политику;
2. не тащить Qt/C++ и старые архитектурные решения;
3. иметь доказуемую историю происхождения кода (provenance) — важно для коммерческого/корпоративного использования;
4. сделать то, чего у Chatterino нет: нормальный i18n, современный UI, мобильную/web-версию в перспективе.

**Важно:** нельзя использовать имя, логотип и иконки Chatterino или Twitch; нельзя выдавать freerino за официальный клиент Twitch. API и эмоуты третьих сторон — по их правилам. См. [docs/05-cleanroom.md](docs/05-cleanroom.md).

---

## Структура папки

```
freerino/
├── README.md                  ← вы здесь
├── LICENSE                    ← MIT для кода freerino
├── PROVENANCE.md              ← журнал источников (для clean room)
├── .gitignore
├── app/                       ← рабочий MVP: Bun + React, свой код
│   ├── README.md
│   ├── server.ts
│   └── src/
├── extension/                 ← Chrome/Firefox MV3: dock-панель на Twitch, reply, модерация
│   ├── README.md
│   ├── manifest.json
│   ├── manifest.firefox.json
│   ├── firefox/               ← готовая Firefox-сборка
│   └── content.js
├── desktop/                   ← Electron + Bun-бинарник + Chrome app-mode
│   ├── README.md
│   ├── electron/              ← настоящее Electron-окно
│   ├── freerino-server
│   └── freerino.sh
├── community/                 ← self-hosted paints/shared bans + Kick read-only
│   ├── server.ts
│   ├── kick/
│   └── README.md
├── native-host/               ← Chrome/Firefox native messaging bridge
│   ├── freerino-host.ts
│   ├── install.sh
│   └── README.md
├── docs/
│   ├── 00-glossary.md         ← термины Twitch/чата
│   ├── 01-features.md         ← ПОЛНЫЙ инвентарь функций Chatterino + приоритеты
│   ├── 02-emotes-and-emojis.md← глубокий разбор эмоутов, эмодзи, бейджей
│   ├── 03-twitch-domain.md    ← пользователи, сообщения, команды, модерация
│   ├── 04-apis-and-protocols.md← IRC/EventSub/Helix/BTTV/FFZ/7TV
│   ├── 05-cleanroom.md        ← как работают две комнаты
│   ├── 06-architecture.md     ← стек, модули, модель данных, производительность
│   ├── 07-roadmap.md          ← MVP → v1.0, оценки, первые задачи
│   ├── 08-testing.md          ← тестовая стратегия и фикстуры
│   ├── appendix-settings.md   ← все 239 ключей настроек Chatterino
│   └── specs/
│       ├── TEMPLATE.md
│       ├── APPROVALS.md       ← подписи и приёмка
│       ├── SPEC-001-connection-and-channels.md
│       ├── SPEC-002-message-model.md
│       ├── SPEC-003-emote-pipeline.md
│       └── SPEC-004-splits-and-tabs.md
├── room-a/                    ← команда спецификаций (аналитики)
│   └── README.md
├── room-b/                    ← команда реализации (программисты)
│   └── README.md
└── research/                  ← сырые заметки комнаты А, комнате Б читать нельзя
    └── SOURCES.md
```

---

## Как работают две комнаты

Коротко:

1. **Комната А (Spec)** изучает публичное поведение Chatterino, документацию, сетевые протоколы и пишет **поведенческие спецификации** + приёмочные тесты. Код оригинального приложения в спеки не попадает.
2. **Комната Б (Impl)** видит только утверждённые спеки и тесты. Она не читает исходники Chatterino и сырые заметки комнаты А. Пишет свой код с нуля.
3. **Ревьюер** проверяет, что в спеке нет фрагментов кода/идентификаторов, утверждает спеку и принимает результат по чёрным ящикам.
4. Общение — только письменное: вопросы Б → дополнение спеки от А. Никаких «посмотри вот эту функцию».

Полный регламент, роли, артефакты и юридические заметки — [docs/05-cleanroom.md](docs/05-cleanroom.md).

---

## С чего начать

- Хочешь понять объём: [docs/01-features.md](docs/01-features.md).
- Хочешь делать эмоуты: [docs/02-emotes-and-emojis.md](docs/02-emotes-and-emojis.md).
- Ты в комнате А: [room-a/README.md](room-a/README.md), затем `docs/specs/TEMPLATE.md`.
- Ты в комнате Б: [room-b/README.md](room-b/README.md), затем спеки по порядку.
- Нужен план: [docs/07-roadmap.md](docs/07-roadmap.md).
- Нужен стек: [docs/06-architecture.md](docs/06-architecture.md).

---

## Лицензия

Код freerino — **MIT** © 2026 drakezakuru (см. [LICENSE](LICENSE)); дополнительно — [DISCLAIMER.md](DISCLAIMER.md). Документация — CC BY 4.0, если не указано иное. Названия Twitch, Chatterino, BetterTTV, FrankerFaceZ, 7TV принадлежат их владельцам; проект не аффилирован ни с одним из них.

---

🔥 Telegram: [@antivibedrake](https://t.me/antivibedrake) · [@zakurulife](https://t.me/zakurulife)
