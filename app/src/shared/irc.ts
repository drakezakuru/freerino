import type { Badge, ParsedMessage, RoomState, TwitchEmoteRef } from "./types";

export interface IrcMessage {
  tags: Record<string, string>;
  prefix?: string;
  command: string;
  params: string[];
  trailing?: string;
}

function unescapeTag(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = value[++i];
    switch (next) {
      case "s":
        out += " ";
        break;
      case ":":
        out += ";";
        break;
      case "r":
        out += "\r";
        break;
      case "n":
        out += "\n";
        break;
      case "\\":
        out += "\\";
        break;
      default:
        out += next ?? "";
    }
  }
  return out;
}

export function parseIrcLine(line: string): IrcMessage | null {
  let rest = line.replace(/\r$/, "");
  if (!rest) return null;

  const tags: Record<string, string> = {};
  if (rest.startsWith("@")) {
    const space = rest.indexOf(" ");
    if (space < 0) return null;
    const rawTags = rest.slice(1, space);
    rest = rest.slice(space + 1);
    for (const part of rawTags.split(";")) {
      if (!part) continue;
      const eq = part.indexOf("=");
      if (eq < 0) tags[part] = "";
      else tags[part.slice(0, eq)] = unescapeTag(part.slice(eq + 1));
    }
  }

  let prefix: string | undefined;
  if (rest.startsWith(":")) {
    const space = rest.indexOf(" ");
    if (space < 0) return null;
    prefix = rest.slice(1, space);
    rest = rest.slice(space + 1);
  }

  let trailing: string | undefined;
  const trailingAt = rest.indexOf(" :");
  if (trailingAt >= 0) {
    trailing = rest.slice(trailingAt + 2);
    rest = rest.slice(0, trailingAt);
  }

  const parts = rest.split(" ").filter(Boolean);
  const command = (parts.shift() ?? "").toUpperCase();
  if (!command) return null;

  return { tags, prefix, command, params: parts, trailing };
}

function splitBadges(raw: string | undefined): Badge[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => {
      const slash = entry.indexOf("/");
      if (slash < 0) return null;
      return { set: entry.slice(0, slash), version: entry.slice(slash + 1) };
    })
    .filter((b): b is Badge => b !== null);
}

function parseTwitchEmotes(raw: string | undefined): TwitchEmoteRef[] {
  if (!raw) return [];
  const refs: TwitchEmoteRef[] = [];
  for (const group of raw.split("/")) {
    const colon = group.indexOf(":");
    if (colon < 0) continue;
    const id = group.slice(0, colon);
    for (const range of group.slice(colon + 1).split(",")) {
      const dash = range.indexOf("-");
      if (dash < 0) continue;
      const start = Number(range.slice(0, dash));
      const end = Number(range.slice(dash + 1));
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      refs.push({ id, code: "", start, end });
    }
  }
  return refs;
}

export function parsePrivmsg(irc: IrcMessage): ParsedMessage | null {
  if (irc.command !== "PRIVMSG") return null;
  const channelRaw = irc.params[0] ?? "";
  if (!channelRaw.startsWith("#")) return null;
  const channel = channelRaw.slice(1).toLowerCase();
  const text = irc.trailing ?? "";
  const tags = irc.tags;

  const login = (tags.login || irc.prefix?.split("!")[0] || "").toLowerCase();
  if (!login || !tags.id) return null;

  const emotes = parseTwitchEmotes(tags.emotes);
  const codePoints = Array.from(text);
  for (const ref of emotes) {
    ref.code = codePoints.slice(ref.start, ref.end + 1).join("");
  }

  const flags: ParsedMessage["flags"] = {
    firstMessage: tags["first-msg"] === "1",
    reply: Boolean(tags["reply-parent-msg-id"]),
    action: text.startsWith("\u0001ACTION ") && text.endsWith("\u0001"),
    cheer: tags.bits ? Number(tags.bits) || undefined : undefined,
    mod: tags.mod === "1",
    subscriber: tags.subscriber === "1",
    vip: tags.vip === "1",
  };

  let body = text;
  if (flags.action) body = text.slice(8, -1);

  const replyId = tags["reply-parent-msg-id"];
  const replyTo = replyId
    ? {
        id: replyId,
        login: (tags["reply-parent-user-login"] || "").toLowerCase(),
        displayName: tags["reply-parent-display-name"] || undefined,
        text: tags["reply-parent-msg-body"] || undefined,
      }
    : undefined;

  return {
    id: tags.id,
    channel,
    channelId: tags["room-id"],
    user: {
      id: tags["user-id"],
      login,
      displayName: tags["display-name"] || login,
      color: tags.color || undefined,
      badges: splitBadges(tags.badges),
    },
    text: body,
    timestamp: Number(tags["tmi-sent-ts"]) || Date.now(),
    twitchEmotes: emotes,
    replyTo,
    flags,
  };
}

function tagsUser(tags: Record<string, string>, prefix?: string): ParsedMessage["user"] | null {
  const login = (tags.login || prefix?.split("!")[0] || "").toLowerCase();
  if (!login) return null;
  return {
    id: tags["user-id"],
    login,
    displayName: tags["display-name"] || login,
    color: tags.color || undefined,
    badges: splitBadges(tags.badges),
  };
}

function channelFrom(irc: IrcMessage): string {
  return (irc.params[0] || "").replace(/^#/, "").toLowerCase();
}

export function parseClearMessage(irc: IrcMessage): { id: string; login?: string } | null {
  if (irc.command !== "CLEARMSG") return null;
  const id = irc.tags["target-msg-id"];
  if (!id) return null;
  return { id, login: (irc.tags.login || "").toLowerCase() || undefined };
}

export function parseClearChat(irc: IrcMessage): { login?: string; userId?: string; duration?: number } | null {
  if (irc.command !== "CLEARCHAT") return null;
  const duration = Number(irc.tags["ban-duration"]);
  return {
    login: (irc.trailing || "").toLowerCase() || undefined,
    userId: irc.tags["target-user-id"],
    duration: Number.isFinite(duration) && duration > 0 ? duration : undefined,
  };
}

export function parseRoomState(irc: IrcMessage): RoomState | null {
  if (irc.command !== "ROOMSTATE") return null;
  const slow = Number(irc.tags.slow);
  const followers = Number(irc.tags["followers-only"]);
  return {
    emoteOnly: irc.tags["emote-only"] === "1",
    slow: Number.isFinite(slow) && slow > 0 ? slow : 0,
    subsOnly: irc.tags["subs-only"] === "1",
    followersOnly: Number.isFinite(followers) && followers > 0 ? followers : 0,
    r9k: irc.tags.r9k === "1",
  };
}

export function parseUserNotice(irc: IrcMessage): {
  message: ParsedMessage;
  msgId: string;
  systemText: string;
} | null {
  if (irc.command !== "USERNOTICE") return null;
  const channel = channelFrom(irc);
  const user = tagsUser(irc.tags, irc.prefix);
  if (!channel || !user) return null;
  const msgId = irc.tags["msg-id"] || "notice";
  const systemText = irc.tags["system-msg"] || irc.trailing || "";
  const text = irc.trailing || systemText;
  const emotes = parseTwitchEmotes(irc.tags.emotes);
  const codePoints = Array.from(text);
  for (const ref of emotes) {
    ref.code = codePoints.slice(ref.start, ref.end + 1).join("");
  }
  return {
    msgId,
    systemText,
    message: {
      id: irc.tags.id || `notice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      channel,
      channelId: irc.tags["room-id"],
      user,
      text,
      timestamp: Number(irc.tags["tmi-sent-ts"]) || Date.now(),
      twitchEmotes: emotes,
      system: true,
      flags: {
        subscriber: msgId.startsWith("sub") || msgId.startsWith("resub") || msgId === "giftpaidupgrade",
        announcement: msgId === "announcement",
        shared: Boolean(irc.tags["source-room-id"]),
        firstMessage: irc.tags["first-msg"] === "1",
        mod: irc.tags.mod === "1",
      },
    },
  };
}

export function parseWhisper(irc: IrcMessage): ParsedMessage | null {
  if (irc.command !== "WHISPER") return null;
  const user = tagsUser(irc.tags, irc.prefix);
  if (!user) return null;
  const text = irc.trailing || "";
  const emotes = parseTwitchEmotes(irc.tags.emotes);
  const codePoints = Array.from(text);
  for (const ref of emotes) {
    ref.code = codePoints.slice(ref.start, ref.end + 1).join("");
  }
  return {
    id: irc.tags["message-id"] || irc.tags.id || `whisper-${Date.now()}`,
    channel: "whisper",
    user,
    text,
    timestamp: Number(irc.tags["tmi-sent-ts"]) || Date.now(),
    twitchEmotes: emotes,
    flags: { action: text.startsWith("\u0001ACTION ") && text.endsWith("\u0001") },
  };
}

const COLORS = [  "#ff4d4d",
  "#ff9f1a",
  "#ffd166",
  "#7bd88f",
  "#4dd0e1",
  "#5c9dff",
  "#b388ff",
  "#ff7ad9",
];

export function colorForUser(login: string): string {
  let hash = 0;
  for (let i = 0; i < login.length; i++) hash = (hash * 31 + login.charCodeAt(i)) | 0;
  return COLORS[Math.abs(hash) % COLORS.length];
}
