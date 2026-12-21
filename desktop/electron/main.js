const { app, BrowserWindow, Menu, shell } = require("electron");
const { spawn } = require("node:child_process");
const { existsSync, mkdirSync } = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../..");
const PORT = Number(process.env.FREERINO_PORT || 3124);
const URL = `http://127.0.0.1:${PORT}/`;
const COMMUNITY_PORT = Number(process.env.FREERINO_COMMUNITY_PORT || 3125);
const COMMUNITY_URL = `http://127.0.0.1:${COMMUNITY_PORT}/api/health`;
const DATA = process.env.FREERINO_DATA || path.join(process.env.HOME || ".", ".local/share/freerino");

let server = null;
let community = null;

function ensureData() {
  mkdirSync(path.join(DATA, "history"), { recursive: true });
  mkdirSync(path.join(DATA, "badges"), { recursive: true });
  mkdirSync(path.join(DATA, "logs"), { recursive: true });
  mkdirSync(path.join(DATA, "community"), { recursive: true });
}

function pingUrl(url) {
  return new Promise((resolve) => {
    const request = http.get(url, (response) => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.on("error", () => resolve(false));
    request.setTimeout(700, () => {
      request.destroy();
      resolve(false);
    });
  });
}

function ping() {
  return pingUrl(URL);
}

async function waitForServer(timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await ping()) return true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

function startServer() {
  ensureData();
  const compiled = path.join(ROOT, "desktop", "freerino-server");
  const env = { ...process.env, FREERINO_DATA: DATA, PORT: String(PORT) };
  if (existsSync(compiled)) {
    server = spawn(compiled, [], { env, stdio: "ignore" });
    return;
  }
  server = spawn("bun", ["run", "server.ts"], {
    cwd: path.join(ROOT, "app"),
    env,
    stdio: "ignore",
  });
}

function startCommunity() {
  const dir = path.join(ROOT, "community");
  if (!existsSync(path.join(dir, "server.ts"))) return;
  if (community) return;
  community = spawn("bun", ["run", "server.ts"], {
    cwd: dir,
    env: {
      ...process.env,
      PORT: String(COMMUNITY_PORT),
      FREERINO_COMMUNITY_DATA: path.join(DATA, "community"),
    },
    stdio: "ignore",
  });
}

async function ensureCommunity() {
  if (await pingUrl(COMMUNITY_URL)) return;
  startCommunity();
}

function buildMenu() {
  return Menu.buildFromTemplate([
    {
      label: "freerino",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Вид",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Переход",
      submenu: [
        { role: "back" },
        { role: "forward" },
        { type: "separator" },
        { role: "selectAll" },
        { role: "copy" },
        { role: "paste" },
      ],
    },
  ]);
}

async function createWindow() {
  if (!(await ping())) startServer();
  const ready = await waitForServer();
  if (!ready) {
    console.error("freerino server did not start");
    app.quit();
    return;
  }
  void ensureCommunity();
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: "#0f1117",
    title: "freerino",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenu(buildMenu());
  win.loadURL(URL);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(URL) || url.startsWith("http://localhost:") || url.startsWith("http://127.0.0.1:")) {
      return { action: "allow" };
    }
    shell.openExternal(url);
    return { action: "deny" };
  });
  win.on("closed", () => {
    if (server) {
      try {
        server.kill();
      } catch {
        // ignore
      }
      server = null;
    }
    if (community) {
      try {
        community.kill();
      } catch {
        // ignore
      }
      community = null;
    }
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(createWindow);
  app.on("window-all-closed", () => app.quit());
}
