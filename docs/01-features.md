# 01. Полный инвентарь функций Chatterino 2

> Источники: официальная wiki (`wiki.chatterino.com`), `CHANGELOG.md` репозитория (1362 записи, версия 2.5.5), `Settings.hpp` (239 ключей настроек), страницы настроек, документация плагинов, README браузерного расширения. Всё пересобрано и переписано своими словами; код Chatterino не копировался.
>
> Легенда приоритетов: **P0** — без этого нет MVP; **P1** — нужно для паритета v1.0; **P2** — можно позже.

## Сводка

| Блок | Примерно пунктов | Ключевое |
|---|---:|---|
| Платформа и окно | 18 | 4 ОС, оверлей, Streamer Mode, CLI |
| Аккаунты и сеть | 16 | OAuth, мультиаккаунт, IRC WS, EventSub |
| Сплиты и табы | 22 | сетка, ноутбуки, popup, special splits |
| Рендер сообщений | 30 | стили, таймстампы, reply, удаления |
| Эмоуты | 25 | Twitch/BTTV/FFZ/7TV, zero-width, picker |
| Эмодзи | 12 | Unicode 17, 4 набора, категории |
| Бейджи | 12 | Twitch/FFZ/7TV/BTTV/Chatterino |
| Пользователи | 15 | usercard, followage, заметки, кнопки |
| Ввод и команды | 20 | автокомплит, кастомные команды |
| Хайлайты и уведомления | 22 | слова, бейджи, звуки, тосты |
| Фильтры/игноры/поиск | 20 | язык фильтров, поиск, similar |
| Модерация | 20 | кнопки, режимы, AutoMod |
| Логи/кэш/настройки | 14 | текстовые логи, JSON, бэкапы |
| Темы | 10 | JSON-темы, шрифты, масштаб |
| Twitch-фичи | 25 | shared chat, polls, redeems |
| Интеграции | 15 | Streamlink, uploader, link previews |
| Плагины | 10 | Lua, permissions, REPL |
| Служебное | 12 | crashpad, env vars, safe mode |

---

## 1. Платформа, окно, приложение

- [ ] **P0** — Windows, Linux, macOS. Сборки: installer/AppImage/Flatpak/пакеты, macOS `.dmg`, Windows `.exe`/Chocolatey.
- [ ] **P2** — FreeBSD (у Chatterino есть отдельная инструкция сборки).
- [ ] **P0** — одно главное окно с произвольной сеткой сплитов, resize, DPI/UI scale.
- [ ] **P1** — кастомная безрамочная рамка окна (`useCustomWindowFrame`) и обычная системная.
- [ ] **P1** — «Always on top» и отдельное переключение top-most через контекстное меню ноутбука.
- [ ] **P1** — прозрачное overlay-окно (по умолчанию `Ctrl+Alt+N`): opacity фона, тень (цвет, смещение, радиус, прозрачность), независимый zoom, drag.
- [ ] **P1** — сохранение геометрии/лейаута окна в `window-layout.json` с бэкапами.
- [ ] **P1** — портативный режим (данные рядом с бинарником).
- [ ] **P1** — CLI: `-c/--channel`, `--activate <channel>`, `--login <username>`, `--safe-mode`, `--help`, `--debug-args`, attach к чужому окну.
- [ ] **P1** — Streamer Mode: ручное включение + авто-детект OBS; отдельные тумблеры (см. блок 11).
- [ ] **P1** — иконка Streamer Mode в интерфейсе.
- [ ] **P1** — инкогнито-режим для ссылок и стримов; поддержка Chrome/Chromium/Firefox/Edge/Brave/LibreWolf/Icecat/Waterfox и XDG на Linux.
- [ ] **P1** — системные тосты Windows/Linux/macOS, клик по тосту открывает канал/плеер.
- [ ] **P1** — проверка обновлений, beta/nightly-канал, сообщение о downgrade.
- [ ] **P1** — crash handler (crashpad на Windows), просмотр crash-логов, рестарт после падения.
- [ ] **P2** — `--safe-mode` дополнительно отключает плагины и скрытие кнопки настроек.
- [ ] **P2** — автоматическое определение темы ОС (System theme, Qt 6.5+).
- [ ] **P2** — RTL-языки (арабский/иврит) в чате.

## 2. Аккаунты, авторизация, сеть

- [ ] **P0** — вход через Twitch OAuth, хранение токена (в Chatterino — в `settings.json`; в freerino — в OS keyring).
- [ ] **P0** — несколько аккаунтов, переключение активного, account switcher (`Ctrl+K`-подобный виджет), удаление аккаунта.
- [ ] **P0** — анонимный режим (`justinfan...`) без токена: чтение чата, но без отправки.
- [ ] **P0** — IRC over WebSocket, `CAP REQ :twitch.tv/tags twitch.tv/commands twitch.tv/membership`, PING/PONG.
- [ ] **P0** — JOIN/PART каналов, состояние канала, ошибки входа (banned, suspended, wrong token).
- [ ] **P0** — переподключение с backoff, ручной Reconnect (`Ctrl+F5`), сообщения о статусе.
- [ ] **P1** — EventSub WebSocket для событий (сообщения, удаления, баны, рейды, подписки, стрим online/offline).
- [ ] **P1** — очередь исходящих сообщений и rate limit (20 сообщений/30 с; модераторы больше).
- [ ] **P1** — обновление/валидация токена, повторная авторизация при новых scope, понятные ошибки.
- [ ] **P1** — прокси HTTP/SOCKS5 через env; **квирк Chatterino:** WebSocket-соединения прокси не используют.
- [ ] **P1** — несколько аккаунтов одновременно? У Chatterino активен один отправитель; читать можно с одного. В freerino решить явно.
- [ ] **P1** — experimental IRC / произвольный IRC-сервер (у Chatterino есть скрытая экспериментальная поддержка).
- [ ] **P1** — «загрузка истории при подключении» через Recent Messages API, лимит сообщений, свой URL API.
- [ ] **P1** — `echo-message` capability, чтобы видеть свои сообщения подтверждёнными сервером.
- [ ] **P1** — обработка `RECONNECT`, `NOTICE`, `GLOBALUSERSTATE`, `USERSTATE`, `ROOMSTATE`.
- [ ] **P2** — поддержка других платформ (Kick/YouTube) — у Chatterino нет, для freerino отдельное решение.

## 3. Сплиты, табы, навигация

- [ ] **P0** — сетка сплитов: добавить/удалить/переместить/изменить размер/свернуть, drag-and-drop.
- [ ] **P0** — дублировать сплит/таб, открыть сплит в отдельном popup-окне, открыть весь таб как popup.
- [ ] **P0** — ноутбук табов: активный таб, порядок, закрытие, переименование, duplicate.
- [ ] **P0** — горячие клавиши переключения табов (`Ctrl+1..9`, `Ctrl+Tab`), поиск таба.
- [ ] **P1** — вертикальные табы, табы справа/снизу, компактный стиль, направление табов.
- [ ] **P1** — скрыть панель табов (`Ctrl+U`), показывать только live-табы (`Ctrl+Shift+L`), скрывать офлайн-табы.
- [ ] **P1** — индикаторы: unread, highlight, live, закрытие таба, кнопка live.
- [ ] **P1** — блокировка раскладки (`lockNotebookLayout`), сортировка табов по алфавиту, закрытие нескольких табов, запрет переименования по клику.
- [ ] **P1** — «растущие» переносы строк в табах (`growWrappedNotebookLines`).
- [ ] **P0** — special splits:
  - `/mentions` — все упоминания;
  - `/whispers` — личные сообщения;
  - `/live` — каналы, вышедшие в эфир, и уходы офлайн;
  - `/automod` — сообщения, пойманные AutoMod, по всем модерируемым каналам;
  - `/watching` — канал, который сейчас смотрят в браузере (через расширение).
- [ ] **P1** — сплит-хедер (см. блок 4).
- [ ] **P1** — контекстное меню сплита: фильтры, уведомления, reload emotes, open in browser/player/streamlink, copy, popup, close, mod view.
- [ ] **P1** — поиск внутри сплита (`Ctrl+F`), в том числе с кнопками модерации, если включён mod mode.
- [ ] **P1** — `Ctrl+F5` reconnect, `PageUp/PageDown`, scroll to top, touchscreen panning.
- [ ] **P2** — hotkey «Run a command» с подстановкой `{input.text}`.
- [ ] **P0** — сохранение раскладки, активного таба и привязки фильтров между запусками.
- [ ] **P1** — перенос сплита в другое окно/обратно, несколько окон.
- [ ] **P2** — вкладки браузера как источник? Нет, только расширение.

## 4. Сплит-хедер и статус канала

- [ ] **P0** — имя канала, клик по каналу, иконка live, счётчик зрителей.
- [ ] **P0** — uptime стрима, title, game (тумблеры showTitle/showGame/showUptime/showViewerCount).
- [ ] **P1** — follower-only duration с человеческим форматом (часы/дни).
- [ ] **P1** — кнопка viewer list, кнопка moderation view (если есть права), кнопка «открыть стрим».
- [ ] **P1** — контекстное меню: clip, marker, streamlink, custom player, копировать ссылку, открыть в браузере.
- [ ] **P1** — статус-сообщения: «joined channel», «stream is live», «now hosting», рейд, смена игры/титла.
- [ ] **P1** — отображение режимов чата (emote-only, slow, subs, followers, r9k) и таймера slow mode.
- [ ] **P2** — счётчик подписчиков/фолловеров в хедере (у Chatterino есть follower count? В 2.5 видел follower mode duration; отдельный follower count не заявлен — уточнить).
- [ ] **P2** — кастомные поля хедера (плагины).

## 5. Рендер сообщений

- [ ] **P0** — ник с цветом Twitch, display name, login name, выбор стиля (`usernameDisplayMode`), bold/colorize nicknames.
- [ ] **P0** — бейджи перед ником, порядок, tooltip.
- [ ] **P0** — текст, ссылки, эмоуты, эмодзи, упоминания, переносы, ASCII-art.
- [ ] **P0** — таймстампы: показывать/скрывать, формат, секунды, скрывать у live, кастомный формат.
- [ ] **P0** — альтернативный фон сообщений, разделители, отступы, шрифт (family/size/weight), bold scale, UI scale.
- [ ] **P0** — smooth scrolling, smooth new messages, scroll to bottom, сохранение позиции.
- [ ] **P1** — fade history (полупрозрачная история), last message indicator/line, цвет/паттерн последнего сообщения, подсветка всех ников в тексте (`findAllUsernames`).
- [ ] **P1** — свёрнутые длинные сообщения (collapse long messages, min lines), message overflow, индикатор 500+ символов.
- [ ] **P1** — удалённые сообщения: показывать/скрывать, длина текста удалённого, hide moderated, hide deletion actions.
- [ ] **P1** — reply-контекст: строка «Replying to …», скрытие контекста, strip mention, reply button, reply thread, подсветка участия в треде.
- [ ] **P1** — заголовки/цвета для announcements, sub/resub/gift, watch streak, raid, bits, hype chat, shared chat.
- [ ] **P1** — inline whispers + их цвет, настройка «показывать в mentions».
- [ ] **P1** — Twitch GIF-эмоуты, масштаб GIF, анимации только при фокусе.
- [ ] **P1** — ссылки: link preview tooltip, thumbnails, размер превью, double-click open, lowercase, unshorten, инкогнито.
- [ ] **P1** — системные сообщения: join/part (тумблеры), timeout/ban, clear chat, host, «message deleted».
- [ ] **P1** — сообщения от restricted/monitored, скрытие в Streamer Mode.
- [ ] **P2** — message actions: copy text/ID, copy as, open link, search, reply, execute command on message, inspect (плагины).
- [ ] **P2** — accessibility: screen reader, keyboard navigation по сообщениям (у Chatterino явно не заявлено; для freerino — плюс).
- [ ] **P2** — кастомный рендер через плагины.

## 6. Эмоуты (кратко; полный разбор — `02-emotes-and-emojis.md`)

- [ ] **P0** — Twitch global/channel/sub/follower/bits-эмоуты; позиции из IRC-тега `emotes`.
- [ ] **P0** — BTTV global + channel, включая анимированные.
- [ ] **P0** — FFZ global + channel, анимированные, badges.
- [ ] **P0** — 7TV global + channel, анимированные, unlisted (тумблер), live updates.
- [ ] **P0** — emote picker: поиск, вкладки, текущий канал сверху, избранное, размер сохраняется.
- [ ] **P0** — масштаб эмоутов, scale by line height, remove spaces between emotes, zero-width эмоуты.
- [ ] **P0** — tooltip: имя, провайдер, автор, превью; контекстное меню: copy name, open page.
- [ ] **P1** — live-обновления BTTV и 7TV, кэш-фолбэк, reload emotes, событие «новые саб-эмоуты».
- [ ] **P1** — bit/cheer эмоуты, stack bits, gigantified emote.
- [ ] **P1** — completion: Tab, `:`, smart completion, prefix-only, whispers.
- [ ] **P1** — эмодзи-пикер, категории, избранные эмодзи, скинтоны.
- [ ] **P1** — «follower emotes только в родном канале», «sub emotes только где положено».
- [ ] **P2** — кастомные наборы эмоутов сверх провайдеров (у Chatterino нет).

## 7. Эмодзи

- [ ] **P0** — Unicode-база (в Chatterino 2.5.5 — Unicode 17.0), парсинг одиночных и составных эмодзи (ZWJ, скинтоны, флаги, keycaps).
- [ ] **P0** — рендер картинкой, а не системным шрифтом.
- [ ] **P0** — наборы: Google (fallback), Twitter, Apple, Facebook; настройка `emotes/emojiSet`.
- [ ] **P0** — fallback на Twitter, если в выбранном наборе нет картинки.
- [ ] **P1** — emoji picker с категориями и поиском.
- [ ] **P1** — избранные эмодзи (`favouriteEmojis`).
- [ ] **P1** — `:`-автодополнение и Tab.
- [ ] **P1** — корректная отправка в Twitch (включая multipart/ZWJ), поддержка в IRC-каналах.
- [ ] **P1** — масштаб эмодзи вместе с эмоутами.
- [ ] **P2** — свои emoji-наборы/темы (у Chatterino нет).

## 8. Бейджи

- [ ] **P0** — Twitch global badges + channel badges (Helix), sub badges по тиру/месяцам, bits, founder, lead moderator, predictions.
- [ ] **P0** — отображение, порядок, tooltip, ссылка на страницу бейджа.
- [ ] **P1** — BTTV Pro, FFZ (dev/supporter/custom mod/VIP/bot), 7TV (dev/supporter), Chatterino badges (Top Donator и др.).
- [ ] **P1** — тумблеры видимости по источникам (`appearance/badges/*`).
- [ ] **P1** — кастомные FFZ mod/VIP-бейджи канала, отключаемые отдельно.
- [ ] **P1** — масштабирование бейджей, размер превью, кэш + локальный бэкап badges API.
- [ ] **P1** — shared chat: бейджи канала-источника.
- [ ] **P1** — badge highlights (подсветка по бейджу), `badge:` в поиске.
- [ ] **P1** — фильтр `author.badges`, `author.external_badges`.
- [ ] **P2** — кастомные бейджи плагинами.

## 9. Пользователи и usercard

- [ ] **P0** — клик по нику → usercard: аватар, display/login, цвет, бейджи, кнопки.
- [ ] **P0** — действия: whisper, mention, reply, copy name/login/ID, открыть профиль Twitch, ban/timeout/unban, mod/unmod, vip/unvip, block/unblock.
- [ ] **P0** — 8 настраиваемых timeout-кнопок (длительности).
- [ ] **P0** — recent messages в usercard (через API), лимит, кнопка «Go to message».
- [ ] **P1** — followage, subage, дата создания аккаунта, tooltip с длительностью.
- [ ] **P1** — user notes (Markdown), редактирование, приватность.
- [ ] **P1** — pronouns (внешний провайдер), тумблер.
- [ ] **P1** — pin usercard, авто-закрытие при потере фокуса, resize, drag.
- [ ] **P1** — контекстное меню аватара: open chat in new tab, viewer card, copy.
- [ ] **P1** — кнопка viewer list, счётчик чаттеров по категориям.
- [ ] **P1** — Streamer Mode: скрывать аватары, заметки, ники.
- [ ] **P2** — история пользователя/локальные логи в карточке.
- [ ] **P2** — мобильный usercard? нет.

## 10. Ввод, автодополнение, команды

- [ ] **P0** — многострочный ввод, Enter — отправить, Shift+Enter — перенос (проверить в спеке), история ввода.
- [ ] **P0** — кнопка emoji/emote picker, опциональная кнопка Send, placeholder, spellcheck (язык, лимит подсказок).
- [ ] **P0** — автодополнение ников (`@`), эмоутов (Tab), эмодзи (`:`), команд (`/`), Twitch-команд с точкой (`.mods`).
- [ ] **P0** — кастомные команды: триггер (не обязательно `/`), текст, плейсхолдеры `{1}`, `{1+}`, `{channel.name}`, `{channel.id}`, `{my.name}`, `{my.id}`, `{stream.title}`, `{stream.game}`, `{user.name}`, `{msg.id}`, `{msg.text}`, `{input.text}`, `{element.copytext}`.
- [ ] **P0** — выполнение команды из контекстного меню сообщения/эмоута/ссылки, hotkey «Run a command».
- [ ] **P1** — smart emote completion, prefix-only, case-insensitive с правильным регистром, без дублей.
- [ ] **P1** — completion в `/whispers`, включение бродкастера, загрузка чаттеров только для небольших каналов.
- [ ] **P1** — предупреждение о дубликате триггера, импорт/экспорт команд.
- [ ] **P1** — лимит длины ввода, защита от дублей (`allowDuplicateMessages`), счётчик slow mode/timeout.
- [ ] **P1** — `@`-меню ников, `mentionUsersWithAt`, `mentionUsersWithComma`.
- [ ] **P1** — встроенные клиентские команды (см. `03-twitch-domain.md`, раздел «Команды»).
- [ ] **P1** — `/copy`, `/openurl`, `/raw`, `/debug-args`, `/fakemsg` (debug), `/popup`, `/popout`, `/streamlink`, `/clip`, `/marker`, `/usercard`, `/user`, `/uptime`, `/chatters`, `/clearmessages`, `/requests`, `/lowtrust`, `/shield`, `/shieldoff`, `/warn`, `/monitor`, `/unmonitor`, `/restrict`, `/unrestrict`, `/banid`, `/poll`, `/prediction`, `/settitle`, `/setgame`, `/shoutout`, `/announce`.
- [ ] **P2** — автодополнение по эмодзи-категориям, кастомные сниппеты.

## 11. Хайлайты, звуки, уведомления

- [ ] **P0** — хайлайт по упоминанию своего ника, по словам, по regex, по пользователям, по бейджам, по первому сообщению, по elevated, по reply-треду, по watch streak, по AutoMod, по шёпоту (whisper highlight).
- [ ] **P0** — свой цвет и звук для каждого правила, alert, подсветка таба, scrollbar-маркер.
- [ ] **P0** — `/mentions` и тумблер «показывать в mentions», отключение красного маркера для mentions.
- [ ] **P0** — уведомления: toast, flash taskbar, звук; настройки «on any channel», «open from toast», «suppress initial live».
- [ ] **P0** — live-уведомления с title стрима, клик открывает канал/плеер.
- [ ] **P1** — кастомные звуки (файл), всегда играть звук, звуковой бэкенд (miniaudio/Null), отключение sleep звукового устройства.
- [ ] **P1** — blacklist хайлайтов, muted pings, `highlighting/blacklist`.
- [ ] **P1** — хайлайт своих сообщений, сообщений с бейджем, `showInMentions`.
- [ ] **P1** — Streamer Mode: mute mentions, suppress live notifications, hide inline whispers.
- [ ] **P1** — «highlighted words» подсвечиваются в тексте, а не только фоном.
- [ ] **P2** — TTS **отсутствует** у Chatterino; если делать — отдельная фича freerino.
- [ ] **P2** — правила хайлайтов с несколькими условиями (сейчас — отдельные списки).

## 12. Фильтры, игноры, поиск, similar

### Фильтры
- [ ] **P0** — фильтры на сплит, несколько фильтров = AND, сохранение привязки.
- [ ] **P0** — простой конструктор + advanced-редактор, Quick Add, валидация и понятные ошибки.
- [ ] **P0** — язык выражений: `&&`, `||`, `!`, `==`, `!=`, `<`, `<=`, `>`, `>=`, `contains`, `startswith`, `endswith`, `match`, `+ - * / %`, скобки, приоритеты.
- [ ] **P0** — литералы: int, string, regex `r"..."`/`ri"..."`, list `{...}`.
- [ ] **P0** — переменные: `author.*` (badges, external_badges, color, name, user_id, no_color, subbed, sub_length), `bits.amount`, `channel.name/watching/live`, `flags.*` (action, automod, cheer_message, first_message, highlighted, points_redeemed, reply, restricted, monitored, reward_message, shared, sub_message, system_message, whisper, similar, watch_streak), `message.content/length`, `reward.title/cost/id`.
- [ ] **P1** — `match` с capture-группой, приведение типов, внятные ошибки типов.
- [ ] **P1** — фильтр по external badges и user ID.
- [ ] **P1** — фильтр по каналу, реварду, shared chat.

### Игноры
- [ ] **P0** — игнор пользователей (глобально/по каналу), скрытие сообщений.
- [ ] **P0** — игнор фраз (substring/regex), замена текста (replace), настройки для всех каналов или списка.
- [ ] **P0** — интеграция с Twitch blocked users: `enableTwitchBlockedUsers`, `showBlockedUsers`.
- [ ] **P1** — игнор по user ID, приоритет игнора над хайлайтом.
- [ ] **P1** — «excludeUserMessages» в фильтрах.

### Поиск
- [ ] **P0** — попап `Ctrl+F`: `from:`, `has:link`, `in:`, `is:` (deleted/disabled, sub/subscription, timeout/ban, highlighted, system, first-msg, cheer-msg, redemption, reply, shared), `regex:`, `badge:`, `subtier:`.
- [ ] **P0** — отрицание `!filter:value`, списки через запятую, кавычки для пробелов.
- [ ] **P0** — инкрементальный поиск, подсветка результатов, «Go to message».
- [ ] **P1** — multi-channel поиск `Ctrl+Shift+F`, поиск в `/mentions`, usercard, reply threads.
- [ ] **P1** — кнопки модерации в результатах, контекстное меню, «search in engine».
- [ ] **P2** — полнотекстовый индекс SQLite/FTS5 для истории (у Chatterino поиск по загруженным сообщениям, без БД).

### Similar / R9K
- [ ] **P1** — локальное скрытие похожих сообщений: порог схожести, max delay, max messages, hide same user, hide myself, показывать хайлайты, `flags.similar`.
- [ ] **P1** — настройки `similarity/*`, индикатор скрытых сообщений.
- [ ] **P2** — ML-детект спама (не у Chatterino).

## 13. Модерация

- [ ] **P0** — mod mode на канал: кнопки ban/timeout/delete/unban/mod/unmod/vip/unvip/warn.
- [ ] **P0** — timeout-кнопки с настраиваемыми длительностями (8 штук).
- [ ] **P0** — удаление сообщений, clear chat, purge, «удалено модератором», hide moderated.
- [ ] **P0** — режимы чата: emote-only, subscribers, slow, r9k, followers-only; кнопки/статус.
- [ ] **P0** — команды `/ban`, `/timeout`, `/unban`, `/untimeout`, `/delete`, `/clear`, `/emoteonly`, `/subscribers`, `/slow`, `/r9k`, `/followers`, `/mod`, `/unmod`, `/vip`, `/unvip`, `/announce`, `/warn`, `/shoutout`, `/monitor`, `/restrict`, `/shield`.
- [ ] **P1** — AutoMod: сообщения на проверке, permitted/blocked, цвет, показывать/скрывать blocked terms, `/automod` split.
- [ ] **P1** — suspicious users / low trust, `/lowtrust`, unban requests `/requests`, `/banid`.
- [ ] **P1** — moderation view для канала, viewer list, chatter count, `/chatters`.
- [ ] **P1** — custom mod buttons (иконки/команды), выполнение команд на сообщении.
- [ ] **P1** — логи модерации, сообщения о действиях других модераторов (можно отключить).
- [ ] **P1** — shared chat: модерация с учётом источника, бейджи.
- [ ] **P2** — управление AutoMod-терминами из клиента (у Chatterino в основном отображение; уточнить).
- [ ] **P2** — модерация whispers/репортов.

## 14. Логи, кэш, настройки, персистентность

- [ ] **P0** — локальные текстовые логи каналов: включение, путь, формат таймстампа, только выбранные каналы, отдельные файлы по стримам, try Twitch timestamps.
- [ ] **P0** — папка данных: Windows `%APPDATA%/Chatterino2`, macOS `~/Library/Application Support/chatterino`, Linux `~/.local/share/chatterino`, Flatpak `~/.var/app/...`.
- [ ] **P0** — `settings.json`, `window-layout.json`, `commands.json` + бэкапы `.bkp-N`.
- [ ] **P0** — кэш: emote/badge images, HTTP-кэш, кнопка Clear cache, cached fallback.
- [ ] **P0** — настройки: поиск, навигация, tooltips, сброс, fresh install, portable mode, backup restore dialog.
- [ ] **P1** — раздельные папки Cache/Logs/Misc/Settings, восстановление после повреждения конфига.
- [ ] **P1** — миграции настроек между версиями, `settingsVersion`.
- [ ] **P1** — лимиты scrollback: splitLimit, usercardLimit.
- [ ] **P2** — синхронизация настроек между устройствами (у Chatterino нет).
- [ ] **P2** — встроенный просмотрщик логов (у Chatterino — файлы; проверить).

## 15. Темы и кастомизация

- [ ] **P0** — встроенные темы Light/Dark/System.
- [ ] **P1** — кастомные JSON-темы в папке `Themes`, `$schema`, fallback theme, миграции.
- [ ] **P1** — `/c2-theme-autoreload` для разработки тем.
- [ ] **P1** — цвета: hex `#RGB`, `#RRGGBB`, `#AARRGGBB` (alpha первая!), `#RRRGGGBBB`, `#RRRRGGGGBBBB`, SVG-имена, transparent.
- [ ] **P1** — UI scale, customThemeMultiplier, шрифт чата и UI, boldScale, tab style, scrollbar hide.
- [ ] **P1** — оверлей: opacity, shadow, scale, independent zoom.
- [ ] **P1** — темы должны покрывать: чат, инпут, табы, сплит-хедер, настройки, usercard, поиск, emote picker, tooltips, scrollbar, mentions, highlights.
- [ ] **P2** — редактор тем в приложении, marketplace (у Chatterino нет).
- [ ] **P2** — пользовательские CSS-переменные (freerino может дать больше).

## 16. Twitch-специфичные фичи

- [ ] **P0** — сообщения, подписки, resub, gift subs, prime, founder, bits/cheer.
- [ ] **P0** — рейды, host, announcements (цветные), watch streak, first message.
- [ ] **P0** — whispers, replies/threads.
- [ ] **P0** — channel points: redemption messages, reward title/cost/id, «Highlight my Message».
- [ ] **P0** — clips (`/clip`, `Alt+X`, edit link, title/duration options), stream markers.
- [ ] **P1** — shared chat: `flags.shared`, `is:shared`, бейджи источника, защита от дублей хайлайтов.
- [ ] **P1** — polls: отображение и команды `/poll`, `/cancelpoll`, `/endpoll` (broadcaster).
- [ ] **P1** — predictions: отображение, бейджи, `/prediction`, `/cancelprediction`, `/lockprediction`, `/completeprediction`.
- [ ] **P1** — Hype Chat: сумма, длительность, бейдж.
- [ ] **P1** — power-ups: bits power-up redemptions, «Gigantify an Emote», message effects.
- [ ] **P1** — shield mode, warn, shoutout, monitor/restrict, suspicious users, unban requests.
- [ ] **P1** — viewer list + chatter count + `/chatters`.
- [ ] **P1** — stream title/game/uptime/viewers/live status, followage/subage.
- [ ] **P1** — live notifications, stream online/offline.
- [ ] **P1** — pronouns в usercard.
- [ ] **P1** — Twitch blocked terms / AutoMod messages.
- [ ] **P2** — Twitch polls/predictions в отдельной панели (у Chatterino — в чате/бейджах).
- [ ] **P2** — Twitch stories/feed — нет.
- [ ] **P2** — просмотр стрима внутри клиента — нет, только внешний плеер/браузер/Streamlink.

## 17. Интеграции

- [ ] **P0** — Streamlink: `/streamlink`, custom path, quality, options, custom player URI, open in player.
- [ ] **P1** — браузерное расширение (Firefox/Chrome): native messaging, сообщает текущий просматриваемый канал, attach Chatterino к окну браузера (Windows), fullscreen, custom extension IDs, attach to any process, custom manifest path.
- [ ] **P1** — Image Uploader: drag&drop/paste, multipart POST, настраиваемый URL/field/headers, JSON-селектор `{url}`, `{property.nested}`, массивы `foo.0`, deletion link, ask before upload, import/export, i.nuuls.com по умолчанию.
- [ ] **P1** — Link Previews: Open Graph, кастомные интеграции Twitch/YouTube/Twitter/Imgur/Wikipedia/BTTV/FFZ/Discord/Livestreamfails/Supinic, thumbnails, privacy proxy, настройка размера.
- [ ] **P1** — внешние плееры, `uriScheme`, открытие ссылок в инкогнито.
- [ ] **P1** — системные уведомления/тосты, звуки, taskbar flash.
- [ ] **P2** — self-hosted Chatterino API (link resolver, Twitch emote set resolver) — freerino должен уметь без него.
- [ ] **P2** — Discord Rich Presence, OBS-плагин — у Chatterino нет.
- [ ] **P2** — мобильное расширение/компаньон — нет.

## 18. Плагины

- [ ] **P1** — Lua-плагины (экспериментально): папка `Plugins/<name>/`, `init.lua`, `info.json` (name, description, authors, homepage, tags, semver version, license), `data/`.
- [ ] **P1** — `require`, загрузка модулей, REPL.
- [ ] **P1** — permissions: FilesystemRead, FilesystemWrite (и другие по мере развития).
- [ ] **P1** — API: сообщения (чтение/изменение/добавление), Channel API (read/update, display name change event), completion API, WebSocket API, HTTP handlers, JSON API (`require('chatterino.json')`), текущий аккаунт, `debug.traceback`.
- [ ] **P1** — список включённых плагинов, safe mode отключает плагины, предупреждение о безопасности.
- [ ] **P1** — плагины могут менять слова/сообщения (message introspection/manipulation).
- [ ] **P2** — sandbox-изоляция, подпись плагинов, маркетплейс (у Chatterino нет).
- [ ] **P2** — другие языки плагинов (JS/WASM).

## 19. Служебное и диагностика

- [ ] **P1** — developer logs, crash analysis, environment variables (`CHATTERINO2_LINK_RESOLVER_URL`, `CHATTERINO2_TWITCH_EMOTE_SET_RESOLVER_URL`, proxy и др.).
- [ ] **P1** — About page: версия, ОС, ссылки, uptime API.
- [ ] **P1** — update checker + nightly/beta, сообщение о downgrade.
- [ ] **P1** — `--safe-mode`, `--debug-args`, `--help`.
- [ ] **P1** — понятные ошибки сети/токена/лимитов, reconnect-ссылки.
- [ ] **P1** — логирование в файл, уровни, ротация.
- [ ] **P2** — телеметрия (у Chatterino нет; freerino — opt-in, по умолчанию off).
- [ ] **P2** — встроенный bug report.

## 20. Чего у Chatterino НЕТ (важно не выдумывать)

- Нет TTS (text-to-speech). Это часто путают с форками вроде Dankerino.
- Нет мобильного приложения.
- Нет встроенного просмотра стрима: только браузер, Streamlink, custom player.
- Нет нативной поддержки YouTube/Kick/Trovo — фокус на Twitch (+ экспериментальный IRC).
- Нет голосового чата, звонков, watch party.
- Нет встроенного маркетплейса тем/плагинов.
- Нет синхронизации настроек между устройствами.
- Нет встроенного редактора логов (логи — текстовые файлы).
- Нет поддержки произвольных наборов эмоутов сверх Twitch/BTTV/FFZ/7TV.
- Нет встроенного перевода сообщений (может быть в плагинах).
- Нет модерации вне чата (дашборд, очереди репортов — только ссылки/команды).

## 21. Странности и квирки (важно для спеки)

1. **IRC не отдаёт историю.** При входе в канал видно только новые сообщения; история — через Recent Messages API (последние ~100) или локальные логи.
2. **Twitch-эмоуты приходят с позициями** в теге `emotes`; BTTV/FFZ/7TV приходится искать по тексту. Отсюда разные алгоритмы парсинга.
3. **Конфликты имён эмоутов** решаются приоритетом провайдеров (Twitch → BTTV → FFZ → 7TV); имя может быть занято несколько раз.
4. **Zero-width эмоуты** рисуются поверх предыдущего; при `removeSpacesBetweenEmotes` их выравнивание — отдельная боль.
5. **Эмодзи-наборы**: в выбранном наборе может не быть картинки — fallback на Twitter.
6. **7TV unlisted** по умолчанию скрыты, хотя добавлены в канал.
7. **FFZ live-обновлений нет** (в отличие от BTTV и 7TV); новые эмоуты подтягиваются при reload/перезаходе.
8. **BTTV/7TV live updates** идут через WebSocket; при прокси они могут не работать (Chatterino проксирует только IRC/HTTP).
9. **Токен в `settings.json`** у Chatterino лежит рядом с настройками; freerino должен хранить в keyring.
10. **Shared chat**: одинаковые сообщения из двух каналов; хайлайт срабатывает один раз, часть системных сообщений скрывается.
11. **Sub-эмоуты** могут не загрузиться при плохой сети; есть кэш-фолбэк и сообщение о reload.
12. **Badge API** может упасть; есть локальный бэкап.
13. **Emote picker** перезагружается при reload Twitch-эмоутов, размер сохраняется.
14. **500 символов** — лимит Twitch; клиент показывает индикатор и умеет ограничивать ввод.
15. **Slow mode/timeout**: обратный отсчёт до возможности писать — отдельная настройка, по умолчанию выключена.
16. **Usercard** не резиновый: без recent messages может менять размер.
17. **Streamer Mode** авто-детектит OBS; на Linux/Flatpak есть свои заморочки.
18. **Оверлей** на Wayland плохо таскается (исправляли в 2.5.x).
19. **Кастомные темы** ещё beta, возможны миграции.
20. **Плагины** экспериментальные, безопасность не гарантируется.

## 22. Что забрать в freerino, а что улучшить

Забрать (паритет):
- сетка сплитов + ноутбуки + special splits;
- полный emote-стек Twitch/BTTV/FFZ/7TV + zero-width + picker + completion;
- хайлайты/фильтры/поиск/игноры/similar;
- модерация и usercard;
- темы, Streamer Mode, оверлей, Streamlink, image uploader, link previews;
- плагины (но с нормальным sandbox).

Улучшить:
- токены в keyring, а не в JSON;
- i18n с первого дня (у Chatterino интерфейс в основном английский);
- нормальная SQLite-история и поиск по ней (FTS5), а не только Recent Messages;
- явная модель нескольких аккаунтов и нескольких окон;
- кроссплатформенный overlay без Wayland-боли;
- больше провайдеров эмоутов (по желанию) и настраиваемый порядок приоритетов;
- плагины с capabilities и подписью;
- телеметрия opt-in и прозрачная;
- доступность (screen reader, клавиатурная навигация).

---

## Источники

- `https://wiki.chatterino.com/` — Features, Commands, Filters, Search, Moderation, Themes, Settings, Third party services, Hotkeys, Link Previews, Image Uploader, Glossary.
- `https://github.com/Chatterino/chatterino2` — README, `CHANGELOG.md` (2.5.5), `src/singletons/Settings.hpp`, `docs/wip-plugins.md`.
- `https://github.com/Chatterino/api` — link resolver, Twitch emote set resolver.
- `https://github.com/Chatterino/chatterino-browser-ext` — native messaging, watching.
- API-проверки: BTTV `/3/cached/emotes/global`, FFZ `/v1/set/global`, 7TV `/v3/emote-sets/global` — HTTP 200 на 2026-12-01.
