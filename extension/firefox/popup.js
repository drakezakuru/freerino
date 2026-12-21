const DEFAULT_APP = "http://localhost:3124";
let appUrl = DEFAULT_APP;
let channel = null;

function parseChannel(url) {
  try {
    const parsed = new URL(url);
    if (!/(^|\.)twitch\.tv$/.test(parsed.hostname)) return null;
    const match = parsed.pathname.match(/^\/([A-Za-z0-9_]{2,25})\/?$/);
    if (!match) return null;
    const login = match[1].toLowerCase();
    const reserved = new Set(["directory", "settings", "subscriptions", "inventory", "wallet", "drops",
      "friends", "search", "videos", "downloads", "jobs", "turbo", "prime", "store", "p", "signup",
      "login", "logout", "following", "browse", "broadcast", "dashboard"]);
    return reserved.has(login) ? null : login;
  } catch {
    return null;
  }
}

function render() {
  const el = document.getElementById("channel");
  const open = document.getElementById("open");
  document.getElementById("app").textContent = appUrl.replace(/^https?:\/\//, "");
  if (channel) {
    el.innerHTML = `Текущий канал: <b>#${channel}</b>`;
    open.disabled = false;
  } else {
    el.textContent = "Открой канал Twitch, чтобы перейти в freerino.";
    open.disabled = true;
  }
}

chrome.storage.sync.get({ appUrl: DEFAULT_APP }, (value) => {
  appUrl = String(value?.appUrl || DEFAULT_APP).replace(/\/+$/, "");
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    channel = parseChannel(tab?.url || "");
    render();
  });
});

document.getElementById("open").addEventListener("click", () => {
  if (!channel) return;
  chrome.tabs.create({ url: `${appUrl}/?channel=${encodeURIComponent(channel)}` });
});

document.getElementById("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
document.getElementById("options").addEventListener("click", (event) => {
  event.preventDefault();
  chrome.runtime.openOptionsPage();
});
