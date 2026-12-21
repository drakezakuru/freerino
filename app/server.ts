import { appendFileSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import index from "./index.html";
import { parseClearChat, parseClearMessage, parseIrcLine, parsePrivmsg, parseRoomState, parseUserNotice, parseWhisper } from "./src/shared/irc";
import { connectKickChat } from "../community/kick/kick.ts";
import type { BadgeUrls, Emote, ParsedMessage, ServerEvent } from "./src/shared/types";

const PORT = Number(process.env.PORT || 3124);
const UA = "freerino/0.2 (+https://example.invalid/freerino)";
const DATA_DIR = process.env.FREERINO_DATA
  || (import.meta.dir.startsWith("/$bunfs") ? `${process.env.HOME || "."}/.local/share/freerino` : `${import.meta.dir}/data`);
const HISTORY_DIR = `${DATA_DIR}/history`;
const BADGE_DIR = `${DATA_DIR}/badges`;
const LOG_DIR = `${DATA_DIR}/logs`;
const PLUGIN_DIR = `${DATA_DIR}/plugins`;
mkdirSync(HISTORY_DIR, { recursive: true });
mkdirSync(BADGE_DIR, { recursive: true });
mkdirSync(LOG_DIR, { recursive: true });
mkdirSync(PLUGIN_DIR, { recursive: true });

async function readJsonFile(path: string): Promise<any | null> {
  try {
    const file = Bun.file(path);
    if (!(await file.exists())) return null;
    return await file.json();
  } catch {
    return null;
  }
}

async function writeJsonFile(path: string, data: unknown): Promise<void> {
  try {
    await Bun.write(path, JSON.stringify(data));
  } catch {
    // cache is best-effort
  }
}

function logMessage(channel: string, message: ParsedMessage): void {
  if (!/^[a-z0-9_]{1,25}$/.test(channel)) return;
  try {
    const date = new Date(message.timestamp);
    const day = date.toISOString().slice(0, 10);
    const time = date.toISOString().slice(11, 19);
    const dir = `${LOG_DIR}/${channel}`;
    mkdirSync(dir, { recursive: true });
    const text = message.text.replace(/[\r\n]+/g, " ");
    appendFileSync(`${dir}/${day}.log`, `[${day} ${time}] ${message.user.login}: ${text}\n`, "utf8");
  } catch {
    // logging must never break chat
  }
}

function logEvent(channel: string, text: string): void {
  if (!/^[a-z0-9_]{1,25}$/.test(channel)) return;
  try {
    const date = new Date();
    const day = date.toISOString().slice(0, 10);
    const time = date.toISOString().slice(11, 19);
    const dir = `${LOG_DIR}/${channel}`;
    mkdirSync(dir, { recursive: true });
    appendFileSync(`${dir}/${day}.log`, `[${day} ${time}] * ${text}\n`, "utf8");
  } catch {
    // ignore
  }
}

type SocketState = {
  channel?: string;
  token?: string;
  login?: string;
  irc?: WebSocket;
  autoMod?: WebSocket;
  kickSlug?: string;
  kick?: { close: () => void };
};

type EmoteCacheEntry = { at: number; data: Emote[] };
const emoteCache = new Map<string, EmoteCacheEntry>();
const badgeCache = new Map<string, { at: number; data: BadgeUrls }>();
const historyCache = new Map<string, { at: number; data: unknown }>();
let watchingChannel = "";
let watchingAt = 0;
const tokenCache = new Map<string, { at: number; account: { login: string; userId: string; scopes: string[]; clientId: string } }>();
const TTL = 10 * 60 * 1000;
const TOKEN_TTL = 5 * 60 * 1000;
const AUTH_TTL = 10 * 60 * 1000;
const AUTH_CODE_TTL = 60 * 1000;
const AUTH_REDIRECT = `http://localhost:${PORT}/auth/callback`;
const authStates = new Map<string, { verifier: string; clientId: string; createdAt: number }>();
const authCodes = new Map<string, { token: string; login: string; userId: string; scopes: string[]; createdAt: number }>();

function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

async function createPkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

function authError(message: string, status = 400): Response {
  return new Response(
    `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>freerino — вход</title>
    <style>body{background:#0f1117;color:#e7e8ef;font:15px/1.5 system-ui;display:grid;place-items:center;height:100vh;margin:0}
    .card{max-width:520px;padding:28px;border:1px solid #2a3042;border-radius:14px;background:#151822}
    a{color:#a78bfa}</style></head><body><div class="card"><h1>Не удалось войти</h1><p>${escapeHtml(message)}</p>
    <p><a href="/">Вернуться в freerino</a></p></div></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

function cleanupAuth(): void {
  const now = Date.now();
  for (const [key, value] of authStates) if (now - value.createdAt > AUTH_TTL) authStates.delete(key);
  for (const [key, value] of authCodes) if (now - value.createdAt > AUTH_CODE_TTL) authCodes.delete(key);
}
setInterval(cleanupAuth, 60_000);
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "https://www.twitch.tv",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(data: unknown, init?: ResponseInit): Response {
  return Response.json(data, {
    ...init,
    headers: { ...CORS_HEADERS, ...(init?.headers ?? {}) },
  });
}

async function fetchJson(url: string, timeoutMs = 8000): Promise<any> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function fetchText(url: string, timeoutMs = 7000): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/plain" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

async function fetchJsonWith(url: string, headers: Record<string, string>, timeoutMs = 8000): Promise<any> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json", ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

type ChannelInfo = {
  live: boolean;
  uptime?: string;
  title?: string;
  game?: string;
  viewers?: number;
};

const channelInfoCache = new Map<string, { at: number; data: ChannelInfo }>();

async function loadChannelInfo(channel: string): Promise<ChannelInfo> {
  const cached = channelInfoCache.get(channel);
  if (cached && Date.now() - cached.at < 60_000) return cached.data;
  const base = "https://decapi.me/twitch";
  const [uptime, title, game, viewers] = await Promise.all([
    fetchText(`${base}/uptime/${channel}`).catch(() => ""),
    fetchText(`${base}/title/${channel}`).catch(() => ""),
    fetchText(`${base}/game/${channel}`).catch(() => ""),
    fetchText(`${base}/viewercount/${channel}`).catch(() => ""),
  ]);
  const live = Boolean(uptime) && !/offline/i.test(uptime);
  const data: ChannelInfo = {
    live,
    uptime: live ? uptime.trim() : undefined,
    title: title.trim() || undefined,
    game: game.trim() || undefined,
    viewers: Number(viewers.replace(/[^\d]/g, "")) || undefined,
  };
  channelInfoCache.set(channel, { at: Date.now(), data });
  return data;
}

function bttvUrl(id: string, size: 1 | 2 | 3): string {
  return `https://cdn.betterttv.net/emote/${id}/${size}x`;
}

function normalizeBttv(raw: any): Emote[] {
  return (Array.isArray(raw) ? raw : []).map((e) => ({
    id: String(e.id),
    code: String(e.code),
    provider: "bttv" as const,
    urls: { 1: bttvUrl(String(e.id), 1), 2: bttvUrl(String(e.id), 2), 4: bttvUrl(String(e.id), 3) },
    animated: Boolean(e.animated),
  }));
}

function normalizeFfz(raw: any): Emote[] {
  const out: Emote[] = [];
  const sets = raw?.sets ?? {};
  for (const set of Object.values<any>(sets)) {
    for (const e of set?.emoticons ?? []) {
      const urls = e?.urls ?? {};
      const fix = (u?: string) => (u ? (u.startsWith("//") ? `https:${u}` : u) : undefined);
      out.push({
        id: String(e.id),
        code: String(e.name),
        provider: "ffz",
        urls: { 1: fix(urls["1"]), 2: fix(urls["2"]), 4: fix(urls["4"]) },
        animated: Boolean(e.animated),
        zeroWidth: Boolean(e.modifier),
      });
    }
  }
  return out;
}

function normalize7tv(raw: any): Emote[] {
  const list = raw?.emotes ?? raw?.emote_set?.emotes ?? [];
  const out: Emote[] = [];
  for (const e of list) {
    const data = e?.data ?? {};
    if (data.listed === false) continue;
    const host = data.host;
    if (!host?.url) continue;
    const files: any[] = host.files ?? [];
    const urlFor = (size: string) => {
      const file = files.find((f) => f.name === `${size}x.webp`) ?? files.find((f) => f.name === `${size}x.avif`);
      return file ? `${String(host.url).replace(/^\/\//, "https://")}/${file.name}` : undefined;
    };
    out.push({
      id: String(e.id ?? data.id),
      code: String(e.name ?? data.name),
      provider: "7tv",
      urls: { 1: urlFor("1"), 2: urlFor("2"), 4: urlFor("4") },
      animated: Boolean(data.animated),
      zeroWidth: (Number(data.flags) & 1) === 1,
    });
  }
  return out;
}


async function fetchBadges(channel: string): Promise<BadgeUrls> {
  const [globalBadges, channelBadges] = await Promise.all([
    fetchJson("https://api.ivr.fi/v2/twitch/badges/global", 15000).catch(() => []),
    fetchJson(`https://api.ivr.fi/v2/twitch/badges/channel?login=${encodeURIComponent(channel)}`, 15000).catch(() => []),
  ]);
  const map: BadgeUrls = {};
  for (const set of [...(Array.isArray(globalBadges) ? globalBadges : []), ...(Array.isArray(channelBadges) ? channelBadges : [])]) {
    const setId = String(set?.set_id ?? "");
    if (!setId) continue;
    for (const version of set?.versions ?? []) {
      const id = String(version?.id ?? "");
      if (!id) continue;
      map[`${setId}/${id}`] = {
        1: version.image_url_1x,
        2: version.image_url_2x,
        4: version.image_url_4x,
      };
    }
  }
  return map;
}

async function refreshBadges(channel: string, file: string): Promise<BadgeUrls> {
  try {
    const map = await fetchBadges(channel);
    if (Object.keys(map).length > 0) {
      badgeCache.set(channel, { at: Date.now(), data: map });
      void writeJsonFile(file, map);
      return map;
    }
  } catch {
    // fall through to disk/empty
  }
  return {};
}

async function loadBadges(channel: string): Promise<BadgeUrls> {
  const hit = badgeCache.get(channel);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const file = `${BADGE_DIR}/${channel}.json`;
  const disk = await readJsonFile(file);
  if (disk && typeof disk === "object" && Object.keys(disk).length > 0) {
    badgeCache.set(channel, { at: Date.now(), data: disk });
    void refreshBadges(channel, file);
    return disk;
  }
  return refreshBadges(channel, file);
}

async function loadEmotes(channelId?: string): Promise<Emote[]> {
  const key = channelId || "global";
  const hit = emoteCache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  const tasks: Promise<Emote[]>[] = [
    fetchJson("https://api.betterttv.net/3/cached/emotes/global").then(normalizeBttv).catch(() => []),
    fetchJson("https://api.frankerfacez.com/v1/set/global").then(normalizeFfz).catch(() => []),
    fetchJson("https://7tv.io/v3/emote-sets/global").then(normalize7tv).catch(() => []),
  ];

  if (channelId) {
    tasks.push(
      fetchJson(`https://api.betterttv.net/3/cached/users/twitch/${channelId}`)
        .then((r) => normalizeBttv([...(r.channelEmotes ?? []), ...(r.sharedEmotes ?? [])]))
        .catch(() => []),
      fetchJson(`https://api.frankerfacez.com/v1/room/id/${channelId}`).then(normalizeFfz).catch(() => []),
      fetchJson(`https://7tv.io/v3/users/twitch/${channelId}`).then(normalize7tv).catch(() => []),
    );
  }

  const groups = await Promise.all(tasks);
  const seen = new Set<string>();
  const out: Emote[] = [];
  for (const group of groups) {
    for (const emote of group) {
      const id = `${emote.provider}:${emote.code}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(emote);
    }
  }
  emoteCache.set(key, { at: Date.now(), data: out });
  return out;
}

async function loadHelixEmotes(channelId: string | undefined, token: string, clientId: string): Promise<Emote[]> {  const cleanToken = token.replace(/^oauth:/i, "").trim();
  const headers = { Authorization: `Bearer ${cleanToken}`, "Client-Id": clientId };
  const urls = ["https://api.twitch.tv/helix/chat/emotes/global"];
  if (channelId) {
    urls.push(`https://api.twitch.tv/helix/chat/emotes?broadcaster_id=${encodeURIComponent(channelId)}`);
  }
  const groups = await Promise.all(
    urls.map((url) => fetchJsonWith(url, headers).then((data) => Array.isArray(data?.data) ? data.data : []).catch(() => [])),
  );
  const seen = new Set<string>();
  const out: Emote[] = [];
  for (const item of groups.flat()) {
    const code = String(item?.name || "");
    const id = String(item?.id || "");
    if (!code || !id || seen.has(code)) continue;
    seen.add(code);
    out.push({
      id,
      code,
      provider: "twitch",
      urls: {
        1: item?.images?.url_1x,
        2: item?.images?.url_2x,
        4: item?.images?.url_4x,
      },
    });
  }
  return out;
}

async function loadChatters(
  broadcasterId: string,
  moderatorId: string,
  token: string,
  clientId: string,
): Promise<{ userId: string; login: string; name: string }[]> {
  const headers = {
    Authorization: `Bearer ${token.replace(/^oauth:/i, "").trim()}`,
    "Client-Id": clientId,
  };
  const out: { userId: string; login: string; name: string }[] = [];
  let cursor = "";
  for (let page = 0; page < 5; page++) {
    const params = new URLSearchParams({
      broadcaster_id: broadcasterId,
      moderator_id: moderatorId,
      first: "100",
    });
    if (cursor) params.set("after", cursor);
    const data = await fetchJsonWith(`https://api.twitch.tv/helix/chat/chatters?${params}`, headers, 8000);
    for (const item of Array.isArray(data?.data) ? data.data : []) {
      out.push({
        userId: String(item.user_id || ""),
        login: String(item.user_login || "").toLowerCase(),
        name: String(item.user_name || item.user_login || ""),
      });
    }
    cursor = String(data?.pagination?.cursor || "");
    if (!cursor) break;
  }
  return out;
}

async function validateViaCurl(token: string): Promise<any> {
  const proc = Bun.spawn(
    [
      "curl",
      "-sS",
      "--max-time",
      "8",
      "-w",
      "\n%{http_code}",
      "-H",
      `Authorization: OAuth ${token}`,
      "https://id.twitch.tv/oauth2/validate",
    ],
    { stdout: "pipe", stderr: "ignore" },
  );
  const text = await new Response(proc.stdout).text();
  await proc.exited;
  const split = text.lastIndexOf("\n");
  const body = split >= 0 ? text.slice(0, split) : "";
  const status = split >= 0 ? Number(text.slice(split + 1)) : 0;
  if (status !== 200) throw new Error(`Twitch token rejected (${status})`);
  return JSON.parse(body);
}

async function validateToken(token: string): Promise<{ login: string; userId: string; scopes: string[]; clientId: string }> {
  const clean = token.replace(/^oauth:/i, "").trim();
  const cached = tokenCache.get(clean);
  if (cached && Date.now() - cached.at < TOKEN_TTL) return cached.account;
  let data: any;
  try {
    const res = await fetch("https://id.twitch.tv/oauth2/validate", {
      headers: { Authorization: `OAuth ${clean}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`Twitch token rejected (${res.status})`);
    data = await res.json();
  } catch (error) {
    try {
      data = await validateViaCurl(clean);
    } catch {
      throw error;
    }
  }
  const account = {
    login: String(data.login || "").toLowerCase(),
    userId: String(data.user_id || ""),
    scopes: Array.isArray(data.scopes) ? data.scopes : [],
    clientId: String(data.client_id || ""),
  };
  tokenCache.set(clean, { at: Date.now(), account });
  return account;
}

async function connectKick(ws: any, slug: string) {
  const state = ws.data as SocketState;
  state.kickSlug = slug;
  serverSendKick(ws, { type: "status", state: "connecting" });
  try {
    const connection = await connectKickChat(
      slug,
      (message) => {
        const parsed: ParsedMessage = {
          id: message.id,
          channel: slug,
          channelId: String(message.chatroomId),
          user: {
            login: message.login,
            displayName: message.displayName,
            color: message.color,
            badges: [],
          },
          text: message.text,
          timestamp: message.timestamp,
          twitchEmotes: [],
          flags: {},
        };
        serverSendKick(ws, { type: "message", message: parsed });
      },
      (next, message) => {
        serverSendKick(ws, { type: "status", state: next, message });
      },
    );
    state.kick = connection;
    const info = await connection.ready;
    serverSendKick(ws, { type: "account", login: `kick:${info.slug}`, userId: String(info.chatroomId) });
  } catch (error) {
    serverSendKick(ws, { type: "status", state: "error", message: String((error as Error).message) });
  }
}

function serverSendKick(ws: any, event: ServerEvent) {
  try {
    ws.send(JSON.stringify(event));
  } catch {
    // client gone
  }
}

function send(ws: any, event: ServerEvent) {
  try {
    ws.send(JSON.stringify(event));
  } catch {
    // client gone
  }
}

function closeIrc(ws: any) {
  const autoMod: WebSocket | undefined = ws.data?.autoMod;
  if (autoMod) {
    try {
      autoMod.close();
    } catch {
      // ignore
    }
    ws.data.autoMod = undefined;
  }
  const irc: WebSocket | undefined = ws.data?.irc;
  if (irc) {
    try {
      irc.close();
    } catch {
      // ignore
    }
    ws.data.irc = undefined;
  }
}

async function startAutoMod(ws: any, token: string, account: { login: string; userId: string; clientId: string }, channel: string) {
  const clean = token.replace(/^oauth:/i, "").trim();
  const headers = {
    Authorization: `Bearer ${clean}`,
    "Client-Id": account.clientId,
  };
  let broadcasterId = "";
  try {
    const lookup = await fetchJsonWith(
      `https://api.twitch.tv/helix/users?login=${encodeURIComponent(channel)}`,
      headers,
    );
    broadcasterId = String(lookup?.data?.[0]?.id || "");
  } catch {
    // not fatal; EventSub can still report
  }
  if (!broadcasterId) {
    send(ws, { type: "autoModStatus", state: "error", message: "Не удалось определить broadcaster id" });
    return;
  }

  const socket = new WebSocket("wss://eventsub.wss.twitch.tv/ws");
  (ws.data as SocketState).autoMod = socket;
  let sessionId = "";
  let subscribed = false;

  const subscribe = async (type: string) => {
    const res = await fetch("https://api.twitch.tv/helix/eventsub/subscriptions", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        type,
        version: "1",
        condition: {
          broadcaster_user_id: broadcasterId,
          moderator_user_id: account.userId,
        },
        transport: { method: "websocket", session_id: sessionId },
      }),
      signal: AbortSignal.timeout(9000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.message || `HTTP ${res.status}`);
  };

  socket.onmessage = (event) => {
    let data: any;
    try {
      data = JSON.parse(String(event.data));
    } catch {
      return;
    }
    const messageType = data?.metadata?.message_type;
    if (messageType === "session_welcome") {
      sessionId = String(data?.payload?.session?.id || "");
      if (!sessionId) return;
      void (async () => {
        try {
          await subscribe("automod.message.hold");
          await subscribe("automod.message.update");
          subscribed = true;
          send(ws, { type: "autoModStatus", state: "on" });
        } catch (error) {
          send(ws, { type: "autoModStatus", state: "error", message: String((error as Error).message) });
        }
      })();
      return;
    }
    if (messageType !== "notification") return;
    const subscriptionType = String(data?.metadata?.subscription_type || "");
    const payload = data?.payload?.event;
    if (!payload) return;
    if (subscriptionType === "automod.message.hold") {
      const heldAt = Date.parse(String(payload.held_at || "")) || Date.now();
      const message: ParsedMessage = {
        id: String(payload.message_id || ""),
        channel,
        channelId: broadcasterId,
        user: {
          id: String(payload.user_id || ""),
          login: String(payload.user_login || "").toLowerCase(),
          displayName: String(payload.user_name || payload.user_login || ""),
          badges: [],
        },
        text: String(payload.message?.text || ""),
        timestamp: heldAt,
        twitchEmotes: [],
        flags: {},
      };
      send(ws, {
        type: "autoModHold",
        message,
        messageId: message.id,
        category: payload.category ? String(payload.category) : undefined,
        level: Number(payload.level) || undefined,
      });
    } else if (subscriptionType === "automod.message.update") {
      send(ws, {
        type: "autoModUpdate",
        messageId: String(payload.message_id || ""),
        status: String(payload.status || ""),
      });
    }
  };
  socket.onerror = () => {
    if ((ws.data as SocketState).autoMod === socket) {
      send(ws, { type: "autoModStatus", state: "error", message: "EventSub connection error" });
    }
  };
  socket.onclose = () => {
    if ((ws.data as SocketState).autoMod === socket) {
      (ws.data as SocketState).autoMod = undefined;
      if (subscribed) send(ws, { type: "autoModStatus", state: "off" });
    }
  };
}

async function connectIrc(ws: any, channel: string, token: string) {
  closeIrc(ws);
  send(ws, { type: "status", state: "connecting" });
  let account: { login: string; userId: string; scopes: string[]; clientId: string };
  try {
    account = await validateToken(token);
  } catch (e) {
    send(ws, { type: "status", state: "error", message: String((e as Error).message) });
    return;
  }
  if (!account.login) {
    send(ws, { type: "status", state: "error", message: "Empty login in token response" });
    return;
  }

  ws.data.channel = channel;
  ws.data.token = token.replace(/^oauth:/i, "").trim();
  ws.data.login = account.login;
  send(ws, { type: "account", login: account.login, userId: account.userId });
  if (account.clientId && account.scopes.includes("moderator:manage:automod")) {
    void startAutoMod(ws, token, account, channel);
  }

  const clean = ws.data.token;
  const irc = new WebSocket("wss://irc-ws.chat.twitch.tv:443");
  ws.data.irc = irc;

  irc.onopen = () => {
    irc.send("CAP REQ :twitch.tv/tags twitch.tv/commands twitch.tv/membership twitch.tv/echo-message");
    irc.send(`PASS oauth:${clean}`);
    irc.send(`NICK ${account.login}`);
    irc.send(`JOIN #${channel}`);
    send(ws, { type: "status", state: "live" });
  };

  irc.onmessage = (event) => {
    const chunk = String(event.data);
    for (const line of chunk.split("\r\n")) {
      if (!line) continue;
      if (line.startsWith("PING")) {
        irc.send("PONG :tmi.twitch.tv");
        continue;
      }
      const parsed = parseIrcLine(line);
      if (!parsed) continue;
      if (parsed.command === "PRIVMSG") {
        const message = parsePrivmsg(parsed);
        if (message) {
          logMessage(message.channel, message);
          send(ws, { type: "message", message });
        }
        continue;
      }
      if (parsed.command === "CLEARMSG") {
        const cleared = parseClearMessage(parsed);
        if (cleared) {
          logEvent(ws.data?.channel || "", `message deleted ${cleared.id}`);
          send(ws, { type: "clearMessage", ...cleared });
        }
        continue;
      }
      if (parsed.command === "CLEARCHAT") {
        const cleared = parseClearChat(parsed);
        if (cleared) {
          logEvent(ws.data?.channel || "", cleared.login ? `clearchat ${cleared.login}${cleared.duration ? ` ${cleared.duration}s` : ""}` : "clearchat all");
          send(ws, { type: "clearChat", ...cleared });
        }
        continue;
      }
      if (parsed.command === "ROOMSTATE") {
        const state = parseRoomState(parsed);
        if (state) send(ws, { type: "roomState", state });
        continue;
      }
      if (parsed.command === "USERNOTICE") {
        const notice = parseUserNotice(parsed);
        if (notice) {
          logMessage(notice.message.channel, { ...notice.message, text: notice.systemText || notice.message.text });
          send(ws, { type: "userNotice", ...notice });
        }
        continue;
      }
      if (parsed.command === "WHISPER") {
        const whisper = parseWhisper(parsed);
        if (whisper) send(ws, { type: "whisper", message: whisper });
        continue;
      }
      if (parsed.command === "NOTICE") {
        const text = parsed.trailing ?? "";
        if (/authentication failed|login unsuccessful|improperly formatted auth/i.test(text)) {
          send(ws, { type: "status", state: "error", message: text });
        }
        continue;
      }
      if (parsed.command === "RECONNECT") {
        send(ws, { type: "status", state: "connecting", message: "Twitch requested reconnect" });
        try {
          irc.close();
        } catch {
          // ignore
        }
      }
    }
  };

  irc.onclose = () => {
    if (ws.data?.irc === irc) send(ws, { type: "status", state: "closed" });
  };

  irc.onerror = () => {
    if (ws.data?.irc === irc) send(ws, { type: "status", state: "error", message: "IRC connection error" });
  };
}

const server = Bun.serve({
  port: PORT,
  routes: {
    "/": index,
    "/auth/callback": async (req) => {
      const url = new URL(req.url);
      const state = url.searchParams.get("state") || "";
      const code = url.searchParams.get("code") || "";
      const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");
      if (oauthError) return authError(`Twitch: ${oauthError}`);
      const pending = authStates.get(state);
      if (!pending) return authError("Сессия входа истекла. Попробуй снова из freerino.");
      authStates.delete(state);
      if (!code) return authError("Twitch не вернул код авторизации.");
      try {
        const tokenRes = await fetch("https://id.twitch.tv/oauth2/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: pending.clientId,
            code,
            grant_type: "authorization_code",
            redirect_uri: AUTH_REDIRECT,
            code_verifier: pending.verifier,
          }),
        });
        const tokenData: any = await tokenRes.json().catch(() => ({}));
        if (!tokenRes.ok || !tokenData?.access_token) {
          return authError(`Twitch отклонил вход: ${tokenData?.message || tokenRes.status}`);
        }
        const account = await validateToken(String(tokenData.access_token));
        const authCode = crypto.randomUUID();
        authCodes.set(authCode, {
          token: String(tokenData.access_token),
          login: account.login,
          userId: account.userId,
          scopes: account.scopes,
          createdAt: Date.now(),
        });
        return new Response(null, {
          status: 302,
          headers: { Location: `http://localhost:${PORT}/?auth=${authCode}` },
        });
      } catch (error) {
        return authError(`Ошибка обмена кода: ${String((error as Error).message)}`, 502);
      }
    },
    "/api/auth/start": async (req) => {
      if (req.method !== "POST") return json({ error: "Method not allowed" }, { status: 405 });
      try {
        const body: any = await req.json();
        const clientId = String(body?.clientId || "").trim();
        if (!clientId) return json({ error: "clientId is required" }, { status: 400 });
        const { verifier, challenge } = await createPkce();
        const state = crypto.randomUUID();
        authStates.set(state, { verifier, clientId, createdAt: Date.now() });
        const params = new URLSearchParams({
          client_id: clientId,
          redirect_uri: AUTH_REDIRECT,
          response_type: "code",
          scope: "chat:read chat:edit user:read:emotes moderator:read:chatters",
          state,
          code_challenge: challenge,
          code_challenge_method: "S256",
          force_verify: "true",
        });
        return json({ url: `https://id.twitch.tv/oauth2/authorize?${params.toString()}` });
      } catch (error) {
        return json({ error: String((error as Error).message) }, { status: 400 });
      }
    },
    "/api/auth/exchange": async (req) => {
      const url = new URL(req.url);
      const code = url.searchParams.get("code") || "";
      const entry = authCodes.get(code);
      if (!entry || Date.now() - entry.createdAt > AUTH_CODE_TTL) {
        authCodes.delete(code);
        return json({ error: "Код входа истёк. Попробуй снова." }, { status: 410 });
      }
      authCodes.delete(code);
      return json({
        token: entry.token,
        login: entry.login,
        userId: entry.userId,
        scopes: entry.scopes,
      });
    },
    "/api/history": async (req) => {
      const url = new URL(req.url);
      const channel = (url.searchParams.get("channel") || "").replace(/^#/, "").toLowerCase();
      if (!/^[a-z0-9_]{1,25}$/.test(channel)) {
        return json({ error: "bad channel" }, { status: 400 });
      }
      const hit = historyCache.get(channel);
      if (hit && Date.now() - hit.at < 30_000) return json(hit.data);
      const file = `${HISTORY_DIR}/${channel}.json`;
      const disk = await readJsonFile(file);
      if (disk && Array.isArray(disk.messages)) {
        historyCache.set(channel, { at: Date.now(), data: disk });
        void (async () => {
          try {
            const fresh = await fetchJson(
              `https://recent-messages.robotty.de/api/v2/recent-messages/${channel}?limit=100`,
              9000,
            );
            historyCache.set(channel, { at: Date.now(), data: fresh });
            void writeJsonFile(file, fresh);
          } catch {
            // keep cached
          }
        })();
        return json({ ...disk, cached: true });
      }
      try {
        const data = await fetchJson(
          `https://recent-messages.robotty.de/api/v2/recent-messages/${channel}?limit=100`,
          9000,
        );
        historyCache.set(channel, { at: Date.now(), data });
        void writeJsonFile(file, data);
        return json(data);
      } catch (e) {
        if (hit) return json(hit.data);
        return json({ error: String((e as Error).message) }, { status: 502 });
      }
    },
    "/api/logs": async (req) => {
      const url = new URL(req.url);
      const channel = (url.searchParams.get("channel") || "").replace(/^#/, "").toLowerCase();
      if (!/^[a-z0-9_]{1,25}$/.test(channel)) {
        return json({ error: "bad channel" }, { status: 400 });
      }
      const dir = `${LOG_DIR}/${channel}`;
      const date = url.searchParams.get("date") || "";
      if (!date) {
        let dates: string[] = [];
        try {
          dates = readdirSync(dir)
            .filter((name) => /^\d{4}-\d{2}-\d{2}\.log$/.test(name))
            .map((name) => name.slice(0, 10))
            .sort()
            .reverse()
            .slice(0, 60);
        } catch {
          // no logs yet
        }
        return json({ channel, dates });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return json({ error: "bad date" }, { status: 400 });
      }
      try {
        const text = readFileSync(`${dir}/${date}.log`, "utf8");
        const q = (url.searchParams.get("q") || "").trim().toLowerCase();
        const lines = text
          .split(/\r?\n/)
          .filter(Boolean)
          .filter((line) => !q || line.toLowerCase().includes(q))
          .slice(-2000);
        return json({ channel, date, lines });
      } catch {
        return json({ channel, date, lines: [] });
      }
    },
    "/api/user": async (req) => {
      const url = new URL(req.url);
      const login = (url.searchParams.get("login") || "").replace(/^@/, "").toLowerCase();
      if (!/^[a-z0-9_]{1,25}$/.test(login)) return json({ error: "bad login" }, { status: 400 });
      try {
        const data = await fetchJson(`https://api.ivr.fi/v2/twitch/user?login=${encodeURIComponent(login)}`, 8000);
        return json(data);
      } catch (e) {
        return json({ error: String((e as Error).message) }, { status: 502 });
      }
    },
    "/api/channel-info": async (req) => {
      const url = new URL(req.url);
      const channel = (url.searchParams.get("channel") || "").replace(/^#/, "").toLowerCase();
      if (!/^[a-z0-9_]{1,25}$/.test(channel)) {
        return json({ error: "bad channel" }, { status: 400 });
      }
      try {
        return json(await loadChannelInfo(channel));
      } catch (e) {
        return json({ error: String((e as Error).message) }, { status: 502 });
      }
    },
    "/api/chatters": async (req) => {
      if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
      try {
        const body: any = await req.json();
        const token = String(body?.token || "");
        const clientId = String(body?.clientId || "").trim();
        const broadcasterId = String(body?.broadcasterId || "").replace(/[^\d]/g, "");
        const moderatorId = String(body?.moderatorId || "").replace(/[^\d]/g, "");
        if (!token || !clientId || !broadcasterId || !moderatorId) {
          return json({ error: "token, clientId, broadcasterId, moderatorId required" }, { status: 400 });
        }
        return json({ chatters: await loadChatters(broadcasterId, moderatorId, token, clientId) });
      } catch (e) {
        return json({ error: String((e as Error).message) }, { status: 502 });
      }
    },
    "/api/twitch-emotes": async (req) => {
      if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
      try {
        const body: any = await req.json();
        const token = String(body?.token || "");
        const clientId = String(body?.clientId || "").trim();
        const channelId = String(body?.channelId || "").replace(/[^\d]/g, "");
        if (!token || !clientId) return json({ error: "token and clientId required" }, { status: 400 });
        if (channelId && !/^\d{1,20}$/.test(channelId)) return json({ error: "bad channelId" }, { status: 400 });
        return json({ emotes: await loadHelixEmotes(channelId || undefined, token, clientId) });
      } catch (e) {
        return json({ error: String((e as Error).message) }, { status: 502 });
      }
    },
    "/api/watching": async (req) => {
      if (req.method === "POST") {
        try {
          const body: any = await req.json();
          const channel = String(body?.channel || "").replace(/^#/, "").toLowerCase();
          if (!/^[a-z0-9_]{1,25}$/.test(channel)) return json({ error: "bad channel" }, { status: 400 });
          watchingChannel = channel;
          watchingAt = Date.now();
          return json({ ok: true, channel, at: watchingAt });
        } catch (e) {
          return json({ error: String((e as Error).message) }, { status: 400 });
        }
      }
      return json({ channel: watchingChannel, at: watchingAt });
    },
    "/api/automod": async (req) => {
      if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
      try {
        const body: any = await req.json();
        const token = String(body?.token || "").replace(/^oauth:/i, "").trim();
        const clientId = String(body?.clientId || "").trim();
        const userId = String(body?.userId || "").replace(/[^\d]/g, "");
        const msgId = String(body?.msgId || "").trim();
        const action = String(body?.action || "").toUpperCase() === "DENY" ? "DENY" : "ALLOW";
        if (!token || !clientId || !/^\d+$/.test(userId) || !/^[A-Za-z0-9-]{8,80}$/.test(msgId)) {
          return json({ error: "token, clientId, userId, msgId required" }, { status: 400 });
        }
        const res = await fetch("https://api.twitch.tv/helix/moderation/automod/message", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Client-Id": clientId,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ user_id: userId, msg_id: msgId, action }),
          signal: AbortSignal.timeout(9000),
        });
        const data = await res.json().catch(() => null);
        return json(
          { ok: res.ok, status: res.status, data, error: res.ok ? undefined : data?.message || `HTTP ${res.status}` },
          { status: res.ok ? 200 : res.status },
        );
      } catch (e) {
        return json({ error: String((e as Error).message) }, { status: 502 });
      }
    },
    "/api/plugins": async () => {
      try {
        const files = readdirSync(PLUGIN_DIR)
          .filter((name) => /^[a-zA-Z0-9_.-]+\.js$/.test(name))
          .slice(0, 50);
        const plugins = files.map((name) => {
          const code = readFileSync(`${PLUGIN_DIR}/${name}`, "utf8").slice(0, 64 * 1024);
          return { name: name.replace(/\.js$/, ""), code };
        });
        return json({ plugins });
      } catch (e) {
        return json({ plugins: [], error: String((e as Error).message) });
      }
    },
    "/api/streamlink": async (req) => {
      if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
      try {
        const body: any = await req.json();
        const channel = String(body?.channel || "").replace(/^#/, "").toLowerCase();
        if (!/^[a-z0-9_]{1,25}$/.test(channel)) return json({ error: "bad channel" }, { status: 400 });
        const binary = String(body?.path || "streamlink").trim() || "streamlink";
        const quality = String(body?.quality || "best").trim().slice(0, 40) || "best";
        const player = String(body?.player || "").trim().slice(0, 300);
        const args = [binary];
        if (player) args.push("--player", player);
        args.push(`https://www.twitch.tv/${channel}`, quality);
        const process = Bun.spawn(args, { stdout: "ignore", stderr: "ignore", stdin: "ignore" });
        return json({ ok: true, pid: process.pid, command: args });
      } catch (e) {
        return json({ error: String((e as Error).message) }, { status: 502 });
      }
    },
    "/api/emotes": async (req) => {
      const url = new URL(req.url);
      const channelId = url.searchParams.get("channelId") || undefined;
      try {
        const emotes = await loadEmotes(channelId);
        return json({ emotes });
      } catch (e) {
        return json({ error: String((e as Error).message) }, { status: 502 });
      }
    },
    "/api/badges": async (req) => {
      const url = new URL(req.url);
      const channel = (url.searchParams.get("channel") || "").replace(/^#/, "").toLowerCase();
      if (!/^[a-z0-9_]{1,25}$/.test(channel)) {
        return json({ error: "bad channel" }, { status: 400 });
      }
      try {
        return json({ badges: await loadBadges(channel) });
      } catch (e) {
        return json({ error: String((e as Error).message) }, { status: 502 });
      }
    },
    "/api/validate": async (req) => {
      if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
      try {
        const body: any = await req.json();
        const account = await validateToken(String(body?.token || ""));
        return json(account);
      } catch (e) {
        return json({ error: String((e as Error).message) }, { status: 401 });
      }
    },
  },
  fetch(req, srv) {
    const url = new URL(req.url);
    if (url.pathname === "/ws/kick") {
      const slug = (url.searchParams.get("slug") || "").replace(/^@/, "").toLowerCase();
      if (!/^[a-z0-9_-]{1,40}$/.test(slug)) return new Response("Bad Kick slug", { status: 400 });
      if (srv.upgrade(req, { data: { kickSlug: slug } })) return undefined;
      return new Response("WebSocket upgrade failed", { status: 400 });
    }
    if (url.pathname === "/ws") {
      if (srv.upgrade(req)) return undefined;
      return new Response("WebSocket upgrade failed", { status: 400 });
    }
    return new Response("Not found", { status: 404 });
  },
  websocket: {
    open(ws) {
      const data = (ws.data ?? {}) as SocketState;
      ws.data = data;
      if (data.kickSlug) void connectKick(ws, data.kickSlug);
    },
    message(ws, raw) {
      let event: any;
      try {
        event = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (event?.type === "connect") {
        const channel = String(event.channel || "").replace(/^#/, "").toLowerCase();
        if (!/^[a-z0-9_]{1,25}$/.test(channel)) {
          send(ws, { type: "status", state: "error", message: "Bad channel name" });
          return;
        }
        void connectIrc(ws, channel, String(event.token || ""));
        return;
      }
      if (event?.type === "say") {
        const text = String(event.text || "").replace(/[\r\n]+/g, " ").trim();
        const replyTo = String(event.replyTo || "").trim();
        const irc: WebSocket | undefined = (ws.data as SocketState)?.irc;
        const channel = (ws.data as SocketState)?.channel;
        if (!irc || !channel || !text) return;
        if (replyTo && !/^[A-Za-z0-9-]{8,64}$/.test(replyTo)) {
          send(ws, { type: "error", message: "Bad reply message id" });
          return;
        }
        if (text.length > 500) {
          send(ws, { type: "error", message: "Twitch message limit is 500 characters" });
          return;
        }
        const prefix = replyTo ? `@reply-parent-msg-id=${replyTo} ` : "";
        irc.send(`${prefix}PRIVMSG #${channel} :${text}`);
        return;
      }
      if (event?.type === "part") {
        closeIrc(ws);
        send(ws, { type: "status", state: "closed" });
      }
    },
    close(ws) {
      const state = ws.data as SocketState;
      state.kick?.close();
      closeIrc(ws);
    },
  },
});

console.log(`freerino: http://localhost:${server.port}`);
