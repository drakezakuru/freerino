import type { Badge, BadgeUrls, Emote, EmoteProvider, ParsedMessage, Span } from "./types";

const PROVIDER_PRIORITY: Record<EmoteProvider, number> = {
  twitch: 0,
  bttv: 1,
  ffz: 2,
  "7tv": 3,
};

export function twitchEmote(id: string, code: string): Emote {
  const base = `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark`;
  return {
    id,
    code,
    provider: "twitch",
    urls: { 1: `${base}/1.0`, 2: `${base}/2.0`, 4: `${base}/3.0` },
  };
}

export function buildRegistry(emotes: Emote[]): Map<string, Emote> {
  const map = new Map<string, Emote>();
  const sorted = [...emotes].sort(
    (a, b) => PROVIDER_PRIORITY[a.provider] - PROVIDER_PRIORITY[b.provider],
  );
  for (const emote of sorted) {
    if (!emote.code) continue;
    if (!map.has(emote.code)) map.set(emote.code, emote);
  }
  return map;
}

export function emoteUrl(emote: Emote, preferred: 1 | 2 | 4 = 2): string | undefined {
  return emote.urls[preferred] ?? emote.urls[2] ?? emote.urls[1] ?? emote.urls[4];
}

export function badgeUrl(badge: Badge): string {
  return `https://static-cdn.jtvnw.net/badges/v1/${encodeURIComponent(badge.set)}/${encodeURIComponent(badge.version)}/2`;
}

export function badgeImage(badges: BadgeUrls | undefined, badge: Badge): string | undefined {
  const urls = badges?.[`${badge.set}/${badge.version}`];
  return urls?.[2] ?? urls?.[1] ?? urls?.[4];
}

function codePointOffsets(text: string): number[] {
  const offsets = [0];
  let unit = 0;
  for (const ch of text) {
    unit += ch.length;
    offsets.push(unit);
  }
  return offsets;
}

const PUNCT = /^[.,!?;:()[\]{}"'«»]+|[.,!?;:()[\]{}"'«»]+$/g;

function emoteSpan(emote: Emote): Span {
  return { type: "emote", emote };
}

function textSpans(text: string): Span[] {
  return text ? [{ type: "text", text }] : [];
}

function thirdPartyInGap(
  text: string,
  gapStart: number,
  gapEnd: number,
  registry: Map<string, Emote>,
): Span[] {
  const gap = text.slice(gapStart, gapEnd);
  const spans: Span[] = [];
  let cursor = 0;

  const tokenRe = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(gap))) {
    if (match.index > cursor) spans.push(...textSpans(gap.slice(cursor, match.index)));
    const token = match[0];
    let core = token;
    let leading = "";
    let trailing = "";
    const lead = core.match(/^[.,!?;:()[\]{}"'«»]+/)?.[0] ?? "";
    if (lead) {
      leading = lead;
      core = core.slice(lead.length);
    }
    const trail = core.match(/[.,!?;:()[\]{}"'«»]+$/)?.[0] ?? "";
    if (trail) {
      trailing = trail;
      core = core.slice(0, -trail.length);
    }

    const emote = core ? registry.get(core) : undefined;
    if (emote) {
      if (leading) spans.push({ type: "text", text: leading });
      spans.push(emoteSpan(emote));
      if (trailing) spans.push({ type: "text", text: trailing });
    } else {
      spans.push({ type: "text", text: token });
    }
    cursor = match.index + token.length;
  }
  if (cursor < gap.length) spans.push(...textSpans(gap.slice(cursor)));
  return spans;
}

export function buildSpans(message: ParsedMessage, registry: Map<string, Emote>): Span[] {
  const text = message.text;
  const offsets = codePointOffsets(text);
  const twitch: { start: number; end: number; emote: Emote }[] = [];

  for (const ref of message.twitchEmotes) {
    const start = offsets[ref.start];
    const end = offsets[ref.end + 1];
    if (start === undefined || end === undefined || start >= end) continue;
    twitch.push({ start, end, emote: twitchEmote(ref.id, ref.code || text.slice(start, end)) });
  }
  twitch.sort((a, b) => a.start - b.start);

  const spans: Span[] = [];
  let cursor = 0;
  for (const item of twitch) {
    if (item.start < cursor) continue;
    if (item.start > cursor) {
      spans.push(...thirdPartyInGap(text, cursor, item.start, registry));
    }
    spans.push(emoteSpan(item.emote));
    cursor = item.end;
  }
  if (cursor < text.length) spans.push(...thirdPartyInGap(text, cursor, text.length, registry));

  const merged: Span[] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (span.type === "text" && last?.type === "text") last.text += span.text;
    else merged.push(span);
  }
  return merged;
}

export function trimPunctuation(value: string): string {
  return value.replace(PUNCT, "");
}
