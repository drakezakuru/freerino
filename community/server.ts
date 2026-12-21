/**
 * freerino-community — self-hosted companion server for freerino.
 *
 * Two optional feature groups, both replacements for Chatterino+ server features:
 *   - paints: per-login colours shared by the community;
 *   - shared bans: per-channel and global ban lists.
 *
 * Runtime: Bun (Bun.serve + bun:sqlite). No npm dependencies.
 * Data lives in a single SQLite file, by default community/data/community.db.
 */

import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const SERVICE = "freerino-community";
const DEFAULT_PORT = 3125;
const AUTH_CACHE_TTL_MS = 5 * 60 * 1000;
const TWITCH_VALIDATE_URL = "https://id.twitch.tv/oauth2/validate";
const TWITCH_VALIDATE_TIMEOUT_MS = 5_000;
const MAX_REQUEST_BODY_BYTES = 64 * 1024;
const MAX_REASON_LENGTH = 300;
const MAX_AUTH_CACHE_ENTRIES = 5_000;

const LOGIN_RE = /^[a-z0-9_]{1,25}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const USER_ID_RE = /^\d{1,25}$/;
const ALLOWED_ORIGINS = new Set([
  "http://localhost:3124",
  "http://127.0.0.1:3124",
  "https://www.twitch.tv",
]);

type BanScope = "channel" | "global";

interface Identity {
  login: string;
  userId: string;
  scopes: string[];
}

interface PaintRow {
  login: string;
  colors: string;
  angle: number;
  updated_at: string;
}

interface BanRow {
  id: number;
  channel: string;
  target_login: string;
  target_user_id: string | null;
  reason: string;
  created_by: string;
  created_at: string;
  scope: string;
}

interface Paint {
  login: string;
  colors: string[];
  angle: number;
  updatedAt: string;
}

interface SharedBan {
  id: number;
  channel: string;
  targetLogin: string;
  targetUserId: string | null;
  reason: string;
  createdBy: string;
  createdAt: string;
  scope: BanScope;
}

interface AuthCacheEntry {
  identity: Identity;
  expiresAt: number;
}

class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Configuration and storage
// ---------------------------------------------------------------------------

function readPort(): number {
  const raw = process.env.PORT?.trim();
  if (!raw) return DEFAULT_PORT;
  const port = Number(raw);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : DEFAULT_PORT;
}

/**
 * FREERINO_COMMUNITY_DATA is a directory by default. For convenience, a value
 * ending in .db/.sqlite/.sqlite3 is treated as the database file itself.
 */
function readDatabasePath(): string {
  const override = process.env.FREERINO_COMMUNITY_DATA?.trim();
  if (!override) return resolve(import.meta.dir, "data", "community.db");
  const resolved = resolve(override);
  return /\.(db|sqlite|sqlite3)$/i.test(resolved) ? resolved : resolve(resolved, "community.db");
}

const PORT = readPort();
const DATABASE_PATH = readDatabasePath();

mkdirSync(dirname(DATABASE_PATH), { recursive: true });

const db = new Database(DATABASE_PATH, { create: true });
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS paints (
    login TEXT PRIMARY KEY,
    colors TEXT NOT NULL,
    angle REAL NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shared_bans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel TEXT NOT NULL,
    target_login TEXT NOT NULL,
    target_user_id TEXT,
    reason TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT 'channel' CHECK (scope IN ('channel', 'global')),
    active INTEGER NOT NULL DEFAULT 1,
    UNIQUE (channel, target_login, scope)
  );

  CREATE INDEX IF NOT EXISTS idx_shared_bans_channel ON shared_bans (channel, active);
  CREATE INDEX IF NOT EXISTS idx_shared_bans_target ON shared_bans (target_login, active);
`);

const BAN_COLUMNS =
  "id, channel, target_login, target_user_id, reason, created_by, created_at, scope";

const stmtListPaints = db.query<PaintRow, []>(
  "SELECT login, colors, angle, updated_at FROM paints WHERE enabled = 1 ORDER BY login ASC",
);
const stmtGetPaint = db.query<PaintRow, [string]>(
  "SELECT login, colors, angle, updated_at FROM paints WHERE login = ? AND enabled = 1",
);
const stmtUpsertPaint = db.query<unknown, [string, string, number, string]>(
  `INSERT INTO paints (login, colors, angle, enabled, updated_at)
   VALUES (?, ?, ?, 1, ?)
   ON CONFLICT (login) DO UPDATE SET
     colors = excluded.colors,
     angle = excluded.angle,
     enabled = 1,
     updated_at = excluded.updated_at`,
);
const stmtDeletePaint = db.query<unknown, [string]>("DELETE FROM paints WHERE login = ?");

const stmtListAllBans = db.query<BanRow, []>(
  `SELECT ${BAN_COLUMNS} FROM shared_bans
   WHERE active = 1
   ORDER BY created_at DESC, id DESC`,
);
const stmtListChannelBans = db.query<BanRow, [string]>(
  `SELECT ${BAN_COLUMNS} FROM shared_bans
   WHERE active = 1 AND channel = ?
   ORDER BY created_at DESC, id DESC`,
);
const stmtGetBanById = db.query<BanRow, [number]>(
  `SELECT ${BAN_COLUMNS} FROM shared_bans WHERE id = ? AND active = 1`,
);
const stmtGetBanByKey = db.query<BanRow, [string, string, string]>(
  `SELECT ${BAN_COLUMNS} FROM shared_bans
   WHERE channel = ? AND target_login = ? AND scope = ?
   LIMIT 1`,
);
const stmtCheckBan = db.query<BanRow, [string, string]>(
  `SELECT ${BAN_COLUMNS} FROM shared_bans
   WHERE active = 1 AND target_login = ? AND (channel = ? OR channel = '*')
   ORDER BY CASE WHEN scope = 'global' THEN 1 ELSE 0 END, created_at DESC, id DESC
   LIMIT 1`,
);
// created_by / created_at describe the first creation of the row and are kept
// on conflict; only the caller-supplied fields and the active flag change.
const stmtUpsertBan = db.query<
  unknown,
  [string, string, string | null, string, string, string, string]
>(
  `INSERT INTO shared_bans
     (channel, target_login, target_user_id, reason, created_by, created_at, scope, active)
   VALUES (?, ?, ?, ?, ?, ?, ?, 1)
   ON CONFLICT (channel, target_login, scope) DO UPDATE SET
     target_user_id = excluded.target_user_id,
     reason = excluded.reason,
     active = 1`,
);
const stmtDeactivateBan = db.query<unknown, [number]>(
  "UPDATE shared_bans SET active = 0 WHERE id = ?",
);

// ---------------------------------------------------------------------------
// Authentication: Twitch OAuth token validation with a five-minute cache
// ---------------------------------------------------------------------------

const authCache = new Map<string, AuthCacheEntry>();

function readBearerToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer[ \t]+(.+)$/i.exec(header.trim());
  if (!match) return null;
  const token = match[1]?.trim() ?? "";
  // Twitch tokens are URL-safe; reject anything that could disturb upstream requests.
  if (!/^[A-Za-z0-9_-]{8,200}$/.test(token)) return null;
  return token;
}

function tokenCacheKey(token: string): string {
  return new Bun.CryptoHasher("sha256").update(token).digest("hex");
}

async function validateWithCurl(token: string): Promise<{ identity: Identity; ttlMs: number }> {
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
      TWITCH_VALIDATE_URL,
    ],
    { stdout: "pipe", stderr: "ignore" },
  );
  const text = await new Response(proc.stdout).text();
  await proc.exited;
  const split = text.lastIndexOf("\n");
  const body = split >= 0 ? text.slice(0, split) : "";
  const status = split >= 0 ? Number(text.slice(split + 1)) : 0;
  if (status === 400 || status === 401) {
    throw new HttpError(401, "invalid_token", "Twitch rejected the token");
  }
  if (status !== 200) {
    throw new HttpError(502, "auth_unavailable", "Twitch token validation is unreachable");
  }
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new HttpError(502, "auth_unavailable", "Twitch token validation returned invalid JSON");
  }
  if (typeof payload !== "object" || payload === null) {
    throw new HttpError(502, "auth_unavailable", "Twitch token validation returned an unexpected payload");
  }
  const data = payload as { login?: unknown; user_id?: unknown; scopes?: unknown };
  if (!isLogin(data.login) || typeof data.user_id !== "string" || !USER_ID_RE.test(data.user_id)) {
    throw new HttpError(502, "auth_unavailable", "Twitch token validation returned an unexpected payload");
  }
  return {
    identity: {
      login: data.login,
      userId: data.user_id,
      scopes: Array.isArray(data.scopes)
        ? data.scopes.filter((scope): scope is string => typeof scope === "string")
        : [],
    },
    ttlMs: AUTH_CACHE_TTL_MS,
  };
}

async function validateTwitchToken(token: string): Promise<{ identity: Identity; ttlMs: number }> {
  let response: Response;
  try {
    response = await fetch(TWITCH_VALIDATE_URL, {
      headers: { Authorization: `OAuth ${token}` },
      signal: AbortSignal.timeout(TWITCH_VALIDATE_TIMEOUT_MS),
    });
  } catch {
    try {
      return await validateWithCurl(token);
    } catch {
      throw new HttpError(502, "auth_unavailable", "Twitch token validation is unreachable");
    }
  }

  if (response.status === 400 || response.status === 401) {
    throw new HttpError(401, "invalid_token", "Twitch rejected the token");
  }
  if (!response.ok) {
    throw new HttpError(
      502,
      "auth_unavailable",
      `Twitch token validation failed with HTTP ${response.status}`,
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new HttpError(502, "auth_unavailable", "Twitch token validation returned invalid JSON");
  }

  if (typeof payload !== "object" || payload === null) {
    throw new HttpError(502, "auth_unavailable", "Twitch token validation returned an unexpected payload");
  }

  const data = payload as {
    login?: unknown;
    user_id?: unknown;
    scopes?: unknown;
    expires_in?: unknown;
  };
  if (!isLogin(data.login) || typeof data.user_id !== "string" || !USER_ID_RE.test(data.user_id)) {
    throw new HttpError(502, "auth_unavailable", "Twitch token validation returned an unexpected payload");
  }

  const scopes = Array.isArray(data.scopes)
    ? data.scopes.filter((scope): scope is string => typeof scope === "string")
    : [];
  const expiresInSeconds =
    typeof data.expires_in === "number" && Number.isFinite(data.expires_in) && data.expires_in > 0
      ? data.expires_in
      : 300;
  const ttlMs = Math.max(1_000, Math.min(AUTH_CACHE_TTL_MS, expiresInSeconds * 1_000));

  return {
    identity: { login: data.login, userId: data.user_id, scopes },
    ttlMs,
  };
}

function pruneAuthCache(): void {
  if (authCache.size <= 2_000) return;
  const now = Date.now();
  for (const [key, entry] of authCache) {
    if (entry.expiresAt <= now) authCache.delete(key);
  }
  if (authCache.size > MAX_AUTH_CACHE_ENTRIES) authCache.clear();
}

async function authenticate(req: Request): Promise<Identity> {
  const token = readBearerToken(req);
  if (!token) {
    throw new HttpError(401, "unauthorized", "Expected Authorization: Bearer <twitch token>");
  }

  const cacheKey = tokenCacheKey(token);
  const cached = authCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.identity;

  const { identity, ttlMs } = await validateTwitchToken(token);
  authCache.set(cacheKey, { identity, expiresAt: Date.now() + ttlMs });
  pruneAuthCache();
  return identity;
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

function isLogin(value: unknown): value is string {
  return typeof value === "string" && LOGIN_RE.test(value);
}

function validateColors(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 4) {
    throw new HttpError(400, "invalid_colors", "colors must be an array of 2-4 hex strings");
  }
  const colors: string[] = [];
  for (const color of value) {
    if (typeof color !== "string" || !COLOR_RE.test(color)) {
      throw new HttpError(400, "invalid_colors", "each color must look like #RRGGBB");
    }
    colors.push(color.toUpperCase());
  }
  return colors;
}

function validateAngle(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 360) {
    throw new HttpError(400, "invalid_angle", "angle must be a number between 0 and 360");
  }
  return value;
}

function validateReason(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new HttpError(400, "invalid_reason", "reason must be a string");
  }
  const reason = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (reason.length > MAX_REASON_LENGTH) {
    throw new HttpError(400, "invalid_reason", `reason must be at most ${MAX_REASON_LENGTH} characters`);
  }
  return reason;
}

function validateTargetUserId(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;

  let text: string;
  if (typeof value === "string") {
    text = value;
  } else if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    text = String(value);
  } else {
    throw new HttpError(400, "invalid_target_user_id", "targetUserId must be a numeric Twitch user id");
  }

  if (!USER_ID_RE.test(text)) {
    throw new HttpError(400, "invalid_target_user_id", "targetUserId must be a numeric Twitch user id");
  }
  return text;
}

function parseBanId(value: string | null): number | null {
  if (value === null || !/^\d{1,15}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function decodePathSegment(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function parseStoredColors(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    if (Array.isArray(value)) {
      return value
        .filter((color): color is string => typeof color === "string" && COLOR_RE.test(color))
        .slice(0, 4);
    }
  } catch {
    // Corrupt rows are ignored rather than crashing the read path.
  }
  return [];
}

function toPaint(row: PaintRow): Paint {
  return {
    login: row.login,
    colors: parseStoredColors(row.colors),
    angle: row.angle,
    updatedAt: row.updated_at,
  };
}

function toBan(row: BanRow): SharedBan {
  return {
    id: row.id,
    channel: row.channel,
    targetLogin: row.target_login,
    targetUserId: row.target_user_id,
    reason: row.reason,
    createdBy: row.created_by,
    createdAt: row.created_at,
    scope: row.scope === "global" ? "global" : "channel",
  };
}

async function readJsonObject(req: Request): Promise<Record<string, unknown>> {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be valid JSON");
  }
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    throw new HttpError(400, "invalid_body", "Request body must be a JSON object");
  }
  return payload as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

function applyCors(req: Request, headers: Headers): void {
  headers.set("Vary", "Origin");
  const origin = req.headers.get("origin");
  if (origin !== null && ALLOWED_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Max-Age", "600");
  }
}

function jsonResponse(req: Request, body: unknown, status = 200): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  applyCors(req, headers);
  return new Response(JSON.stringify(body), { status, headers });
}

function preflightResponse(req: Request): Response {
  const headers = new Headers({ Allow: "GET, POST, DELETE, OPTIONS" });
  applyCors(req, headers);
  headers.set("Access-Control-Allow-Private-Network", "true");
  return new Response(null, { status: 204, headers });
}

function methodNotAllowed(req: Request, allow: string): Response {
  const response = jsonResponse(
    req,
    { error: "method_not_allowed", message: `Allowed methods: ${allow}` },
    405,
  );
  response.headers.set("Allow", allow);
  return response;
}

function normalizePath(pathname: string): string {
  if (pathname === "/") return "/";
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

// ---------------------------------------------------------------------------
// Route handlers: paints
// ---------------------------------------------------------------------------

function listPaints(req: Request): Response {
  return jsonResponse(req, { paints: stmtListPaints.all().map(toPaint) });
}

async function savePaint(req: Request): Promise<Response> {
  const identity = await authenticate(req);
  const body = await readJsonObject(req);
  const colors = validateColors(body.colors);
  const angle = validateAngle(body.angle);
  const updatedAt = new Date().toISOString();

  stmtUpsertPaint.run(identity.login, JSON.stringify(colors), angle, updatedAt);
  const row = stmtGetPaint.get(identity.login);
  if (!row) throw new HttpError(500, "internal_error", "Paint was not stored");

  return jsonResponse(req, { ok: true, paint: toPaint(row) });
}

async function deletePaint(req: Request): Promise<Response> {
  const identity = await authenticate(req);
  const result = stmtDeletePaint.run(identity.login);
  if (result.changes === 0) {
    throw new HttpError(404, "paint_not_found", "No paint exists for this login");
  }
  return jsonResponse(req, { ok: true });
}

function getPaint(req: Request, encodedLogin: string): Response {
  const login = decodePathSegment(encodedLogin);
  if (login === null || !isLogin(login)) {
    throw new HttpError(404, "paint_not_found", "Paint not found");
  }
  const row = stmtGetPaint.get(login);
  if (!row) throw new HttpError(404, "paint_not_found", "Paint not found");
  return jsonResponse(req, toPaint(row));
}

// ---------------------------------------------------------------------------
// Route handlers: shared bans
// ---------------------------------------------------------------------------

function listBans(req: Request, searchParams: URLSearchParams): Response {
  const channel = searchParams.get("channel");
  if (channel === null) {
    return jsonResponse(req, { bans: stmtListAllBans.all().map(toBan) });
  }
  if (channel !== "*" && !isLogin(channel)) {
    throw new HttpError(400, "invalid_channel", "channel must be a Twitch login");
  }
  return jsonResponse(req, { bans: stmtListChannelBans.all(channel).map(toBan) });
}

async function createBan(req: Request): Promise<Response> {
  const identity = await authenticate(req);
  const body = await readJsonObject(req);

  const scope = body.scope;
  if (scope !== "channel" && scope !== "global") {
    throw new HttpError(400, "invalid_scope", 'scope must be "channel" or "global"');
  }

  const rawChannel = body.channel;
  if (typeof rawChannel !== "string") {
    throw new HttpError(400, "invalid_channel", "channel is required");
  }

  let channel: string;
  if (scope === "global") {
    if (rawChannel !== "*" && !isLogin(rawChannel)) {
      throw new HttpError(400, "invalid_channel", "channel must be a Twitch login or *");
    }
    // Global bans are stored under the special channel "*".
    channel = "*";
  } else {
    if (!isLogin(rawChannel) || rawChannel === "*") {
      throw new HttpError(400, "invalid_channel", "channel must be a Twitch login");
    }
    channel = rawChannel;
  }

  const targetLogin = body.targetLogin;
  if (!isLogin(targetLogin)) {
    throw new HttpError(400, "invalid_target_login", "targetLogin must be a Twitch login");
  }

  const targetUserId = validateTargetUserId(body.targetUserId);
  const reason = validateReason(body.reason);
  const createdAt = new Date().toISOString();

  stmtUpsertBan.run(channel, targetLogin, targetUserId, reason, identity.login, createdAt, scope);
  const row = stmtGetBanByKey.get(channel, targetLogin, scope);
  if (!row) throw new HttpError(500, "internal_error", "Ban was not stored");

  return jsonResponse(req, { ok: true, ban: toBan(row) });
}

async function deleteBan(req: Request, encodedId: string): Promise<Response> {
  const identity = await authenticate(req);
  const id = parseBanId(decodePathSegment(encodedId));
  if (id === null) {
    throw new HttpError(400, "invalid_id", "Ban id must be a positive integer");
  }

  const row = stmtGetBanById.get(id);
  if (!row) throw new HttpError(404, "ban_not_found", "Ban not found");

  if (identity.login !== row.created_by && identity.login !== row.channel) {
    throw new HttpError(
      403,
      "forbidden",
      "Only the creator or the channel owner can remove this ban",
    );
  }

  // Keep the row for auditability; every read path filters active = 1.
  stmtDeactivateBan.run(id);
  return jsonResponse(req, { ok: true });
}

function checkBan(req: Request, searchParams: URLSearchParams): Response {
  const channel = searchParams.get("channel");
  const login = searchParams.get("login");

  if (channel === null || login === null) {
    throw new HttpError(400, "missing_parameters", "channel and login are required");
  }
  if (channel !== "*" && !isLogin(channel)) {
    throw new HttpError(400, "invalid_channel", "channel must be a Twitch login");
  }
  if (!isLogin(login)) {
    throw new HttpError(400, "invalid_login", "login must be a Twitch login");
  }

  const row = stmtCheckBan.get(login, channel);
  return row
    ? jsonResponse(req, { banned: true, ban: toBan(row) })
    : jsonResponse(req, { banned: false });
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

async function routeRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = normalizePath(url.pathname);

  if (req.method === "OPTIONS") return preflightResponse(req);

  if (path === "/api/health") {
    if (req.method !== "GET") return methodNotAllowed(req, "GET");
    return jsonResponse(req, { ok: true, service: SERVICE });
  }

  if (path === "/api/paints") {
    if (req.method === "GET") return listPaints(req);
    if (req.method === "POST") return await savePaint(req);
    if (req.method === "DELETE") return await deletePaint(req);
    return methodNotAllowed(req, "GET, POST, DELETE");
  }

  if (path.startsWith("/api/paints/")) {
    if (req.method !== "GET") return methodNotAllowed(req, "GET");
    return getPaint(req, path.slice("/api/paints/".length));
  }

  if (path === "/api/shared-bans") {
    if (req.method === "GET") return listBans(req, url.searchParams);
    if (req.method === "POST") return await createBan(req);
    return methodNotAllowed(req, "GET, POST");
  }

  if (path === "/api/shared-bans/check") {
    if (req.method !== "GET") return methodNotAllowed(req, "GET");
    return checkBan(req, url.searchParams);
  }

  if (path.startsWith("/api/shared-bans/")) {
    if (req.method !== "DELETE") return methodNotAllowed(req, "DELETE");
    return await deleteBan(req, path.slice("/api/shared-bans/".length));
  }

  throw new HttpError(404, "not_found", "Unknown route");
}

async function handleRequest(req: Request): Promise<Response> {
  try {
    return await routeRequest(req);
  } catch (error) {
    if (error instanceof HttpError) {
      const response = jsonResponse(
        req,
        { error: error.code, message: error.message },
        error.status,
      );
      if (error.status === 401) response.headers.set("WWW-Authenticate", "Bearer");
      return response;
    }

    const message = error instanceof Error ? error.message : String(error);
    console.error(`[${SERVICE}] unhandled request error: ${message}`);
    return jsonResponse(
      req,
      { error: "internal_error", message: "Unexpected server error" },
      500,
    );
  }
}

const server = Bun.serve({
  port: PORT,
  maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  fetch: handleRequest,
});

console.log(`[${SERVICE}] listening on http://localhost:${server.port}`);
console.log(`[${SERVICE}] database: ${DATABASE_PATH}`);
console.log(`[${SERVICE}] allowed browser origins: ${[...ALLOWED_ORIGINS].join(", ")}`);
