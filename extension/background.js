let memoryToken = "";
const SCOPES = "chat:read chat:edit moderator:manage:banned_users moderator:manage:chat_messages";

function readToken(override) {
  if (override) return Promise.resolve(String(override));
  return new Promise((resolve) => {
    try {
      chrome.storage.session.get({ freerinoToken: "" }, (value) => {
        resolve(String(value?.freerinoToken || memoryToken || ""));
      });
    } catch {
      resolve(memoryToken);
    }
  });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "freerino:token:get") {
    try {
      chrome.storage.session.get({ freerinoToken: "" }, (value) => {
        sendResponse({ token: String(value?.freerinoToken || memoryToken || "") });
      });
    } catch {
      sendResponse({ token: memoryToken });
    }
    return true;
  }
  if (message?.type === "freerino:token:set") {
    memoryToken = String(message.token || "");
    try {
      chrome.storage.session.set({ freerinoToken: memoryToken });
    } catch {
      // memory fallback
    }
    sendResponse({ ok: true });
    return true;
  }
  if (message?.type === "freerino:native") {
    try {
      const port = chrome.runtime.connectNative("com.freerino.host");
      let done = false;
      const finish = (response) => {
        if (done) return;
        done = true;
        try {
          port.disconnect();
        } catch {
          // ignore
        }
        sendResponse(response);
      };
      port.onMessage.addListener((nativeMessage) => finish({ ok: true, data: nativeMessage }));
      port.onDisconnect.addListener(() =>
        finish({ ok: false, error: chrome.runtime.lastError?.message || "native host disconnected" }),
      );
      port.postMessage({
        id: Date.now(),
        type: String(message.action || "ping"),
        ...(message.channel ? { channel: String(message.channel) } : {}),
      });
      setTimeout(() => finish({ ok: false, error: "native host timeout" }), 4000);
    } catch (error) {
      sendResponse({ ok: false, error: String(error) });
    }
    return true;
  }
  if (message?.type === "freerino:validate") {
    (async () => {
      try {
        const token = await readToken(message.token);
        if (!token) {
          sendResponse({ ok: false, error: "Нет токена" });
          return;
        }
        const res = await fetch("https://id.twitch.tv/oauth2/validate", {
          headers: { Authorization: `OAuth ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        sendResponse({
          ok: res.ok,
          status: res.status,
          data,
          error: res.ok ? undefined : data?.message || `HTTP ${res.status}`,
        });
      } catch (error) {
        sendResponse({ ok: false, error: String(error) });
      }
    })();
    return true;
  }
  if (message?.type === "freerino:moderate") {
    (async () => {
      try {
        const action = String(message.action || "");
        const broadcasterId = String(message.broadcasterId || "");
        const moderatorId = String(message.moderatorId || "");
        const targetUserId = String(message.targetUserId || "");
        const targetLogin = String(message.targetLogin || "").trim().replace(/^@/, "").toLowerCase();
        const messageId = String(message.messageId || "");
        if (!/^\d+$/.test(broadcasterId) || !/^\d+$/.test(moderatorId)) {
          sendResponse({ ok: false, error: "Нет broadcaster_id или moderator_id" });
          return;
        }
        const token = await readToken(message.token);
        const clientId = String(message.clientId || "").trim();
        if (!token) {
          sendResponse({ ok: false, error: "Нужен вход в Twitch" });
          return;
        }
        if (!clientId) {
          sendResponse({ ok: false, error: "Укажи Twitch Client ID в настройках расширения" });
          return;
        }
        const base = "https://api.twitch.tv/helix/moderation";
        const headers = { Authorization: `Bearer ${token}`, "Client-Id": clientId };
        let url = "";
        let init = null;
        if (action === "delete") {
          if (!/^[A-Za-z0-9-]{8,64}$/.test(messageId)) {
            sendResponse({ ok: false, error: "Нет message-id" });
            return;
          }
          const params = new URLSearchParams({
            broadcaster_id: broadcasterId,
            moderator_id: moderatorId,
            message_id: messageId,
          });
          url = `${base}/chat?${params}`;
          init = { method: "DELETE", headers };
        } else if (action === "purge") {
          const ids = (Array.isArray(message.messageIds) ? message.messageIds : [])
            .map((id) => String(id))
            .filter((id) => /^[A-Za-z0-9-]{8,64}$/.test(id))
            .slice(0, 50);
          if (ids.length === 0) {
            sendResponse({ ok: false, error: "Нет сообщений для purge" });
            return;
          }
          const deletedIds = [];
          let failed = 0;
          let lastError = "";
          for (const id of ids) {
            const params = new URLSearchParams({
              broadcaster_id: broadcasterId,
              moderator_id: moderatorId,
              message_id: id,
            });
            const res = await fetch(`${base}/chat?${params}`, { method: "DELETE", headers });
            if (res.ok) {
              deletedIds.push(id);
            } else {
              failed++;
              if (!lastError) {
                const data = await res.json().catch(() => null);
                lastError = data?.message || `HTTP ${res.status}`;
              }
            }
          }
          sendResponse({
            ok: failed === 0,
            data: { deleted: deletedIds.length, failed, deletedIds },
            error: lastError || undefined,
          });
          return;
        } else if (action === "unban") {
          let targetId = /^\d+$/.test(targetUserId) ? targetUserId : "";
          if (!targetId) {
            if (!/^[a-z0-9_]{1,25}$/.test(targetLogin)) {
              sendResponse({ ok: false, error: "Укажи логин для разбана" });
              return;
            }
            const userRes = await fetch(
              `https://api.twitch.tv/helix/users?login=${encodeURIComponent(targetLogin)}`,
              { headers },
            );
            const userData = await userRes.json().catch(() => ({}));
            targetId = String(userData?.data?.[0]?.id || "");
            if (!userRes.ok || !targetId) {
              sendResponse({
                ok: false,
                status: userRes.status,
                error: userData?.message || `Пользователь @${targetLogin} не найден`,
              });
              return;
            }
          }
          const params = new URLSearchParams({
            broadcaster_id: broadcasterId,
            moderator_id: moderatorId,
            user_id: targetId,
          });
          url = `${base}/bans?${params}`;
          init = { method: "DELETE", headers };
        } else if (action === "timeout" || action === "ban") {
          if (!/^\d+$/.test(targetUserId)) {
            sendResponse({ ok: false, error: "В сообщении нет user-id — модерация недоступна" });
            return;
          }
          const params = new URLSearchParams({
            broadcaster_id: broadcasterId,
            moderator_id: moderatorId,
          });
          const data = { user_id: targetUserId };
          if (action === "timeout") {
            const duration = Number(message.duration);
            data.duration = Math.min(1209600, Math.max(1, Number.isFinite(duration) ? duration : 600));
          }
          const reason = String(message.reason || "").trim().slice(0, 500);
          if (reason) data.reason = reason;
          url = `${base}/bans?${params}`;
          init = {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ data }),
          };
        } else {
          sendResponse({ ok: false, error: "Неизвестное действие" });
          return;
        }
        const res = await fetch(url, init);
        const data = await res.json().catch(() => null);
        sendResponse({
          ok: res.ok,
          status: res.status,
          data,
          error: res.ok ? undefined : data?.message || `HTTP ${res.status}`,
        });
      } catch (error) {
        sendResponse({ ok: false, error: String(error) });
      }
    })();
    return true;
  }
  if (message?.type !== "freerino:fetch") return;
  const controller = new AbortController();
  const timeout = Number(message.timeout) || 9000;
  const timer = setTimeout(() => controller.abort(), timeout);
  const init = { signal: controller.signal };
  if (message.method) init.method = String(message.method);
  if (message.headers && typeof message.headers === "object") init.headers = message.headers;
  if (message.body !== undefined) init.body = String(message.body);
  fetch(String(message.url), init)
    .then(async (res) => {
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      sendResponse({ ok: res.ok, status: res.status, data });
    })
    .catch((error) => sendResponse({ ok: false, error: String(error) }))
    .finally(() => clearTimeout(timer));
  return true;
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "freerino-live") return;
  let ws = null;
  let disposed = false;

  const post = (message) => {
    if (disposed) return;
    try {
      port.postMessage(message);
    } catch {
      disposed = true;
    }
  };

  const closeSocket = () => {
    try {
      ws?.close();
    } catch {
      // ignore
    }
    ws = null;
  };

  port.onMessage.addListener((message) => {
    if (message?.type === "connect") {
      closeSocket();
      const base = String(message.appUrl || "http://localhost:3124")
        .replace(/^http:/i, "ws:")
        .replace(/^https:/i, "wss:")
        .replace(/\/+$/, "");
      try {
        ws = new WebSocket(`${base}/ws`);
        ws.onopen = () => {
          ws.send(JSON.stringify({ type: "connect", channel: message.channel, token: message.token }));
        };
        ws.onmessage = (event) => {
          try {
            post(JSON.parse(String(event.data)));
          } catch {
            // ignore malformed frame
          }
        };
        ws.onerror = () => post({ type: "status", state: "error", message: "live socket error" });
        ws.onclose = () => {
          if (!disposed) post({ type: "status", state: "closed" });
        };
      } catch (error) {
        post({ type: "status", state: "error", message: String(error) });
      }
    } else if (message?.type === "say") {
      try {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: "say",
            text: String(message.text || ""),
            ...(message.replyTo ? { replyTo: String(message.replyTo) } : {}),
          }));
        }
      } catch {
        // ignore
      }
    } else if (message?.type === "disconnect") {
      closeSocket();
    }
  });

  port.onDisconnect.addListener(() => {
    disposed = true;
    closeSocket();
  });
});


chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "freerino-device") return;
  let stopped = false;
  let timer = null;
  let deviceCode = "";
  let clientId = "";
  let interval = 5;
  let expiresAt = 0;

  const post = (message) => {
    if (stopped) return;
    try {
      port.postMessage(message);
    } catch {
      stopped = true;
    }
  };

  const stop = () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    timer = null;
  };

  const schedule = () => {
    if (stopped) return;
    if (Date.now() > expiresAt) {
      post({ type: "error", message: "Код входа истёк. Попробуй снова." });
      stop();
      return;
    }
    timer = setTimeout(poll, Math.max(2, interval) * 1000);
  };

  async function poll() {
    if (stopped) return;
    try {
      const res = await fetch("https://id.twitch.tv/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId,
          scopes: SCOPES,
          device_code: deviceCode,
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.access_token) {
        const check = await fetch("https://id.twitch.tv/oauth2/validate", {
          headers: { Authorization: `OAuth ${data.access_token}` },
        });
        const account = await check.json().catch(() => ({}));
        if (!check.ok) {
          post({ type: "error", message: account?.message || "Twitch не принял токен" });
          stop();
          return;
        }
        memoryToken = String(data.access_token);
        try {
          chrome.storage.session.set({ freerinoToken: memoryToken });
        } catch {
          // memory fallback
        }
        post({
          type: "token",
          token: memoryToken,
          login: String(account.login || ""),
          userId: String(account.user_id || ""),
          scopes: Array.isArray(account.scopes) ? account.scopes : [],
        });
        stop();
        return;
      }
      const message = String(data?.message || "");
      if (message === "authorization_pending") {
        schedule();
      } else if (message === "slow_down") {
        interval += 5;
        schedule();
      } else if (message === "expired_token" || message === "access_denied") {
        post({ type: "error", message: message === "expired_token" ? "Код истёк" : "Доступ отклонён" });
        stop();
      } else {
        post({ type: "error", message: message || `HTTP ${res.status}` });
        stop();
      }
    } catch (error) {
      post({ type: "error", message: String(error) });
      stop();
    }
  }

  port.onMessage.addListener(async (message) => {
    if (message?.type === "cancel") {
      stop();
      return;
    }
    if (message?.type !== "start") return;
    stop();
    stopped = false;
    clientId = String(message.clientId || "").trim();
    if (!clientId) {
      post({ type: "error", message: "Укажи Twitch Client ID" });
      return;
    }
    try {
      const res = await fetch("https://id.twitch.tv/oauth2/device", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: clientId, scopes: SCOPES }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.device_code) {
        post({ type: "error", message: data?.message || `HTTP ${res.status}` });
        return;
      }
      deviceCode = String(data.device_code);
      interval = Number(data.interval) || 5;
      expiresAt = Date.now() + (Number(data.expires_in) || 1800) * 1000;
      post({
        type: "device",
        userCode: String(data.user_code || ""),
        verificationUri: String(data.verification_uri || "https://www.twitch.tv/activate"),
        expiresIn: Number(data.expires_in) || 1800,
        interval,
      });
      schedule();
    } catch (error) {
      post({ type: "error", message: String(error) });
    }
  });

  port.onDisconnect.addListener(stop);
});
