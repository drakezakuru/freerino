export interface KickChannel {
  id: number;
  slug: string;
  displayName: string;
  chatroomId: number;
  live: boolean;
  viewers?: number;
}

export interface KickMessage {
  id: string;
  login: string;
  displayName: string;
  color?: string;
  text: string;
  timestamp: number;
  chatroomId: number;
}

export interface KickConnection {
  close: () => void;
  ready: Promise<KickChannel>;
}

const API = "https://kick.com/api/v2/channels";
const WEB = "https://web.kick.com/api/v1";
const WS = "wss://realtime.us-west-2.platform.kick.com/connection/websocket";

async function json(url: string, init?: RequestInit): Promise<any> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0 (compatible; freerino/0.2)",
      ...(init?.headers ?? {}),
    },
    signal: init?.signal ?? AbortSignal.timeout(12000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Kick ${res.status}: ${data?.message || url}`);
  return data;
}

export async function resolveKickChannel(slug: string): Promise<KickChannel> {
  const clean = slug.trim().replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9_-]{1,40}$/.test(clean)) throw new Error("Bad Kick slug");
  const data = await json(`${API}/${encodeURIComponent(clean)}`);
  const chatroomId = Number(data?.chatroom?.id);
  if (!Number.isFinite(chatroomId) || chatroomId <= 0) {
    throw new Error("Kick channel has no chatroom");
  }
  return {
    id: Number(data.id),
    slug: String(data.slug || clean),
    displayName: String(data.user?.username || data.slug || clean),
    chatroomId,
    live: Boolean(data.livestream?.is_live),
    viewers: Number(data.livestream?.viewer_count) || undefined,
  };
}

async function guestToken(clientId: string): Promise<string> {
  const data = await json(`${WEB}/realtime/auth/connection`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: clientId }),
  });
  const token = data?.data?.token;
  if (typeof token !== "string" || !token) throw new Error("Kick did not return a realtime token");
  return token;
}

function decodeKickMessage(raw: any, chatroomId: number): KickMessage | null {
  try {
    const payload = raw?.push?.pub?.data;
    if (!payload || payload.event !== "App\\Events\\ChatMessageEvent") return null;
    const data = typeof payload.data === "string" ? JSON.parse(payload.data) : payload.data;
    const sender = data?.sender ?? {};
    const id = String(data?.id || "");
    const login = String(sender.slug || sender.username || "").toLowerCase();
    if (!id || !login) return null;
    const text = String(data?.content || "")
      .replace(/\[emote:\d+:([^\]]+)\]/g, "$1")
      .replace(/\[emote:([^\]]+)\]/g, "$1");
    return {
      id,
      login,
      displayName: String(sender.username || login),
      color: sender.identity?.color || undefined,
      text,
      timestamp: Date.parse(String(data?.created_at || "")) || Date.now(),
      chatroomId,
    };
  } catch {
    return null;
  }
}

export async function connectKickChat(
  slug: string,
  onMessage: (message: KickMessage) => void,
  onStatus?: (state: "connecting" | "live" | "closed" | "error", message?: string) => void,
): Promise<KickConnection> {
  const channel = await resolveKickChannel(slug);
  const clientId = crypto.randomUUID();
  let token = await guestToken(clientId);
  let ws: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let requestId = 0;

  const clearTimers = () => {
    if (pingTimer) clearInterval(pingTimer);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    pingTimer = null;
    reconnectTimer = null;
  };

  const open = () => {
    if (closed) return;
    onStatus?.("connecting");
    try {
      ws = new WebSocket(WS);
    } catch (error) {
      onStatus?.("error", String(error));
      schedule();
      return;
    }
    ws.onopen = () => {
      attempt = 0;
      try {
        ws?.send(JSON.stringify({ connect: { token, name: "js" }, id: ++requestId }));
      } catch (error) {
        onStatus?.("error", String(error));
      }
    };
    ws.onmessage = (event) => {
      let data: any;
      try {
        data = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (data?.connect) {
        try {
          ws?.send(
            JSON.stringify({
              subscribe: { channel: `chatrooms.${channel.chatroomId}.v2`, flag: 1 },
              id: ++requestId,
            }),
          );
        } catch {
          // reconnect handles it
        }
        onStatus?.("live");
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          try {
            ws?.send(JSON.stringify({ ping: {}, id: ++requestId }));
          } catch {
            // ignore
          }
        }, 25_000);
        return;
      }
      const message = decodeKickMessage(data, channel.chatroomId);
      if (message) onMessage(message);
    };
    ws.onerror = () => onStatus?.("error", "Kick websocket error");
    ws.onclose = () => {
      if (closed) return;
      onStatus?.("closed");
      schedule();
    };
  };

  const schedule = () => {
    if (closed) return;
    attempt += 1;
    const delay = Math.min(30_000, 1_000 * 1.5 ** Math.min(attempt, 8));
    reconnectTimer = setTimeout(async () => {
      try {
        token = await guestToken(clientId);
      } catch {
        // keep the old token; open will report an error if it is rejected
      }
      open();
    }, delay);
  };

  open();

  return {
    ready: Promise.resolve(channel),
    close() {
      closed = true;
      clearTimers();
      try {
        ws?.close();
      } catch {
        // ignore
      }
      ws = null;
    },
  };
}
