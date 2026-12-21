# 06. Архитектура freerino

> **Статус на 2026-12-01:** MVP-срез реализован в `app/` как Bun + React веб-прототип (Bun-сервер, общий IRC/emote-парсер, React UI). Tauri/Electron — следующий шаг упаковки; целевая архитектура ниже не отменяется.

Цель — лёгкий кроссплатформенный чат-клиент, который держит сотни каналов и эмоутные чаты без фризов, хранит историю локально и не требует Qt/C++.

---

## 1. Требования

### Функциональные (MVP)

- Вход через Twitch, анонимный режим, несколько аккаунтов.
- IRC over WebSocket: чтение/отправка, реконнект.
- Несколько каналов в табах/сплитах, сохранение раскладки.
- Эмоуты Twitch + BTTV + FFZ + 7TV, эмодзи, бейджи.
- Emote picker, автодополнение, хайлайты, usercard (базово).
- Темы Light/Dark/System, настройки, логи.

### Нефункциональные

| Метрика | Цель |
|---|---|
| Холодный старт | < 1.5 с на SSD |
| RAM idle (10 каналов) | < 150 МБ |
| RAM (100 каналов, 50k сообщений) | < 400 МБ |
| Переключение таба | < 50 мс |
| Скролл 10k сообщений | 60 fps |
| Ввод/отправка | < 20 мс до optimistic UI |
| CPU idle | < 1% |
| Установщик | < 25 МБ (Tauri) |
| Платформы | Windows 10+, macOS 12+, Linux (X11/Wayland) |

---

## 2. Выбор стека

| Вариант | Плюсы | Минусы | Вердикт |
|---|---|---|---|
| **Tauri 2 + Rust + React/TS** | Малый размер, низкий RAM, Rust-бэкенд, нативный WebView | WebKitGTK на Linux: кодеки/анимации, поведение отличается от Chromium | **Основной** |
| **Electron + React/TS** | Гарантированный Chromium, идеальный рендер эмоутов, быстрый найм | 150–250 МБ RAM, большой установщик | **Fallback**, если spike провалится |
| C++/Qt | Максимальная нативность, как Chatterino | Медленная разработка, сложный UI, тот же стек, от которого уходим | Нет |
| .NET Avalonia | Хороший кроссплатформенный UI | Меньше готовых решений для чата, C# найм | Нет |
| Flutter | Быстрый UI | Слабый десктопный WebView/трей, не идеален для эмоутов | Нет |

**Решение:** Tauri 2 + React 19 + TypeScript + Rust. Перед стартом — **spike на 1–2 дня**:

1. Отрендерить 500 анимированных WebP/AVIF эмоутов в WebKitGTK на Steam Deck (Wayland + X11).
2. Проверить zero-width overlay, зум, 60 fps.
3. Проверить ввод эмодзи и IME.

Если WebKitGTK не тянет — меняем хост на Electron, **UI и протоколы остаются те же** (вся бизнес-логика в Rust-ядре, которое можно поднять как sidecar).

---

## 3. Структура репозитория

```
freerino/
├── apps/
│   └── desktop/               # Tauri-хост: окна, tray, updater, IPC
├── crates/
│   ├── core/                  # домен: Message, Channel, User, Badge, Emote
│   ├── twitch/                # OAuth, IRC WS, Helix, EventSub
│   ├── emotes/                # провайдеры BTTV/FFZ/7TV, парсер, кэш
│   ├── emoji/                 # Unicode-база, парсер эмодзи
│   ├── pipeline/              # нормализация, фильтры, хайлайты, similar
│   ├── storage/               # SQLite, миграции, FTS5
│   ├── settings/              # схема настроек, миграции, экспорт
│   ├── plugins/               # Lua-хост, permissions, API
│   └── ipc/                   # типы команд/событий, ts-rs/specta
├── ui/
│   ├── src/
│   │   ├── app/               # роутинг, layout
│   │   ├── components/        # MessageList, Split, Tabs, Picker, Usercard
│   │   ├── stores/            # zustand: channels, messages, ui
│   │   ├── themes/            # CSS-переменные, JSON-темы
│   │   └── lib/               # форматирование, ссылки, i18n
│   └── tests/                 # vitest + playwright
├── specs/                     # копии утверждённых спек (read-only для Б)
├── docs/
└── scripts/
```

Правило: **UI не знает про Twitch**. Он получает нормализованные `Message`/`Channel`/`Emote` через IPC. Сетевые детали — только в Rust.

---

## 4. Модули и поток данных

```
┌─────────────────────────────────────────────────────────────┐
│                        Rust core                            │
│                                                             │
│  OAuth ──► TokenStore (keyring)                             │
│                                                             │
│  IRC WS ─┐                                                  │
│  EventSub├─► Normalizer ─► MessageStore ─► Filter/Highlight │
│  Helix  ─┘        │              │              │           │
│                   │              ▼              ▼           │
│  Emote providers ─┴──► EmoteRegistry ──► RenderModel ──► IPC│
│  Badge providers ─────► BadgeRegistry ─────┘                │
│                                                             │
│  Settings ◄── UI commands                                   │
│  SQLite  ◄── logs/history/search                            │
└─────────────────────────────────────────────────────────────┘
                              │ events (batched 50 ms)
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                     React UI (WebView)                      │
│  Split grid → MessageList (virtual) → Message → spans       │
│  EmotePicker, Usercard, Search, Settings, Themes            │
└─────────────────────────────────────────────────────────────┘
```

### Пайплайн сообщения

1. **Receive** — IRC/EventSub отдаёт сырую строку/JSON.
2. **Parse** — извлечь теги, команду, канал, текст; определить тип.
3. **Normalize** — привести к `Message`:
   - автор, роли, бейджи;
   - текст, эмодзи, Twitch-эмоуты по позициям;
   - reply/shared/hype/reward-контекст;
   - timestamp (серверный + локальный).
4. **Enrich** — добавить сторонние эмоуты, бейджи, ссылки.
5. **Filter** — применить фильтры сплита (если есть).
6. **Highlight** — вычислить хайлайты, звуки, уведомления.
7. **Store** — записать в SQLite (если включены логи/история), обновить in-memory ring buffer.
8. **Render** — отправить в UI батчем (50 мс), виртуальный список дорисует.

Важно: **никаких блокирующих запросов в пайплайне**. Эмоуты/бейджи догружаются асинхронно; сообщение сначала показывается текстом, потом обновляется.

---

## 5. Модель данных

```ts
interface User {
  id: string;
  login: string;
  displayName: string;
  color?: string;
  badges: Badge[];
  roles: Role[];
  avatarUrl?: string;
  pronouns?: string;
}

interface Message {
  id: string;
  channelId: string;
  channelLogin: string;
  user: User;
  text: string;
  spans: Span[];             // text | emote | emoji | link | mention
  timestamp: number;
  flags: MessageFlags;
  reply?: ReplyContext;
  shared?: SharedContext;
  reward?: RewardContext;
  hype?: HypeContext;
  deleted?: boolean;
  deletedBy?: string;
  moderation?: ModerationContext;
}

interface Span {
  type: "text" | "emote" | "emoji" | "link" | "mention";
  start: number;
  end: number;
  text?: string;
  emote?: Emote;
  emoji?: Emoji;
  url?: string;
  zeroWidth?: boolean;
}
```

Спан-модель важна: она позволяет рендерить без повторного парсинга и хранить историю в БД.

---

## 6. SQLite-схема (эскиз)

```sql
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  login TEXT NOT NULL,
  display_name TEXT,
  scopes TEXT,
  created_at INTEGER
);

CREATE TABLE channels (
  id TEXT PRIMARY KEY,
  login TEXT NOT NULL,
  display_name TEXT,
  added_at INTEGER
);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  user_id TEXT,
  user_login TEXT,
  user_display TEXT,
  text TEXT NOT NULL,
  spans_json TEXT,
  flags_json TEXT,
  timestamp INTEGER NOT NULL,
  deleted INTEGER DEFAULT 0
);
CREATE INDEX idx_messages_channel_ts ON messages(channel_id, timestamp);

CREATE VIRTUAL TABLE messages_fts USING fts5(
  text, user_login, content='messages', content_rowid='rowid'
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER
);

CREATE TABLE emote_cache (
  provider TEXT NOT NULL,
  code TEXT NOT NULL,
  emote_json TEXT NOT NULL,
  fetched_at INTEGER,
  PRIMARY KEY (provider, code)
);
```

- История — opt-in, с лимитом и очисткой.
- FTS5 — для поиска по своим логам (у Chatterino поиск только по загруженным сообщениям).
- Шифрование БД — опционально (SQLCipher) в P2.

---

## 7. IPC

- Tauri commands: `login`, `send_message`, `join_channel`, `set_filter`, `search`, `get_settings`, `set_settings`.
- Events: `message`, `message_update`, `channel_state`, `emote_update`, `connection_state`, `notification`.
- Батчинг: UI получает массив сообщений раз в 50 мс, а не по одному.
- Типы генерируются из Rust (`ts-rs`/`specta`), чтобы не рассинхронизировать.
- Никакого `eval`, никакой передачи HTML из бэкенда.

---

## 8. Рендер

- Виртуальный список: держим в DOM только видимые сообщения + запас.
- Высота сообщения кэшируется после измерения; при ресайзе/зуме — инвалидация.
- Эмоуты — `<img>` с `loading="lazy"`, `decoding="async"`, фиксированными размерами.
- Zero-width — контейнер `position: relative` + абсолютные слои.
- Ссылки — `<a>` с `rel="noopener noreferrer"`, обработка клика через ОС.
- Текст — текстовые узлы, не `innerHTML`; XSS исключён.
- Анимации — CSS/Web Animations; offscreen — пауза.
- Темы — CSS-переменные, генерируемые из JSON-темы.

---

## 9. Производительность

- Ограничить ring buffer на канал (настройка, по умолчанию 1000–5000 сообщений).
- Дебаунс пересборки эмоут-реестра.
- LRU-кэш картинок на диске (например, 512 МБ) + memory cache.
- Не декодировать анимированные эмоуты, которые не видны.
- Не хранить все сообщения в React state: храним окно + индекс.
- Профилировать: startup, join 100 каналов, 1000 сообщений/мин, 500 эмоутов в одном сообщении.
- Бюджеты из §1 — в CI (benchmarks + memory snapshots).

---

## 10. Безопасность

- Токены — keyring; в логах маскировать.
- CSP: `default-src 'self'; img-src https://*.jtvnw.net https://*.betterttv.net https://*.frankerfacez.com https://*.7tv.app data:; connect-src ...`.
- Allowlist CDN для картинок; ссылки из чата — только http/https.
- Плагины: отдельный процесс, permissions, таймауты, лимит памяти; не давать доступ к токенам без явного разрешения.
- Подписанные обновления; HTTPS; проверка хэша.
- Логи — локально, с предупреждением о персональных данных.
- Не отправлять телеметрию по умолчанию.

---

## 11. Плагины (архитектура)

- Lua 5.4 через `mlua`, песочница: только whitelisted API.
- `info.json` с permissions.
- API: messages (read/modify), channels, completion, HTTP (с ограничением домена), WebSocket, JSON, storage.
- Отдельный поток/процесс; при падении плагина клиент живёт.
- REPL для разработки, отключается в релизе.
- Версионирование API, deprecation-политика.

---

## 12. Пакетирование и обновления

| Платформа | Формат |
|---|---|
| Windows | MSI/NSIS, portable zip |
| macOS | `.dmg`, notarization |
| Linux | AppImage, `.deb`, Flatpak (Flathub) |
| Обновления | Tauri updater, подпись minisign/ed25519 |

- CI: GitHub Actions matrix (Windows/macOS/Ubuntu), кэш Rust, `cargo test`, `vitest`, `playwright`.
- Релизы: semver, changelog, nightly-канал.
- Крэш-репорты — opt-in.

---

## 13. Риски

| Риск | Вероятность | Митигация |
|---|---|---|
| WebKitGTK не тянет анимации/AVIF | Средняя | Spike; fallback Electron |
| Twitch меняет IRC/EventSub | Высокая | Абстракция транспорта, быстрые релизы |
| Лимиты API | Высокая | Кэш, батчинг, EventSub вместо polling |
| Эмоут-провайдеры меняют API | Средняя | Контрактные тесты, fallback |
| Плагины ломают безопасность | Средняя | Песочница, permissions, аудит |
| Clean room нарушен | Низкая | Ревью, provenance, раздельные репозитории |
| Слишком большой scope | Высокая | P0/P1/P2, вертикальные срезы |

---

## 14. Решения, которые нужно принять до кода

1. Tauri или Electron — после spike.
2. Один аккаунт-отправитель или несколько одновременных IRC-сессий.
3. Где хранить историю: SQLite всегда или opt-in.
4. Формат тем: JSON-схема, совместимая с Chatterino, или своя.
5. Плагины в MVP или после v1.
6. i18n: сразу или после MVP (рекомендация — сразу, дешевле).
7. Лицензия: MIT (уже выбрана) или Apache-2.0 (патентная оговорка).
