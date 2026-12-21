import React from "react";
import { badgeImage, buildSpans, emoteUrl } from "../shared/emotes";
import { colorForUser } from "../shared/irc";
import { emojiUrl, isEmojiOnly, splitEmoji, type EmojiSet } from "../shared/emoji";
import { paintStyle, type Paint } from "../shared/paints";
import type { BadgeUrls, Emote, ParsedMessage } from "../shared/types";
import type { Settings } from "../shared/settings";

function TextWithLinks({ text, emojiSet, large }: { text: string; emojiSet?: EmojiSet; large?: boolean }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noreferrer noopener">
            {part}
          </a>
        ) : (
          <React.Fragment key={i}>
            {splitEmoji(part, emojiSet).map((piece, j) =>
              piece.type === "emoji" ? (
                <img
                  key={`${i}-${j}-${piece.emoji}`}
                  className={`emoji${large ? " emoji-large" : ""}`}
                  src={piece.url}
                  alt={piece.emoji}
                  title={piece.emoji}
                  loading="lazy"
                  draggable={false}
                  onError={(event) => {
                    const img = event.currentTarget;
                    if (img.dataset.fallback) return;
                    img.dataset.fallback = "1";
                    img.src = emojiUrl(piece.emoji, "twemoji");
                  }}
                />
              ) : (
                <React.Fragment key={`${i}-${j}-text`}>{piece.text}</React.Fragment>
              ),
            )}
          </React.Fragment>
        ),
      )}
    </>
  );
}

export function MessageRow({
  message,
  registry,
  settings,
  badges,
  highlighted,
  onReply,
  onUserClick,
  paint,
}: {
  message: ParsedMessage;
  registry: Map<string, Emote>;
  settings: Settings;
  badges: BadgeUrls;
  highlighted?: boolean;
  onReply?: (message: ParsedMessage) => void;
  onUserClick?: (message: ParsedMessage) => void;
  paint?: Paint;
}) {
  const spans = buildSpans(message, registry);
  const color = message.user.color || colorForUser(message.user.login);
  const time = new Date(message.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const emojiOnly = isEmojiOnly(message.text);

  return (
    <div id={`msg-${message.id}`} className={`message${message.flags.action ? " message-action" : ""}${highlighted ? " highlighted" : ""}${message.deleted ? " message-deleted" : ""}${message.system ? " message-system" : ""}${message.flags.announcement ? " message-announcement" : ""}${emojiOnly ? " emoji-only" : ""}`}>
      {settings.showTimestamps && <span className="message-time">{time}</span>}
      {settings.showBadges && (
        <span className="message-badges">
          {message.user.badges.map((badge) => {
            const src = badgeImage(badges, badge);
            if (!src) return null;
            return (
              <img
                key={`${badge.set}/${badge.version}`}
                className="badge"
                src={src}
                alt={badge.set}
                title={`${badge.set} / ${badge.version}`}
                loading="lazy"
                draggable={false}
              />
            );
          })}
        </span>
      )}
      {message.flags.firstMessage && (
        <span className="first-message" title="Первое сообщение">
          ★
        </span>
      )}
      {message.replyTo && (
        <span className="message-replyctx" title={message.replyTo.text}>
          ↪ {message.replyTo.displayName || message.replyTo.login || "reply"}
        </span>
      )}
      <span
        className={`message-user${onUserClick ? " clickable" : ""}${paint ? " painted" : ""}`}
        style={(paint ? paintStyle(paint) : { color }) as React.CSSProperties}
        onClick={onUserClick ? () => onUserClick(message) : undefined}
        title={onUserClick ? "Открыть карточку пользователя" : undefined}
      >
        {message.user.displayName}
      </span>
      <span className="message-colon">:</span>{" "}
      <span className="message-text">
        {spans.map((span, i) =>
          span.type === "emote" ? (
            <img
              key={`${span.emote.provider}:${span.emote.code}:${i}`}
              className={`emote${span.emote.zeroWidth ? " emote-zw" : ""}`}
              src={emoteUrl(span.emote)}
              alt={span.emote.code}
              title={span.emote.code}
              loading="lazy"
              draggable={false}
            />
          ) : (
            <TextWithLinks key={i} text={span.text} emojiSet={settings.emojiSet} large={emojiOnly} />
          ),
        )}
      </span>
      {onReply && (
        <button type="button" className="message-reply" title="Ответить" onClick={() => onReply(message)}>
          ↪
        </button>
      )}
      {message.deleted && <span className="message-deleted-mark" title="Сообщение удалено">удалено</span>}
    </div>
  );
}
