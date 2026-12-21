import React, { useEffect, useMemo, useRef, useState } from "react";
import { buildRegistry, emoteUrl } from "../shared/emotes";
import type { BadgeUrls, Emote, ParsedMessage, ChannelView } from "../shared/types";
import type { Settings } from "../shared/settings";
import { messageMatches } from "../shared/search";
import { EMOJI_CATEGORIES, searchEmoji } from "../shared/emoji";
import type { Paint } from "../shared/paints";
import { MessageRow } from "./MessageRow";

const PROVIDER_LABEL: Record<string, string> = {
  twitch: "Twitch",
  bttv: "BetterTTV",
  ffz: "FrankerFaceZ",
  "7tv": "7TV",
};

const STATUS_LABEL: Record<ChannelView["status"], string> = {
  idle: "ожидание",
  history: "история",
  connecting: "подключение",
  live: "live",
  closed: "закрыто",
  error: "ошибка",
};

export function Split({
  channel,
  active,
  canSend,
  settings,
  onActivate,
  onClose,
  onSend,
  onLogin,
  onPopup,
  onViewers,
  onStreamlink,
  badges,
  selfLogin,
  replyRequest,
  draftRequest,
  onConsumedRequest,
  onUserClick,
  searchQuery,
  paints,
  style,
}: {
  channel: ChannelView;
  active: boolean;
  canSend: boolean;
  settings: Settings;
  onActivate: () => void;
  onClose: () => void;
  onSend: (login: string, text: string, replyTo?: string) => boolean;
  onLogin: () => void;
  onPopup?: () => void;
  onViewers?: () => void;
  onStreamlink?: () => void;
  badges: BadgeUrls;
  selfLogin: string;
  replyRequest?: { channel: string; message: ParsedMessage } | null;
  draftRequest?: { channel: string; text: string } | null;
  onConsumedRequest?: () => void;
  onUserClick?: (message: ParsedMessage) => void;
  searchQuery?: string;
  paints?: Record<string, Paint>;
  style?: React.CSSProperties;
}) {
  const [input, setInput] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<"emotes" | "emoji">("emotes");
  const [pickerQuery, setPickerQuery] = useState("");
  const [replyTo, setReplyTo] = useState<ParsedMessage | null>(null);
  const [mention, setMention] = useState<{ query: string; start: number; end: number } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const registry = useMemo(() => buildRegistry(channel.emotes), [channel.emotes]);
  const hideUsers = useMemo(
    () => new Set(settings.ignoreUsers.map((name) => name.toLowerCase())),
    [settings.ignoreUsers],
  );
  const hidePhrases = useMemo(
    () => settings.hidePhrases.map((phrase) => phrase.toLowerCase()).filter(Boolean),
    [settings.hidePhrases],
  );
  const highlightWords = useMemo(
    () => settings.highlightWords.map((word) => word.toLowerCase()).filter(Boolean),
    [settings.highlightWords],
  );
  const self = selfLogin.toLowerCase();
  const mentionCandidates = useMemo(() => {
    if (!mention) return [];
    const query = mention.query.toLowerCase();
    const seen = new Set<string>();
    const out: { login: string; displayName: string }[] = [];
    for (let i = channel.messages.length - 1; i >= 0 && out.length < 8; i--) {
      const message = channel.messages[i];
      const login = message.user.login;
      if (seen.has(login)) continue;
      if (query && !login.startsWith(query) && !message.user.displayName.toLowerCase().startsWith(query)) continue;
      seen.add(login);
      out.push({ login, displayName: message.user.displayName });
    }
    return out;
  }, [mention, channel.messages]);
  const visibleMessages = useMemo(() => {
    const visible = [];
    for (const message of channel.messages) {
      if (!settings.showDeleted && message.deleted) continue;
      if (searchQuery?.trim() && !messageMatches(message, searchQuery)) continue;
      if (hideUsers.has(message.user.login.toLowerCase())) continue;
      const lower = message.text.toLowerCase();
      if (hidePhrases.some((phrase) => lower.includes(phrase))) continue;
      visible.push(message);
    }
    return visible;
  }, [channel.messages, hideUsers, hidePhrases, settings.showDeleted, searchQuery]);

  function isHighlighted(message: (typeof channel.messages)[number]): boolean {
    if (settings.highlightOwnMentions && self) {
      const tokens = message.text.toLowerCase().split(/[^a-z0-9_]+/);
      if (tokens.includes(self)) return true;
    }
    const lower = message.text.toLowerCase();
    return highlightWords.some((word) => lower.includes(word));
  }

  const emoteGroups = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const groups: Record<string, Emote[]> = { twitch: [], bttv: [], ffz: [], "7tv": [] };
    for (const emote of channel.emotes) {
      if (q && !emote.code.toLowerCase().includes(q)) continue;
      groups[emote.provider]?.push(emote);
    }
    for (const list of Object.values(groups)) list.sort((a, b) => a.code.localeCompare(b.code));
    return groups;
  }, [channel.emotes, pickerQuery]);

  const emojiGroups = useMemo(() => {
    const query = pickerQuery.trim();
    if (query) return [{ id: "search", label: "Поиск", emojis: searchEmoji(query) }];
    return EMOJI_CATEGORIES;
  }, [pickerQuery]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [channel.messages.length]);

  useEffect(() => {
    if (!replyRequest || replyRequest.channel !== channel.login) return;
    setReplyTo(replyRequest.message);
    inputRef.current?.focus();
    onConsumedRequest?.();
  }, [replyRequest, channel.login, onConsumedRequest]);

  useEffect(() => {
    if (!draftRequest || draftRequest.channel !== channel.login) return;
    setInput(draftRequest.text);
    onConsumedRequest?.();
    requestAnimationFrame(() => {
      const el = inputRef.current;
      el?.focus();
      el?.setSelectionRange(draftRequest.text.length, draftRequest.text.length);
    });
  }, [draftRequest, channel.login, onConsumedRequest]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text) return;
    if (onSend(channel.login, text, replyTo?.id)) {
      setInput("");
      setReplyTo(null);
      setMention(null);
    }
  }

  function updateMention(value: string, caret: number) {
    const before = value.slice(0, Math.max(0, caret));
    const match = before.match(/(?:^|[\s(])@([a-zA-Z0-9_]{0,25})$/);
    if (!match) {
      setMention(null);
      return;
    }
    setMention({ query: match[1], start: caret - match[1].length - 1, end: caret });
    setMentionIndex(0);
  }

  function insertMention(login: string) {
    if (!mention) return;
    const next = `${input.slice(0, mention.start)}@${login} ${input.slice(mention.end)}`;
    setInput(next);
    setMention(null);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      el?.focus();
      const position = mention.start + login.length + 2;
      el?.setSelectionRange(position, position);
    });
  }

  function handleComposerKey(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setMention(null);
      setReplyTo(null);
      return;
    }
    if (!mention || mentionCandidates.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setMentionIndex((index) => (index + 1) % mentionCandidates.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setMentionIndex((index) => (index - 1 + mentionCandidates.length) % mentionCandidates.length);
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      insertMention(mentionCandidates[mentionIndex]?.login ?? mentionCandidates[0].login);
    }
  }

  function insertEmote(code: string) {
    const el = inputRef.current;
    const base = input;
    const start = el?.selectionStart ?? base.length;
    const end = el?.selectionEnd ?? base.length;
    const next = `${base.slice(0, start)}${code} ${base.slice(end)}`;
    setInput(next);
    requestAnimationFrame(() => {
      el?.focus();
      const pos = start + code.length + 1;
      el?.setSelectionRange(pos, pos);
    });
  }

  return (
    <section
      id={`split-${channel.login}`}
      className={`split${active ? " active" : ""}`}
      style={style}
      onMouseDown={onActivate}
      aria-label={`Канал ${channel.login}`}
    >
      <header className="split-head">
        <div className="split-title">
          <span className="hash">#</span>
          <span className="split-name">{channel.login}</span>
          <span className={`pill status-${channel.status}`}>{STATUS_LABEL[channel.status]}</span>
          {channel.roomState?.slow ? <span className="room-pill">slow {channel.roomState.slow}s</span> : null}
          {channel.roomState?.subsOnly ? <span className="room-pill">subs</span> : null}
          {channel.roomState?.emoteOnly ? <span className="room-pill">emotes</span> : null}
          {channel.roomState?.followersOnly ? <span className="room-pill">followers {channel.roomState.followersOnly}m</span> : null}
          {channel.roomState?.r9k ? <span className="room-pill">r9k</span> : null}
          {channel.roomId && <span className="split-room">room {channel.roomId}</span>}
        </div>
        <div className="split-actions">
          {!canSend && (
            <button type="button" className="login-link" onClick={onLogin}>
              войти
            </button>
          )}
          {onPopup && (
            <button type="button" className="icon-button" onClick={onPopup} title="Открыть в отдельном окне">
              ↗
            </button>
          )}
          {onViewers && (
            <button type="button" className="icon-button" onClick={onViewers} title="Зрители в чате">
              👥
            </button>
          )}
          {onStreamlink && (
            <button type="button" className="icon-button" onClick={onStreamlink} title="Открыть через Streamlink">
              ▶
            </button>
          )}
          <button type="button" className="icon-button" onClick={onClose} title="Закрыть сплит">
            ×
          </button>
        </div>
      </header>

      {(channel.info?.title || channel.info?.game || channel.info?.viewers || channel.info?.uptime) && (
        <div className="stream-info">
          {channel.info?.title && <span className="stream-title">{channel.info.title}</span>}
          <span className="stream-meta">
            {channel.info?.game && <span>{channel.info.game}</span>}
            {channel.info?.viewers ? <span>👁 {channel.info.viewers.toLocaleString("ru-RU")}</span> : null}
            {channel.info?.uptime && <span>⏱ {channel.info.uptime}</span>}
          </span>
        </div>
      )}

      <div className="split-messages" ref={listRef}>
        {visibleMessages.length === 0 && (
          <div className="empty-chat">
            <div className="empty-title">Тишина</div>
            <div className="empty-text">
              {channel.status === "error"
                ? channel.error || "Не удалось загрузить историю."
                : channel.messages.length > 0
                  ? "Все сообщения скрыты фильтрами."
                  : "История загружается или в канале нет сообщений."}
            </div>
          </div>
        )}
        {visibleMessages.map((message) => (
          <MessageRow
            key={message.id}
            message={message}
            registry={registry}
            settings={settings}
            badges={badges}
            highlighted={isHighlighted(message)}
            paint={paints?.[message.user.login]}
            onReply={(reply) => {
              setReplyTo(reply);
              inputRef.current?.focus();
            }}
            onUserClick={onUserClick}
          />
        ))}
      </div>

      {pickerOpen && (
        <div className="split-picker">
          <div className="picker-tabs">
            <button
              type="button"
              className={pickerMode === "emotes" ? "active" : ""}
              onClick={() => {
                setPickerMode("emotes");
                setPickerQuery("");
              }}
            >
              Эмоуты
            </button>
            <button
              type="button"
              className={pickerMode === "emoji" ? "active" : ""}
              onClick={() => {
                setPickerMode("emoji");
                setPickerQuery("");
              }}
            >
              Эмодзи
            </button>
          </div>
          <div className="picker-head">
            <input
              autoFocus
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
              placeholder={pickerMode === "emoji" ? "Поиск эмодзи…" : "Поиск эмоутов…"}
            />
            <button type="button" onClick={() => setPickerOpen(false)} title="Закрыть">
              ×
            </button>
          </div>
          <div className="picker-body">
            {pickerMode === "emoji" ? (
              <>
                {emojiGroups.map((group) => (
                  <section key={group.id} className="picker-group">
                    <div className="picker-title">
                      {group.label} <span>{group.emojis.length}</span>
                    </div>
                    <div className="picker-grid picker-emoji-grid">
                      {group.emojis.map((emoji) => (
                        <button
                          type="button"
                          key={`${group.id}:${emoji}`}
                          className="picker-emoji"
                          title={emoji}
                          onClick={() => insertEmote(emoji)}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
                {emojiGroups.every((group) => group.emojis.length === 0) && (
                  <div className="picker-empty">Ничего не найдено.</div>
                )}
              </>
            ) : (
              <>
                {Object.entries(emoteGroups).map(([provider, list]) => (
                  <section key={provider} className="picker-group">
                    <div className="picker-title">
                      {PROVIDER_LABEL[provider] ?? provider} <span>{list.length}</span>
                    </div>
                    <div className="picker-grid">
                      {list.slice(0, 300).map((emote) => (
                        <button
                          type="button"
                          key={`${emote.provider}:${emote.id}:${emote.code}`}
                          className="picker-emote"
                          title={emote.code}
                          onClick={() => insertEmote(emote.code)}
                        >
                          <img src={emoteUrl(emote)} alt={emote.code} loading="lazy" draggable={false} />
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
                {channel.emotes.length === 0 && <div className="picker-empty">Эмоуты ещё не загрузились.</div>}
              </>
            )}
          </div>
        </div>
      )}

      {replyTo && (
        <div className="reply-bar">
          <span>
            Ответ <b>@{replyTo.user.login}</b>
            {replyTo.text && <span className="reply-preview">{replyTo.text}</span>}
          </span>
          <button type="button" onClick={() => setReplyTo(null)} title="Отменить ответ">
            ×
          </button>
        </div>
      )}

      <form className="split-composer" onSubmit={submit}>
        {mention && mentionCandidates.length > 0 && (
          <div className="mention-pop" role="listbox" aria-label="Упоминания">
            {mentionCandidates.map((user, index) => (
              <button
                key={user.login}
                type="button"
                role="option"
                aria-selected={index === mentionIndex}
                className={`mention-item${index === mentionIndex ? " active" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insertMention(user.login)}
              >
                <span>@{user.login}</span>
                <span className="mention-display">{user.displayName}</span>
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          className="emote-button"
          onClick={() => {
            onActivate();
            setPickerOpen((v) => !v);
          }}
          title="Эмоуты"
        >
          ☺
        </button>
        <input
          ref={inputRef}
          value={input}
          onChange={(event) => {
            const value = event.target.value;
            setInput(value);
            updateMention(value, event.target.selectionStart ?? value.length);
          }}
          onClick={(event) => updateMention(input, event.currentTarget.selectionStart ?? input.length)}
          onKeyDown={handleComposerKey}
          onFocus={onActivate}
          placeholder={canSend ? `Написать в #${channel.login}…` : "Войдите по токену, чтобы писать…"}
          aria-label={`Сообщение в ${channel.login}`}
        />
        <button type="submit" className="send-button" disabled={!canSend}>
          →
        </button>
      </form>
    </section>
  );
}
