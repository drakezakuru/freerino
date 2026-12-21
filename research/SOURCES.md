# Источники исследования (комната А)

> **Комнате Б читать нельзя.** Здесь сырые ссылки и заметки, которые использовались для спек. Они не являются спецификацией и могут содержать заблуждения.

Дата сбора: 2026-12-01.

## Chatterino

- Главная: https://wiki.chatterino.com/
- Features: https://wiki.chatterino.com/Twitch/, https://wiki.chatterino.com/Settings/, https://wiki.chatterino.com/Themes/, https://wiki.chatterino.com/Hotkeys/
- Chat: https://wiki.chatterino.com/Commands/, https://wiki.chatterino.com/Filters/, https://wiki.chatterino.com/Search/, https://wiki.chatterino.com/Regex/
- Moderation: https://wiki.chatterino.com/Moderation/
- Integrations: https://wiki.chatterino.com/Link%20Previews/, https://wiki.chatterino.com/Image%20Uploader/, https://wiki.chatterino.com/Third_party_services/
- Glossary/Help: https://wiki.chatterino.com/Glossary/, https://wiki.chatterino.com/Help/
- Репозиторий: https://github.com/Chatterino/chatterino2
- CHANGELOG: https://raw.githubusercontent.com/Chatterino/chatterino2/master/CHANGELOG.md
- Настройки: https://raw.githubusercontent.com/Chatterino/chatterino2/master/src/singletons/Settings.hpp
- Плагины: https://raw.githubusercontent.com/Chatterino/chatterino2/master/docs/wip-plugins.md
- Emote popup (структура вкладок): https://raw.githubusercontent.com/Chatterino/chatterino2/master/src/widgets/dialogs/EmotePopup.cpp
- API: https://github.com/Chatterino/api
- Браузерное расширение: https://github.com/Chatterino/chatterino-browser-ext
- Emoji-наборы: https://raw.githubusercontent.com/Chatterino/chatterino2/master/src/providers/emoji/Emojis.cpp

## Twitch

- IRC: https://dev.twitch.tv/docs/chat/irc/
- Chat/Helix: https://dev.twitch.tv/docs/api/reference/#get-global-chat-emotes
- EventSub: https://dev.twitch.tv/docs/eventsub/
- OAuth: https://dev.twitch.tv/docs/authentication/
- Scopes: https://dev.twitch.tv/docs/authentication/scopes/
- Badges: https://dev.twitch.tv/docs/api/reference/#get-global-chat-badges
- Chat message: https://dev.twitch.tv/docs/chat/

## Провайдеры эмоутов

- BTTV API: https://api.betterttv.net/3/cached/emotes/global ; https://api.betterttv.net/3/cached/users/twitch/{id}
- FFZ API: https://api.frankerfacez.com/v1/set/global ; https://api.frankerfacez.com/v1/room/id/{id}
- 7TV API: https://7tv.io/v3/emote-sets/global ; https://7tv.io/v3/users/twitch/{id} ; https://events.7tv.io/v3
- CDN: cdn.betterttv.net, cdn.frankerfacez.com, cdn.7tv.app

## Прочее

- Recent Messages: https://recent-messages.robotty.de/api/v2/recent-messages/{channel}
- Pronouns (проверить): https://pronouns.alejo.io/
- Unicode emoji data: https://unicode.org/Public/emoji/
- Emoji CDN (pajbot, используется Chatterino): https://pajbot.com/static/emoji-v2/

## Проверки API (2026-12-01)

| URL | Статус |
|---|---|
| `https://api.betterttv.net/3/cached/emotes/global` | 200 |
| `https://api.frankerfacez.com/v1/set/global` | 200 |
| `https://7tv.io/v3/emote-sets/global` | 200 |
| `https://recent-messages.robotty.de/api/v2/recent-messages/xqc?limit=5` | 200 |
| `https://badges.twitch.tv/v1/badges/global/display` | 000 (устарел/недоступен; использовать Helix) |

## Заметки

- Chatterino 2.5.5, лицензия MIT.
- 239 ключей настроек, 1362 записи CHANGELOG.
- Emote popup: Favourite, Subs, Channel, Global, Emojis.
- Эмодзи-наборы: Google (fallback), Twitter, Apple, Facebook.
- TTS у Chatterino нет (не путать с форками).
- Браузерное расширение: native messaging, watching, attach (Windows).
- Токен в Chatterino хранится в settings.json — freerino должен в keyring.

## Что перепроверить

- Лимиты IRC/whisper на 2026.
- Точные msg-id USERNOTICE.
- Shared chat теги.
- Hype Chat теги.
- Порядок бейджей.
- Scope-имена.
