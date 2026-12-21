import type { ParsedMessage } from "./types";

export interface SearchQuery {
  text: string;
  from: string[];
  badges: string[];
  hasLink: boolean;
  is: string[];
  not: string[];
  regex?: RegExp;
}

const FILTER_KEYS: ReadonlySet<string> = new Set(["from", "badge", "has", "is", "regex"]);

const IS_VALUES: ReadonlySet<string> = new Set([
  "reply",
  "first",
  "deleted",
  "system",
  "action",
  "cheer",
  "sub",
  "subscriber",
  "mod",
  "moderator",
  "vip",
  "announcement",
  "shared",
]);

// Flags that keep RegExp#test stateless. `g`/`y` are dropped on purpose.
const REGEX_FLAGS: ReadonlySet<string> = new Set(["i", "m", "s", "u"]);

const LINK_PATTERN = /https?:\/\//i;

function isWhitespace(char: string): boolean {
  return (
    char === " " ||
    char === "\t" ||
    char === "\n" ||
    char === "\r" ||
    char === "\f" ||
    char === "\v"
  );
}

/**
 * Splits the raw query into tokens. Whitespace separates tokens, but a
 * double-quoted segment may contain whitespace. Quotes and backslash escapes
 * are preserved so values can be unquoted with the right semantics later
 * (regex patterns must keep `\d`, `\.` and friends intact).
 */
function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let started = false;
  let i = 0;

  while (i < input.length) {
    const char = input[i];

    if (isWhitespace(char)) {
      if (started) {
        tokens.push(current);
        current = "";
        started = false;
      }
      i += 1;
      continue;
    }

    started = true;

    if (char === '"') {
      current += char;
      i += 1;
      while (i < input.length) {
        const inner = input[i];
        if (inner === "\\" && i + 1 < input.length) {
          current += inner + input[i + 1];
          i += 2;
          continue;
        }
        current += inner;
        i += 1;
        if (inner === '"') break;
      }
      continue;
    }

    current += char;
    i += 1;
  }

  if (started) tokens.push(current);
  return tokens;
}

/** Removes one pair of surrounding double quotes (and unescapes `\"`). */
function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"');
  }
  return trimmed;
}

interface FieldToken {
  key: string;
  value: string;
}

/** Recognises `from:`/`badge:`/`has:`/`is:`/`regex:` prefixes; anything else is text. */
function splitField(token: string): FieldToken | null {
  const colon = token.indexOf(":");
  if (colon <= 0) return null;
  const key = token.slice(0, colon).toLowerCase();
  if (!FILTER_KEYS.has(key)) return null;
  return { key, value: token.slice(colon + 1) };
}

/** Splits a comma separated value respecting quotes, then unquotes and lowercases each item. */
function splitList(value: string): string[] {
  const parts: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (char === "\\" && i + 1 < value.length) {
      current += char + value[i + 1];
      i += 1;
      continue;
    }
    if (char === '"') {
      inQuotes = !inQuotes;
      current += char;
      continue;
    }
    if (char === "," && !inQuotes) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  parts.push(current);

  const out: string[] = [];
  for (const part of parts) {
    const clean = unquote(part).toLowerCase();
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out;
}

/**
 * Compiles a regex filter value.
 * - `"pattern"` is a literal pattern (quotes stripped, no flag parsing).
 * - `/pattern/flags` is a delimited pattern; only `i`, `m`, `s`, `u` flags
 *   are kept so the resulting RegExp never becomes stateful.
 * Invalid patterns return null so the caller can ignore the filter.
 */
function compileRegex(value: string): RegExp | null {
  const trimmed = value.trim();
  let source = trimmed;
  let flags = "";

  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    source = trimmed.slice(1, -1).replace(/\\"/g, '"');
  } else if (trimmed.startsWith("/") && trimmed.lastIndexOf("/") > 0) {
    const end = trimmed.lastIndexOf("/");
    source = trimmed.slice(1, end);
    flags = trimmed.slice(end + 1);
  }

  let cleanFlags = "";
  for (const flag of flags) {
    if (REGEX_FLAGS.has(flag) && !cleanFlags.includes(flag)) cleanFlags += flag;
  }

  if (source === "") return null;

  try {
    return new RegExp(source, cleanFlags);
  } catch {
    return null;
  }
}

function badgeMatches(message: ParsedMessage, spec: string): boolean {
  const clean = unquote(spec).toLowerCase();
  if (!clean) return true;

  const slash = clean.indexOf("/");
  const set = slash === -1 ? clean : clean.slice(0, slash);
  const version = slash === -1 ? "" : clean.slice(slash + 1);
  if (!set) return true;

  for (const badge of message.user.badges) {
    if (badge.set.toLowerCase() !== set) continue;
    if (!version || badge.version.toLowerCase() === version) return true;
  }
  return false;
}

function textHasLink(message: ParsedMessage): boolean {
  return LINK_PATTERN.test(message.text);
}

function safeRegexTest(regex: RegExp, value: string): boolean {
  try {
    regex.lastIndex = 0;
    const matched = regex.test(value);
    regex.lastIndex = 0;
    return matched;
  } catch {
    return false;
  }
}

/** Returns true/false for a known `is:` value and null for unsupported ones. */
function isValueMatches(message: ParsedMessage, value: string): boolean | null {
  switch (value) {
    case "reply":
      return Boolean(message.flags.reply) || message.replyTo !== undefined;
    case "first":
      return Boolean(message.flags.firstMessage);
    case "deleted":
      return Boolean(message.deleted);
    case "system":
      return Boolean(message.system);
    case "action":
      return Boolean(message.flags.action);
    case "cheer":
      return typeof message.flags.cheer === "number" && message.flags.cheer > 0;
    case "sub":
    case "subscriber":
      return Boolean(message.flags.subscriber);
    case "mod":
    case "moderator":
      return Boolean(message.flags.mod);
    case "vip":
      return Boolean(message.flags.vip);
    case "announcement":
      return Boolean(message.flags.announcement);
    case "shared":
      return Boolean(message.flags.shared);
    default:
      return null;
  }
}

function applyFilter(query: SearchQuery, field: FieldToken): void {
  switch (field.key) {
    case "from": {
      for (const name of splitList(field.value)) {
        if (!query.from.includes(name)) query.from.push(name);
      }
      return;
    }
    case "badge": {
      const badge = unquote(field.value).toLowerCase();
      if (badge && !query.badges.includes(badge)) query.badges.push(badge);
      return;
    }
    case "has": {
      if (unquote(field.value).toLowerCase() === "link") query.hasLink = true;
      return;
    }
    case "is": {
      const value = unquote(field.value).toLowerCase();
      if (IS_VALUES.has(value) && !query.is.includes(value)) query.is.push(value);
      return;
    }
    case "regex": {
      const regex = compileRegex(field.value);
      if (regex) query.regex = regex;
      return;
    }
  }
}

/**
 * True when the negative condition described by `entry` matches, i.e. the
 * message must be rejected. `entry` may be stored with or without the leading
 * `!` (`!from:alice` or `from:alice`); unsupported values are ignored.
 */
function negatedFilterMatches(message: ParsedMessage, entry: string): boolean {
  let token = entry.trim();
  if (token.startsWith("!")) token = token.slice(1);
  if (!token || token.startsWith('"')) return false;

  const field = splitField(token);
  if (!field || field.value.trim() === "") return false;

  if (field.key === "from") {
    const names = splitList(field.value);
    if (names.length === 0) return false;
    const login = message.user.login.toLowerCase();
    const displayName = message.user.displayName.toLowerCase();
    return names.some((name) => name === login || name === displayName);
  }
  if (field.key === "badge") {
    return badgeMatches(message, field.value);
  }
  if (field.key === "has") {
    return unquote(field.value).toLowerCase() === "link" && textHasLink(message);
  }
  if (field.key === "is") {
    return isValueMatches(message, unquote(field.value).toLowerCase()) === true;
  }
  if (field.key === "regex") {
    const regex = compileRegex(field.value);
    return regex !== null && safeRegexTest(regex, message.text);
  }
  return false;
}

export function parseSearchQuery(input: string): SearchQuery {
  const query: SearchQuery = {
    text: "",
    from: [],
    badges: [],
    hasLink: false,
    is: [],
    not: [],
  };

  const textParts: string[] = [];

  for (const token of tokenize(input)) {
    // A quoted token is always plain text, even if it looks like a filter.
    if (token.startsWith('"')) {
      const literal = unquote(token);
      if (literal) textParts.push(literal);
      continue;
    }

    const negated = token.startsWith("!");
    const body = negated ? token.slice(1) : token;
    const field = body ? splitField(body) : null;

    if (!field) {
      const literal = unquote(token);
      if (literal) textParts.push(literal);
      continue;
    }

    if (negated) {
      // Store the token as written (with `!`) so it stays readable.
      if (field.value.trim() !== "") query.not.push(token);
      continue;
    }

    applyFilter(query, field);
  }

  query.text = textParts.join(" ").trim();
  return query;
}

export function matchesSearch(message: ParsedMessage, query: SearchQuery): boolean {
  const needle = query.text.trim().toLowerCase();
  if (needle && !message.text.toLowerCase().includes(needle)) return false;

  if (query.from.length > 0) {
    const login = message.user.login.toLowerCase();
    const displayName = message.user.displayName.toLowerCase();
    let found = false;
    for (const name of query.from) {
      const wanted = name.trim().toLowerCase();
      if (wanted && (wanted === login || wanted === displayName)) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }

  for (const spec of query.badges) {
    if (!badgeMatches(message, spec)) return false;
  }

  if (query.hasLink && !textHasLink(message)) return false;

  for (const value of query.is) {
    const verdict = isValueMatches(message, value.trim().toLowerCase());
    if (verdict !== null && !verdict) return false;
  }

  if (query.regex && !safeRegexTest(query.regex, message.text)) return false;

  for (const entry of query.not) {
    if (negatedFilterMatches(message, entry)) return false;
  }

  return true;
}

export function messageMatches(message: ParsedMessage, input: string): boolean {
  return matchesSearch(message, parseSearchQuery(input));
}
