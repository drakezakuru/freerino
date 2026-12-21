import { parseCommands, type CustomCommand } from "./commands";

export type Theme = "dark" | "light";
export type EmojiSet = "twemoji" | "google" | "apple" | "facebook";

export interface Settings {
  theme: Theme;
  customTheme: string;
  fontSize: number;
  emoteScale: number;
  emojiSet: EmojiSet;
  showTimestamps: boolean;
  showBadges: boolean;
  showDeleted: boolean;
  compact: boolean;
  highlightOwnMentions: boolean;
  highlightWords: string[];
  hidePhrases: string[];
  ignoreUsers: string[];
  notifyMentions: boolean;
  notifySound: boolean;
  autoModEnabled: boolean;
  autoModWords: string[];
  streamlinkPath: string;
  streamlinkQuality: string;
  streamlinkPlayer: string;
  pluginsEnabled: boolean;
  commands: CustomCommand[];
  communityUrl: string;
  paintColors: string[];
  paintAngle: number;
  clientId: string;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  customTheme: "",
  fontSize: 14,
  emoteScale: 1,
  emojiSet: "twemoji",
  showTimestamps: true,
  showBadges: true,
  showDeleted: true,
  compact: false,
  highlightOwnMentions: true,
  highlightWords: [],
  hidePhrases: [],
  ignoreUsers: [],
  notifyMentions: false,
  notifySound: false,
  autoModEnabled: false,
  autoModWords: [],
  streamlinkPath: "streamlink",
  streamlinkQuality: "best",
  streamlinkPlayer: "",
  pluginsEnabled: false,
  commands: [],
  communityUrl: "http://localhost:3125",
  paintColors: ["#8b5cf6", "#22d3ee"],
  paintAngle: 90,
  clientId: "",
};

const KEY = "freerino.settings.v1";

function cleanList(value: unknown, limit = 100): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const text = String(item ?? "").trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= limit) break;
  }
  return out;
}

function cleanCommands(value: unknown): CustomCommand[] {
  if (typeof value === "string") return parseCommands(value);
  if (!Array.isArray(value)) return [];
  const out: CustomCommand[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const trigger = String(record.trigger ?? "").trim();
    const text = String(record.text ?? "").trim();
    if (!trigger || !text || seen.has(trigger.toLowerCase())) continue;
    seen.add(trigger.toLowerCase());
    out.push({ trigger, text });
    if (out.length >= 200) break;
  }
  return out;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const data = JSON.parse(raw) as Partial<Settings>;
    const theme: Theme = data.theme === "light" ? "light" : "dark";
    const emojiSet: EmojiSet = ["twemoji", "google", "apple", "facebook"].includes(String(data.emojiSet))
      ? (data.emojiSet as EmojiSet)
      : "twemoji";
    const fontSize = Number(data.fontSize);
    const emoteScale = Number(data.emoteScale);
    const rawColors = Array.isArray(data.paintColors) ? data.paintColors : [];
    const paintColors = rawColors
      .map((color) => String(color))
      .filter((color) => /^#[0-9a-f]{6}$/i.test(color))
      .slice(0, 4);
    if (paintColors.length < 2) paintColors.push(...DEFAULT_SETTINGS.paintColors.slice(paintColors.length));
    const paintAngle = Number(data.paintAngle);
    const communityUrl =
      typeof data.communityUrl === "string" && /^https?:\/\//i.test(data.communityUrl)
        ? data.communityUrl.replace(/\/+$/, "")
        : DEFAULT_SETTINGS.communityUrl;
    return {
      theme,
      customTheme: typeof data.customTheme === "string" ? data.customTheme : "",
      emojiSet,
      fontSize: Number.isFinite(fontSize) ? Math.min(20, Math.max(12, fontSize)) : DEFAULT_SETTINGS.fontSize,
      emoteScale: Number.isFinite(emoteScale) ? Math.min(1.8, Math.max(0.6, emoteScale)) : DEFAULT_SETTINGS.emoteScale,
      showTimestamps: data.showTimestamps !== false,
      showBadges: data.showBadges !== false,
      showDeleted: data.showDeleted !== false,
      compact: data.compact === true,
      highlightOwnMentions: data.highlightOwnMentions !== false,
      highlightWords: cleanList(data.highlightWords),
      hidePhrases: cleanList(data.hidePhrases),
      ignoreUsers: cleanList(data.ignoreUsers).map((name) => name.replace(/^@/, "").toLowerCase()),
      notifyMentions: data.notifyMentions === true,
      notifySound: data.notifySound === true,
      autoModEnabled: data.autoModEnabled === true,
      autoModWords: cleanList((data as Record<string, unknown>).autoModWords),
      streamlinkPath: typeof data.streamlinkPath === "string" && data.streamlinkPath.trim() ? data.streamlinkPath.trim() : "streamlink",
      streamlinkQuality: typeof data.streamlinkQuality === "string" && data.streamlinkQuality.trim() ? data.streamlinkQuality.trim() : "best",
      streamlinkPlayer: typeof data.streamlinkPlayer === "string" ? data.streamlinkPlayer.trim() : "",
      pluginsEnabled: data.pluginsEnabled === true,
      commands: cleanCommands((data as Record<string, unknown>).commands),
      communityUrl,
      paintColors,
      paintAngle: Number.isFinite(paintAngle) ? Math.min(360, Math.max(0, paintAngle)) : 90,
      clientId: typeof data.clientId === "string" ? data.clientId.trim() : "",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // storage disabled; settings stay in memory
  }
}
