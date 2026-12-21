import React, { useEffect, useRef, useState } from "react";
import { parseIrcLine, parsePrivmsg } from "./shared/irc";
import type { BadgeUrls, ChannelInfo, ChannelStatus, Emote, ParsedMessage, RoomState, ServerEvent } from "./shared/types";
import { loadSettings, saveSettings, type Settings } from "./shared/settings";
import { messageMatches } from "./shared/search";
import { expandCommand, findCommand } from "./shared/commands";
import { normalizePaint, paintStyle, type Paint } from "./shared/paints";
import { clearLayout, loadLayout, saveLayout } from "./shared/layout";
import { Split } from "./components/Split";
import { SettingsModal } from "./components/SettingsModal";
import { UserCard } from "./components/UserCard";

interface ChannelState {
  login: string;
  roomId?: string;
  messages: ParsedMessage[];
  emotes: Emote[];
  badges: BadgeUrls;
  status: ChannelStatus;
  roomState?: RoomState;
  info?: ChannelInfo;
  error?: string;
  ws?: WebSocket;
  seen: Set<string>;
}

interface Account {
  login: string;
  userId: string;
  scopes: string[];
  clientId?: string;
}

function normalizeChannel(value: string): string {
  return value.trim().replace(/^#/, "").replace(/^https?:\/\/[^/]+\//, "").toLowerCase();
}

function normalizeSizes(order: string[], sizes: Record<string, number>): Record<string, number> {
  const next: Record<string, number> = {};
  const total = order.reduce((sum, login) => sum + (sizes[login] ?? 1), 0) || 1;
  for (const login of order) next[login] = ((sizes[login] ?? 1) / total) * 100;
  return next;
}

export function App() {
  const [channels, setChannels] = useState<ChannelState[]>([]);
  const [splitOrder, setSplitOrder] = useState<string[]>([]);
  const [splitSizes, setSplitSizes] = useState<Record<string, number>>({});
  const [active, setActive] = useState("");
  const [token, setToken] = useState("");
  const tokenRef = useRef("");
  const [account, setAccount] = useState<Account | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [tokenDraft, setTokenDraft] = useState("");
  const [loginError, setLoginError] = useState("");
  const [adding, setAdding] = useState("");
  const [notice, setNotice] = useState("");
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const accountRef = useRef<Account | null>(account);
  accountRef.current = account;
  const audioRef = useRef<AudioContext | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [logsChannel, setLogsChannel] = useState("");
  const [logsDates, setLogsDates] = useState<string[]>([]);
  const [logsDate, setLogsDate] = useState("");
  const [logsLines, setLogsLines] = useState<string[]>([]);
  const [logsQuery, setLogsQuery] = useState("");
  const [userCard, setUserCard] = useState<ParsedMessage | null>(null);
  const [replyRequest, setReplyRequest] = useState<{ channel: string; message: ParsedMessage } | null>(null);
  const [draftRequest, setDraftRequest] = useState<{ channel: string; text: string } | null>(null);
  const [dragLogin, setDragLogin] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchChannel, setSearchChannel] = useState("");
  const [mentions, setMentions] = useState<{ channel: string; message: ParsedMessage }[]>([]);
  const [mentionsOpen, setMentionsOpen] = useState(false);
  const [whispers, setWhispers] = useState<ParsedMessage[]>([]);
  const [whispersOpen, setWhispersOpen] = useState(false);
  const [autoModQueue, setAutoModQueue] = useState<
    { channel: string; message: ParsedMessage; source?: "local" | "twitch" }[]
  >([]);
  const [autoModOpen, setAutoModOpen] = useState(false);
  const [autoModStatus, setAutoModStatus] = useState("");
  const [paints, setPaints] = useState<Record<string, Paint>>({});
  const [paintStatus, setPaintStatus] = useState("");
  const [pluginNames, setPluginNames] = useState<string[]>([]);
  const pluginTransforms = useRef<((message: ParsedMessage, context: { channel: string }) => ParsedMessage | null | void)[]>([]);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewersChannel, setViewersChannel] = useState("");
  const [viewers, setViewers] = useState<{ userId: string; login: string; name: string }[]>([]);
  const [viewersStatus, setViewersStatus] = useState("");
  const [bansOpen, setBansOpen] = useState(false);
  const [bansChannel, setBansChannel] = useState("");
  const [sharedBans, setSharedBans] = useState<
    { id: number; channel: string; targetLogin: string; reason?: string; scope?: string; createdBy?: string }[]
  >([]);
  const [bansStatus, setBansStatus] = useState("");
  const [kickOpen, setKickOpen] = useState(false);
  const [kickSlug, setKickSlug] = useState("xqc");
  const [kickStatus, setKickStatus] = useState("");
  const [kickMessages, setKickMessages] = useState<ParsedMessage[]>([]);
  const kickWs = useRef<WebSocket | null>(null);
  const [layoutReady, setLayoutReady] = useState(false);
  const roomIds = useRef<Record<string, string>>({});
  const workspaceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        openSearch();
        return;
      }
      if (event.key === "Tab") {
        if (splitOrder.length < 2) return;
        event.preventDefault();
        const index = Math.max(0, splitOrder.indexOf(active));
        const next = (index + (event.shiftKey ? -1 : 1) + splitOrder.length) % splitOrder.length;
        selectChannel(splitOrder[next]);
        return;
      }
      if (/^[1-9]$/.test(event.key)) {
        const index = Number(event.key) - 1;
        if (splitOrder[index]) {
          event.preventDefault();
          selectChannel(splitOrder[index]);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [splitOrder, active]);

  useEffect(() => {
    if (splitOrder.length === 0) return;
    const timer = window.setInterval(() => {
      for (const login of splitOrder) void loadChannelInfo(login);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [splitOrder]);

  useEffect(() => {
    void loadPaints();
    const timer = window.setInterval(() => void loadPaints(), 120_000);
    return () => window.clearInterval(timer);
  }, [settings.communityUrl]);

  useEffect(() => {
    void loadPlugins();
  }, [settings.pluginsEnabled]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    const themeVars = [
      "--bg", "--rail-a", "--rail-b", "--panel", "--panel-2", "--panel-3", "--text", "--muted",
      "--line", "--accent", "--accent-2", "--hover", "--chat-bg", "--composer-bg", "--input-bg",
      "--split-head", "--modal-bg", "--picker-bg", "--toast-bg", "--red", "--green", "--amber",
    ];
    for (const name of themeVars) document.documentElement.style.removeProperty(name);
    if (settings.customTheme.trim()) {
      try {
        const parsed = JSON.parse(settings.customTheme);
        const source = parsed?.colors && typeof parsed.colors === "object" ? parsed.colors : parsed;
        if (source && typeof source === "object") {
          for (const name of themeVars) {
            const value = source[name];
            if (typeof value === "string" && value.length <= 100) {
              document.documentElement.style.setProperty(name, value);
            }
          }
        }
      } catch {
        // invalid JSON is ignored; base theme stays
      }
    }
    document.documentElement.style.setProperty("--chat-font-size", `${settings.fontSize}px`);
    document.documentElement.style.setProperty("--emote-size", `${Math.round(28 * settings.emoteScale)}px`);
    document.documentElement.style.setProperty("--message-pad", settings.compact ? "1px 4px" : "3px 4px");
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    if (!token) return;
    for (const channel of channels) {
      if (!channel.ws && (channel.status === "idle" || channel.status === "history" || channel.status === "error")) {
        connectLive(channel.login, token);
      }
    }
  }, [channels, token]);


  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const list = [...params.getAll("channel"), ...(params.get("channels")?.split(",") ?? [])];
    const saved = loadLayout();
    if (list.length) {
      addChannels(list);
    } else if (saved) {
      addChannels(saved.order);
      setSplitSizes(normalizeSizes(saved.order, saved.sizes));
    }
    if (params.get("login") === "1") setLoginOpen(true);
    if (params.get("settings") === "1") setSettingsOpen(true);
    if (params.get("theme") === "light") setSettings((prev) => ({ ...prev, theme: "light" }));
    const auth = params.get("auth");
    if (auth) void finishOAuth(auth);
    const highlight = params.get("highlight");
    const hide = params.get("hide");
    const ignore = params.get("ignore");
    if (highlight || hide || ignore) {
      setSettings((prev) => ({
        ...prev,
        highlightWords: highlight ? highlight.split(",").map((s) => s.trim()).filter(Boolean) : prev.highlightWords,
        hidePhrases: hide ? hide.split(",").map((s) => s.trim()).filter(Boolean) : prev.hidePhrases,
        ignoreUsers: ignore
          ? ignore.split(",").map((s) => s.trim().replace(/^@/, "").toLowerCase()).filter(Boolean)
          : prev.ignoreUsers,
      }));
    }
    setLayoutReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!layoutReady) return;
    const id = setTimeout(() => {
      if (splitOrder.length === 0) {
        clearLayout();
        return;
      }
      saveLayout({ order: splitOrder, sizes: splitSizes });
    }, 250);
    return () => clearTimeout(id);
  }, [layoutReady, splitOrder, splitSizes]);

  function patchChannel(login: string, patch: Partial<ChannelState> | ((c: ChannelState) => Partial<ChannelState>)) {
    setChannels((prev) =>
      prev.map((c) => (c.login === login ? { ...c, ...(typeof patch === "function" ? patch(c) : patch) } : c)),
    );
  }

  function playHighlightSound() {
    try {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) return;
      const ctx = audioRef.current ?? new Ctor();
      audioRef.current = ctx;
      if (ctx.state === "suspended") void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } catch {
      // sound is optional
    }
  }

  function notifyIfHighlighted(login: string, message: ParsedMessage) {
    const current = settingsRef.current;
    const me = accountRef.current?.login.toLowerCase() || "";
    if (message.system || message.deleted) return;
    const tokens = message.text.toLowerCase().split(/[^a-z0-9_]+/);
    const mentioned = Boolean(current.highlightOwnMentions && me && tokens.includes(me));
    const wordHit = current.highlightWords.some((word) => message.text.toLowerCase().includes(word.toLowerCase()));
    if (!mentioned && !wordHit) return;
    setMentions((prev) =>
      prev.some((entry) => entry.channel === login && entry.message.id === message.id)
        ? prev
        : [...prev, { channel: login, message }].slice(-300),
    );
    if (current.notifySound) playHighlightSound();
    if (!current.notifyMentions || !("Notification" in window) || Notification.permission !== "granted") return;
    try {
      const body = message.text.replace(/\s+/g, " ").slice(0, 180);
      const notification = new Notification(`#${login} · ${message.user.displayName}`, {
        body,
        tag: `freerino-${login}-${message.id}`,
        silent: true,
      });
      notification.onclick = () => window.focus();
    } catch {
      // notification errors must not break chat
    }
  }

  function appendMessage(login: string, message: ParsedMessage, live = false, bypassAutoMod = false) {
    const transformed = applyPlugins(login, message);
    if (!transformed) return;
    message = transformed;
    if (live && !bypassAutoMod && settingsRef.current.autoModEnabled && !message.system) {
      const lower = message.text.toLowerCase();
      const words = settingsRef.current.autoModWords.map((word) => word.toLowerCase()).filter(Boolean);
      if (words.some((word) => lower.includes(word))) {
        setAutoModQueue((prev) =>
          prev.some((entry) => entry.channel === login && entry.message.id === message.id)
            ? prev
            : [...prev, { channel: login, message, source: "local" as const }].slice(-200),
        );
        setNotice(`AutoMod: задержано сообщение @${message.user.login}`);
        return;
      }
    }
    setChannels((prev) =>
      prev.map((c) => {
        if (c.login !== login || c.seen.has(message.id)) return c;
        const seen = new Set(c.seen);
        seen.add(message.id);
        return { ...c, seen, messages: [...c.messages, message].slice(-500) };
      }),
    );
    if (message.channelId && roomIds.current[login] !== message.channelId) {
      roomIds.current[login] = message.channelId;
      patchChannel(login, { roomId: message.channelId });
      void loadEmotes(login, message.channelId);
    }
    if (live) notifyIfHighlighted(login, message);
  }

  async function loadBadges(login: string) {
    try {
      const res = await fetch(`/api/badges?channel=${encodeURIComponent(login)}`);
      const data = await res.json();
      if (data?.badges) patchChannel(login, { badges: data.badges });
    } catch {
      // badges are optional; messages stay readable
    }
  }

  async function loadChannelInfo(login: string) {
    try {
      const res = await fetch(`/api/channel-info?channel=${encodeURIComponent(login)}`);
      const data = await res.json();
      if (res.ok) patchChannel(login, { info: data as ChannelInfo });
    } catch {
      // stream info is optional
    }
  }

  async function loadPaints() {
    try {
      const base = settingsRef.current.communityUrl.replace(/\/+$/, "");
      const res = await fetch(`${base}/api/paints`);
      const data = await res.json();
      const next: Record<string, Paint> = {};
      for (const raw of Array.isArray(data?.paints) ? data.paints : []) {
        const paint = normalizePaint(raw);
        if (paint) next[paint.login] = paint;
      }
      setPaints(next);
    } catch {
      // community backend is optional
    }
  }

  async function loadPlugins() {
    if (!settingsRef.current.pluginsEnabled) {
      pluginTransforms.current = [];
      setPluginNames([]);
      return;
    }
    try {
      const res = await fetch("/api/plugins");
      const data = await res.json();
      const transforms: ((message: ParsedMessage, context: { channel: string }) => ParsedMessage | null | void)[] = [];
      const names: string[] = [];
      for (const plugin of Array.isArray(data?.plugins) ? data.plugins : []) {
        const name = String(plugin?.name || "");
        const code = String(plugin?.code || "");
        if (!name || !code) continue;
        const api = {
          onMessage: (fn: (message: ParsedMessage, context: { channel: string }) => ParsedMessage | null | void) => {
            if (typeof fn === "function") transforms.push(fn);
          },
          log: (...args: unknown[]) => console.log(`[plugin:${name}]`, ...args),
          version: 1,
        };
        try {
          new Function("api", code)(api);
          names.push(name);
        } catch (error) {
          console.warn(`plugin ${name} failed`, error);
        }
      }
      pluginTransforms.current = transforms;
      setPluginNames(names);
    } catch {
      pluginTransforms.current = [];
      setPluginNames([]);
    }
  }

  function applyPlugins(login: string, message: ParsedMessage): ParsedMessage | null {
    let current = message;
    for (const transform of pluginTransforms.current) {
      try {
        const next = transform(current, { channel: login });
        if (next === null) return null;
        if (next) current = next;
      } catch {
        // a broken plugin must not break chat
      }
    }
    return current;
  }

  async function savePaint(colors: string[], angle: number) {
    const token = tokenRef.current;
    const account = accountRef.current;
    if (!token || !account) {
      setPaintStatus("Сначала войди в Twitch");
      return;
    }
    try {
      const base = settingsRef.current.communityUrl.replace(/\/+$/, "");
      const res = await fetch(`${base}/api/paints`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ colors, angle }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setPaintStatus("Paint сохранён");
      await loadPaints();
    } catch (error) {
      setPaintStatus(String((error as Error).message));
    }
  }

  function openKick(input: string) {
    const clean = input
      .trim()
      .replace(/^https?:\/\/(www\.)?kick\.com\//i, "")
      .replace(/^@/, "")
      .toLowerCase();
    if (!/^[a-z0-9_-]{1,40}$/.test(clean)) {
      setNotice("Kick: латиница, цифры, _ или -");
      return;
    }
    try {
      kickWs.current?.close();
    } catch {
      // ignore
    }
    setKickOpen(true);
    setKickSlug(clean);
    setKickMessages([]);
    setKickStatus("Подключаюсь к Kick…");
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws/kick?slug=${encodeURIComponent(clean)}`);
    kickWs.current = ws;
    ws.onmessage = (event) => {
      let data: ServerEvent;
      try {
        data = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (data.type === "status") {
        setKickStatus(
          data.state === "live"
            ? `Kick live · #${clean}`
            : data.state === "error"
              ? data.message || "Kick error"
              : data.state,
        );
      } else if (data.type === "message") {
        setKickMessages((prev) => [...prev, data.message].slice(-300));
      } else if (data.type === "account") {
        setKickStatus(`Kick · ${data.login}`);
      }
    };
    ws.onerror = () => setKickStatus("Kick websocket error");
    ws.onclose = () => setKickStatus("Kick отключён");
  }

  function closeKick() {
    try {
      kickWs.current?.close();
    } catch {
      // ignore
    }
    kickWs.current = null;
    setKickOpen(false);
  }

  async function launchStreamlink(login: string) {
    try {
      const res = await fetch("/api/streamlink", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: login,
          path: settingsRef.current.streamlinkPath,
          quality: settingsRef.current.streamlinkQuality,
          player: settingsRef.current.streamlinkPlayer,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setNotice(`Streamlink запущен (pid ${data.pid})`);
    } catch (error) {
      setNotice(`Streamlink: ${String((error as Error).message)}`);
    }
  }

  async function openViewers(login: string) {
    const channel = channels.find((item) => item.login === login);
    const token = tokenRef.current;
    const account = accountRef.current;
    const clientId = settingsRef.current.clientId || account?.clientId || "";
    setViewersChannel(login);
    setViewersOpen(true);
    setViewers([]);
    setViewersStatus("Загружаю…");
    if (!token || !account || !channel?.roomId || !clientId) {
      setViewersStatus("Нужны live-вход, Client ID и room-id канала");
      return;
    }
    try {
      const res = await fetch("/api/chatters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          clientId,
          broadcasterId: channel.roomId,
          moderatorId: account.userId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const list = Array.isArray(data?.chatters) ? data.chatters : [];
      setViewers(list);
      setViewersStatus(`${list.length} зрителей в чате`);
    } catch (error) {
      setViewersStatus(String((error as Error).message));
    }
  }

  async function openBans(login = active || splitOrder[0] || "") {
    const channel = login || "";
    setBansChannel(channel);
    setBansOpen(true);
    setSharedBans([]);
    setBansStatus("Загружаю…");
    try {
      const base = settingsRef.current.communityUrl.replace(/\/+$/, "");
      const res = await fetch(`${base}/api/shared-bans?channel=${encodeURIComponent(channel)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const list = Array.isArray(data?.bans) ? data.bans : [];
      setSharedBans(list);
      setBansStatus(`${list.length} банов`);
    } catch (error) {
      setBansStatus(String((error as Error).message));
    }
  }

  async function removeSharedBan(id: number) {
    const token = tokenRef.current;
    if (!token) {
      setBansStatus("Нужен вход");
      return;
    }
    try {
      const base = settingsRef.current.communityUrl.replace(/\/+$/, "");
      const res = await fetch(`${base}/api/shared-bans/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setSharedBans((prev) => prev.filter((ban) => ban.id !== id));
      setBansStatus("Бан удалён");
    } catch (error) {
      setBansStatus(String((error as Error).message));
    }
  }

  async function loadEmotes(login: string, roomId?: string) {
    let base: Emote[] = [];
    try {
      const res = await fetch(`/api/emotes?channelId=${encodeURIComponent(roomId ?? "")}`);
      const data = await res.json();
      if (Array.isArray(data?.emotes)) base = data.emotes;
    } catch {
      // third-party emotes are optional
    }
    const token = tokenRef.current;
    const clientId = settingsRef.current.clientId.trim() || accountRef.current?.clientId || "";
    if (token && clientId) {
      try {
        const res = await fetch("/api/twitch-emotes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, clientId, channelId: roomId ?? "" }),
        });
        const data = await res.json();
        if (Array.isArray(data?.emotes)) {
          const seen = new Set(base.map((emote) => `${emote.provider}:${emote.code}`));
          for (const emote of data.emotes as Emote[]) {
            const key = `${emote.provider}:${emote.code}`;
            if (seen.has(key) || seen.has(`twitch:${emote.code}`)) continue;
            seen.add(key);
            base.push(emote);
          }
        }
      } catch {
        // Twitch emotes need a valid token/client id
      }
    }
    patchChannel(login, { emotes: base });
  }

  async function loadHistory(login: string) {
    try {
      const res = await fetch(`/api/history?channel=${encodeURIComponent(login)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const raw: string[] = Array.isArray(data?.messages) ? data.messages : [];
      const parsed: ParsedMessage[] = [];
      for (const line of raw) {
        const irc = parseIrcLine(line);
        if (!irc) continue;
        const message = parsePrivmsg(irc);
        if (message) {
          const transformed = applyPlugins(login, message);
          if (transformed) parsed.push(transformed);
        }
      }
      parsed.sort((a, b) => a.timestamp - b.timestamp);
      const seen = new Set(parsed.map((m) => m.id));
      const roomId = parsed.find((m) => m.channelId)?.channelId;
      if (roomId) roomIds.current[login] = roomId;
      if (data?.cached) setNotice("Recent Messages API недоступен — показана кэшированная история");
      patchChannel(login, { messages: parsed, seen, roomId, status: "history" });
      void loadEmotes(login, roomId);
      void loadBadges(login);
    } catch (e) {
      patchChannel(login, { status: "error", error: String((e as Error).message) });
    }
  }

  function connectLive(login: string, value: string) {
    void loadBadges(login);
    const existing = channels.find((c) => c.login === login)?.ws;
    try {
      existing?.close();
    } catch {
      // ignore
    }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    patchChannel(login, { ws, status: "connecting", error: undefined });

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "connect", channel: login, token: value }));
    };

    ws.onmessage = (event) => {
      let data: ServerEvent;
      try {
        data = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (data.type === "status") {
        patchChannel(login, {
          status: data.state === "error" ? "error" : data.state === "live" ? "live" : data.state === "closed" ? "closed" : "connecting",
          error: data.state === "error" ? data.message : undefined,
        });
      } else if (data.type === "message") {
        appendMessage(login, data.message, true);
      } else if (data.type === "userNotice") {
        appendMessage(login, {
          ...data.message,
          text: data.systemText || data.message.text,
          flags: { ...data.message.flags, announcement: data.msgId === "announcement" },
        });
      } else if (data.type === "clearMessage") {
        patchChannel(login, (channel) => ({
          messages: channel.messages.map((message) =>
            message.id === data.id ? { ...message, deleted: true } : message,
          ),
        }));
      } else if (data.type === "clearChat") {
        patchChannel(login, (channel) => {
          if (!data.login && !data.userId) {
            return { messages: [], seen: new Set<string>() };
          }
          return {
            messages: channel.messages.map((message) => {
              const match = data.userId
                ? message.user.id === data.userId
                : message.user.login === data.login;
              return match ? { ...message, deleted: true } : message;
            }),
          };
        });
      } else if (data.type === "roomState") {
        patchChannel(login, { roomState: data.state });
      } else if (data.type === "whisper") {
        setWhispers((prev) => [...prev, data.message].slice(-200));
        setNotice(`@${data.message.user.login} шепчет: ${data.message.text.slice(0, 120)}`);
      } else if (data.type === "autoModHold") {
        setAutoModQueue((prev) =>
          prev.some((entry) => entry.message.id === data.messageId)
            ? prev
            : [...prev, { channel: login, message: data.message, source: "twitch" as const }].slice(-200),
        );
        setAutoModStatus(`Twitch AutoMod: задержано @${data.message.user.login}`);
      } else if (data.type === "autoModUpdate") {
        setAutoModQueue((prev) => {
          const held = prev.find((entry) => entry.message.id === data.messageId);
          if (data.status === "approved" && held) {
            setTimeout(() => appendMessage(held.channel, held.message, false, true), 0);
          }
          return prev.filter((entry) => entry.message.id !== data.messageId);
        });
      } else if (data.type === "autoModStatus") {
        setAutoModStatus(
          data.state === "on"
            ? "Twitch AutoMod подключён"
            : data.state === "error"
              ? `Twitch AutoMod: ${data.message || "ошибка"}`
              : "Twitch AutoMod отключён",
        );
      } else if (data.type === "account") {
        setAccount((prev) => prev ?? { login: data.login, userId: data.userId, scopes: [] });
      } else if (data.type === "error") {
        setNotice(data.message);
      }
    };

    ws.onclose = () => {
      setChannels((prev) =>
        prev.map((c) => (c.login === login && c.ws === ws ? { ...c, status: "closed", ws: undefined } : c)),
      );
    };

    ws.onerror = () => {
      patchChannel(login, { status: "error", error: "WebSocket error" });
    };
  }

  function addChannel(value: string) {
    addChannels([value]);
  }

  function addChannels(values: string[]) {
    const requested = values.map(normalizeChannel);
    const invalid = requested.find((login) => !/^[a-z0-9_]{1,25}$/.test(login));
    if (invalid !== undefined) {
      setNotice("Имя канала: латиница, цифры и подчёркивание, до 25 символов");
      return;
    }
    const existing = new Set(channels.map((c) => c.login));
    const logins = [...new Set(requested)].filter((login) => !existing.has(login));
    if (logins.length === 0) {
      if (requested[0]) selectChannel(requested[0]);
      setAdding("");
      return;
    }
    setChannels((prev) => [
      ...prev,
      ...logins.map((login) => ({ login, messages: [], emotes: [], badges: {}, status: "idle" as const, seen: new Set<string>() })),
    ]);
    const order = [...splitOrder, ...logins];
    setSplitOrder(order);
    const equal = 100 / order.length;
    setSplitSizes(Object.fromEntries(order.map((login) => [login, equal])));
    setActive(logins[0]);
    setAdding("");
    for (const login of logins) {
      void loadHistory(login);
      void loadChannelInfo(login);
    }
  }

  function closeChannel(login: string) {
    const channel = channels.find((c) => c.login === login);
    try {
      channel?.ws?.close();
    } catch {
      // ignore
    }
    const order = splitOrder.filter((l) => l !== login);
    delete roomIds.current[login];
    setChannels((prev) => prev.filter((c) => c.login !== login));
    setSplitOrder(order);
    setSplitSizes((sizes) => normalizeSizes(order, sizes));
    if (active === login) setActive(order[order.length - 1] ?? "");
  }

  function openSearch() {
    const channel = active || splitOrder[0] || "";
    if (!channel) return;
    setSearchChannel(channel);
    setSearchOpen(true);
  }

  function selectChannel(login: string) {
    setActive(login);
    document.getElementById(`split-${login}`)?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }

  function reorderChannel(source: string, target: string) {
    if (!source || source === target) return;
    setSplitOrder((prev) => {
      const next = prev.filter((login) => login !== source);
      const index = next.indexOf(target);
      next.splice(index < 0 ? next.length : index, 0, source);
      return next;
    });
  }

  function startResize(index: number, event: React.PointerEvent) {
    event.preventDefault();
    const container = workspaceRef.current;
    const left = splitOrder[index - 1];
    const right = splitOrder[index];
    if (!container || !left || !right) return;
    const startX = event.clientX;
    const width = container.clientWidth || 1;
    const leftStart = splitSizes[left] ?? 50;
    const rightStart = splitSizes[right] ?? 50;
    const total = leftStart + rightStart;
    const min = 12;

    function move(e: PointerEvent) {
      const delta = ((e.clientX - startX) / width) * 100;
      const nextLeft = Math.min(total - min, Math.max(min, leftStart + delta));
      setSplitSizes((prev) => ({ ...prev, [left]: nextLeft, [right]: total - nextLeft }));
    }
    function up() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  async function submitLogin(event: React.FormEvent) {
    event.preventDefault();
    setLoginError("");
    const value = tokenDraft.trim();
    if (!value) return;
    try {
      const res = await fetch("/api/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: value }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const clean = value.replace(/^oauth:/i, "");
      tokenRef.current = clean;
      setToken(clean);
      setAccount({
        login: data.login,
        userId: data.userId,
        scopes: data.scopes ?? [],
        clientId: data.clientId || settingsRef.current.clientId,
      });
      accountRef.current = {
        login: data.login,
        userId: data.userId,
        scopes: data.scopes ?? [],
        clientId: data.clientId || settingsRef.current.clientId,
      };
      setLoginOpen(false);
      setTokenDraft("");
      for (const channel of channels) void loadEmotes(channel.login, channel.roomId);
    } catch (e) {
      setLoginError(String((e as Error).message));
    }
  }

  async function startOAuth() {
    setLoginError("");
    const clientId = settings.clientId.trim();
    if (!clientId) {
      setLoginError("Укажи Twitch Client ID в настройках или в этом окне");
      return;
    }
    try {
      const res = await fetch("/api/auth/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      location.href = data.url;
    } catch (e) {
      setLoginError(String((e as Error).message));
    }
  }

  async function finishOAuth(code: string) {
    try {
      const res = await fetch(`/api/auth/exchange?code=${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const clean = String(data.token || "");
      if (!clean) throw new Error("Twitch не вернул токен");
      tokenRef.current = clean;
      setToken(clean);
      setAccount({
        login: String(data.login || ""),
        userId: String(data.userId || ""),
        scopes: Array.isArray(data.scopes) ? data.scopes : [],
        clientId: settingsRef.current.clientId || undefined,
      });
      accountRef.current = {
        login: String(data.login || ""),
        userId: String(data.userId || ""),
        scopes: Array.isArray(data.scopes) ? data.scopes : [],
        clientId: settingsRef.current.clientId || undefined,
      };
      setLoginOpen(false);
      setNotice("Вход через Twitch выполнен");
      for (const channel of channels) void loadEmotes(channel.login, channel.roomId);
    } catch (e) {
      setLoginError(String((e as Error).message));
      setLoginOpen(true);
    } finally {
      const url = new URL(location.href);
      url.searchParams.delete("auth");
      history.replaceState(null, "", url.pathname + url.search);
    }
  }

  async function openLogs() {
    const channel = active || splitOrder[0] || "";
    if (!channel) {
      setNotice("Сначала открой канал");
      return;
    }
    setLogsOpen(true);
    setLogsChannel(channel);
    setLogsQuery("");
    setLogsDates([]);
    setLogsDate("");
    setLogsLines([]);
    try {
      const res = await fetch(`/api/logs?channel=${encodeURIComponent(channel)}`);
      const data = await res.json();
      const dates: string[] = Array.isArray(data?.dates) ? data.dates : [];
      setLogsDates(dates);
      if (dates[0]) {
        setLogsDate(dates[0]);
        await loadLog(channel, dates[0]);
      }
    } catch {
      setNotice("Не удалось загрузить логи");
    }
  }

  async function loadLog(channel: string, date: string) {
    try {
      const res = await fetch(`/api/logs?channel=${encodeURIComponent(channel)}&date=${encodeURIComponent(date)}`);
      const data = await res.json();
      setLogsLines(Array.isArray(data?.lines) ? data.lines : []);
    } catch {
      setLogsLines([]);
    }
  }

  async function changeLogChannel(channel: string) {
    setLogsChannel(channel);
    setLogsDates([]);
    setLogsDate("");
    setLogsLines([]);
    try {
      const res = await fetch(`/api/logs?channel=${encodeURIComponent(channel)}`);
      const data = await res.json();
      const dates: string[] = Array.isArray(data?.dates) ? data.dates : [];
      setLogsDates(dates);
      if (dates[0]) {
        setLogsDate(dates[0]);
        await loadLog(channel, dates[0]);
      }
    } catch {
      // ignore
    }
  }

  const visibleLogs = logsQuery.trim()
    ? logsLines.filter((line) => line.toLowerCase().includes(logsQuery.trim().toLowerCase()))
    : logsLines;

  async function decideAutoMod(entry: { channel: string; message: ParsedMessage; source?: "local" | "twitch" }, allow: boolean) {
    if (entry.source === "twitch") {
      const token = tokenRef.current;
      const account = accountRef.current;
      const clientId = settingsRef.current.clientId || account?.clientId || "";
      if (!token || !account || !clientId || !entry.message.user.id) {
        setNotice("AutoMod: нужен вход, Client ID и user-id");
        return;
      }
      try {
        const res = await fetch("/api/automod", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            clientId,
            userId: entry.message.user.id,
            msgId: entry.message.id,
            action: allow ? "ALLOW" : "DENY",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      } catch (error) {
        setNotice(`AutoMod: ${String((error as Error).message)}`);
        return;
      }
    }
    setAutoModQueue((prev) => prev.filter((item) => item.message.id !== entry.message.id));
    if (allow) appendMessage(entry.channel, entry.message, false, true);
  }

  function approveAutoMod(entry: { channel: string; message: ParsedMessage; source?: "local" | "twitch" }) {
    void decideAutoMod(entry, true);
  }

  function denyAutoMod(entry: { channel: string; message: ParsedMessage; source?: "local" | "twitch" }) {
    void decideAutoMod(entry, false);
  }

  function moderateFromCard(
    action: "delete" | "timeout" | "ban" | "unban" | "purge" | "shared-ban",
    message: ParsedMessage,
    durationSeconds?: number,
  ) {
    const channel = channels.find((item) => item.login === message.channel);
    if (!channel?.ws || channel.ws.readyState !== WebSocket.OPEN) {
      setNotice("Для модерации нужен live-чат");
      return;
    }
    if (action === "ban" && !window.confirm(`Забанить @${message.user.login} в #${message.channel}?`)) return;
    if (action === "shared-ban") {
      const token = tokenRef.current;
      if (!token) {
        setNotice("Для shared ban нужен вход");
        return;
      }
      if (!window.confirm(`Shared ban @${message.user.login} в #${message.channel}?`)) return;
      void (async () => {
        try {
          const base = settingsRef.current.communityUrl.replace(/\/+$/, "");
          const res = await fetch(`${base}/api/shared-bans`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              channel: message.channel,
              targetLogin: message.user.login,
              targetUserId: message.user.id,
              reason: "freerino shared ban",
              scope: "channel",
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
          channel.ws?.send(JSON.stringify({ type: "say", text: `/ban ${message.user.login}` }));
          setNotice("Shared ban записан и бан отправлен");
          setUserCard(null);
        } catch (error) {
          setNotice(`Shared ban: ${String((error as Error).message)}`);
        }
      })();
      return;
    }
    if (action === "purge") {
      const loaded = channel.messages.filter((item) => item.user.id === message.user.id).slice(-50);
      if (loaded.length === 0) {
        setNotice("Нет загруженных сообщений");
        return;
      }
      if (!window.confirm(`Удалить ${loaded.length} загруженных сообщений @${message.user.login}?`)) return;
      for (const item of loaded) channel.ws.send(JSON.stringify({ type: "say", text: `/delete ${item.id}` }));
      setNotice(`Purge: отправлено ${loaded.length}`);
      setUserCard(null);
      return;
    }
    const login = message.user.login;
    const text =
      action === "delete"
        ? `/delete ${message.id}`
        : action === "timeout"
          ? `/timeout ${login} ${durationSeconds ?? 600}`
          : action === "ban"
            ? `/ban ${login}`
            : `/unban ${login}`;
    channel.ws.send(JSON.stringify({ type: "say", text }));
    setNotice(
      action === "delete"
        ? "Удаляю сообщение…"
        : action === "timeout"
          ? `Таймаут @${login}`
          : action === "ban"
            ? `Бан @${login}`
            : `Разбан @${login}`,
    );
    setUserCard(null);
  }

  function sendMessage(login: string, text: string, replyTo?: string): boolean {
    const channel = channels.find((c) => c.login === login);
    if (!tokenRef.current || !channel?.ws || channel.ws.readyState !== WebSocket.OPEN) {
      setNotice("Войдите по токену, чтобы писать в чат");
      return false;
    }
    const command = findCommand(settingsRef.current.commands, text);
    if (command) {
      text = expandCommand(command, {
        channelName: login,
        channelId: channel.roomId,
        streamTitle: channel.info?.title,
        streamGame: channel.info?.game,
        myName: accountRef.current?.login,
        myId: accountRef.current?.userId,
        inputText: text,
      }).trim();
      if (!text) return false;
    }
    if (text.length > 500) {
      setNotice("Лимит Twitch — 500 символов");
      return false;
    }
    channel.ws.send(JSON.stringify({ type: "say", text, ...(replyTo ? { replyTo } : {}) }));
    setNotice(command ? "Команда отправлена" : "Отправлено");
    return true;
  }

  const totalMessages = channels.reduce((sum, c) => sum + c.messages.length, 0);
  const searchResults = searchChannel && searchQuery.trim()
    ? (channels.find((channel) => channel.login === searchChannel)?.messages ?? [])
        .filter((message) => messageMatches(message, searchQuery))
        .slice(-80)
        .reverse()
    : [];

  return (
    <div className="app">
      <aside className="rail">
        <div className="brand">
          <span className="brand-mark">f</span>
          <span className="brand-name">freerino</span>
          <span className="brand-version">0.2</span>
        </div>

        <div className="rail-section-title">Сплиты</div>
        <div className="channel-list">
          {splitOrder.map((login) => {
            const channel = channels.find((c) => c.login === login);
            if (!channel) return null;
            return (
              <button
                key={login}
                className={`channel-tab${login === active ? " active" : ""}`}
                onClick={() => selectChannel(login)}
                title={`${login} · ${channel.status}`}
                draggable
                onDragStart={(event) => {
                  setDragLogin(login);
                  event.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(event) => {
                  if (dragLogin) event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  reorderChannel(dragLogin, login);
                  setDragLogin("");
                }}
                onDragEnd={() => setDragLogin("")}
                onAuxClick={(event) => {
                  if (event.button === 1) {
                    event.preventDefault();
                    closeChannel(login);
                  }
                }}
              >
                <span className={`status-dot status-${channel.status}`} />
                <span className="channel-name">#{login}</span>
                <span
                  className="channel-close"
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeChannel(login);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.stopPropagation();
                      closeChannel(login);
                    }
                  }}
                >
                  ×
                </span>
              </button>
            );
          })}
          {splitOrder.length === 0 && <div className="rail-empty">Пока пусто</div>}
        </div>

        <form
          className="add-channel"
          onSubmit={(e) => {
            e.preventDefault();
            addChannel(adding);
          }}
        >
          <input
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            placeholder="канал или ссылка"
            aria-label="Добавить канал"
          />
          <button type="submit" title="Добавить канал">+</button>
        </form>

        <div className="rail-footer">
          <button className="account-button" onClick={() => setLoginOpen(true)}>
            <span className={`status-dot status-${account ? "live" : "idle"}`} />
            {account ? `@${account.login}` : "Войти по токену"}
          </button>
          <button className="settings-button" onClick={() => setSettingsOpen(true)}>
            <span>⚙</span> Настройки
          </button>
          <button className="settings-button" onClick={() => void openLogs()}>
            <span>▤</span> Логи
          </button>
          <button className="settings-button" onClick={openSearch}>
            <span>⌕</span> Поиск
          </button>
          <button className="settings-button" onClick={() => setMentionsOpen(true)}>
            <span>@</span> Упоминания{mentions.length > 0 ? ` · ${mentions.length}` : ""}
          </button>
          <button className="settings-button" onClick={() => setWhispersOpen(true)}>
            <span>✉</span> Шёпот{whispers.length > 0 ? ` · ${whispers.length}` : ""}
          </button>
          <button className="settings-button" onClick={() => void openBans()}>
            <span>⛔</span> Shared bans
          </button>
          <button className="settings-button" onClick={() => setKickOpen(true)}>
            <span>K</span> Kick
          </button>
          <button className="settings-button" onClick={() => setAutoModOpen(true)}>
            <span>AM</span> AutoMod{autoModQueue.length ? ` · ${autoModQueue.length}` : ""}
          </button>
          <div className="rail-hint">
            {token ? "live-режим" : "только история"} · {splitOrder.length} сплит. · {totalMessages} сообщ.
          </div>
        </div>
      </aside>

      <main className="main">
        {splitOrder.length > 0 ? (
          <div className="workspace" ref={workspaceRef}>
            {splitOrder.map((login, index) => {
              const channel = channels.find((c) => c.login === login);
              if (!channel) return null;
              const size = splitSizes[login] ?? 100 / splitOrder.length;
              const canSend = Boolean(tokenRef.current && channel.ws && channel.ws.readyState === WebSocket.OPEN);
              return (
                <React.Fragment key={login}>
                  {index > 0 && (
                    <div
                      className="split-resizer"
                      onPointerDown={(e) => startResize(index, e)}
                      title="Потяни, чтобы изменить ширину"
                      role="separator"
                      aria-orientation="vertical"
                    />
                  )}
                  <Split
                    channel={channel}
                    active={active === login}
                    canSend={canSend}
                    settings={settings}
                    onActivate={() => setActive(login)}
                    onClose={() => closeChannel(login)}
                    onSend={sendMessage}
                    onLogin={() => setLoginOpen(true)}
                    onPopup={() =>
                      window.open(`/?channel=${encodeURIComponent(login)}`, "_blank", "noopener,noreferrer")
                    }
                    onViewers={() => void openViewers(login)}
                    onStreamlink={() => void launchStreamlink(login)}
                    badges={channel.badges}
                    selfLogin={account?.login ?? ""}
                    paints={paints}
                    replyRequest={replyRequest}
                    draftRequest={draftRequest}
                    onConsumedRequest={() => {
                      setReplyRequest(null);
                      setDraftRequest(null);
                    }}
                    onUserClick={(message) => setUserCard(message)}
                    searchQuery={searchOpen && searchChannel === login ? searchQuery : ""}
                    style={{ flexGrow: size, flexBasis: 0, flexShrink: 1 }}
                  />
                </React.Fragment>
              );
            })}
          </div>
        ) : (
          <div className="welcome">
            <div className="welcome-card">
              <div className="welcome-mark">f</div>
              <h1>freerino</h1>
              <p>Свободный чат-клиент Twitch. Начни с канала — история подтянется без входа.</p>
              <form
                className="welcome-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  addChannel(adding);
                }}
              >
                <input
                  value={adding}
                  onChange={(e) => setAdding(e.target.value)}
                  placeholder="например, xqc"
                  autoFocus
                />
                <button type="submit">Открыть</button>
              </form>
              <div className="welcome-samples">
                {["xqc", "pajlada", "bratishkinoff"].map((name) => (
                  <button key={name} onClick={() => addChannel(name)}>#{name}</button>
                ))}
              </div>
              <div className="welcome-note">
                Добавляй несколько каналов — они откроются сплитами, ширину можно менять перетаскиванием.
                Для live-чата нужен Twitch OAuth-токен.
              </div>
            </div>
          </div>
        )}
      </main>

      {notice && <div className="toast">{notice}</div>}

      {searchOpen && (
        <div className="search-pop">
          <div className="search-head">
            <strong>Поиск</strong>
            <button type="button" className="icon-button" onClick={() => setSearchOpen(false)} title="Закрыть">
              ×
            </button>
          </div>
          <div className="search-controls">
            <select
              value={searchChannel}
              onChange={(event) => {
                setSearchChannel(event.target.value);
                selectChannel(event.target.value);
              }}
              aria-label="Канал поиска"
            >
              {splitOrder.map((login) => (
                <option key={login} value={login}>
                  #{login}
                </option>
              ))}
            </select>
            <input
              autoFocus
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder='Текст, from:user, is:reply, has:link, regex:"..."'
              aria-label="Поисковый запрос"
            />
          </div>
          <div className="search-meta">
            {searchQuery.trim() ? `${searchResults.length} совпадений` : "Начни вводить запрос"}
          </div>
          <div className="search-results">
            {searchResults.map((message) => (
              <button
                type="button"
                className="search-result"
                key={message.id}
                onClick={() => {
                  selectChannel(message.channel);
                  setSearchOpen(false);
                  requestAnimationFrame(() => {
                    document.getElementById(`msg-${message.id}`)?.scrollIntoView({ block: "center" });
                  });
                }}
              >
                <span className="search-result-user" style={{ color: message.user.color }}>
                  {message.user.displayName}
                </span>
                <span className="search-result-text">{message.text.slice(0, 180)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {mentionsOpen && (
        <div className="modal-backdrop" onMouseDown={() => setMentionsOpen(false)}>
          <div className="modal mentions-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="settings-head">
              <h2>Упоминания</h2>
              <div>
                <button type="button" className="ghost" onClick={() => setMentions([])}>
                  Очистить
                </button>
                <button type="button" className="icon-button" onClick={() => setMentionsOpen(false)} title="Закрыть">
                  ×
                </button>
              </div>
            </div>
            <div className="mentions-list">
              {mentions.length === 0 && <div className="logs-empty">Пока нет упоминаний.</div>}
              {[...mentions].reverse().map((entry) => (
                <button
                  type="button"
                  className="mention-entry"
                  key={`${entry.channel}-${entry.message.id}`}
                  onClick={() => {
                    selectChannel(entry.channel);
                    setMentionsOpen(false);
                    requestAnimationFrame(() => {
                      document.getElementById(`msg-${entry.message.id}`)?.scrollIntoView({ block: "center" });
                    });
                  }}
                >
                  <span className="mention-channel">#{entry.channel}</span>
                  <span className="mention-user" style={{ color: entry.message.user.color }}>
                    {entry.message.user.displayName}
                  </span>
                  <span className="mention-text">{entry.message.text.slice(0, 200)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {whispersOpen && (
        <div className="modal-backdrop" onMouseDown={() => setWhispersOpen(false)}>
          <div className="modal mentions-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="settings-head">
              <h2>Шёпот</h2>
              <button type="button" className="icon-button" onClick={() => setWhispersOpen(false)} title="Закрыть">
                ×
              </button>
            </div>
            <div className="mentions-list">
              {whispers.length === 0 && <div className="logs-empty">Пока нет шёпота.</div>}
              {[...whispers].reverse().map((message) => (
                <button
                  type="button"
                  className="mention-entry"
                  key={message.id}
                  onClick={() => {
                    setWhispersOpen(false);
                    if (active) setDraftRequest({ channel: active, text: `/w ${message.user.login} ` });
                  }}
                >
                  <span className="mention-user" style={{ color: message.user.color }}>
                    {message.user.displayName}
                  </span>
                  <span className="mention-text">{message.text.slice(0, 240)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {viewersOpen && (
        <div className="modal-backdrop" onMouseDown={() => setViewersOpen(false)}>
          <div className="modal mentions-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="settings-head">
              <h2>Зрители {viewersChannel ? `#${viewersChannel}` : ""}</h2>
              <button type="button" className="icon-button" onClick={() => setViewersOpen(false)} title="Закрыть">
                ×
              </button>
            </div>
            <div className="search-meta">{viewersStatus}</div>
            <div className="mentions-list">
              {viewers.map((viewer) => (
                <button
                  type="button"
                  className="mention-entry"
                  key={viewer.userId || viewer.login}
                  onClick={() =>
                    window.open(`https://www.twitch.tv/${viewer.login}`, "_blank", "noopener,noreferrer")
                  }
                >
                  <span className="mention-user">{viewer.name}</span>
                  <span className="mention-text">@{viewer.login}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {bansOpen && (
        <div className="modal-backdrop" onMouseDown={() => setBansOpen(false)}>
          <div className="modal mentions-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="settings-head">
              <h2>Shared bans {bansChannel ? `#${bansChannel}` : ""}</h2>
              <button type="button" className="icon-button" onClick={() => setBansOpen(false)} title="Закрыть">
                ×
              </button>
            </div>
            <div className="search-meta">{bansStatus}</div>
            <div className="mentions-list">
              {sharedBans.length === 0 && <div className="logs-empty">Пока нет банов.</div>}
              {sharedBans.map((ban) => (
                <div className="mention-entry" key={ban.id}>
                  <span className="mention-channel">#{ban.channel}</span>
                  <span className="mention-user">@{ban.targetLogin}</span>
                  <span className="mention-text">{ban.reason || "без причины"}</span>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => void removeSharedBan(ban.id)}
                    title="Удалить shared ban"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {kickOpen && (
        <div className="modal-backdrop" onMouseDown={closeKick}>
          <div className="modal kick-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="settings-head">
              <h2>Kick chat</h2>
              <button type="button" className="icon-button" onClick={closeKick} title="Закрыть">
                ×
              </button>
            </div>
            <form
              className="logs-toolbar"
              onSubmit={(event) => {
                event.preventDefault();
                openKick(kickSlug);
              }}
            >
              <input
                value={kickSlug}
                onChange={(event) => setKickSlug(event.target.value)}
                placeholder="kick-канал, например xqc"
                aria-label="Kick-канал"
              />
              <button type="submit" className="ghost">
                Подключить
              </button>
            </form>
            <div className="search-meta">{kickStatus}</div>
            <div className="logs-list kick-list">
              {kickMessages.length === 0 && <div className="logs-empty">Kick-чат пуст или ещё подключается.</div>}
              {kickMessages.map((message) => (
                <div className="log-line" key={message.id}>
                  <span className="kick-time">
                    {new Date(message.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <span className="kick-user" style={{ color: message.user.color }}>
                    {message.user.displayName}
                  </span>
                  : {message.text}
                </div>
              ))}
            </div>
            <div className="logs-foot">read-only Kick · отправка и модерация требуют Kick OAuth</div>
          </div>
        </div>
      )}

      {autoModOpen && (
        <div className="modal-backdrop" onMouseDown={() => setAutoModOpen(false)}>
          <div className="modal mentions-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="settings-head">
              <h2>Local AutoMod</h2>
              <button type="button" className="icon-button" onClick={() => setAutoModOpen(false)} title="Закрыть">
                ×
              </button>
            </div>
            <div className="search-meta">
              Задержано: {autoModQueue.length}
              {autoModStatus ? ` · ${autoModStatus}` : ""}
            </div>
            <div className="mentions-list">
              {autoModQueue.length === 0 && <div className="logs-empty">Очередь пуста.</div>}
              {autoModQueue.map((entry) => (
                <div className="mention-entry automod-entry" key={`${entry.channel}:${entry.message.id}`}>
                  <span className="mention-channel">#{entry.channel}</span>
                  <span className="mention-user" style={{ color: entry.message.user.color }}>
                    {entry.message.user.displayName}
                  </span>
                  <span className="mention-text">
                    {entry.source === "twitch" ? "[Twitch] " : "[local] "}
                    {entry.message.text.slice(0, 180)}
                  </span>
                  <span className="automod-actions">
                    <button type="button" className="ghost" onClick={() => approveAutoMod(entry)}>
                      OK
                    </button>
                    <button type="button" className="ghost" onClick={() => denyAutoMod(entry)}>
                      Deny
                    </button>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setSettingsOpen(false)}
          onSavePaint={(colors, angle) => void savePaint(colors, angle)}
          paintStatus={paintStatus}
          pluginNames={pluginNames}
          onReloadPlugins={() => void loadPlugins()}
        />
      )}

      {logsOpen && (
        <div className="modal-backdrop" onMouseDown={() => setLogsOpen(false)}>
          <div className="modal logs-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="settings-head">
              <h2>Логи {logsChannel ? `#${logsChannel}` : ""}</h2>
              <button type="button" className="icon-button" onClick={() => setLogsOpen(false)} title="Закрыть">
                ×
              </button>
            </div>
            <div className="logs-toolbar">
              <select
                value={logsChannel}
                onChange={(event) => void changeLogChannel(event.target.value)}
                aria-label="Канал логов"
              >
                {splitOrder.map((login) => (
                  <option key={login} value={login}>
                    #{login}
                  </option>
                ))}
              </select>
              <select
                value={logsDate}
                onChange={(event) => {
                  setLogsDate(event.target.value);
                  void loadLog(logsChannel, event.target.value);
                }}
                aria-label="Дата логов"
              >
                {logsDates.length === 0 && <option value="">нет логов</option>}
                {logsDates.map((date) => (
                  <option key={date} value={date}>
                    {date}
                  </option>
                ))}
              </select>
              <input
                value={logsQuery}
                onChange={(event) => setLogsQuery(event.target.value)}
                placeholder="Фильтр по логам…"
                aria-label="Фильтр логов"
              />
            </div>
            <div className="logs-list">
              {visibleLogs.length === 0 && (
                <div className="logs-empty">
                  {logsDates.length === 0
                    ? "Логов пока нет: они пишутся, когда канал подключён к live-чату."
                    : "Ничего не найдено."}
                </div>
              )}
              {visibleLogs.map((line, index) => (
                <div className="log-line" key={`${line}-${index}`}>
                  {line}
                </div>
              ))}
            </div>
            <div className="logs-foot">
              {visibleLogs.length} строк · файлы в <code>data/logs/{logsChannel || "<channel>"}</code>
            </div>
          </div>
        </div>
      )}

      {userCard && (
        <UserCard
          message={userCard}
          badges={channels.find((channel) => channel.login === userCard.channel)?.badges ?? {}}
          canModerate={Boolean(tokenRef.current)}
          onClose={() => setUserCard(null)}
          onReply={(message) => {
            setReplyRequest({ channel: message.channel, message });
            setUserCard(null);
          }}
          onMention={(login) => {
            setDraftRequest({ channel: userCard.channel, text: `@${login} ` });
            setUserCard(null);
          }}
          onWhisper={(login) => {
            setDraftRequest({ channel: userCard.channel, text: `/w ${login} ` });
            setUserCard(null);
          }}
          onModerate={moderateFromCard}
          onOpenProfile={(login) => window.open(`https://www.twitch.tv/${login}`, "_blank", "noopener,noreferrer")}
          onCopy={(text) => {
            try {
              void navigator.clipboard?.writeText(text);
            } catch {
              // clipboard may be unavailable
            }
            setNotice("Ник скопирован");
          }}
        />
      )}

      {loginOpen && (
        <div className="modal-backdrop" onMouseDown={() => setLoginOpen(false)}>
          <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
            <h2>Вход в Twitch</h2>
            <p className="modal-note">
              Войди через Twitch по Client ID (PKCE) или вставь OAuth-токен вручную. Используй тестовый аккаунт.
              Токен не сохраняется на диск и не пишется в логи.
            </p>
            <div className="oauth-block">
              <label className="oauth-field">
                <span>Twitch Client ID</span>
                <input
                  value={settings.clientId}
                  onChange={(e) => setSettings((prev) => ({ ...prev, clientId: e.target.value.trim() }))}
                  placeholder="client_id из Twitch Developer Console"
                  autoFocus
                />
              </label>
              <button type="button" className="oauth-button" onClick={() => void startOAuth()}>
                Войти через Twitch
              </button>
              <div className="oauth-hint">
                Redirect URI: <code>http://localhost:3124/auth/callback</code>
              </div>
            </div>
            <div className="modal-divider">или токен вручную</div>
            {loginError && <div className="modal-error">{loginError}</div>}
            <form onSubmit={submitLogin}>
              <input
                type="password"
                value={tokenDraft}
                onChange={(e) => setTokenDraft(e.target.value)}
                placeholder="oauth:… или просто токен"
              />
              <div className="modal-actions">
                <button type="button" className="ghost" onClick={() => setLoginOpen(false)}>Отмена</button>
                <button type="submit">Войти</button>
              </div>
            </form>
            <p className="modal-footnote">
              Без токена доступна только история сообщений. Для live-чата нужен вход.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
