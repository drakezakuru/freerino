import React, { useEffect, useId, useRef, useState } from "react";
import { badgeImage } from "../shared/emotes";
import { colorForUser } from "../shared/irc";
import type { BadgeUrls, ChatUser, ParsedMessage } from "../shared/types";

function userColor(user: ChatUser): string {
  return user.color || colorForUser(user.login);
}

interface IvrUser {
  avatar?: string;
  displayName?: string;
  createdAt?: string;
}

function pickIvrUser(data: unknown): IvrUser | null {
  const list: unknown[] = Array.isArray(data) ? data : [data];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const user: IvrUser = {
      avatar:
        typeof record.avatar === "string" && record.avatar
          ? record.avatar
          : typeof record.logo === "string" && record.logo
            ? record.logo
            : undefined,
      displayName: typeof record.displayName === "string" && record.displayName ? record.displayName : undefined,
      createdAt: typeof record.createdAt === "string" && record.createdAt ? record.createdAt : undefined,
    };
    if (user.avatar || user.displayName || user.createdAt) return user;
  }
  return null;
}

function formatCreatedAt(value: string | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
}

const USER_CARD_STYLES = `
.user-card-overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(5, 6, 10, 0.68);
  backdrop-filter: blur(4px);
  animation: user-card-fade 120ms ease-out;
}

@keyframes user-card-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes user-card-in {
  from { opacity: 0; transform: translateY(6px) scale(0.98); }
  to { opacity: 1; transform: none; }
}

.user-card-panel {
  box-sizing: border-box;
  width: min(380px, calc(100vw - 32px));
  max-height: calc(100vh - 32px);
  overflow: auto;
  padding: 18px;
  background: var(--modal-bg, #141722);
  color: var(--text, #e7e8ef);
  border: 1px solid var(--line, #262b3a);
  border-radius: 16px;
  box-shadow: 0 30px 90px rgba(0, 0, 0, 0.55);
  outline: none;
  animation: user-card-in 140ms ease-out;
}

.user-card-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.user-card-avatar-wrap {
  flex: none;
  width: 64px;
  height: 64px;
  display: grid;
  place-items: center;
  overflow: hidden;
  background: var(--hover, rgba(255, 255, 255, 0.06));
  border: 1px solid var(--line, #262b3a);
  border-radius: 50%;
}

.user-card-avatar {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.user-card-avatar-fallback {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  color: var(--muted, #8b90a3);
  background: var(--hover, rgba(255, 255, 255, 0.06));
  font-size: 24px;
  font-weight: 700;
  text-transform: uppercase;
}

.user-card-identity {
  flex: 1;
  min-width: 0;
  padding-top: 2px;
}

.user-card-name-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.user-card-name {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.user-card-badges {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px;
}

.user-card-badge {
  display: block;
  width: auto;
  height: 18px;
}

.user-card-login {
  margin-top: 2px;
  color: var(--muted, #8b90a3);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.user-card-meta {
  margin-top: 4px;
  color: var(--muted, #8b90a3);
  font-size: 11.5px;
}

.user-card-close {
  flex: none;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  padding: 0;
  background: transparent;
  color: var(--muted, #8b90a3);
  border: 1px solid transparent;
  border-radius: 8px;
  font-size: 20px;
  line-height: 1;
}

.user-card-close:hover {
  color: var(--text, #e7e8ef);
  background: var(--hover, rgba(255, 255, 255, 0.06));
}

.user-card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--line, #262b3a);
}

.user-card-action {
  flex: 1 1 auto;
  padding: 7px 10px;
  background: transparent;
  color: var(--text, #e7e8ef);
  border: 1px solid var(--line, #262b3a);
  border-radius: 8px;
  font-size: 12.5px;
  line-height: 1.3;
  white-space: nowrap;
}

.user-card-action:hover {
  background: var(--hover, rgba(255, 255, 255, 0.06));
  color: var(--accent-2, #a78bfa);
  border-color: var(--accent, #8b5cf6);
}

.user-card-mod {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line, #262b3a);
}

.user-card-mod-button {
  flex: 1 1 auto;
  padding: 6px 9px;
  background: transparent;
  color: var(--text, #e7e8ef);
  border: 1px solid var(--line, #262b3a);
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.3;
  white-space: nowrap;
}

.user-card-mod-button:hover {
  background: var(--hover, rgba(255, 255, 255, 0.06));
  border-color: var(--muted, #8b90a3);
}

.user-card-danger {
  color: var(--red, #fb7185);
  border-color: var(--red, #fb7185);
}

.user-card-danger:hover {
  color: var(--red, #fb7185);
  border-color: var(--red, #fb7185);
  background: var(--hover, rgba(255, 255, 255, 0.06));
}

.user-card-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

.user-card-close-button {
  padding: 7px 14px;
  background: transparent;
  color: var(--muted, #8b90a3);
  border: 1px solid var(--line, #262b3a);
  border-radius: 8px;
  font-size: 12.5px;
}

.user-card-close-button:hover {
  color: var(--text, #e7e8ef);
  background: var(--hover, rgba(255, 255, 255, 0.06));
  border-color: var(--accent, #8b5cf6);
}

.user-card-panel button:focus-visible {
  outline: 2px solid var(--accent-2, #a78bfa);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .user-card-overlay,
  .user-card-panel {
    animation: none;
  }
}
`;

export function UserCard({
  message,
  badges,
  canModerate,
  onClose,
  onReply,
  onMention,
  onWhisper,
  onModerate,
  onOpenProfile,
  onCopy,
}: {
  message: ParsedMessage;
  badges: BadgeUrls;
  canModerate?: boolean;
  onClose: () => void;
  onReply: (message: ParsedMessage) => void;
  onMention: (login: string) => void;
  onWhisper?: (login: string) => void;
  onModerate?: (
    action: "delete" | "timeout" | "ban" | "unban" | "purge" | "shared-ban",
    message: ParsedMessage,
    durationSeconds?: number,
  ) => void;
  onOpenProfile?: (login: string) => void;
  onCopy?: (text: string) => void;
}) {
  const login = message.user.login;
  const [profile, setProfile] = useState<IvrUser | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const loginId = useId();

  useEffect(() => {
    if (!login) return;
    const controller = new AbortController();
    let active = true;

    setProfile(null);
    setAvatarFailed(false);

    async function loadProfile() {
      try {
        const response = await fetch(
          `/api/user?login=${encodeURIComponent(login)}`,
          {
            signal: controller.signal,
            headers: { Accept: "application/json" },
          },
        );
        if (!response.ok) return;
        const data: unknown = await response.json();
        if (!active) return;
        const user = pickIvrUser(data);
        if (user) setProfile(user);
      } catch {
        // Сеть недоступна или запрос отменён — остаётся заглушка с первой буквой.
        if (active) setAvatarFailed(true);
      }
    }

    void loadProfile();

    return () => {
      active = false;
      controller.abort();
    };
  }, [login]);

  useEffect(() => {
    const previous = document.activeElement;
    cardRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const displayName = profile?.displayName?.trim() || message.user.displayName || login;
  const initial = Array.from(displayName || "?")[0]?.toUpperCase() ?? "?";
  const color = userColor(message.user);
  const createdAt = formatCreatedAt(profile?.createdAt);
  const showAvatar = Boolean(profile?.avatar) && !avatarFailed;

  function handleBackdropClick(event: React.MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) onClose();
  }

  return (
    <div className="user-card-overlay" onClick={handleBackdropClick}>
      <div
        ref={cardRef}
        className="user-card user-card-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={loginId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <style>{USER_CARD_STYLES}</style>

        <div className="user-card-head">
          <div className="user-card-avatar-wrap">
            {showAvatar ? (
              <img
                className="user-card-avatar"
                src={profile?.avatar}
                alt={`Аватар ${displayName}`}
                draggable={false}
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <span className="user-card-avatar-fallback" aria-hidden="true">
                {initial}
              </span>
            )}
          </div>

          <div className="user-card-identity">
            <div className="user-card-name-row">
              <span className="user-card-name" id={titleId} style={{ color }}>
                {displayName}
              </span>
              <span className="user-card-badges">
                {(message.user.badges ?? []).map((badge) => {
                  const src = badgeImage(badges, badge);
                  if (!src) return null;
                  return (
                    <img
                      key={`${badge.set}/${badge.version}`}
                      className="user-card-badge"
                      src={src}
                      alt={badge.set}
                      title={`${badge.set} / ${badge.version}`}
                      loading="lazy"
                      draggable={false}
                    />
                  );
                })}
              </span>
            </div>
            <div className="user-card-login" id={loginId}>
              @{login}
            </div>
            {createdAt && <div className="user-card-meta">Аккаунт с {createdAt}</div>}
          </div>

          <button type="button" className="user-card-close" onClick={onClose} aria-label="Закрыть карточку">
            ×
          </button>
        </div>

        <div className="user-card-actions" role="group" aria-label="Действия">
          <button type="button" className="user-card-action" onClick={() => onReply(message)}>
            Ответить
          </button>
          <button type="button" className="user-card-action" onClick={() => onMention(login)}>
            Упомянуть
          </button>
          {onWhisper && (
            <button type="button" className="user-card-action" onClick={() => onWhisper(login)}>
              Whisper
            </button>
          )}
          {onOpenProfile && (
            <button type="button" className="user-card-action" onClick={() => onOpenProfile(login)}>
              Профиль
            </button>
          )}
          {onCopy && (
            <button type="button" className="user-card-action" onClick={() => onCopy(login)}>
              Копировать ник
            </button>
          )}
        </div>

        {canModerate && (
          <div className="user-card-mod" role="group" aria-label="Модерация">
            {message.id && (
              <button
                type="button"
                className="user-card-mod-button user-card-danger"
                onClick={() => onModerate?.("delete", message)}
              >
                Удалить сообщение
              </button>
            )}
            <button
              type="button"
              className="user-card-mod-button"
              onClick={() => onModerate?.("timeout", message, 600)}
            >
              Таймаут 10 мин
            </button>
            <button
              type="button"
              className="user-card-mod-button user-card-danger"
              onClick={() => onModerate?.("ban", message)}
            >
              Бан
            </button>
            <button
              type="button"
              className="user-card-mod-button"
              onClick={() => onModerate?.("unban", message)}
            >
              Разбан
            </button>
            <button
              type="button"
              className="user-card-mod-button user-card-danger"
              onClick={() => onModerate?.("purge", message)}
            >
              Purge загруженных
            </button>
            <button
              type="button"
              className="user-card-mod-button"
              onClick={() => onModerate?.("shared-ban", message)}
            >
              Shared ban
            </button>
          </div>
        )}

        <div className="user-card-foot">
          <button type="button" className="user-card-close-button" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
