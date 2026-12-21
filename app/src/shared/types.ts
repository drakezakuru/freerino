export type EmoteProvider = "twitch" | "bttv" | "ffz" | "7tv";

export interface Emote {
  id: string;
  code: string;
  provider: EmoteProvider;
  urls: { 1?: string; 2?: string; 4?: string };
  animated?: boolean;
  zeroWidth?: boolean;
}

export interface Badge {
  set: string;
  version: string;
}

export interface ChatUser {
  id?: string;
  login: string;
  displayName: string;
  color?: string;
  badges: Badge[];
}

export interface TwitchEmoteRef {
  id: string;
  code: string;
  start: number; // code point index, inclusive
  end: number; // code point index, inclusive
}

export interface ReplyContext {
  id: string;
  login: string;
  displayName?: string;
  text?: string;
}

export interface ParsedMessage {
  id: string;
  channel: string;
  channelId?: string;
  user: ChatUser;
  text: string;
  timestamp: number;
  twitchEmotes: TwitchEmoteRef[];
  replyTo?: ReplyContext;
  deleted?: boolean;
  deletedBy?: string;
  system?: boolean;
  flags: {
    firstMessage?: boolean;
    reply?: boolean;
    action?: boolean;
    cheer?: number;
    mod?: boolean;
    subscriber?: boolean;
    vip?: boolean;
    shared?: boolean;
    announcement?: boolean;
  };
}

export interface RoomState {
  emoteOnly?: boolean;
  slow?: number;
  subsOnly?: boolean;
  followersOnly?: number;
  r9k?: boolean;
}

export interface ChannelInfo {
  live: boolean;
  uptime?: string;
  title?: string;
  game?: string;
  viewers?: number;
}

export interface SpanText {
  type: "text";
  text: string;
}

export interface SpanEmote {
  type: "emote";
  emote: Emote;
}

export type Span = SpanText | SpanEmote;

export type ServerEvent =
  | { type: "status"; state: "connecting" | "live" | "closed" | "error"; message?: string }
  | { type: "message"; message: ParsedMessage }
  | { type: "account"; login: string; userId: string }
  | { type: "clearMessage"; id: string; login?: string }
  | { type: "clearChat"; login?: string; userId?: string; duration?: number }
  | { type: "roomState"; state: RoomState }
  | { type: "userNotice"; message: ParsedMessage; msgId: string; systemText: string }
  | { type: "whisper"; message: ParsedMessage }
  | {
      type: "autoModHold";
      message: ParsedMessage;
      messageId: string;
      category?: string;
      level?: number;
    }
  | { type: "autoModUpdate"; messageId: string; status: "approved" | "denied" | string }
  | { type: "autoModStatus"; state: "on" | "off" | "error"; message?: string }
  | { type: "error"; message: string };

export type ClientEvent =
  | { type: "connect"; channel: string; token: string }
  | { type: "say"; text: string; replyTo?: string }
  | { type: "part" };

export type ChannelStatus = "idle" | "history" | "connecting" | "live" | "closed" | "error";

export interface ChannelView {
  login: string;
  roomId?: string;
  messages: ParsedMessage[];
  emotes: Emote[];
  status: ChannelStatus;
  roomState?: RoomState;
  info?: ChannelInfo;
  error?: string;
}

export type BadgeUrls = Record<string, { 1?: string; 2?: string; 4?: string }>;
