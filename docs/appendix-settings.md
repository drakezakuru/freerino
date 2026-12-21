# Приложение: все ключи настроек Chatterino (239)

> Источник: `src/singletons/Settings.hpp` ветки master, проверено 2026-12-01. Это **ключи**, а не полная схема значений; часть настроек хранится вложенно или создаётся в рантайме, поэтому список может отличаться на 1–2 пункта от конкретной сборки. Для freerino полезна как чек-лист паритета, а не как контракт.

## Сводка

| Группа | Ключей | Что настраивает |
|---|---:|---|
| `appearance` | 81 | Внешний вид: шрифты, масштаб, сообщения, табы, сплит-хедер, скроллбар, оверлей, бейджи. |
| `behaviour` | 34 | Поведение: автодополнение, скролл, дубликаты, поиск, spellcheck, автозакрытие попапов. |
| `cache` | 1 | Путь к кэшу. |
| `emotes` | 23 | Эмоуты: провайдеры, масштаб, zero-width, анимации, избранное, emoji-набор. |
| `experiments` | 1 | Экспериментальные флаги. |
| `external` | 11 | Внешние инструменты: image uploader, Streamlink, URI-схема. |
| `extraChannels` | 1 | Дополнительные каналы (live). |
| `filtering` | 2 | Фильтры сообщений. |
| `highlighting` | 4 | Хайлайты: алерты, звук, blacklist, mentions. |
| `ignore` | 3 | Игноры: Twitch blocked users, фразы. |
| `links` | 4 | Ссылки: двойной клик, tooltip, lowercase, unshorten. |
| `logging` | 7 | Логи: включение, путь, каналы, формат, per-stream. |
| `misc` | 22 | Разное: версии, scrollback, Twitch history, pronouns, overlay, extensions, incognito. |
| `moderation` | 4 | Модерация: действия, timeout-кнопки, AutoMod, blocked terms. |
| `nicknames` | 1 | Никнеймы пользователей. |
| `notifications` | 8 | Уведомления: звук, тост, taskbar, live. |
| `pings` | 1 | Muted pings. |
| `plugins` | 6 | Плагины: список, REPL, support. |
| `similarity` | 9 | Локальное скрытие похожих сообщений (R9K-подобное). |
| `sound` | 2 | Звуковой бэкенд, miniaudio. |
| `streamerMode` | 11 | Streamer Mode: что скрывать/мьютить. |
| `timeouts` | 1 | Timeout-кнопки. |
| `ui` | 1 | UI: кнопка Send. |
| `whispers` | 1 | Whispers: inline. |

## `appearance` — 81

Внешний вид: шрифты, масштаб, сообщения, табы, сплит-хедер, скроллбар, оверлей, бейджи.

```
/appearance/badges/bttv, /appearance/badges/ChannelAuthority, /appearance/badges/chatterino,
/appearance/badges/ffz, /appearance/badges/GlobalAuthority, /appearance/badges/predictions,
/appearance/badges/seventv, /appearance/badges/subscription, /appearance/badges/useCustomFfzModeratorBadges,
/appearance/badges/useCustomFfzVipBadges, /appearance/badges/vanity, /appearance/boldScale,
/appearance/currentFontFamily, /appearance/currentFontSize, /appearance/currentFontWeight,
/appearance/customThemeMultiplier, /appearance/enableAnimationsWhenFocused,
/appearance/growWrappedNotebookLines, /appearance/hidePreferencesButton, /appearance/hideReplyContext,
/appearance/hideUserButton, /appearance/lastPopup/size, /appearance/messages/alternateMessageBackground,
/appearance/messages/announcements/showHeader, /appearance/messages/boldUsernames,
/appearance/messages/collapseLongMessages, /appearance/messages/collapseMessagesMinLines,
/appearance/messages/colorizeNicknames, /appearance/messages/colorUsernames,
/appearance/messages/fadeMessageHistory, /appearance/messages/findAllUsernames,
/appearance/messages/header/showTimestamps, /appearance/messages/hideDeletionActions,
/appearance/messages/hideMessageTimestampsWhenLive, /appearance/messages/hideModerated,
/appearance/messages/hideModerationActions, /appearance/messages/lastMessageColor,
/appearance/messages/lastMessagePattern, /appearance/messages/messageOverflow,
/appearance/messages/separateMessages, /appearance/messages/showLastMessageIndicator,
/appearance/messages/showMessageLength, /appearance/messages/showSendWaitTimer,
/appearance/messages/showTimestamps, /appearance/messages/showTwitchGifs,
/appearance/messages/subscriptions/showHeader, /appearance/messages/timestampFormat,
/appearance/messages/twitchGifScale, /appearance/messages/usernameDisplayMode,
/appearance/messages/watchstreaks/showHeader, /appearance/messages/wrapAsciiArt,
/appearance/overlay/backgroundOpacity, /appearance/overlay/scaleFactor, /appearance/overlay/shadow,
/appearance/overlay/shadowColor, /appearance/overlay/shadowOffsetX, /appearance/overlay/shadowOffsetY,
/appearance/overlay/shadowOpacity, /appearance/overlay/shadowRadius, /appearance/pulseTextInputOnSelfMessage,
/appearance/scrollbar/hideHighlights, /appearance/scrollbar/hideThumb, /appearance/showEmptyInputBox,
/appearance/showReplyButton, /appearance/showTabCloseButton, /appearance/showTabLiveButton,
/appearance/smoothScrolling, /appearance/smoothScrollingNewMessages, /appearance/splitheader/showGame,
/appearance/splitheader/showTitle, /appearance/splitheader/showUptime,
/appearance/splitheader/showViewerCount, /appearance/stripReplyMention, /appearance/tabDirection,
/appearance/tabStyle, /appearance/tabVisibility, /appearance/thumbnailSize, /appearance/thumbnailSizeStream,
/appearance/uiScale2, /appearance/useCustomWindowFrame, /appearance/windowAlwaysOnTop
```

## `behaviour` — 34

Поведение: автодополнение, скролл, дубликаты, поиск, spellcheck, автозакрытие попапов.

```
/behaviour/allowDuplicateMessages, /behaviour/alwaysShowPinnedMessage, /behaviour/autoCloseThreadPopup,
/behaviour/autoCloseUserPopup, /behaviour/autocompletion/alwaysIncludeBroadcasterInUserCompletions,
/behaviour/autocompletion/emoteCompletionWithColon,
/behaviour/autocompletion/onlyFetchChattersForSmallerStreamers,
/behaviour/autocompletion/prefixOnlyCompletion, /behaviour/autocompletion/showUsernameCompletionMenu,
/behaviour/autocompletion/smallStreamerLimit, /behaviour/autocompletion/userCompletionOnlyWithAt,
/behaviour/autorun, /behaviour/autoSubToParticipatedThreads, /behaviour/deletedMessageLengthLimit,
/behaviour/disableTabRenamingOnClick, /behaviour/mentionUsersWithAt, /behaviour/mentionUsersWithComma,
/behaviour/mouseScrollMultiplier, /behaviour/pauseChatModifier, /behaviour/pauseOnHoverDuration,
/behaviour/search/enabled, /behaviour/search/engineName, /behaviour/search/engineUrl,
/behaviour/search/incognito, /behaviour/sharedChatAlwaysShowBadge,
/behaviour/sharedChatSessionRefreshInterval, /behaviour/showJoins, /behaviour/showParts,
/behaviour/spellChecking/defaultDictionary, /behaviour/spellChecking/enabled,
/behaviour/spellChecking/suggestions/count, /behaviour/usernameRightClickBehavior,
/behaviour/usernameRightClickBehaviorWithModifier, /behaviour/usernameRightClickModifier
```

## `cache` — 1

Путь к кэшу.

```
/cache/path
```

## `emotes` — 23

Эмоуты: провайдеры, масштаб, zero-width, анимации, избранное, emoji-набор.

```
/emotes/bttv/channel, /emotes/bttv/global, /emotes/bttv/liveupdates, /emotes/bttv/sendActivity,
/emotes/emojiSet, /emotes/enableEmoteImages, /emotes/enableGifAnimations, /emotes/enableZeroWidthEmotes,
/emotes/favouriteEmojis, /emotes/favouriteEmotes, /emotes/ffz/channel, /emotes/ffz/global,
/emotes/gigantifiedScale, /emotes/removeSpacesBetweenEmotes, /emotes/scale, /emotes/scaleEmotesByLineHeight,
/emotes/seventv/channel, /emotes/seventv/eventapi, /emotes/seventv/global, /emotes/seventv/sendActivity,
/emotes/showUnlistedSevenTVEmotes, /emotes/stackBits, /emotes/tooltipScale
```

## `experiments` — 1

Экспериментальные флаги.

```
/experiments/useSmartEmoteCompletion
```

## `external` — 11

Внешние инструменты: image uploader, Streamlink, URI-схема.

```
/external/imageUploader/deletionLink, /external/imageUploader/enabled, /external/imageUploader/formField,
/external/imageUploader/headers, /external/imageUploader/link, /external/imageUploader/url,
/external/streamlink/customPath, /external/streamlink/options, /external/streamlink/quality,
/external/streamlink/useCustomPath, /external/urischeme
```

## `extraChannels` — 1

Дополнительные каналы (live).

```
/extraChannels/live/showTitle
```

## `filtering` — 2

Фильтры сообщений.

```
/filtering/excludeUserMessages, /filtering/filters
```

## `highlighting` — 4

Хайлайты: алерты, звук, blacklist, mentions.

```
/highlighting/alerts, /highlighting/alwaysPlaySound, /highlighting/blacklist, /highlighting/mentions
```

## `ignore` — 3

Игноры: Twitch blocked users, фразы.

```
/ignore/enableTwitchBlockedUsers, /ignore/phrases, /ignore/showBlockedUsers
```

## `links` — 4

Ссылки: двойной клик, tooltip, lowercase, unshorten.

```
/links/doubleClickToOpen, /links/linkInfoTooltip, /links/linkLowercase, /links/unshortLinks
```

## `logging` — 7

Логи: включение, путь, каналы, формат, per-stream.

```
/logging/channels, /logging/enabled, /logging/logTimestampFormat, /logging/onlyLogListedChannels,
/logging/path, /logging/separatelyStoreStreamLogs, /logging/tryUseTwitchTimestamps
```

## `misc` — 22

Разное: версии, scrollback, Twitch history, pronouns, overlay, extensions, incognito.

```
/misc/additionalExtensionIDs, /misc/askOnImageUpload, /misc/askOnTabVisibilityToggle,
/misc/attachExtensionToAnyProcess, /misc/beta, /misc/chatSendProtocol, /misc/currentVersion,
/misc/emotesTooltipPreview, /misc/extension/customManifestFormat, /misc/extension/customManifestPath,
/misc/lockNotebookLayout, /misc/openLinksIncognito, /misc/openStreamsIncognito, /misc/overlayKnowledgeLevel,
/misc/scrollback/splitLimit, /misc/scrollback/usercardLimit, /misc/settingsVersion, /misc/showPronouns,
/misc/startUpNotification, /misc/twitch/loadMessageHistoryOnConnect, /misc/twitch/messageHistoryLimit,
/misc/twitch/messageHistoryUrl
```

## `moderation` — 4

Модерация: действия, timeout-кнопки, AutoMod, blocked terms.

```
/moderation/actions, /moderation/showBlockedTermAutomodMessages, /moderation/timeoutAction,
/moderation/timeoutStackStyle
```

## `nicknames` — 1

Никнеймы пользователей.

```
/nicknames
```

## `notifications` — 8

Уведомления: звук, тост, taskbar, live.

```
/notifications/customPlaySound, /notifications/enableFlashTaskbar, /notifications/enablePlaySound,
/notifications/enableToast, /notifications/highlightSoundPath, /notifications/onAnyChannel,
/notifications/openFromToast, /notifications/suppressInitialLive
```

## `pings` — 1

Muted pings.

```
/pings/muted
```

## `plugins` — 6

Плагины: список, REPL, support.

```
/plugins/enabledPlugins, /plugins/repl/enabled, /plugins/repl/fontFamily, /plugins/repl/fontSize,
/plugins/repl/fontStyle, /plugins/supportEnabled
```

## `similarity` — 9

Локальное скрытие похожих сообщений (R9K-подобное).

```
/similarity/colorSimilarDisabled, /similarity/hideSimilar, /similarity/hideSimilarBySameUser,
/similarity/hideSimilarMaxDelay, /similarity/hideSimilarMaxMessagesToCheck, /similarity/hideSimilarMyself,
/similarity/shownSimilarTriggerHighlights, /similarity/similarityEnabled, /similarity/similarityPercentage
```

## `sound` — 2

Звуковой бэкенд, miniaudio.

```
/sound/backend, /sound/miniaudio/keepEngineAlive
```

## `streamerMode` — 11

Streamer Mode: что скрывать/мьютить.

```
/streamerMode/enabled, /streamerMode/hideBlockedTermText, /streamerMode/hideLinkThumbnails,
/streamerMode/hideModActions, /streamerMode/hideRestrictedUsers, /streamerMode/hideUsercardAvatars,
/streamerMode/hideUserNotes, /streamerMode/hideViewerCountAndDuration, /streamerMode/muteMentions,
/streamerMode/suppressInlineWhispers, /streamerMode/supressLiveNotifications
```

## `timeouts` — 1

Timeout-кнопки.

```
/timeouts/timeoutButtons
```

## `ui` — 1

UI: кнопка Send.

```
/ui/showSendButton
```

## `whispers` — 1

Whispers: inline.

```
/whispers/enableInlineWhispers
```

---

## Как это использовать

- В `SPEC-004` и `SPEC-002` ссылаться на ключи, а не на UI-лейблы: лейблы меняются, ключи стабильнее.

- При реализации не копировать схему целиком: сгруппировать в своём формате, но сохранить семантику.

- Миграции настроек — обязательны: у Chatterino есть `settingsVersion`, `bkp-N` и backup restore dialog.
