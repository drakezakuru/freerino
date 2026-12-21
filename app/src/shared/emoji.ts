import { EMOJI_CATALOG } from "./emoji-data";

export type EmojiSet = "twemoji" | "google" | "apple" | "facebook";

export interface EmojiTextPart {
  type: "text";
  text: string;
}

export interface EmojiImagePart {
  type: "emoji";
  emoji: string;
  url: string;
}

export type EmojiPart = EmojiTextPart | EmojiImagePart;

const TWEMOJI_BASE = "https://cdn.jsdelivr.net/gh/jdecked/twemoji@latest/assets/svg";
const EMOJICDN_BASE = "https://emojicdn.elk.sh";

const EXTENDED_PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const EMOJI_PRESENTATION = /\p{Emoji_Presentation}/u;
const EMOJI_COMPONENT_ONLY = /^\p{Emoji_Component}$/u;
const REGIONAL_INDICATOR = /\p{Regional_Indicator}/u;
const REGIONAL_PAIR = /^\p{Regional_Indicator}{2}$/u;
const EMOJI_MODIFIER = /\p{Emoji_Modifier}/u;
const KEYCAP = /^[0-9#*]\uFE0F?\u20E3$/u;
const WHITESPACE = /^\s+$/u;

const EMOJI_VARIATION = "\uFE0F";
const TEXT_VARIATION = "\uFE0E";
const ZERO_WIDTH_JOINER = "\u200D";

function createSegmenter(): Intl.Segmenter | null {
  try {
    return new Intl.Segmenter(undefined, { granularity: "grapheme" });
  } catch {
    return null;
  }
}

const SEGMENTER = createSegmenter();

function codePointAt(text: string, index: number): string {
  const point = text.codePointAt(index);
  return point === undefined ? "" : String.fromCodePoint(point);
}

/**
 * Minimal grapheme splitter used only when Intl.Segmenter is unavailable.
 * It understands the emoji cases this module cares about (keycaps, flags,
 * skin tones, tag flags and ZWJ sequences) and yields everything else one
 * code point at a time.
 */
function* fallbackGraphemes(text: string): Generator<string> {
  let index = 0;
  while (index < text.length) {
    const start = index;
    const first = codePointAt(text, index);
    index += first.length;

    if (REGIONAL_INDICATOR.test(first)) {
      const second = codePointAt(text, index);
      if (second && REGIONAL_INDICATOR.test(second)) index += second.length;
      yield text.slice(start, index);
      continue;
    }

    if (/^[0-9#*]$/u.test(first)) {
      if (text[index] === EMOJI_VARIATION) index += 1;
      if (text[index] === "\u20E3") {
        index += 1;
        yield text.slice(start, index);
        continue;
      }
      index = start + first.length;
      yield first;
      continue;
    }

    if (EXTENDED_PICTOGRAPHIC.test(first)) {
      if (text[index] === EMOJI_VARIATION || text[index] === TEXT_VARIATION) index += 1;

      const modifier = codePointAt(text, index);
      if (modifier && EMOJI_MODIFIER.test(modifier)) index += modifier.length;

      // Tag sequences, e.g. subdivision flags such as England.
      while (index < text.length) {
        const point = text.codePointAt(index);
        if (point === undefined || point < 0xe0020 || point > 0xe007f) break;
        index += codePointAt(text, index).length;
      }

      // Zero-width-joiner sequences: families, professions, flags, etc.
      while (text[index] === ZERO_WIDTH_JOINER) {
        const next = codePointAt(text, index + 1);
        if (!next || !EXTENDED_PICTOGRAPHIC.test(next)) break;
        index += 1 + next.length;
        if (text[index] === EMOJI_VARIATION || text[index] === TEXT_VARIATION) index += 1;
        const nextModifier = codePointAt(text, index);
        if (nextModifier && EMOJI_MODIFIER.test(nextModifier)) index += nextModifier.length;
      }

      yield text.slice(start, index);
      continue;
    }

    yield first;
  }
}

function* graphemes(text: string): Generator<string> {
  if (SEGMENTER) {
    for (const segment of SEGMENTER.segment(text)) yield segment.segment;
    return;
  }
  yield* fallbackGraphemes(text);
}

function isEmojiCluster(cluster: string): boolean {
  if (!cluster) return false;
  if (REGIONAL_PAIR.test(cluster)) return true;
  if (KEYCAP.test(cluster)) return true;

  // Explicit text presentation (U+FE0E) wins unless U+FE0F is also present.
  if (cluster.includes(TEXT_VARIATION) && !cluster.includes(EMOJI_VARIATION)) return false;

  if (EXTENDED_PICTOGRAPHIC.test(cluster)) return true;
  if (!EMOJI_PRESENTATION.test(cluster)) return false;

  // Lone components (skin tone modifiers, regional indicators, digits and
  // friends) are not standalone emoji.
  return !EMOJI_COMPONENT_ONLY.test(cluster);
}

/**
 * Splits a string into text and emoji parts. Adjacent text is merged into one
 * part, and every emoji part carries its image URL for the requested set.
 */
export function splitEmoji(text: string, set?: EmojiSet): EmojiPart[] {
  if (!text) return [];

  const parts: EmojiPart[] = [];
  let buffer = "";

  const flush = () => {
    if (buffer) {
      parts.push({ type: "text", text: buffer });
      buffer = "";
    }
  };

  for (const cluster of graphemes(text)) {
    if (isEmojiCluster(cluster)) {
      flush();
      parts.push({ type: "emoji", emoji: cluster, url: emojiUrl(cluster, set) });
    } else {
      buffer += cluster;
    }
  }

  flush();
  return parts;
}

function resolveSet(set?: EmojiSet): EmojiSet {
  switch (set) {
    case "google":
    case "apple":
    case "facebook":
    case "twemoji":
      return set;
    default:
      return "twemoji";
  }
}

// Twemoji stores this sequence under a legacy name without variation selectors.
const TWEMOJI_LEGACY_NAMES: Record<string, string> = {
  "\u{1F441}\u200D\u{1F5E8}": "1f441-200d-1f5e8",
};

function twemojiFileName(emoji: string): string {
  const plain = emoji.replace(/\uFE0F|\uFE0E/g, "");
  const legacy = TWEMOJI_LEGACY_NAMES[plain];
  if (legacy) return legacy;

  const points: number[] = [];
  for (const char of emoji) {
    const point = char.codePointAt(0);
    if (point !== undefined && point !== 0xfe0e) points.push(point);
  }

  // Twemoji strips FE0F from single sequences but keeps it inside ZWJ
  // sequences (e.g. 1f3f3-fe0f-200d-1f308.svg for the rainbow flag).
  const hasJoiners = points.includes(0x200d);
  const filtered = hasJoiners ? points : points.filter((point) => point !== 0xfe0f);
  return filtered.map((point) => point.toString(16)).join("-");
}

/**
 * Returns an image URL for a single emoji. Unknown sets fall back to Twemoji;
 * an empty string is returned for an empty emoji argument.
 */
export function emojiUrl(emoji: string, set?: EmojiSet): string {
  const raw = emoji.trim();
  if (!raw) return "";

  const style = resolveSet(set);
  if (style === "twemoji") {
    return `${TWEMOJI_BASE}/${twemojiFileName(raw)}.svg`;
  }
  return `${EMOJICDN_BASE}/${encodeURIComponent(raw)}?style=${style}`;
}

/**
 * True when the string contains at least one emoji and nothing but emoji and
 * whitespace. Used to decide whether a message deserves an enlarged render.
 */
export function isEmojiOnly(text: string): boolean {
  if (!text.trim()) return false;

  let sawEmoji = false;
  for (const cluster of graphemes(text)) {
    if (WHITESPACE.test(cluster)) continue;
    if (!isEmojiCluster(cluster)) return false;
    sawEmoji = true;
  }
  return sawEmoji;
}

export const EMOJI_CATEGORIES: { id: string; label: string; emojis: string[] }[] =
  EMOJI_CATALOG.map((category) => ({
    id: category.id,
    label: category.label,
    emojis: category.emojis.map((entry) => entry.emoji),
  }));

interface SearchItem {
  emoji: string;
  name: string;
  terms: string;
  order: number;
}

const SEARCH_ITEMS: SearchItem[] = (() => {
  const items: SearchItem[] = [];
  for (const category of EMOJI_CATALOG) {
    for (const entry of category.emojis) {
      const name = entry.name.toLowerCase().replace(/[-_]+/g, " ");
      items.push({
        emoji: entry.emoji,
        name,
        terms: `${name} ${category.id} ${category.label.toLowerCase()}`,
        order: items.length,
      });
    }
  }
  return items;
})();

function stripVariation(emoji: string): string {
  return emoji.replace(/\uFE0F/g, "");
}

function normalizeQuery(query: string): string {
  return query
    .trim()
    .toLowerCase()
    .replace(/^:+/, "")
    .replace(/:+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreItem(item: SearchItem, query: string): number {
  if (item.emoji === query || stripVariation(item.emoji) === stripVariation(query)) return 4;

  if (item.name === query) return 3;
  if (item.name.startsWith(query)) return 2;

  const tokens = query.split(" ");
  const words = item.name.split(" ");
  if (tokens.every((token) => words.some((word) => word.startsWith(token)))) return 2;
  if (item.name.includes(query)) return 1;
  if (item.terms.includes(query)) return 1;
  if (tokens.every((token) => item.terms.includes(token))) return 1;
  return 0;
}

/**
 * Searches the curated catalog by emoji, English name or category. Matching is
 * case-insensitive; "thumbs_up", ":heart:" and multi-word queries work. An
 * empty query returns the whole catalog.
 */
export function searchEmoji(query: string): string[] {
  const normalized = normalizeQuery(query);
  const ranked: { item: SearchItem; score: number }[] = [];

  for (const item of SEARCH_ITEMS) {
    const score = normalized ? scoreItem(item, normalized) : 0;
    if (!normalized || score > 0) ranked.push({ item, score });
  }

  ranked.sort((a, b) => b.score - a.score || a.item.order - b.item.order);

  const seen = new Set<string>();
  const result: string[] = [];
  for (const { item } of ranked) {
    if (seen.has(item.emoji)) continue;
    seen.add(item.emoji);
    result.push(item.emoji);
  }
  return result;
}
