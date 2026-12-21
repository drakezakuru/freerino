import { colorForUser, parseIrcLine, parsePrivmsg } from "../../app/src/shared/irc";
import { badgeImage, buildRegistry, buildSpans, emoteUrl } from "../../app/src/shared/emotes";
import { emojiUrl, isEmojiOnly, splitEmoji } from "../../app/src/shared/emoji";
import { EMOJI_CATEGORIES, searchEmoji } from "../../app/src/shared/emoji";
import type { BadgeUrls, Emote, ParsedMessage, ServerEvent } from "../../app/src/shared/types";

const DEFAULT_APP = "http://localhost:3124";
const RESERVED = new Set([
  "directory", "settings", "subscriptions", "inventory", "wallet", "drops", "friends",
  "search", "videos", "downloads", "jobs", "turbo", "prime", "store", "p", "signup",
  "login", "logout", "following", "browse", "broadcast", "dashboard",
]);

let appUrl = DEFAULT_APP;
let channel = currentChannel();
let currentRoomId = "";
let host: HTMLDivElement | null = null;
let shadow: ShadowRoot | null = null;
let panel: HTMLDivElement | null = null;
let launcher: HTMLButtonElement | null = null;
let listEl: HTMLDivElement | null = null;
let statusEl: HTMLSpanElement | null = null;
let pillEl: HTMLSpanElement | null = null;
let loginBar: HTMLDivElement | null = null;
let loginInput: HTMLInputElement | null = null;
let clientInput: HTMLInputElement | null = null;
let deviceCodeEl: HTMLDivElement | null = null;
let devicePort: any = null;
let clientId = "";
let dockChat = false;
let nativeHost = false;
let lastNativeChannel = "";
let panelOpen = false;
let dockedArea: HTMLElement | null = null;
let dockObserver: ResizeObserver | null = null;
let layoutRaf = 0;
let ctxEl: HTMLDivElement | null = null;
let ctxMessage: ParsedMessage | null = null;
let account: { login: string; userId: string; scopes: string[]; clientId?: string } | null = null;
let loginError: HTMLDivElement | null = null;
let composerInput: HTMLInputElement | null = null;
let sendButton: HTMLButtonElement | null = null;
let pickerEl: HTMLDivElement | null = null;
let pickerInput: HTMLInputElement | null = null;
let pickerBody: HTMLDivElement | null = null;
let pickerQuery = "";
let pickerMode: "emotes" | "emoji" = "emotes";
let emotes: Emote[] = [];
let replyTo: ParsedMessage | null = null;
let replyBar: HTMLDivElement | null = null;
let replyText: HTMLSpanElement | null = null;
let mentionPop: HTMLDivElement | null = null;
let mentionList: { login: string; displayName: string }[] = [];
let mention: { query: string; start: number; end: number } | null = null;
let mentionIndex = 0;
let registry = new Map<string, Emote>();
let badges: BadgeUrls = {};
let messages: ParsedMessage[] = [];
let seen = new Set<string>();
let loadToken = 0;
let token = "";
let memoryToken = "";
let port: any = null;
let liveState: "idle" | "connecting" | "live" | "error" = "idle";

function currentChannel(): string | null {
  const match = location.pathname.match(/^\/([A-Za-z0-9_]{2,25})\/?$/);
  if (!match) return null;
  const login = match[1].toLowerCase();
  return RESERVED.has(login) ? null : login;
}

function storageGet(): Promise<void> {
  return new Promise((resolve) => {
    try {
      chrome.storage.sync.get({ appUrl: DEFAULT_APP, clientId: "", dockChat: false, nativeHost: false }, (value) => {
        appUrl = String(value?.appUrl || DEFAULT_APP).replace(/\/+$/, "");
        clientId = String(value?.clientId || "");
        dockChat = value?.dockChat === true;
        nativeHost = value?.nativeHost === true;
        resolve();
      });
    } catch {
      resolve();
    }
  });
}

function getSessionToken(): Promise<string> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ type: "freerino:token:get" }, (response) => {
        resolve(String(response?.token || memoryToken || ""));
      });
    } catch {
      resolve(memoryToken);
    }
  });
}

function setSessionToken(value: string): void {
  memoryToken = value;
  try {
    chrome.runtime.sendMessage({ type: "freerino:token:set", token: value }, () => {
      // token lives in the extension service worker, not in the page
    });
  } catch {
    // memory fallback
  }
}

function notifyNative(value: string): void {
  if (!nativeHost || !value || value === lastNativeChannel) return;
  lastNativeChannel = value;
  try {
    chrome.runtime.sendMessage(
      { type: "freerino:native", action: "watching", channel: value },
      () => {
        void chrome.runtime.lastError;
      },
    );
  } catch {
    // native host is optional
  }
}

function styles(): string {
  return `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .launcher {
      width: 42px; height: 42px; border-radius: 12px; border: 1px solid #3b2d66;
      background: linear-gradient(135deg,#8b5cf6,#5b21b6); color: #fff; font: 800 20px system-ui;
      cursor: pointer; box-shadow: 0 8px 28px rgba(0,0,0,.45);
    }
    .panel {
      width: 380px; height: 520px; display: flex; flex-direction: column;
      background: #0f1117; color: #e7e8ef; border: 1px solid #2a3042; border-radius: 12px;
      box-shadow: 0 18px 60px rgba(0,0,0,.55); overflow: hidden;
      font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    }
    .panel.dock { width: 100%; height: 100%; border-radius: 0; border-width: 0 0 0 1px; box-shadow: none; }
    .head { display: flex; align-items: center; gap: 7px; padding: 9px 10px; border-bottom: 1px solid #262b3a; background: #151822; }
    .title { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
    .title span { color: #a78bfa; font-weight: 500; }
    .pill { border: 1px solid #2a3042; border-radius: 999px; padding: 2px 8px; color: #8b90a3; font-size: 10px; text-transform: uppercase; letter-spacing: .04em; }
    .pill.live { color: #34d399; border-color: rgba(52,211,153,.35); }
    .pill.error { color: #fb7185; border-color: rgba(251,113,133,.35); }
    .btn { border: 1px solid #2a3042; border-radius: 7px; background: #1b1f2b; color: #e7e8ef; padding: 4px 8px; font: inherit; cursor: pointer; }
    .btn:hover { border-color: #8b5cf6; }
    .btn:disabled { opacity: .45; cursor: not-allowed; }
    .btn-accent { background: #6d28d9; border-color: transparent; }
    .loginbar { display: none; flex-direction: column; gap: 5px; padding: 8px 10px; border-bottom: 1px solid #262b3a; background: #151822; }
    .loginbar input, .composer input {
      background: #0b0d12; border: 1px solid #2a3042; border-radius: 7px; padding: 7px 9px;
      color: #e7e8ef; font: inherit; min-width: 0; outline: none;
    }
    .loginbar input:focus, .composer input:focus { border-color: #8b5cf6; }
    .loginerr { color: #fb7185; font-size: 11px; min-height: 13px; }
    .login-sep { color: #5f6578; font-size: 10px; text-align: center; margin: 2px 0; }
    .device-code { color: #b9b5c9; font-size: 12px; line-height: 1.5; }
    .device-code a { color: #a78bfa; }
    .device-code-line { font-weight: 700; color: #e7e8ef; letter-spacing: .04em; }
    .list { flex: 1; overflow-y: auto; padding: 8px 8px 10px; }
    .msg { position: relative; padding: 2px 48px 2px 4px; border-radius: 5px; overflow-wrap: anywhere; }
    .msg:hover { background: rgba(255,255,255,.04); }
    .msg.mention { background: rgba(251,191,36,.12); border-left: 2px solid #fbbf24; }
    .msg.mention:hover { background: rgba(251,191,36,.18); }
    .msg.deleted { opacity: .45; }
    .msg.deleted .emote, .msg.deleted .user { text-decoration: line-through; }
    .msg.system { color: #8b90a3; font-style: italic; }
    .deleted-mark { color: #fb7185; font-size: 9px; text-transform: uppercase; margin-left: 4px; }
    .replyctx { color: #8b90a3; font-size: 11px; margin-right: 4px; }
    .modbtn, .replybtn {
      position: absolute; top: 1px; width: 20px; height: 20px; padding: 0;
      border: 0; border-radius: 5px; background: transparent; color: #8b90a3;
      font: 700 14px/20px system-ui; cursor: pointer; opacity: 0;
    }
    .modbtn { right: 2px; }
    .replybtn { right: 23px; }
    .msg:hover .modbtn, .msg:focus-within .modbtn,
    .msg:hover .replybtn, .msg:focus-within .replybtn { opacity: 1; }
    .modbtn:hover, .replybtn:hover { background: #2a2145; color: #e7e8ef; }
    .time { color: #5f6578; font-size: 11px; font-variant-numeric: tabular-nums; margin-right: 4px; }
    .badge { width: 16px; height: 16px; object-fit: contain; vertical-align: middle; margin-right: 2px; }
    .user { font-weight: 700; }
    .colon { color: #8b90a3; }
    .emote { height: 24px; vertical-align: middle; margin: -2px 1px; }
    .emoji { height: 1.4em; width: auto; vertical-align: -0.22em; margin: 0 1px; }
    .msg.emoji-only .emoji { height: 2.4em; }
    .composer { position: relative; display: flex; gap: 6px; padding: 8px 10px; border-top: 1px solid #262b3a; background: #101219; }
    .composer input { flex: 1; }
    .composer button { width: 36px; }
    .replybar { display: none; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 10px; border-top: 1px solid #262b3a; background: #151822; color: #8b90a3; font-size: 11px; }
    .replybar.open { display: flex; }
    .replybar b { color: #a78bfa; }
    .replybar button { border: 0; background: transparent; color: #8b90a3; cursor: pointer; font-size: 16px; line-height: 1; }
    .mention-pop { display: none; position: absolute; left: 8px; right: 8px; bottom: calc(100% - 1px); z-index: 10; max-height: 170px; overflow-y: auto; background: #151822; border: 1px solid #2a3042; border-radius: 9px; box-shadow: 0 14px 40px rgba(0,0,0,.55); }
    .mention-pop.open { display: block; }
    .mention-item { display: flex; justify-content: space-between; gap: 8px; width: 100%; padding: 7px 9px; border: 0; background: transparent; color: #e7e8ef; font: inherit; text-align: left; cursor: pointer; }
    .mention-item:hover, .mention-item.active { background: #241d3d; }
    .mention-item span { color: #8b90a3; font-size: 10px; }
    .picker { display: none; flex-direction: column; height: 210px; max-height: 45%; border-top: 1px solid #262b3a; background: #101219; }
    .picker.open { display: flex; }
    .picker-tabs { display: flex; gap: 5px; padding: 6px 8px 0; }
    .picker-tab { border: 1px solid #2a3042; border-radius: 6px; background: transparent; color: #8b90a3; padding: 4px 8px; font: inherit; font-size: 11px; cursor: pointer; }
    .picker-tab.active { color: #e7e8ef; border-color: #8b5cf6; background: rgba(139,92,246,.14); }
    .picker-head { display: flex; gap: 6px; padding: 7px 8px; border-bottom: 1px solid #262b3a; }
    .picker-head input { flex: 1; background: #0b0d12; border: 1px solid #2a3042; border-radius: 7px; padding: 6px 8px; color: inherit; font: inherit; outline: none; }
    .picker-head input:focus { border-color: #8b5cf6; }
    .picker-body { flex: 1; overflow-y: auto; padding: 6px; }
    .picker-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(32px, 1fr)); gap: 3px; }
    .picker-emote { display: flex; align-items: center; justify-content: center; height: 32px; padding: 2px; border: 0; border-radius: 6px; background: transparent; cursor: pointer; }
    .picker-emote:hover { background: #241d3d; }
    .picker-emote img { max-width: 28px; max-height: 28px; object-fit: contain; }
    .picker-emoji { display: flex; align-items: center; justify-content: center; height: 32px; padding: 1px; border: 0; border-radius: 6px; background: transparent; font-size: 21px; line-height: 1; cursor: pointer; }
    .picker-emoji:hover { background: #241d3d; }
    .picker-empty { color: #8b90a3; padding: 12px 8px; text-align: center; font-size: 12px; }
    .status { padding: 6px 10px; border-top: 1px solid #262b3a; color: #8b90a3; font-size: 11px; display: flex; justify-content: space-between; gap: 8px; }
    .status b { color: #a78bfa; font-weight: 600; }
    .empty { color: #8b90a3; padding: 18px 10px; text-align: center; }
    .ctx {
      position: fixed; z-index: 2147483001; display: none; min-width: 200px; padding: 5px;
      background: #151822; color: #e7e8ef; border: 1px solid #2a3042; border-radius: 9px;
      box-shadow: 0 14px 40px rgba(0,0,0,.55);
      font: 12px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    }
    .ctx.open { display: block; }
    .ctx-title { padding: 5px 8px 7px; color: #8b90a3; border-bottom: 1px solid #262b3a; margin-bottom: 4px;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 260px; }
    .ctx button {
      display: block; width: 100%; padding: 7px 8px; border: 0; border-radius: 6px;
      background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
    }
    .ctx button:hover { background: #241d3d; }
    .ctx button.danger { color: #fb7185; }
    ::-webkit-scrollbar { width: 8px; } ::-webkit-scrollbar-thumb { background: #2b3042; border-radius: 8px; }
  `;
}

function ensureHost(): void {
  if (host?.isConnected) return;
  host = document.getElementById("freerino-extension-host") as HTMLDivElement | null;
  shadow = null;
  panel = null;
  launcher = null;
  if (!host) {
    host = document.createElement("div");
    host.id = "freerino-extension-host";
    host.style.position = "fixed";
    host.style.right = "14px";
    host.style.bottom = "14px";
    host.style.zIndex = "2147483000";
    document.body.appendChild(host);
  }
  shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.dataset.freerino = "1";
  style.textContent = styles();
  shadow.appendChild(style);
}

function buildLauncher(): void {
  ensureHost();
  if (!shadow || launcher) return;
  launcher = document.createElement("button");
  launcher.className = "launcher";
  launcher.textContent = "f";
  launcher.title = "freerino";
  launcher.setAttribute("aria-label", "Открыть freerino");
  launcher.addEventListener("click", () => void openPanel());
  shadow.appendChild(launcher);
}

function setPill(text: string, kind: "" | "live" | "error" = ""): void {
  if (!pillEl) return;
  pillEl.textContent = text;
  pillEl.className = `pill${kind ? ` ${kind}` : ""}`;
}

function setStatus(text: string): void {
  if (statusEl) statusEl.textContent = text;
}

function setLiveEnabled(enabled: boolean): void {
  if (composerInput) {
    composerInput.disabled = !enabled;
    composerInput.placeholder = enabled
      ? `Написать в #${channel ?? ""}…`
      : "Войдите по токену, чтобы писать…";
  }
  if (sendButton) sendButton.disabled = !enabled;
}

function setReply(message: ParsedMessage): void {
  replyTo = message;
  if (replyBar) replyBar.classList.add("open");
  if (replyText) replyText.textContent = `@${message.user.login}`;
  composerInput?.focus();
}

function cancelReply(): void {
  replyTo = null;
  replyBar?.classList.remove("open");
}

function hideMention(): void {
  mention = null;
  mentionList = [];
  mentionPop?.classList.remove("open");
}

function updateMention(value: string, caret: number): void {
  const before = value.slice(0, Math.max(0, caret));
  const match = before.match(/(?:^|[\s(])@([a-zA-Z0-9_]{0,25})$/);
  if (!match) {
    hideMention();
    return;
  }
  mention = { query: match[1], start: caret - match[1].length - 1, end: caret };
  mentionIndex = 0;
  renderMention();
}

function renderMention(): void {
  if (!mentionPop) return;
  const query = mention?.query.toLowerCase() ?? "";
  const seen = new Set<string>();
  const list: { login: string; displayName: string }[] = [];
  for (let i = messages.length - 1; i >= 0 && list.length < 8; i--) {
    const message = messages[i];
    const login = message.user.login;
    if (seen.has(login)) continue;
    if (query && !login.startsWith(query) && !message.user.displayName.toLowerCase().startsWith(query)) continue;
    seen.add(login);
    list.push({ login, displayName: message.user.displayName });
  }
  mentionList = list;
  mentionPop.replaceChildren();
  if (!mention || list.length === 0) {
    mentionPop.classList.remove("open");
    return;
  }
  list.forEach((user, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `mention-item${index === mentionIndex ? " active" : ""}`;
    const login = document.createElement("b");
    login.textContent = `@${user.login}`;
    const display = document.createElement("span");
    display.textContent = user.displayName;
    button.append(login, display);
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => insertMention(user.login));
    mentionPop?.appendChild(button);
  });
  mentionPop.classList.add("open");
}

function insertMention(login: string): void {
  if (!mention || !composerInput) return;
  const start = mention.start;
  const value = composerInput.value;
  const next = `${value.slice(0, start)}@${login} ${value.slice(mention.end)}`;
  composerInput.value = next;
  hideMention();
  composerInput.focus();
  try {
    composerInput.setSelectionRange(start + login.length + 2, start + login.length + 2);
  } catch {
    // ignore
  }
}

function hidePicker(): void {
  pickerEl?.classList.remove("open");
  pickerQuery = "";
  if (pickerInput) pickerInput.value = "";
}

function togglePicker(): void {
  if (!pickerEl) return;
  if (pickerEl.classList.contains("open")) {
    hidePicker();
    return;
  }
  pickerEl.classList.add("open");
  renderPicker();
  pickerInput?.focus();
}

function renderPicker(): void {
  if (!pickerBody) return;
  pickerBody.replaceChildren();
  const query = pickerQuery.trim();
  if (pickerMode === "emoji") {
    const groups = query
      ? [{ id: "search", label: "Поиск", emojis: searchEmoji(query) }]
      : EMOJI_CATEGORIES;
    for (const group of groups) {
      const section = document.createElement("section");
      section.className = "picker-group";
      const title = document.createElement("div");
      title.className = "picker-title";
      title.textContent = `${group.label} ${group.emojis.length}`;
      section.appendChild(title);
      const grid = document.createElement("div");
      grid.className = "picker-grid";
      for (const emoji of group.emojis) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "picker-emoji";
        button.title = emoji;
        button.setAttribute("aria-label", emoji);
        button.textContent = emoji;
        button.addEventListener("click", () => insertEmote(emoji));
        grid.appendChild(button);
      }
      section.appendChild(grid);
      pickerBody.appendChild(section);
    }
    if (groups.every((group) => group.emojis.length === 0)) {
      const empty = document.createElement("div");
      empty.className = "picker-empty";
      empty.textContent = "Ничего не найдено.";
      pickerBody.appendChild(empty);
    }
    return;
  }
  const lower = query.toLowerCase();
  const list = emotes
    .filter((emote) => !lower || emote.code.toLowerCase().includes(lower))
    .sort((a, b) => a.code.localeCompare(b.code))
    .slice(0, 400);
  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "picker-empty";
    empty.textContent = emotes.length === 0 ? "Эмоуты ещё не загрузились." : "Ничего не найдено.";
    pickerBody.appendChild(empty);
    return;
  }
  const grid = document.createElement("div");
  grid.className = "picker-grid";
  for (const emote of list) {
    const url = emoteUrl(emote);
    if (!url) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "picker-emote";
    button.title = emote.code;
    button.setAttribute("aria-label", emote.code);
    const img = document.createElement("img");
    img.src = url;
    img.alt = emote.code;
    img.loading = "lazy";
    button.appendChild(img);
    button.addEventListener("click", () => insertEmote(emote.code));
    grid.appendChild(button);
  }
  pickerBody.appendChild(grid);
}

function insertEmote(code: string): void {
  const input = composerInput;
  if (!input) return;
  const base = input.value;
  const start = input.selectionStart ?? base.length;
  const end = input.selectionEnd ?? base.length;
  const next = `${base.slice(0, start)}${code} ${base.slice(end)}`;
  input.value = next;
  input.focus();
  const position = start + code.length + 1;
  try {
    input.setSelectionRange(position, position);
  } catch {
    // input may no longer be focused
  }
}

function buildPanel(): void {
  ensureHost();
  if (!shadow || panel) return;
  panel = document.createElement("div");
  panel.className = "panel";
  panel.innerHTML = `
    <div class="head">
      <div class="title"><span>#</span><span class="name"></span></div>
      <span class="pill">история</span>
      <button class="btn open">Открыть</button>
      <button class="btn close" title="Закрыть">×</button>
    </div>
    <div class="loginbar">
      <input class="client-input" type="text" placeholder="Twitch Client ID" />
      <button class="btn btn-accent device-btn">Войти по коду</button>
      <div class="device-code"></div>
      <div class="loginerr"></div>
      <div class="login-sep">или токен вручную</div>
      <input class="login-input" type="password" placeholder="Twitch OAuth token (chat:read, chat:edit)" />
      <button class="btn login-btn">Войти по токену</button>
    </div>
    <div class="list"></div>
    <div class="picker">
      <div class="picker-tabs">
        <button class="picker-tab active" type="button" data-mode="emotes">Эмоуты</button>
        <button class="picker-tab" type="button" data-mode="emoji">Эмодзи</button>
      </div>
      <div class="picker-head">
        <input class="picker-input" type="text" placeholder="Поиск эмоутов…" />
        <button class="btn picker-close" title="Закрыть">×</button>
      </div>
      <div class="picker-body"></div>
    </div>
    <div class="replybar">
      <span>Ответ <b class="reply-name"></b></span>
      <button class="reply-cancel" type="button" title="Отменить ответ">×</button>
    </div>
    <div class="composer">
      <div class="mention-pop"></div>
      <button class="btn emote-btn" type="button" title="Эмоуты">☺</button>
      <input class="composer-input" type="text" placeholder="Войдите по токену, чтобы писать…" disabled />
      <button class="btn btn-accent send" disabled>→</button>
    </div>
    <div class="status"><span class="state">История</span><span>live — в приложении</span></div>
  `;
  shadow.appendChild(panel);
  listEl = panel.querySelector(".list") as HTMLDivElement;
  statusEl = panel.querySelector(".state") as HTMLSpanElement;
  pillEl = panel.querySelector(".pill") as HTMLSpanElement;
  loginBar = panel.querySelector(".loginbar") as HTMLDivElement;
  loginInput = panel.querySelector(".login-input") as HTMLInputElement;
  clientInput = panel.querySelector(".client-input") as HTMLInputElement;
  deviceCodeEl = panel.querySelector(".device-code") as HTMLDivElement;
  loginError = panel.querySelector(".loginerr") as HTMLDivElement;
  if (clientInput) clientInput.value = clientId;
  composerInput = panel.querySelector(".composer-input") as HTMLInputElement;
  sendButton = panel.querySelector(".send") as HTMLButtonElement;
  pickerEl = panel.querySelector(".picker") as HTMLDivElement;
  pickerInput = panel.querySelector(".picker-input") as HTMLInputElement;
  pickerBody = panel.querySelector(".picker-body") as HTMLDivElement;
  replyBar = panel.querySelector(".replybar") as HTMLDivElement;
  replyText = panel.querySelector(".reply-name") as HTMLSpanElement;
  mentionPop = panel.querySelector(".mention-pop") as HTMLDivElement;

  panel.querySelector(".close")?.addEventListener("click", closePanel);
  panel.querySelector(".open")?.addEventListener("click", openApp);
  panel.querySelector(".login-btn")?.addEventListener("click", login);
  panel.querySelector(".device-btn")?.addEventListener("click", deviceLogin);
  panel.querySelector(".emote-btn")?.addEventListener("click", togglePicker);
  panel.querySelector(".picker-close")?.addEventListener("click", hidePicker);
  for (const tab of panel.querySelectorAll(".picker-tab")) {
    tab.addEventListener("click", () => {
      pickerMode = (tab.getAttribute("data-mode") === "emoji" ? "emoji" : "emotes");
      for (const other of panel?.querySelectorAll(".picker-tab") ?? []) {
        other.classList.toggle("active", other === tab);
      }
      pickerQuery = "";
      if (pickerInput) {
        pickerInput.value = "";
        pickerInput.placeholder = pickerMode === "emoji" ? "Поиск эмодзи…" : "Поиск эмоутов…";
      }
      renderPicker();
    });
  }
  panel.querySelector(".reply-cancel")?.addEventListener("click", cancelReply);
  pickerInput?.addEventListener("input", () => {
    pickerQuery = pickerInput?.value ?? "";
    renderPicker();
  });
  pickerInput?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hidePicker();
  });
  loginInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") login();
  });
  clientInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") deviceLogin();
  });
  sendButton?.addEventListener("click", send);
  composerInput?.addEventListener("input", () => {
    const value = composerInput?.value ?? "";
    updateMention(value, composerInput?.selectionStart ?? value.length);
  });
  composerInput?.addEventListener("click", () => {
    const value = composerInput?.value ?? "";
    updateMention(value, composerInput?.selectionStart ?? value.length);
  });
  composerInput?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      hideMention();
      cancelReply();
      return;
    }
    if (mention && mentionList.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        mentionIndex = (mentionIndex + 1) % mentionList.length;
        renderMention();
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        mentionIndex = (mentionIndex - 1 + mentionList.length) % mentionList.length;
        renderMention();
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        insertMention(mentionList[mentionIndex]?.login ?? mentionList[0].login);
        return;
      }
    }
    if (event.key === "Enter") send();
  });
  setLiveEnabled(false);
}

async function openPanel(): Promise<void> {
  if (!channel) return;
  token = await getSessionToken();
  buildPanel();
  if (!panel) return;
  panelOpen = true;
  panel.style.display = "flex";
  if (launcher) launcher.style.display = "none";
  const name = panel.querySelector(".name");
  if (name) name.textContent = channel;
  if (loginBar) loginBar.style.display = token ? "none" : "flex";
  layoutHost();
  await load();
  if (token) {
    void refreshAccount();
    connectLive();
  }
}

function closePanel(): void {
  panelOpen = false;
  if (panel) panel.style.display = "none";
  if (launcher) launcher.style.display = "block";
  hidePicker();
  hideMention();
  cancelReply();
  layoutHost();
  hideContext();
  disconnectLive();
  try {
    devicePort?.disconnect();
  } catch {
    // ignore
  }
  devicePort = null;
}

function openApp(): void {
  if (!channel) return;
  window.open(`${appUrl}/?channel=${encodeURIComponent(channel)}`, "_blank", "noopener,noreferrer");
}

function disconnectLive(): void {
  liveState = "idle";
  setLiveEnabled(false);
  try {
    port?.disconnect();
  } catch {
    // ignore
  }
  port = null;
}

function connectLive(): void {
  disconnectLive();
  if (!token || !channel) return;
  liveState = "connecting";
  setPill("подключение");
  setStatus("Подключаюсь к live-чату…");
  try {
    port = chrome.runtime.connect({ name: "freerino-live" });
    port.onMessage.addListener((message: ServerEvent) => handleLive(message));
    port.onDisconnect.addListener(() => {
      if (liveState !== "idle") {
        liveState = "error";
        setPill("offline", "error");
        setStatus("Live-соединение закрыто");
        setLiveEnabled(false);
      }
    });
    port.postMessage({ type: "connect", channel, token, appUrl });
  } catch (error) {
    liveState = "error";
    setPill("ошибка", "error");
    setStatus(String((error as Error).message || error));
  }
}

function handleLive(message: ServerEvent): void {
  if (message.type === "status") {
    if (message.state === "live") {
      liveState = "live";
      setPill("live", "live");
      setStatus(`Live · #${channel}`);
      setLiveEnabled(true);
      if (loginBar) loginBar.style.display = "none";
      if (loginError) loginError.textContent = "";
    } else if (message.state === "error") {
      liveState = "error";
      setPill("ошибка", "error");
      setStatus(message.message || "Ошибка входа");
      setLiveEnabled(false);
      if (loginBar) loginBar.style.display = "flex";
      if (loginError) loginError.textContent = message.message || "Проверь токен";
    } else if (message.state === "closed") {
      liveState = "error";
      setPill("offline", "error");
      setStatus("Чат закрыт");
      setLiveEnabled(false);
    } else {
      setPill("подключение");
      setStatus("Подключаюсь…");
    }
  } else if (message.type === "message") {
    appendMessage(message.message);
  } else if (message.type === "userNotice") {
    appendMessage({
      ...message.message,
      text: message.systemText || message.message.text,
      flags: { ...message.message.flags, announcement: message.msgId === "announcement" },
    });
  } else if (message.type === "clearMessage") {
    const target = messages.find((item) => item.id === message.id);
    if (target) target.deleted = true;
    render();
  } else if (message.type === "clearChat") {
    if (!message.login && !message.userId) {
      messages = [];
      seen = new Set();
      render();
    } else {
      for (const item of messages) {
        if (message.userId ? item.user.id === message.userId : item.user.login === message.login) {
          item.deleted = true;
        }
      }
      render();
    }
  } else if (message.type === "roomState") {
    const bits = [];
    if (message.state.slow) bits.push(`slow ${message.state.slow}s`);
    if (message.state.subsOnly) bits.push("subs");
    if (message.state.emoteOnly) bits.push("emotes");
    if (message.state.followersOnly) bits.push(`followers ${message.state.followersOnly}m`);
    if (message.state.r9k) bits.push("r9k");
    setStatus(bits.length ? `Режим: ${bits.join(" · ")}` : `Live · #${channel}`);
  } else if (message.type === "whisper") {
    setStatus(`@${message.message.user.login}: ${message.message.text.slice(0, 80)}`);
  } else if (message.type === "account") {
    if (!account) {
      account = { login: message.login, userId: message.userId, scopes: [] };
      void refreshAccount();
    }
    setPill(`live @${message.login}`, "live");
  } else if (message.type === "error") {
    setStatus(message.message);
  }
}

function deviceLogin(): void {
  const id = clientInput?.value.trim() || clientId;
  if (!id) {
    if (loginError) loginError.textContent = "Укажи Twitch Client ID";
    return;
  }
  clientId = id;
  try {
    chrome.storage.sync.set({ clientId: id });
  } catch {
    // sync unavailable; memory only
  }
  if (loginError) loginError.textContent = "";
  if (deviceCodeEl) deviceCodeEl.textContent = "Запрашиваю код…";
  try {
    devicePort?.disconnect();
    devicePort = chrome.runtime.connect({ name: "freerino-device" });
    devicePort.onMessage.addListener((message: any) => {
      if (message?.type === "device") {
        if (!deviceCodeEl) return;
        deviceCodeEl.replaceChildren();
        const code = document.createElement("div");
        code.className = "device-code-line";
        code.textContent = `Код: ${message.userCode}`;
        const link = document.createElement("a");
        link.href = message.verificationUri;
        link.target = "_blank";
        link.rel = "noreferrer noopener";
        link.textContent = "Открыть Twitch и ввести код";
        deviceCodeEl.append(code, link);
      } else if (message?.type === "token") {
        token = String(message.token || "");
        setSessionToken(token);
        if (message.login || message.userId) {
          account = {
            login: String(message.login || ""),
            userId: String(message.userId || ""),
            scopes: Array.isArray(message.scopes) ? message.scopes : [],
            clientId: id,
          };
        }
        if (loginBar) loginBar.style.display = "none";
        if (deviceCodeEl) deviceCodeEl.textContent = "";
        render();
        void loadVisuals(currentRoomId, loadToken);
        connectLive();
      } else if (message?.type === "error") {
        if (loginError) loginError.textContent = message.message || "Ошибка входа";
        if (deviceCodeEl) deviceCodeEl.textContent = "";
      }
    });
    devicePort.postMessage({ type: "start", clientId: id });
  } catch (error) {
    if (loginError) loginError.textContent = String((error as Error).message || error);
  }
}

function login(): void {
  const value = loginInput?.value.trim() ?? "";
  if (!value) {
    if (loginError) loginError.textContent = "Вставь токен";
    return;
  }
  token = value.replace(/^oauth:/i, "");
  setSessionToken(token);
  account = null;
  if (loginBar) loginBar.style.display = "none";
  if (loginError) loginError.textContent = "";
  render();
  void refreshAccount().then(() => loadVisuals(currentRoomId, loadToken));
  connectLive();
}

function send(): void {
  const text = composerInput?.value.trim() ?? "";
  if (!text) return;
  if (!port || liveState !== "live") {
    setStatus("Нет live-подключения");
    return;
  }
  if (text.length > 500) {
    setStatus("Лимит Twitch — 500 символов");
    return;
  }
  port.postMessage({ type: "say", text, ...(replyTo ? { replyTo: replyTo.id } : {}) });
  if (composerInput) composerInput.value = "";
  cancelReply();
  hideMention();
  hidePicker();
  setStatus("Отправлено");
}

function sendRuntime(message: Record<string, unknown>): Promise<any> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response: any) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response ?? { ok: false, error: "Нет ответа от расширения" });
      });
    } catch (error) {
      resolve({ ok: false, error: String((error as Error).message || error) });
    }
  });
}

async function refreshAccount(): Promise<void> {
  if (!token) {
    account = null;
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    let timer: any = 0;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    timer = setTimeout(done, 5000);
    try {
      chrome.runtime.sendMessage({ type: "freerino:validate", token }, (response: any) => {
        void chrome.runtime.lastError;
        if (response?.ok && response.data) {
          account = {
            login: String(response.data.login || ""),
            userId: String(response.data.user_id || ""),
            scopes: Array.isArray(response.data.scopes) ? response.data.scopes : [],
            clientId: String(response.data.client_id || ""),
          };
          if (listEl) render();
        }
        done();
      });
    } catch {
      done();
    }
  });
}

function fitsDock(rect: DOMRect): boolean {
  if (rect.width < 260 || rect.height < 240) return false;
  const viewportWidth = window.innerWidth || 1024;
  const viewportHeight = window.innerHeight || 768;
  // Twitch can keep the chat container mounted off-screen (e.g. chat tab layout).
  // Never move the panel outside the viewport just because the node exists.
  if (rect.left < 0 || rect.left > viewportWidth - 120) return false;
  if (rect.right <= 0 || rect.top < 0 || rect.top > viewportHeight - 40) return false;
  return true;
}

function findChatArea(): HTMLElement | null {
  const selectors = [
    '[data-test-selector="chat-room-component-layout"]',
    '[data-test-selector="chat-room-component"]',
    "#live-page-chat",
    ".chat-shell",
    '[data-test-selector="chat-shell"]',
    'section[aria-label="Chat"]',
  ];
  for (const selector of selectors) {
    const element = document.querySelector(selector) as HTMLElement | null;
    if (!element || element === document.body || (host && element.contains(host))) continue;
    const rect = element.getBoundingClientRect();
    if (fitsDock(rect)) return element;
  }
  const input = document.querySelector('[data-a-target="chat-input"], [data-test-selector="chat-input"]');
  let node = input?.parentElement ?? null;
  for (let depth = 0; depth < 8 && node; depth++) {
    if (node === document.body || (host && node.contains(host))) break;
    const rect = node.getBoundingClientRect();
    if (fitsDock(rect) && rect.width <= 760) return node;
    node = node.parentElement;
  }
  return null;
}

function setDockedArea(next: HTMLElement | null): void {
  if (dockedArea === next) return;
  if (dockObserver) {
    dockObserver.disconnect();
    dockObserver = null;
  }
  if (dockedArea) {
    (dockedArea as any).inert = false;
    dockedArea.removeAttribute("aria-hidden");
  }
  dockedArea = next;
  if (next) {
    (next as any).inert = true;
    next.setAttribute("aria-hidden", "true");
    if (typeof ResizeObserver !== "undefined") {
      dockObserver = new ResizeObserver(() => scheduleLayout());
      dockObserver.observe(next);
    }
  }
}

function layoutHost(): void {
  if (!host) return;
  if (!channel) {
    host.style.display = "none";
    setDockedArea(null);
    return;
  }
  host.style.display = "block";
  const area = dockChat && panelOpen ? findChatArea() : null;
  if (area && panel) {
    const rect = area.getBoundingClientRect();
    host.style.left = `${Math.floor(rect.left)}px`;
    host.style.top = `${Math.floor(rect.top)}px`;
    host.style.width = `${Math.ceil(rect.width)}px`;
    host.style.height = `${Math.ceil(rect.height)}px`;
    host.style.right = "auto";
    host.style.bottom = "auto";
    panel.classList.add("dock");
    setDockedArea(area);
    return;
  }
  host.style.left = "auto";
  host.style.top = "auto";
  host.style.width = "auto";
  host.style.height = "auto";
  host.style.right = "14px";
  host.style.bottom = "14px";
  panel?.classList.remove("dock");
  setDockedArea(null);
}

function scheduleLayout(): void {
  if (layoutRaf) return;
  layoutRaf = window.requestAnimationFrame(() => {
    layoutRaf = 0;
    layoutHost();
  });
}

function buildContextMenu(): void {
  if (!shadow || ctxEl) return;
  ctxEl = document.createElement("div");
  ctxEl.className = "ctx";
  ctxEl.innerHTML = `
    <div class="ctx-title"></div>
    <button type="button" data-act="delete">Удалить сообщение</button>
    <button type="button" data-act="timeout">Таймаут 10 минут</button>
    <button type="button" data-act="ban" class="danger">Забанить</button>
    <button type="button" data-act="unban">Разбанить по логину…</button>
    <button type="button" data-act="purge">Purge загруженных сообщений</button>
  `;
  shadow.appendChild(ctxEl);
  ctxEl.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest("button[data-act]");
    if (!button || !ctxMessage) return;
    const action = button.getAttribute("data-act") || "";
    const message = ctxMessage;
    hideContext();
    void moderate(action, message);
  });
  document.addEventListener(
    "click",
    (event) => {
      if (!ctxEl?.classList.contains("open")) return;
      if (event.composedPath().includes(ctxEl)) return;
      hideContext();
    },
    true,
  );
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideContext();
  });
  window.addEventListener("blur", hideContext);
}

function showContext(message: ParsedMessage, x: number, y: number): void {
  buildContextMenu();
  if (!ctxEl) return;
  ctxMessage = message;
  const title = ctxEl.querySelector(".ctx-title");
  if (title) title.textContent = `@${message.user.displayName}`;
  ctxEl.classList.add("open");
  const rect = ctxEl.getBoundingClientRect();
  const width = rect.width || 210;
  const height = rect.height || 130;
  const left = Math.max(8, Math.min(x, (window.innerWidth || 1024) - width - 8));
  const top = Math.max(8, Math.min(y, (window.innerHeight || 768) - height - 8));
  ctxEl.style.left = `${left}px`;
  ctxEl.style.top = `${top}px`;
}

function hideContext(): void {
  ctxEl?.classList.remove("open");
  ctxMessage = null;
}

async function moderate(action: string, message: ParsedMessage): Promise<void> {
  if (!token) {
    setStatus("Сначала войди в Twitch");
    return;
  }
  const broadcasterId = message.channelId || messages.find((item) => item.channelId)?.channelId || "";
  if (!broadcasterId) {
    setStatus("Не удалось определить broadcaster_id канала");
    return;
  }
  if (action === "purge") {
    const ids = messages
      .filter((item) => item.user.login === message.user.login)
      .map((item) => item.id)
      .slice(-50);
    if (ids.length === 0) {
      setStatus("Нет загруженных сообщений для purge");
      return;
    }
    if (!account?.userId || (!account.clientId && !clientId)) await refreshAccount();
    const moderatorId = account?.userId || "";
    const helixClientId = account?.clientId || clientId;
    if (!moderatorId) {
      setStatus("Не удалось определить аккаунт — перевойди в Twitch");
      return;
    }
    if (!helixClientId) {
      setStatus("Укажи Twitch Client ID в настройках расширения");
      return;
    }
    setStatus(`Удаляю ${ids.length} сообщений…`);
    const response = await sendRuntime({
      type: "freerino:moderate",
      action: "purge",
      broadcasterId,
      moderatorId,
      messageIds: ids,
      clientId: helixClientId,
      token,
    });
    if (!response?.ok && !response?.data?.deleted) {
      setStatus(response?.error || "Purge не удался");
      return;
    }
    const deletedIds = Array.isArray(response?.data?.deletedIds) ? response.data.deletedIds : ids;
    const done = new Set(deletedIds.map(String));
    messages = messages.filter((item) => !done.has(item.id));
    render();
    setStatus(`Удалено ${done.size} сообщений${response?.data?.failed ? `, ошибок: ${response.data.failed}` : ""}`);
    return;
  }
  let targetUserId = message.user.id || "";
  let targetLogin = message.user.login;
  if (action === "unban") {
    if (typeof window.prompt === "function") {
      const value = window.prompt("Логин для разбана", targetLogin);
      if (value === null) return;
      targetLogin = value.trim().replace(/^@/, "").toLowerCase();
    }
    if (!/^[a-z0-9_]{1,25}$/.test(targetLogin)) {
      setStatus("Некорректный логин");
      return;
    }
    targetUserId = "";
  } else if (!targetUserId) {
    setStatus("В сообщении нет Twitch id — действие недоступно");
    return;
  }
  if (!account?.userId || (!account.clientId && !clientId)) await refreshAccount();
  const moderatorId = account?.userId || "";
  const helixClientId = account?.clientId || clientId;
  if (!moderatorId) {
    setStatus("Не удалось определить аккаунт — перевойди в Twitch");
    return;
  }
  if (!helixClientId) {
    setStatus("Укажи Twitch Client ID в настройках расширения");
    return;
  }
  if (action === "ban" && typeof window.confirm === "function") {
    const ok = window.confirm(`Забанить ${message.user.displayName} в #${channel}?`);
    if (!ok) return;
  }
  const labels: Record<string, string> = {
    delete: "Удаляю сообщение…",
    timeout: "Даю таймаут…",
    ban: "Баню…",
    unban: "Разбаниваю…",
  };
  setStatus(labels[action] || "Действие…");
  const response = await sendRuntime({
    type: "freerino:moderate",
    action,
    broadcasterId,
    moderatorId,
    targetUserId: targetUserId || undefined,
    targetLogin: action === "unban" ? targetLogin : undefined,
    messageId: message.id,
    duration: 600,
    clientId: helixClientId,
    token,
  });
  if (!response?.ok) {
    const hint = response?.status === 401 || response?.status === 403
      ? "Нужны права модератора и scope moderator:manage:banned_users / moderator:manage:chat_messages"
      : response?.error || "Twitch отклонил действие";
    setStatus(hint);
    return;
  }
  if (action === "delete") {
    messages = messages.filter((item) => item.id !== message.id);
    render();
    setStatus("Сообщение удалено");
    return;
  }
  if (action === "unban") {
    setStatus(`@${targetLogin} разбанен`);
    return;
  }
  messages = messages.filter((item) => item.user.id !== message.user.id);
  render();
  setStatus(action === "timeout" ? "Таймаут выдан" : "Пользователь забанен");
}

function fetchJson(
  path: string,
  timeoutMs = 9000,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
): Promise<any> {
  const url = `${appUrl}${path}`;
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(
        { type: "freerino:fetch", url, timeout: timeoutMs, ...(init ?? {}) },
        (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          if (response?.ok) resolve(response.data);
          else reject(new Error(response?.error || `HTTP ${response?.status}`));
        },
      );
    } catch (error) {
      fetch(url, { ...(init ?? {}), signal: AbortSignal.timeout(timeoutMs) })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then(resolve, reject);
    }
  });
}

async function load(): Promise<void> {
  if (!channel || !listEl) return;
  const current = ++loadToken;
  messages = [];
  seen = new Set();
  listEl.replaceChildren();
  setPill("загрузка");
  setStatus("Загружаю историю…");

  try {
    const history = await fetchJson(`/api/history?channel=${encodeURIComponent(channel)}`);
    const raw: string[] = Array.isArray(history?.messages) ? history.messages : [];
    const parsed: ParsedMessage[] = [];
    for (const line of raw) {
      const irc = parseIrcLine(line);
      if (!irc) continue;
      const message = parsePrivmsg(irc);
      if (message) parsed.push(message);
    }
    parsed.sort((a, b) => a.timestamp - b.timestamp);
    if (current !== loadToken) return;
    messages = parsed;
    seen = new Set(parsed.map((message) => message.id));
    render();
    setPill(history?.cached ? "кэш" : "история");
    setStatus(`${parsed.length} сообщений${history?.cached ? " · кэш" : ""}`);
    const roomId = parsed.find((message) => message.channelId)?.channelId;
    currentRoomId = roomId ?? "";
    void loadVisuals(roomId, current);
  } catch (error) {
    if (current !== loadToken) return;
    listEl.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "Не удалось загрузить историю. Запусти freerino: bun run dev в app.";
    listEl.appendChild(empty);
    setPill("ошибка", "error");
    setStatus("Сервер недоступен");
  }
}

async function loadVisuals(roomId: string | undefined, current: number): Promise<void> {
  const [emoteData, badgeData] = await Promise.all([
    fetchJson(`/api/emotes?channelId=${encodeURIComponent(roomId ?? "")}`).catch(() => ({ emotes: [] })),
    fetchJson(`/api/badges?channel=${encodeURIComponent(channel ?? "")}`).catch(() => ({ badges: {} })),
  ]);
  if (current !== loadToken) return;
  const list = Array.isArray(emoteData?.emotes) ? [...emoteData.emotes] : [];
  const helixClientId = account?.clientId || clientId;
  if (token && helixClientId) {
    try {
      const twitchData = await fetchJson("/api/twitch-emotes", 12000, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, clientId: helixClientId, channelId: roomId ?? "" }),
      });
      if (Array.isArray(twitchData?.emotes)) {
        const seen = new Set(list.map((emote: Emote) => emote.code));
        for (const emote of twitchData.emotes as Emote[]) {
          if (seen.has(emote.code)) continue;
          seen.add(emote.code);
          list.push(emote);
        }
      }
    } catch {
      // Twitch emotes are optional
    }
  }
  if (current !== loadToken) return;
  registry = buildRegistry(list);
  emotes = Array.from(registry.values());
  badges = badgeData?.badges ?? {};
  render();
  if (pickerEl?.classList.contains("open")) renderPicker();
}

function appendText(parent: HTMLElement, text: string): void {
  for (const piece of splitEmoji(text, "twemoji")) {
    if (piece.type === "emoji") {
      const img = document.createElement("img");
      img.className = "emoji";
      img.src = piece.url;
      img.alt = piece.emoji;
      img.title = piece.emoji;
      img.loading = "lazy";
      img.draggable = false;
      img.addEventListener("error", () => {
        if (img.dataset.fallback) return;
        img.dataset.fallback = "1";
        img.src = emojiUrl(piece.emoji, "twemoji");
      });
      parent.appendChild(img);
    } else {
      parent.appendChild(document.createTextNode(piece.text));
    }
  }
}

function makeRow(message: ParsedMessage): HTMLDivElement {
  const row = document.createElement("div");
  row.className = "msg";
  if (message.deleted) row.classList.add("deleted");
  if (message.system) row.classList.add("system");
  if (isEmojiOnly(message.text)) row.classList.add("emoji-only");

  const time = document.createElement("span");
  time.className = "time";
  time.textContent = new Date(message.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  row.appendChild(time);

  if (message.replyTo) {
    const context = document.createElement("span");
    context.className = "replyctx";
    context.textContent = `↪ @${message.replyTo.login || "reply"}`;
    if (message.replyTo.text) context.title = message.replyTo.text;
    row.appendChild(context);
  }

  if (account?.login) {
    const tokens = message.text.toLowerCase().split(/[^a-z0-9_]+/);
    if (tokens.includes(account.login.toLowerCase())) row.classList.add("mention");
  }

  for (const badge of message.user.badges) {
    const src = badgeImage(badges, badge);
    if (!src) continue;
    const img = document.createElement("img");
    img.className = "badge";
    img.src = src;
    img.alt = badge.set;
    img.loading = "lazy";
    row.appendChild(img);
  }

  const user = document.createElement("span");
  user.className = "user";
  user.textContent = message.user.displayName;
  user.style.color = message.user.color || colorForUser(message.user.login);
  row.appendChild(user);

  const colon = document.createElement("span");
  colon.className = "colon";
  colon.textContent = ": ";
  row.appendChild(colon);

  for (const span of buildSpans(message, registry)) {
    if (span.type === "emote") {
      const url = emoteUrl(span.emote);
      if (!url) continue;
      const img = document.createElement("img");
      img.className = "emote";
      img.src = url;
      img.alt = span.emote.code;
      img.title = span.emote.code;
      img.loading = "lazy";
      row.appendChild(img);
    } else {
      appendText(row, span.text);
    }
  }

  if (token) {
    row.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      showContext(message, event.clientX, event.clientY);
    });
    const reply = document.createElement("button");
    reply.type = "button";
    reply.className = "replybtn";
    reply.textContent = "↩";
    reply.title = "Ответить";
    reply.setAttribute("aria-label", `Ответить ${message.user.displayName}`);
    reply.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      setReply(message);
    });
    row.appendChild(reply);

    const mod = document.createElement("button");
    mod.type = "button";
    mod.className = "modbtn";
    mod.textContent = "⋯";
    mod.title = "Модерация";
    mod.setAttribute("aria-label", `Модерация ${message.user.displayName}`);
    mod.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const rect = mod.getBoundingClientRect();
      showContext(message, rect.right, rect.bottom);
    });
    row.appendChild(mod);
  }
  if (message.deleted) {
    const mark = document.createElement("span");
    mark.className = "deleted-mark";
    mark.textContent = "удалено";
    row.appendChild(mark);
  }
  return row;
}

function render(): void {
  if (!listEl) return;
  listEl.replaceChildren();
  if (messages.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "В канале пока нет сообщений.";
    listEl.appendChild(empty);
    return;
  }
  for (const message of messages.slice(-150)) listEl.appendChild(makeRow(message));
  listEl.scrollTop = listEl.scrollHeight;
}

function appendMessage(message: ParsedMessage): void {
  if (seen.has(message.id)) return;
  seen.add(message.id);
  messages.push(message);
  if (messages.length > 1000) messages.shift();
  if (!listEl) return;
  if (listEl.querySelector(".empty")) listEl.replaceChildren();
  listEl.appendChild(makeRow(message));
  while (listEl.children.length > 300) listEl.firstElementChild?.remove();
  listEl.scrollTop = listEl.scrollHeight;
}

function sync(): void {
  const next = currentChannel();
  if (!next) {
    if (host) host.style.display = "none";
    setDockedArea(null);
    if (liveState !== "idle") disconnectLive();
    return;
  }
  if (host) host.style.display = "block";
  if (!host?.isConnected) ensureHost();
  if (!launcher) buildLauncher();
  layoutHost();
  if (next === channel) return;
  channel = next;
  lastNativeChannel = "";
  notifyNative(next);
  cancelReply();
  hideMention();
  const name = panel?.querySelector(".name");
  if (name) name.textContent = next;
  if (panel && panelOpen) {
    disconnectLive();
    void load().then(() => {
      if (token) connectLive();
    });
  }
}

void storageGet().then(() => {
  buildLauncher();
  if (channel) notifyNative(channel);
});

try {
  chrome.storage.onChanged?.addListener((changes: any, area: string) => {
    if (area !== "sync") return;
    if (changes.dockChat) dockChat = changes.dockChat.newValue === true;
    if (changes.nativeHost) {
      nativeHost = changes.nativeHost.newValue === true;
      lastNativeChannel = "";
      if (channel) notifyNative(channel);
    }
    if (changes.clientId) clientId = String(changes.clientId.newValue || "");
    if (changes.appUrl) appUrl = String(changes.appUrl.newValue || DEFAULT_APP).replace(/\/+$/, "");
    layoutHost();
  });
} catch {
  // storage events unavailable
}

window.addEventListener("resize", scheduleLayout);
document.addEventListener("scroll", scheduleLayout, true);

setInterval(sync, 1500);
