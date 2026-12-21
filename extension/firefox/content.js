// ../app/src/shared/irc.ts
function unescapeTag(value) {
  let out = "";
  for (let i = 0;i < value.length; i++) {
    const ch = value[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = value[++i];
    switch (next) {
      case "s":
        out += " ";
        break;
      case ":":
        out += ";";
        break;
      case "r":
        out += "\r";
        break;
      case "n":
        out += `
`;
        break;
      case "\\":
        out += "\\";
        break;
      default:
        out += next ?? "";
    }
  }
  return out;
}
function parseIrcLine(line) {
  let rest = line.replace(/\r$/, "");
  if (!rest)
    return null;
  const tags = {};
  if (rest.startsWith("@")) {
    const space = rest.indexOf(" ");
    if (space < 0)
      return null;
    const rawTags = rest.slice(1, space);
    rest = rest.slice(space + 1);
    for (const part of rawTags.split(";")) {
      if (!part)
        continue;
      const eq = part.indexOf("=");
      if (eq < 0)
        tags[part] = "";
      else
        tags[part.slice(0, eq)] = unescapeTag(part.slice(eq + 1));
    }
  }
  let prefix;
  if (rest.startsWith(":")) {
    const space = rest.indexOf(" ");
    if (space < 0)
      return null;
    prefix = rest.slice(1, space);
    rest = rest.slice(space + 1);
  }
  let trailing;
  const trailingAt = rest.indexOf(" :");
  if (trailingAt >= 0) {
    trailing = rest.slice(trailingAt + 2);
    rest = rest.slice(0, trailingAt);
  }
  const parts = rest.split(" ").filter(Boolean);
  const command = (parts.shift() ?? "").toUpperCase();
  if (!command)
    return null;
  return { tags, prefix, command, params: parts, trailing };
}
function splitBadges(raw) {
  if (!raw)
    return [];
  return raw.split(",").map((entry) => {
    const slash = entry.indexOf("/");
    if (slash < 0)
      return null;
    return { set: entry.slice(0, slash), version: entry.slice(slash + 1) };
  }).filter((b) => b !== null);
}
function parseTwitchEmotes(raw) {
  if (!raw)
    return [];
  const refs = [];
  for (const group of raw.split("/")) {
    const colon = group.indexOf(":");
    if (colon < 0)
      continue;
    const id = group.slice(0, colon);
    for (const range of group.slice(colon + 1).split(",")) {
      const dash = range.indexOf("-");
      if (dash < 0)
        continue;
      const start = Number(range.slice(0, dash));
      const end = Number(range.slice(dash + 1));
      if (!Number.isFinite(start) || !Number.isFinite(end))
        continue;
      refs.push({ id, code: "", start, end });
    }
  }
  return refs;
}
function parsePrivmsg(irc) {
  if (irc.command !== "PRIVMSG")
    return null;
  const channelRaw = irc.params[0] ?? "";
  if (!channelRaw.startsWith("#"))
    return null;
  const channel = channelRaw.slice(1).toLowerCase();
  const text = irc.trailing ?? "";
  const tags = irc.tags;
  const login = (tags.login || irc.prefix?.split("!")[0] || "").toLowerCase();
  if (!login || !tags.id)
    return null;
  const emotes = parseTwitchEmotes(tags.emotes);
  const codePoints = Array.from(text);
  for (const ref of emotes) {
    ref.code = codePoints.slice(ref.start, ref.end + 1).join("");
  }
  const flags = {
    firstMessage: tags["first-msg"] === "1",
    reply: Boolean(tags["reply-parent-msg-id"]),
    action: text.startsWith("\x01ACTION ") && text.endsWith("\x01"),
    cheer: tags.bits ? Number(tags.bits) || undefined : undefined,
    mod: tags.mod === "1",
    subscriber: tags.subscriber === "1",
    vip: tags.vip === "1"
  };
  let body = text;
  if (flags.action)
    body = text.slice(8, -1);
  const replyId = tags["reply-parent-msg-id"];
  const replyTo = replyId ? {
    id: replyId,
    login: (tags["reply-parent-user-login"] || "").toLowerCase(),
    displayName: tags["reply-parent-display-name"] || undefined,
    text: tags["reply-parent-msg-body"] || undefined
  } : undefined;
  return {
    id: tags.id,
    channel,
    channelId: tags["room-id"],
    user: {
      id: tags["user-id"],
      login,
      displayName: tags["display-name"] || login,
      color: tags.color || undefined,
      badges: splitBadges(tags.badges)
    },
    text: body,
    timestamp: Number(tags["tmi-sent-ts"]) || Date.now(),
    twitchEmotes: emotes,
    replyTo,
    flags
  };
}
var COLORS = [
  "#ff4d4d",
  "#ff9f1a",
  "#ffd166",
  "#7bd88f",
  "#4dd0e1",
  "#5c9dff",
  "#b388ff",
  "#ff7ad9"
];
function colorForUser(login) {
  let hash = 0;
  for (let i = 0;i < login.length; i++)
    hash = hash * 31 + login.charCodeAt(i) | 0;
  return COLORS[Math.abs(hash) % COLORS.length];
}

// ../app/src/shared/emotes.ts
var PROVIDER_PRIORITY = {
  twitch: 0,
  bttv: 1,
  ffz: 2,
  "7tv": 3
};
function twitchEmote(id, code) {
  const base = `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark`;
  return {
    id,
    code,
    provider: "twitch",
    urls: { 1: `${base}/1.0`, 2: `${base}/2.0`, 4: `${base}/3.0` }
  };
}
function buildRegistry(emotes) {
  const map = new Map;
  const sorted = [...emotes].sort((a, b) => PROVIDER_PRIORITY[a.provider] - PROVIDER_PRIORITY[b.provider]);
  for (const emote of sorted) {
    if (!emote.code)
      continue;
    if (!map.has(emote.code))
      map.set(emote.code, emote);
  }
  return map;
}
function emoteUrl(emote, preferred = 2) {
  return emote.urls[preferred] ?? emote.urls[2] ?? emote.urls[1] ?? emote.urls[4];
}
function badgeImage(badges, badge) {
  const urls = badges?.[`${badge.set}/${badge.version}`];
  return urls?.[2] ?? urls?.[1] ?? urls?.[4];
}
function codePointOffsets(text) {
  const offsets = [0];
  let unit = 0;
  for (const ch of text) {
    unit += ch.length;
    offsets.push(unit);
  }
  return offsets;
}
function emoteSpan(emote) {
  return { type: "emote", emote };
}
function textSpans(text) {
  return text ? [{ type: "text", text }] : [];
}
function thirdPartyInGap(text, gapStart, gapEnd, registry) {
  const gap = text.slice(gapStart, gapEnd);
  const spans = [];
  let cursor = 0;
  const tokenRe = /\S+/g;
  let match;
  while (match = tokenRe.exec(gap)) {
    if (match.index > cursor)
      spans.push(...textSpans(gap.slice(cursor, match.index)));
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
      if (leading)
        spans.push({ type: "text", text: leading });
      spans.push(emoteSpan(emote));
      if (trailing)
        spans.push({ type: "text", text: trailing });
    } else {
      spans.push({ type: "text", text: token });
    }
    cursor = match.index + token.length;
  }
  if (cursor < gap.length)
    spans.push(...textSpans(gap.slice(cursor)));
  return spans;
}
function buildSpans(message, registry) {
  const text = message.text;
  const offsets = codePointOffsets(text);
  const twitch = [];
  for (const ref of message.twitchEmotes) {
    const start = offsets[ref.start];
    const end = offsets[ref.end + 1];
    if (start === undefined || end === undefined || start >= end)
      continue;
    twitch.push({ start, end, emote: twitchEmote(ref.id, ref.code || text.slice(start, end)) });
  }
  twitch.sort((a, b) => a.start - b.start);
  const spans = [];
  let cursor = 0;
  for (const item of twitch) {
    if (item.start < cursor)
      continue;
    if (item.start > cursor) {
      spans.push(...thirdPartyInGap(text, cursor, item.start, registry));
    }
    spans.push(emoteSpan(item.emote));
    cursor = item.end;
  }
  if (cursor < text.length)
    spans.push(...thirdPartyInGap(text, cursor, text.length, registry));
  const merged = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (span.type === "text" && last?.type === "text")
      last.text += span.text;
    else
      merged.push(span);
  }
  return merged;
}

// ../app/src/shared/emoji-data.ts
var EMOJI_CATALOG = [
  {
    id: "smileys",
    label: "Smileys & Faces",
    emojis: [
      { emoji: "\uD83D\uDE00", name: "grinning face" },
      { emoji: "\uD83D\uDE03", name: "grinning face with big eyes" },
      { emoji: "\uD83D\uDE04", name: "grinning face with smiling eyes" },
      { emoji: "\uD83D\uDE01", name: "beaming face with smiling eyes" },
      { emoji: "\uD83D\uDE06", name: "grinning squinting face" },
      { emoji: "\uD83D\uDE05", name: "grinning face with sweat" },
      { emoji: "\uD83E\uDD23", name: "rolling on the floor laughing" },
      { emoji: "\uD83D\uDE02", name: "face with tears of joy" },
      { emoji: "\uD83D\uDE42", name: "slightly smiling face" },
      { emoji: "\uD83D\uDE43", name: "upside down face" },
      { emoji: "\uD83E\uDEE0", name: "melting face" },
      { emoji: "\uD83D\uDE09", name: "winking face" },
      { emoji: "\uD83D\uDE0A", name: "smiling face with smiling eyes" },
      { emoji: "\uD83D\uDE07", name: "smiling face with halo" },
      { emoji: "\uD83E\uDD70", name: "smiling face with hearts" },
      { emoji: "\uD83D\uDE0D", name: "smiling face with heart eyes" },
      { emoji: "\uD83E\uDD29", name: "star struck" },
      { emoji: "\uD83D\uDE18", name: "face blowing a kiss" },
      { emoji: "\uD83D\uDE17", name: "kissing face" },
      { emoji: "\uD83D\uDE0B", name: "face savoring food" },
      { emoji: "\uD83D\uDE1B", name: "face with tongue" },
      { emoji: "\uD83D\uDE1C", name: "winking face with tongue" },
      { emoji: "\uD83E\uDD2A", name: "zany face" },
      { emoji: "\uD83D\uDE1D", name: "squinting face with tongue" },
      { emoji: "\uD83E\uDD11", name: "money mouth face" },
      { emoji: "\uD83E\uDD17", name: "smiling face with open hands" },
      { emoji: "\uD83E\uDD2D", name: "face with hand over mouth" },
      { emoji: "\uD83E\uDEE2", name: "face with open eyes and hand over mouth" },
      { emoji: "\uD83E\uDD2B", name: "shushing face" },
      { emoji: "\uD83E\uDD14", name: "thinking face" },
      { emoji: "\uD83E\uDD10", name: "zipper mouth face" },
      { emoji: "\uD83E\uDD28", name: "face with raised eyebrow" },
      { emoji: "\uD83D\uDE10", name: "neutral face" },
      { emoji: "\uD83D\uDE11", name: "expressionless face" },
      { emoji: "\uD83D\uDE36", name: "face without mouth" },
      { emoji: "\uD83D\uDE0F", name: "smirking face" },
      { emoji: "\uD83D\uDE12", name: "unamused face" },
      { emoji: "\uD83D\uDE44", name: "face with rolling eyes" },
      { emoji: "\uD83D\uDE2C", name: "grimacing face" },
      { emoji: "\uD83D\uDE2E‍\uD83D\uDCA8", name: "face exhaling" }
    ]
  },
  {
    id: "gestures",
    label: "Gestures & People",
    emojis: [
      { emoji: "\uD83D\uDC4B", name: "waving hand" },
      { emoji: "\uD83E\uDD1A", name: "raised back of hand" },
      { emoji: "\uD83D\uDD90️", name: "hand with fingers splayed" },
      { emoji: "✋", name: "raised hand" },
      { emoji: "\uD83D\uDD96", name: "vulcan salute" },
      { emoji: "\uD83D\uDC4C", name: "ok hand" },
      { emoji: "\uD83E\uDD0C", name: "pinched fingers" },
      { emoji: "\uD83E\uDD0F", name: "pinching hand" },
      { emoji: "✌️", name: "victory hand" },
      { emoji: "\uD83E\uDD1E", name: "crossed fingers" },
      { emoji: "\uD83E\uDEF0", name: "hand with index finger and thumb crossed" },
      { emoji: "\uD83E\uDD1F", name: "love you gesture" },
      { emoji: "\uD83E\uDD18", name: "sign of the horns" },
      { emoji: "\uD83E\uDD19", name: "call me hand" },
      { emoji: "\uD83D\uDC48", name: "backhand index pointing left" },
      { emoji: "\uD83D\uDC49", name: "backhand index pointing right" },
      { emoji: "\uD83D\uDC46", name: "backhand index pointing up" },
      { emoji: "\uD83D\uDC47", name: "backhand index pointing down" },
      { emoji: "☝️", name: "index pointing up" },
      { emoji: "\uD83D\uDC4D", name: "thumbs up" },
      { emoji: "\uD83D\uDC4E", name: "thumbs down" },
      { emoji: "✊", name: "raised fist" },
      { emoji: "\uD83D\uDC4A", name: "oncoming fist" },
      { emoji: "\uD83E\uDD1B", name: "left facing fist" },
      { emoji: "\uD83E\uDD1C", name: "right facing fist" },
      { emoji: "\uD83D\uDC4F", name: "clapping hands" },
      { emoji: "\uD83D\uDE4C", name: "raising hands" },
      { emoji: "\uD83E\uDEF6", name: "heart hands" },
      { emoji: "\uD83D\uDC50", name: "open hands" },
      { emoji: "\uD83E\uDD32", name: "palms up together" },
      { emoji: "\uD83E\uDD1D", name: "handshake" },
      { emoji: "\uD83D\uDE4F", name: "folded hands" },
      { emoji: "\uD83D\uDCAA", name: "flexed biceps" },
      { emoji: "\uD83E\uDDBE", name: "mechanical arm" }
    ]
  },
  {
    id: "animals",
    label: "Animals & Nature",
    emojis: [
      { emoji: "\uD83D\uDC36", name: "dog face" },
      { emoji: "\uD83D\uDC31", name: "cat face" },
      { emoji: "\uD83D\uDC2D", name: "mouse face" },
      { emoji: "\uD83D\uDC39", name: "hamster" },
      { emoji: "\uD83D\uDC30", name: "rabbit face" },
      { emoji: "\uD83E\uDD8A", name: "fox" },
      { emoji: "\uD83D\uDC3B", name: "bear" },
      { emoji: "\uD83D\uDC3C", name: "panda" },
      { emoji: "\uD83D\uDC28", name: "koala" },
      { emoji: "\uD83D\uDC2F", name: "tiger face" },
      { emoji: "\uD83E\uDD81", name: "lion" },
      { emoji: "\uD83D\uDC2E", name: "cow face" },
      { emoji: "\uD83D\uDC37", name: "pig face" },
      { emoji: "\uD83D\uDC38", name: "frog" },
      { emoji: "\uD83D\uDC35", name: "monkey face" },
      { emoji: "\uD83D\uDE48", name: "see no evil monkey" },
      { emoji: "\uD83D\uDE49", name: "hear no evil monkey" },
      { emoji: "\uD83D\uDE4A", name: "speak no evil monkey" },
      { emoji: "\uD83D\uDC14", name: "chicken" },
      { emoji: "\uD83D\uDC27", name: "penguin" },
      { emoji: "\uD83D\uDC26", name: "bird" },
      { emoji: "\uD83D\uDC24", name: "baby chick" },
      { emoji: "\uD83E\uDD84", name: "unicorn" },
      { emoji: "\uD83D\uDC1D", name: "honeybee" },
      { emoji: "\uD83E\uDD8B", name: "butterfly" },
      { emoji: "\uD83D\uDC0C", name: "snail" },
      { emoji: "\uD83D\uDC22", name: "turtle" },
      { emoji: "\uD83D\uDC0D", name: "snake" },
      { emoji: "\uD83D\uDC19", name: "octopus" },
      { emoji: "\uD83E\uDD91", name: "squid" },
      { emoji: "\uD83D\uDC2C", name: "dolphin" },
      { emoji: "\uD83D\uDC33", name: "spouting whale" },
      { emoji: "\uD83E\uDD88", name: "shark" },
      { emoji: "\uD83D\uDC18", name: "elephant" },
      { emoji: "\uD83E\uDD92", name: "giraffe" }
    ]
  },
  {
    id: "food",
    label: "Food & Drink",
    emojis: [
      { emoji: "\uD83C\uDF4F", name: "green apple" },
      { emoji: "\uD83C\uDF4E", name: "red apple" },
      { emoji: "\uD83C\uDF50", name: "pear" },
      { emoji: "\uD83C\uDF4A", name: "tangerine" },
      { emoji: "\uD83C\uDF4B", name: "lemon" },
      { emoji: "\uD83C\uDF4C", name: "banana" },
      { emoji: "\uD83C\uDF49", name: "watermelon" },
      { emoji: "\uD83C\uDF47", name: "grapes" },
      { emoji: "\uD83C\uDF53", name: "strawberry" },
      { emoji: "\uD83E\uDED0", name: "blueberries" },
      { emoji: "\uD83C\uDF52", name: "cherries" },
      { emoji: "\uD83C\uDF51", name: "peach" },
      { emoji: "\uD83E\uDD6D", name: "mango" },
      { emoji: "\uD83C\uDF4D", name: "pineapple" },
      { emoji: "\uD83E\uDD65", name: "coconut" },
      { emoji: "\uD83E\uDD5D", name: "kiwi fruit" },
      { emoji: "\uD83C\uDF45", name: "tomato" },
      { emoji: "\uD83E\uDD51", name: "avocado" },
      { emoji: "\uD83C\uDF46", name: "eggplant" },
      { emoji: "\uD83E\uDD66", name: "broccoli" },
      { emoji: "\uD83C\uDF3D", name: "ear of corn" },
      { emoji: "\uD83E\uDD55", name: "carrot" },
      { emoji: "\uD83C\uDF5E", name: "bread" },
      { emoji: "\uD83E\uDD50", name: "croissant" },
      { emoji: "\uD83E\uDDC0", name: "cheese wedge" },
      { emoji: "\uD83C\uDF55", name: "pizza" },
      { emoji: "\uD83C\uDF54", name: "hamburger" },
      { emoji: "\uD83C\uDF5F", name: "french fries" },
      { emoji: "\uD83C\uDF2D", name: "hot dog" },
      { emoji: "\uD83C\uDF7F", name: "popcorn" },
      { emoji: "\uD83C\uDF69", name: "doughnut" },
      { emoji: "\uD83C\uDF6A", name: "cookie" },
      { emoji: "\uD83C\uDF82", name: "birthday cake" },
      { emoji: "\uD83C\uDF70", name: "shortcake" },
      { emoji: "\uD83C\uDF6B", name: "chocolate bar" },
      { emoji: "\uD83C\uDF6C", name: "candy" },
      { emoji: "\uD83C\uDF66", name: "soft ice cream" },
      { emoji: "\uD83C\uDF75", name: "teacup without handle" },
      { emoji: "☕", name: "hot beverage" },
      { emoji: "\uD83E\uDD64", name: "cup with straw" }
    ]
  },
  {
    id: "activities",
    label: "Activities & Sports",
    emojis: [
      { emoji: "⚽", name: "soccer ball" },
      { emoji: "\uD83C\uDFC0", name: "basketball" },
      { emoji: "\uD83C\uDFC8", name: "american football" },
      { emoji: "⚾", name: "baseball" },
      { emoji: "\uD83C\uDFBE", name: "tennis" },
      { emoji: "\uD83C\uDFD0", name: "volleyball" },
      { emoji: "\uD83C\uDFC9", name: "rugby football" },
      { emoji: "\uD83C\uDFB1", name: "pool 8 ball" },
      { emoji: "\uD83C\uDFD3", name: "ping pong" },
      { emoji: "\uD83C\uDFF8", name: "badminton" },
      { emoji: "\uD83E\uDD4A", name: "boxing glove" },
      { emoji: "\uD83E\uDD4B", name: "martial arts uniform" },
      { emoji: "\uD83C\uDFAF", name: "bullseye" },
      { emoji: "\uD83C\uDFB3", name: "bowling" },
      { emoji: "\uD83C\uDFAE", name: "video game" },
      { emoji: "\uD83D\uDD79️", name: "joystick" },
      { emoji: "\uD83C\uDFB2", name: "game die" },
      { emoji: "♟️", name: "chess pawn" },
      { emoji: "\uD83C\uDFA8", name: "artist palette" },
      { emoji: "\uD83C\uDFAC", name: "clapper board" },
      { emoji: "\uD83C\uDFA4", name: "microphone" },
      { emoji: "\uD83C\uDFA7", name: "headphone" },
      { emoji: "\uD83C\uDFBC", name: "musical score" },
      { emoji: "\uD83C\uDFB9", name: "musical keyboard" },
      { emoji: "\uD83E\uDD41", name: "drum" },
      { emoji: "\uD83C\uDFB8", name: "guitar" },
      { emoji: "\uD83C\uDFBA", name: "trumpet" },
      { emoji: "\uD83C\uDFBB", name: "violin" },
      { emoji: "\uD83C\uDFC6", name: "trophy" },
      { emoji: "\uD83E\uDD47", name: "1st place medal" },
      { emoji: "\uD83E\uDD48", name: "2nd place medal" },
      { emoji: "\uD83E\uDD49", name: "3rd place medal" },
      { emoji: "\uD83C\uDFAA", name: "circus tent" },
      { emoji: "\uD83C\uDF89", name: "party popper" },
      { emoji: "\uD83C\uDF8A", name: "confetti ball" },
      { emoji: "\uD83C\uDF88", name: "balloon" }
    ]
  },
  {
    id: "travel",
    label: "Travel & Places",
    emojis: [
      { emoji: "\uD83D\uDE97", name: "automobile" },
      { emoji: "\uD83D\uDE95", name: "taxi" },
      { emoji: "\uD83D\uDE99", name: "sport utility vehicle" },
      { emoji: "\uD83D\uDE8C", name: "bus" },
      { emoji: "\uD83C\uDFCE️", name: "racing car" },
      { emoji: "\uD83D\uDE93", name: "police car" },
      { emoji: "\uD83D\uDE91", name: "ambulance" },
      { emoji: "\uD83D\uDE92", name: "fire engine" },
      { emoji: "\uD83D\uDE90", name: "minibus" },
      { emoji: "\uD83D\uDE9A", name: "delivery truck" },
      { emoji: "\uD83D\uDE9C", name: "tractor" },
      { emoji: "\uD83D\uDEF5", name: "motor scooter" },
      { emoji: "\uD83C\uDFCD️", name: "motorcycle" },
      { emoji: "\uD83D\uDEB2", name: "bicycle" },
      { emoji: "\uD83D\uDEF4", name: "kick scooter" },
      { emoji: "\uD83D\uDE82", name: "locomotive" },
      { emoji: "\uD83D\uDE84", name: "high speed train" },
      { emoji: "✈️", name: "airplane" },
      { emoji: "\uD83D\uDE80", name: "rocket" },
      { emoji: "\uD83D\uDEF8", name: "flying saucer" },
      { emoji: "\uD83D\uDE81", name: "helicopter" },
      { emoji: "⛵", name: "sailboat" },
      { emoji: "\uD83D\uDEA4", name: "speedboat" },
      { emoji: "\uD83D\uDEF3️", name: "passenger ship" },
      { emoji: "⚓", name: "anchor" },
      { emoji: "\uD83D\uDDFA️", name: "world map" },
      { emoji: "\uD83D\uDDFD", name: "Statue of Liberty" },
      { emoji: "\uD83D\uDDFC", name: "Tokyo tower" },
      { emoji: "\uD83C\uDFF0", name: "castle" },
      { emoji: "\uD83C\uDFEF", name: "Japanese castle" },
      { emoji: "\uD83C\uDFD6️", name: "beach with umbrella" },
      { emoji: "\uD83C\uDFD4️", name: "snow capped mountain" },
      { emoji: "\uD83C\uDF0B", name: "volcano" },
      { emoji: "\uD83C\uDF05", name: "sunrise" },
      { emoji: "\uD83C\uDF03", name: "night with stars" },
      { emoji: "\uD83C\uDF09", name: "bridge at night" }
    ]
  },
  {
    id: "objects",
    label: "Objects",
    emojis: [
      { emoji: "⌚", name: "watch" },
      { emoji: "\uD83D\uDCF1", name: "mobile phone" },
      { emoji: "\uD83D\uDCBB", name: "laptop" },
      { emoji: "⌨️", name: "keyboard" },
      { emoji: "\uD83D\uDDA5️", name: "desktop computer" },
      { emoji: "\uD83D\uDDA8️", name: "printer" },
      { emoji: "\uD83D\uDDB1️", name: "computer mouse" },
      { emoji: "\uD83D\uDCBE", name: "floppy disk" },
      { emoji: "\uD83D\uDCBF", name: "optical disk" },
      { emoji: "\uD83D\uDCF7", name: "camera" },
      { emoji: "\uD83D\uDCF9", name: "video camera" },
      { emoji: "\uD83D\uDCFA", name: "television" },
      { emoji: "\uD83D\uDCFB", name: "radio" },
      { emoji: "⏰", name: "alarm clock" },
      { emoji: "\uD83D\uDD6F️", name: "candle" },
      { emoji: "\uD83D\uDCA1", name: "light bulb" },
      { emoji: "\uD83D\uDD0B", name: "battery" },
      { emoji: "\uD83D\uDD0C", name: "electric plug" },
      { emoji: "\uD83E\uDDED", name: "compass" },
      { emoji: "\uD83D\uDD0D", name: "magnifying glass tilted left" },
      { emoji: "\uD83D\uDD0E", name: "magnifying glass tilted right" },
      { emoji: "\uD83D\uDD12", name: "locked" },
      { emoji: "\uD83D\uDD13", name: "unlocked" },
      { emoji: "\uD83D\uDD11", name: "key" },
      { emoji: "\uD83D\uDDDD️", name: "old key" },
      { emoji: "\uD83D\uDD28", name: "hammer" },
      { emoji: "\uD83D\uDEE0️", name: "hammer and wrench" },
      { emoji: "\uD83D\uDD27", name: "wrench" },
      { emoji: "\uD83E\uDE9B", name: "screwdriver" },
      { emoji: "\uD83E\uDDF2", name: "magnet" },
      { emoji: "\uD83E\uDDEA", name: "test tube" },
      { emoji: "\uD83D\uDD2C", name: "microscope" },
      { emoji: "\uD83D\uDD2D", name: "telescope" },
      { emoji: "\uD83D\uDCDA", name: "books" },
      { emoji: "\uD83D\uDCDD", name: "memo" },
      { emoji: "✏️", name: "pencil" },
      { emoji: "\uD83D\uDD8A️", name: "pen" },
      { emoji: "\uD83D\uDCCC", name: "pushpin" },
      { emoji: "\uD83D\uDCCE", name: "paperclip" },
      { emoji: "✂️", name: "scissors" }
    ]
  },
  {
    id: "symbols",
    label: "Symbols & Hearts",
    emojis: [
      { emoji: "❤️", name: "red heart" },
      { emoji: "\uD83E\uDDE1", name: "orange heart" },
      { emoji: "\uD83D\uDC9B", name: "yellow heart" },
      { emoji: "\uD83D\uDC9A", name: "green heart" },
      { emoji: "\uD83D\uDC99", name: "blue heart" },
      { emoji: "\uD83D\uDC9C", name: "purple heart" },
      { emoji: "\uD83D\uDDA4", name: "black heart" },
      { emoji: "\uD83E\uDD0D", name: "white heart" },
      { emoji: "\uD83E\uDD0E", name: "brown heart" },
      { emoji: "\uD83D\uDC94", name: "broken heart" },
      { emoji: "\uD83D\uDC95", name: "two hearts" },
      { emoji: "\uD83D\uDC96", name: "sparkling heart" },
      { emoji: "\uD83D\uDC97", name: "growing heart" },
      { emoji: "\uD83D\uDC98", name: "heart with arrow" },
      { emoji: "\uD83D\uDC9D", name: "heart with ribbon" },
      { emoji: "\uD83D\uDC9E", name: "revolving hearts" },
      { emoji: "\uD83D\uDC93", name: "beating heart" },
      { emoji: "\uD83D\uDCA4", name: "zzz" },
      { emoji: "\uD83D\uDCA2", name: "anger symbol" },
      { emoji: "\uD83D\uDCA5", name: "collision" },
      { emoji: "\uD83D\uDCAB", name: "dizzy" },
      { emoji: "\uD83D\uDCA6", name: "sweat droplets" },
      { emoji: "\uD83D\uDCA8", name: "dashing away" },
      { emoji: "\uD83D\uDD73️", name: "hole" },
      { emoji: "\uD83D\uDCA3", name: "bomb" },
      { emoji: "\uD83D\uDCAC", name: "speech balloon" },
      { emoji: "\uD83D\uDC41️‍\uD83D\uDDE8️", name: "eye in speech bubble" },
      { emoji: "\uD83D\uDDEF️", name: "right anger bubble" },
      { emoji: "\uD83D\uDCAD", name: "thought balloon" },
      { emoji: "✅", name: "check mark button" },
      { emoji: "❌", name: "cross mark" },
      { emoji: "❓", name: "question mark" },
      { emoji: "❗", name: "exclamation mark" },
      { emoji: "⚠️", name: "warning" },
      { emoji: "♻️", name: "recycling symbol" },
      { emoji: "\uD83D\uDD30", name: "Japanese symbol for beginner" },
      { emoji: "⭕", name: "hollow red circle" },
      { emoji: "\uD83C\uDD97", name: "ok button" }
    ]
  },
  {
    id: "flags",
    label: "Flags",
    emojis: [
      { emoji: "\uD83C\uDFF3️", name: "white flag" },
      { emoji: "\uD83C\uDFF4", name: "black flag" },
      { emoji: "\uD83C\uDFC1", name: "chequered flag" },
      { emoji: "\uD83D\uDEA9", name: "triangular flag" },
      { emoji: "\uD83C\uDFF4‍☠️", name: "pirate flag" },
      { emoji: "\uD83C\uDFF3️‍\uD83C\uDF08", name: "rainbow flag" },
      { emoji: "\uD83C\uDFF3️‍⚧️", name: "transgender flag" },
      { emoji: "\uD83C\uDDFA\uD83C\uDDF8", name: "United States" },
      { emoji: "\uD83C\uDDEC\uD83C\uDDE7", name: "United Kingdom" },
      { emoji: "\uD83C\uDDE8\uD83C\uDDE6", name: "Canada" },
      { emoji: "\uD83C\uDDE9\uD83C\uDDEA", name: "Germany" },
      { emoji: "\uD83C\uDDEB\uD83C\uDDF7", name: "France" },
      { emoji: "\uD83C\uDDEA\uD83C\uDDF8", name: "Spain" },
      { emoji: "\uD83C\uDDEE\uD83C\uDDF9", name: "Italy" },
      { emoji: "\uD83C\uDDF5\uD83C\uDDF9", name: "Portugal" },
      { emoji: "\uD83C\uDDF3\uD83C\uDDF1", name: "Netherlands" },
      { emoji: "\uD83C\uDDF8\uD83C\uDDEA", name: "Sweden" },
      { emoji: "\uD83C\uDDF3\uD83C\uDDF4", name: "Norway" },
      { emoji: "\uD83C\uDDEB\uD83C\uDDEE", name: "Finland" },
      { emoji: "\uD83C\uDDE9\uD83C\uDDF0", name: "Denmark" },
      { emoji: "\uD83C\uDDF5\uD83C\uDDF1", name: "Poland" },
      { emoji: "\uD83C\uDDFA\uD83C\uDDE6", name: "Ukraine" },
      { emoji: "\uD83C\uDDF9\uD83C\uDDF7", name: "Turkey" },
      { emoji: "\uD83C\uDDEF\uD83C\uDDF5", name: "Japan" },
      { emoji: "\uD83C\uDDF0\uD83C\uDDF7", name: "South Korea" },
      { emoji: "\uD83C\uDDE8\uD83C\uDDF3", name: "China" },
      { emoji: "\uD83C\uDDE7\uD83C\uDDF7", name: "Brazil" },
      { emoji: "\uD83C\uDDE6\uD83C\uDDF7", name: "Argentina" },
      { emoji: "\uD83C\uDDF2\uD83C\uDDFD", name: "Mexico" },
      { emoji: "\uD83C\uDDE6\uD83C\uDDFA", name: "Australia" },
      { emoji: "\uD83C\uDDF3\uD83C\uDDFF", name: "New Zealand" },
      { emoji: "\uD83C\uDDEE\uD83C\uDDF3", name: "India" },
      { emoji: "\uD83C\uDDFF\uD83C\uDDE6", name: "South Africa" },
      { emoji: "\uD83C\uDDEA\uD83C\uDDEC", name: "Egypt" },
      { emoji: "\uD83C\uDDF3\uD83C\uDDEC", name: "Nigeria" },
      { emoji: "\uD83C\uDDE8\uD83C\uDDED", name: "Switzerland" },
      { emoji: "\uD83C\uDDE6\uD83C\uDDF9", name: "Austria" },
      { emoji: "\uD83C\uDDE7\uD83C\uDDEA", name: "Belgium" },
      { emoji: "\uD83C\uDDEE\uD83C\uDDEA", name: "Ireland" },
      { emoji: "\uD83C\uDDEC\uD83C\uDDF7", name: "Greece" }
    ]
  }
];

// ../app/src/shared/emoji.ts
var TWEMOJI_BASE = "https://cdn.jsdelivr.net/gh/jdecked/twemoji@latest/assets/svg";
var EMOJICDN_BASE = "https://emojicdn.elk.sh";
var EXTENDED_PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
var EMOJI_PRESENTATION = /\p{Emoji_Presentation}/u;
var EMOJI_COMPONENT_ONLY = /^\p{Emoji_Component}$/u;
var REGIONAL_INDICATOR = /\p{Regional_Indicator}/u;
var REGIONAL_PAIR = /^\p{Regional_Indicator}{2}$/u;
var EMOJI_MODIFIER = /\p{Emoji_Modifier}/u;
var KEYCAP = /^[0-9#*]\uFE0F?\u20E3$/u;
var WHITESPACE = /^\s+$/u;
var EMOJI_VARIATION = "️";
var TEXT_VARIATION = "︎";
var ZERO_WIDTH_JOINER = "‍";
function createSegmenter() {
  try {
    return new Intl.Segmenter(undefined, { granularity: "grapheme" });
  } catch {
    return null;
  }
}
var SEGMENTER = createSegmenter();
function codePointAt(text, index) {
  const point = text.codePointAt(index);
  return point === undefined ? "" : String.fromCodePoint(point);
}
function* fallbackGraphemes(text) {
  let index = 0;
  while (index < text.length) {
    const start = index;
    const first = codePointAt(text, index);
    index += first.length;
    if (REGIONAL_INDICATOR.test(first)) {
      const second = codePointAt(text, index);
      if (second && REGIONAL_INDICATOR.test(second))
        index += second.length;
      yield text.slice(start, index);
      continue;
    }
    if (/^[0-9#*]$/u.test(first)) {
      if (text[index] === EMOJI_VARIATION)
        index += 1;
      if (text[index] === "⃣") {
        index += 1;
        yield text.slice(start, index);
        continue;
      }
      index = start + first.length;
      yield first;
      continue;
    }
    if (EXTENDED_PICTOGRAPHIC.test(first)) {
      if (text[index] === EMOJI_VARIATION || text[index] === TEXT_VARIATION)
        index += 1;
      const modifier = codePointAt(text, index);
      if (modifier && EMOJI_MODIFIER.test(modifier))
        index += modifier.length;
      while (index < text.length) {
        const point = text.codePointAt(index);
        if (point === undefined || point < 917536 || point > 917631)
          break;
        index += codePointAt(text, index).length;
      }
      while (text[index] === ZERO_WIDTH_JOINER) {
        const next = codePointAt(text, index + 1);
        if (!next || !EXTENDED_PICTOGRAPHIC.test(next))
          break;
        index += 1 + next.length;
        if (text[index] === EMOJI_VARIATION || text[index] === TEXT_VARIATION)
          index += 1;
        const nextModifier = codePointAt(text, index);
        if (nextModifier && EMOJI_MODIFIER.test(nextModifier))
          index += nextModifier.length;
      }
      yield text.slice(start, index);
      continue;
    }
    yield first;
  }
}
function* graphemes(text) {
  if (SEGMENTER) {
    for (const segment of SEGMENTER.segment(text))
      yield segment.segment;
    return;
  }
  yield* fallbackGraphemes(text);
}
function isEmojiCluster(cluster) {
  if (!cluster)
    return false;
  if (REGIONAL_PAIR.test(cluster))
    return true;
  if (KEYCAP.test(cluster))
    return true;
  if (cluster.includes(TEXT_VARIATION) && !cluster.includes(EMOJI_VARIATION))
    return false;
  if (EXTENDED_PICTOGRAPHIC.test(cluster))
    return true;
  if (!EMOJI_PRESENTATION.test(cluster))
    return false;
  return !EMOJI_COMPONENT_ONLY.test(cluster);
}
function splitEmoji(text, set) {
  if (!text)
    return [];
  const parts = [];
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
function resolveSet(set) {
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
var TWEMOJI_LEGACY_NAMES = {
  "\uD83D\uDC41‍\uD83D\uDDE8": "1f441-200d-1f5e8"
};
function twemojiFileName(emoji) {
  const plain = emoji.replace(/\uFE0F|\uFE0E/g, "");
  const legacy = TWEMOJI_LEGACY_NAMES[plain];
  if (legacy)
    return legacy;
  const points = [];
  for (const char of emoji) {
    const point = char.codePointAt(0);
    if (point !== undefined && point !== 65038)
      points.push(point);
  }
  const hasJoiners = points.includes(8205);
  const filtered = hasJoiners ? points : points.filter((point) => point !== 65039);
  return filtered.map((point) => point.toString(16)).join("-");
}
function emojiUrl(emoji, set) {
  const raw = emoji.trim();
  if (!raw)
    return "";
  const style = resolveSet(set);
  if (style === "twemoji") {
    return `${TWEMOJI_BASE}/${twemojiFileName(raw)}.svg`;
  }
  return `${EMOJICDN_BASE}/${encodeURIComponent(raw)}?style=${style}`;
}
function isEmojiOnly(text) {
  if (!text.trim())
    return false;
  let sawEmoji = false;
  for (const cluster of graphemes(text)) {
    if (WHITESPACE.test(cluster))
      continue;
    if (!isEmojiCluster(cluster))
      return false;
    sawEmoji = true;
  }
  return sawEmoji;
}
var EMOJI_CATEGORIES = EMOJI_CATALOG.map((category) => ({
  id: category.id,
  label: category.label,
  emojis: category.emojis.map((entry) => entry.emoji)
}));
var SEARCH_ITEMS = (() => {
  const items = [];
  for (const category of EMOJI_CATALOG) {
    for (const entry of category.emojis) {
      const name = entry.name.toLowerCase().replace(/[-_]+/g, " ");
      items.push({
        emoji: entry.emoji,
        name,
        terms: `${name} ${category.id} ${category.label.toLowerCase()}`,
        order: items.length
      });
    }
  }
  return items;
})();
function stripVariation(emoji) {
  return emoji.replace(/\uFE0F/g, "");
}
function normalizeQuery(query) {
  return query.trim().toLowerCase().replace(/^:+/, "").replace(/:+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
}
function scoreItem(item, query) {
  if (item.emoji === query || stripVariation(item.emoji) === stripVariation(query))
    return 4;
  if (item.name === query)
    return 3;
  if (item.name.startsWith(query))
    return 2;
  const tokens = query.split(" ");
  const words = item.name.split(" ");
  if (tokens.every((token) => words.some((word) => word.startsWith(token))))
    return 2;
  if (item.name.includes(query))
    return 1;
  if (item.terms.includes(query))
    return 1;
  if (tokens.every((token) => item.terms.includes(token)))
    return 1;
  return 0;
}
function searchEmoji(query) {
  const normalized = normalizeQuery(query);
  const ranked = [];
  for (const item of SEARCH_ITEMS) {
    const score = normalized ? scoreItem(item, normalized) : 0;
    if (!normalized || score > 0)
      ranked.push({ item, score });
  }
  ranked.sort((a, b) => b.score - a.score || a.item.order - b.item.order);
  const seen = new Set;
  const result = [];
  for (const { item } of ranked) {
    if (seen.has(item.emoji))
      continue;
    seen.add(item.emoji);
    result.push(item.emoji);
  }
  return result;
}

// src/content.ts
var DEFAULT_APP = "http://localhost:3124";
var RESERVED = new Set([
  "directory",
  "settings",
  "subscriptions",
  "inventory",
  "wallet",
  "drops",
  "friends",
  "search",
  "videos",
  "downloads",
  "jobs",
  "turbo",
  "prime",
  "store",
  "p",
  "signup",
  "login",
  "logout",
  "following",
  "browse",
  "broadcast",
  "dashboard"
]);
var appUrl = DEFAULT_APP;
var channel = currentChannel();
var currentRoomId = "";
var host = null;
var shadow = null;
var panel = null;
var launcher = null;
var listEl = null;
var statusEl = null;
var pillEl = null;
var loginBar = null;
var loginInput = null;
var clientInput = null;
var deviceCodeEl = null;
var devicePort = null;
var clientId = "";
var dockChat = false;
var nativeHost = false;
var lastNativeChannel = "";
var panelOpen = false;
var dockedArea = null;
var dockObserver = null;
var layoutRaf = 0;
var ctxEl = null;
var ctxMessage = null;
var account = null;
var loginError = null;
var composerInput = null;
var sendButton = null;
var pickerEl = null;
var pickerInput = null;
var pickerBody = null;
var pickerQuery = "";
var pickerMode = "emotes";
var emotes = [];
var replyTo = null;
var replyBar = null;
var replyText = null;
var mentionPop = null;
var mentionList = [];
var mention = null;
var mentionIndex = 0;
var registry = new Map;
var badges = {};
var messages = [];
var seen = new Set;
var loadToken = 0;
var token = "";
var memoryToken = "";
var port = null;
var liveState = "idle";
function currentChannel() {
  const match = location.pathname.match(/^\/([A-Za-z0-9_]{2,25})\/?$/);
  if (!match)
    return null;
  const login = match[1].toLowerCase();
  return RESERVED.has(login) ? null : login;
}
function storageGet() {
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
function getSessionToken() {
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
function setSessionToken(value) {
  memoryToken = value;
  try {
    chrome.runtime.sendMessage({ type: "freerino:token:set", token: value }, () => {});
  } catch {}
}
function notifyNative(value) {
  if (!nativeHost || !value || value === lastNativeChannel)
    return;
  lastNativeChannel = value;
  try {
    chrome.runtime.sendMessage({ type: "freerino:native", action: "watching", channel: value }, () => {
      chrome.runtime.lastError;
    });
  } catch {}
}
function styles() {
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
function ensureHost() {
  if (host?.isConnected)
    return;
  host = document.getElementById("freerino-extension-host");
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
function buildLauncher() {
  ensureHost();
  if (!shadow || launcher)
    return;
  launcher = document.createElement("button");
  launcher.className = "launcher";
  launcher.textContent = "f";
  launcher.title = "freerino";
  launcher.setAttribute("aria-label", "Открыть freerino");
  launcher.addEventListener("click", () => void openPanel());
  shadow.appendChild(launcher);
}
function setPill(text, kind = "") {
  if (!pillEl)
    return;
  pillEl.textContent = text;
  pillEl.className = `pill${kind ? ` ${kind}` : ""}`;
}
function setStatus(text) {
  if (statusEl)
    statusEl.textContent = text;
}
function setLiveEnabled(enabled) {
  if (composerInput) {
    composerInput.disabled = !enabled;
    composerInput.placeholder = enabled ? `Написать в #${channel ?? ""}…` : "Войдите по токену, чтобы писать…";
  }
  if (sendButton)
    sendButton.disabled = !enabled;
}
function setReply(message) {
  replyTo = message;
  if (replyBar)
    replyBar.classList.add("open");
  if (replyText)
    replyText.textContent = `@${message.user.login}`;
  composerInput?.focus();
}
function cancelReply() {
  replyTo = null;
  replyBar?.classList.remove("open");
}
function hideMention() {
  mention = null;
  mentionList = [];
  mentionPop?.classList.remove("open");
}
function updateMention(value, caret) {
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
function renderMention() {
  if (!mentionPop)
    return;
  const query = mention?.query.toLowerCase() ?? "";
  const seen = new Set;
  const list = [];
  for (let i = messages.length - 1;i >= 0 && list.length < 8; i--) {
    const message = messages[i];
    const login = message.user.login;
    if (seen.has(login))
      continue;
    if (query && !login.startsWith(query) && !message.user.displayName.toLowerCase().startsWith(query))
      continue;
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
function insertMention(login) {
  if (!mention || !composerInput)
    return;
  const start = mention.start;
  const value = composerInput.value;
  const next = `${value.slice(0, start)}@${login} ${value.slice(mention.end)}`;
  composerInput.value = next;
  hideMention();
  composerInput.focus();
  try {
    composerInput.setSelectionRange(start + login.length + 2, start + login.length + 2);
  } catch {}
}
function hidePicker() {
  pickerEl?.classList.remove("open");
  pickerQuery = "";
  if (pickerInput)
    pickerInput.value = "";
}
function togglePicker() {
  if (!pickerEl)
    return;
  if (pickerEl.classList.contains("open")) {
    hidePicker();
    return;
  }
  pickerEl.classList.add("open");
  renderPicker();
  pickerInput?.focus();
}
function renderPicker() {
  if (!pickerBody)
    return;
  pickerBody.replaceChildren();
  const query = pickerQuery.trim();
  if (pickerMode === "emoji") {
    const groups = query ? [{ id: "search", label: "Поиск", emojis: searchEmoji(query) }] : EMOJI_CATEGORIES;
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
  const list = emotes.filter((emote) => !lower || emote.code.toLowerCase().includes(lower)).sort((a, b) => a.code.localeCompare(b.code)).slice(0, 400);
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
    if (!url)
      continue;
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
function insertEmote(code) {
  const input = composerInput;
  if (!input)
    return;
  const base = input.value;
  const start = input.selectionStart ?? base.length;
  const end = input.selectionEnd ?? base.length;
  const next = `${base.slice(0, start)}${code} ${base.slice(end)}`;
  input.value = next;
  input.focus();
  const position = start + code.length + 1;
  try {
    input.setSelectionRange(position, position);
  } catch {}
}
function buildPanel() {
  ensureHost();
  if (!shadow || panel)
    return;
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
  listEl = panel.querySelector(".list");
  statusEl = panel.querySelector(".state");
  pillEl = panel.querySelector(".pill");
  loginBar = panel.querySelector(".loginbar");
  loginInput = panel.querySelector(".login-input");
  clientInput = panel.querySelector(".client-input");
  deviceCodeEl = panel.querySelector(".device-code");
  loginError = panel.querySelector(".loginerr");
  if (clientInput)
    clientInput.value = clientId;
  composerInput = panel.querySelector(".composer-input");
  sendButton = panel.querySelector(".send");
  pickerEl = panel.querySelector(".picker");
  pickerInput = panel.querySelector(".picker-input");
  pickerBody = panel.querySelector(".picker-body");
  replyBar = panel.querySelector(".replybar");
  replyText = panel.querySelector(".reply-name");
  mentionPop = panel.querySelector(".mention-pop");
  panel.querySelector(".close")?.addEventListener("click", closePanel);
  panel.querySelector(".open")?.addEventListener("click", openApp);
  panel.querySelector(".login-btn")?.addEventListener("click", login);
  panel.querySelector(".device-btn")?.addEventListener("click", deviceLogin);
  panel.querySelector(".emote-btn")?.addEventListener("click", togglePicker);
  panel.querySelector(".picker-close")?.addEventListener("click", hidePicker);
  for (const tab of panel.querySelectorAll(".picker-tab")) {
    tab.addEventListener("click", () => {
      pickerMode = tab.getAttribute("data-mode") === "emoji" ? "emoji" : "emotes";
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
    if (event.key === "Escape")
      hidePicker();
  });
  loginInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter")
      login();
  });
  clientInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter")
      deviceLogin();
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
    if (event.key === "Enter")
      send();
  });
  setLiveEnabled(false);
}
async function openPanel() {
  if (!channel)
    return;
  token = await getSessionToken();
  buildPanel();
  if (!panel)
    return;
  panelOpen = true;
  panel.style.display = "flex";
  if (launcher)
    launcher.style.display = "none";
  const name = panel.querySelector(".name");
  if (name)
    name.textContent = channel;
  if (loginBar)
    loginBar.style.display = token ? "none" : "flex";
  layoutHost();
  await load();
  if (token) {
    refreshAccount();
    connectLive();
  }
}
function closePanel() {
  panelOpen = false;
  if (panel)
    panel.style.display = "none";
  if (launcher)
    launcher.style.display = "block";
  hidePicker();
  hideMention();
  cancelReply();
  layoutHost();
  hideContext();
  disconnectLive();
  try {
    devicePort?.disconnect();
  } catch {}
  devicePort = null;
}
function openApp() {
  if (!channel)
    return;
  window.open(`${appUrl}/?channel=${encodeURIComponent(channel)}`, "_blank", "noopener,noreferrer");
}
function disconnectLive() {
  liveState = "idle";
  setLiveEnabled(false);
  try {
    port?.disconnect();
  } catch {}
  port = null;
}
function connectLive() {
  disconnectLive();
  if (!token || !channel)
    return;
  liveState = "connecting";
  setPill("подключение");
  setStatus("Подключаюсь к live-чату…");
  try {
    port = chrome.runtime.connect({ name: "freerino-live" });
    port.onMessage.addListener((message) => handleLive(message));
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
    setStatus(String(error.message || error));
  }
}
function handleLive(message) {
  if (message.type === "status") {
    if (message.state === "live") {
      liveState = "live";
      setPill("live", "live");
      setStatus(`Live · #${channel}`);
      setLiveEnabled(true);
      if (loginBar)
        loginBar.style.display = "none";
      if (loginError)
        loginError.textContent = "";
    } else if (message.state === "error") {
      liveState = "error";
      setPill("ошибка", "error");
      setStatus(message.message || "Ошибка входа");
      setLiveEnabled(false);
      if (loginBar)
        loginBar.style.display = "flex";
      if (loginError)
        loginError.textContent = message.message || "Проверь токен";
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
      flags: { ...message.message.flags, announcement: message.msgId === "announcement" }
    });
  } else if (message.type === "clearMessage") {
    const target = messages.find((item) => item.id === message.id);
    if (target)
      target.deleted = true;
    render();
  } else if (message.type === "clearChat") {
    if (!message.login && !message.userId) {
      messages = [];
      seen = new Set;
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
    if (message.state.slow)
      bits.push(`slow ${message.state.slow}s`);
    if (message.state.subsOnly)
      bits.push("subs");
    if (message.state.emoteOnly)
      bits.push("emotes");
    if (message.state.followersOnly)
      bits.push(`followers ${message.state.followersOnly}m`);
    if (message.state.r9k)
      bits.push("r9k");
    setStatus(bits.length ? `Режим: ${bits.join(" · ")}` : `Live · #${channel}`);
  } else if (message.type === "whisper") {
    setStatus(`@${message.message.user.login}: ${message.message.text.slice(0, 80)}`);
  } else if (message.type === "account") {
    if (!account) {
      account = { login: message.login, userId: message.userId, scopes: [] };
      refreshAccount();
    }
    setPill(`live @${message.login}`, "live");
  } else if (message.type === "error") {
    setStatus(message.message);
  }
}
function deviceLogin() {
  const id = clientInput?.value.trim() || clientId;
  if (!id) {
    if (loginError)
      loginError.textContent = "Укажи Twitch Client ID";
    return;
  }
  clientId = id;
  try {
    chrome.storage.sync.set({ clientId: id });
  } catch {}
  if (loginError)
    loginError.textContent = "";
  if (deviceCodeEl)
    deviceCodeEl.textContent = "Запрашиваю код…";
  try {
    devicePort?.disconnect();
    devicePort = chrome.runtime.connect({ name: "freerino-device" });
    devicePort.onMessage.addListener((message) => {
      if (message?.type === "device") {
        if (!deviceCodeEl)
          return;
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
            clientId: id
          };
        }
        if (loginBar)
          loginBar.style.display = "none";
        if (deviceCodeEl)
          deviceCodeEl.textContent = "";
        render();
        loadVisuals(currentRoomId, loadToken);
        connectLive();
      } else if (message?.type === "error") {
        if (loginError)
          loginError.textContent = message.message || "Ошибка входа";
        if (deviceCodeEl)
          deviceCodeEl.textContent = "";
      }
    });
    devicePort.postMessage({ type: "start", clientId: id });
  } catch (error) {
    if (loginError)
      loginError.textContent = String(error.message || error);
  }
}
function login() {
  const value = loginInput?.value.trim() ?? "";
  if (!value) {
    if (loginError)
      loginError.textContent = "Вставь токен";
    return;
  }
  token = value.replace(/^oauth:/i, "");
  setSessionToken(token);
  account = null;
  if (loginBar)
    loginBar.style.display = "none";
  if (loginError)
    loginError.textContent = "";
  render();
  refreshAccount().then(() => loadVisuals(currentRoomId, loadToken));
  connectLive();
}
function send() {
  const text = composerInput?.value.trim() ?? "";
  if (!text)
    return;
  if (!port || liveState !== "live") {
    setStatus("Нет live-подключения");
    return;
  }
  if (text.length > 500) {
    setStatus("Лимит Twitch — 500 символов");
    return;
  }
  port.postMessage({ type: "say", text, ...replyTo ? { replyTo: replyTo.id } : {} });
  if (composerInput)
    composerInput.value = "";
  cancelReply();
  hideMention();
  hidePicker();
  setStatus("Отправлено");
}
function sendRuntime(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response ?? { ok: false, error: "Нет ответа от расширения" });
      });
    } catch (error) {
      resolve({ ok: false, error: String(error.message || error) });
    }
  });
}
async function refreshAccount() {
  if (!token) {
    account = null;
    return;
  }
  await new Promise((resolve) => {
    let settled = false;
    let timer = 0;
    const done = () => {
      if (settled)
        return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    timer = setTimeout(done, 5000);
    try {
      chrome.runtime.sendMessage({ type: "freerino:validate", token }, (response) => {
        chrome.runtime.lastError;
        if (response?.ok && response.data) {
          account = {
            login: String(response.data.login || ""),
            userId: String(response.data.user_id || ""),
            scopes: Array.isArray(response.data.scopes) ? response.data.scopes : [],
            clientId: String(response.data.client_id || "")
          };
          if (listEl)
            render();
        }
        done();
      });
    } catch {
      done();
    }
  });
}
function fitsDock(rect) {
  if (rect.width < 260 || rect.height < 240)
    return false;
  const viewportWidth = window.innerWidth || 1024;
  const viewportHeight = window.innerHeight || 768;
  if (rect.left < 0 || rect.left > viewportWidth - 120)
    return false;
  if (rect.right <= 0 || rect.top < 0 || rect.top > viewportHeight - 40)
    return false;
  return true;
}
function findChatArea() {
  const selectors = [
    '[data-test-selector="chat-room-component-layout"]',
    '[data-test-selector="chat-room-component"]',
    "#live-page-chat",
    ".chat-shell",
    '[data-test-selector="chat-shell"]',
    'section[aria-label="Chat"]'
  ];
  for (const selector of selectors) {
    const element = document.querySelector(selector);
    if (!element || element === document.body || host && element.contains(host))
      continue;
    const rect = element.getBoundingClientRect();
    if (fitsDock(rect))
      return element;
  }
  const input = document.querySelector('[data-a-target="chat-input"], [data-test-selector="chat-input"]');
  let node = input?.parentElement ?? null;
  for (let depth = 0;depth < 8 && node; depth++) {
    if (node === document.body || host && node.contains(host))
      break;
    const rect = node.getBoundingClientRect();
    if (fitsDock(rect) && rect.width <= 760)
      return node;
    node = node.parentElement;
  }
  return null;
}
function setDockedArea(next) {
  if (dockedArea === next)
    return;
  if (dockObserver) {
    dockObserver.disconnect();
    dockObserver = null;
  }
  if (dockedArea) {
    dockedArea.inert = false;
    dockedArea.removeAttribute("aria-hidden");
  }
  dockedArea = next;
  if (next) {
    next.inert = true;
    next.setAttribute("aria-hidden", "true");
    if (typeof ResizeObserver !== "undefined") {
      dockObserver = new ResizeObserver(() => scheduleLayout());
      dockObserver.observe(next);
    }
  }
}
function layoutHost() {
  if (!host)
    return;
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
function scheduleLayout() {
  if (layoutRaf)
    return;
  layoutRaf = window.requestAnimationFrame(() => {
    layoutRaf = 0;
    layoutHost();
  });
}
function buildContextMenu() {
  if (!shadow || ctxEl)
    return;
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
    const button = event.target.closest("button[data-act]");
    if (!button || !ctxMessage)
      return;
    const action = button.getAttribute("data-act") || "";
    const message = ctxMessage;
    hideContext();
    moderate(action, message);
  });
  document.addEventListener("click", (event) => {
    if (!ctxEl?.classList.contains("open"))
      return;
    if (event.composedPath().includes(ctxEl))
      return;
    hideContext();
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape")
      hideContext();
  });
  window.addEventListener("blur", hideContext);
}
function showContext(message, x, y) {
  buildContextMenu();
  if (!ctxEl)
    return;
  ctxMessage = message;
  const title = ctxEl.querySelector(".ctx-title");
  if (title)
    title.textContent = `@${message.user.displayName}`;
  ctxEl.classList.add("open");
  const rect = ctxEl.getBoundingClientRect();
  const width = rect.width || 210;
  const height = rect.height || 130;
  const left = Math.max(8, Math.min(x, (window.innerWidth || 1024) - width - 8));
  const top = Math.max(8, Math.min(y, (window.innerHeight || 768) - height - 8));
  ctxEl.style.left = `${left}px`;
  ctxEl.style.top = `${top}px`;
}
function hideContext() {
  ctxEl?.classList.remove("open");
  ctxMessage = null;
}
async function moderate(action, message) {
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
    const ids = messages.filter((item) => item.user.login === message.user.login).map((item) => item.id).slice(-50);
    if (ids.length === 0) {
      setStatus("Нет загруженных сообщений для purge");
      return;
    }
    if (!account?.userId || !account.clientId && !clientId)
      await refreshAccount();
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
      token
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
      if (value === null)
        return;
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
  if (!account?.userId || !account.clientId && !clientId)
    await refreshAccount();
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
    if (!ok)
      return;
  }
  const labels = {
    delete: "Удаляю сообщение…",
    timeout: "Даю таймаут…",
    ban: "Баню…",
    unban: "Разбаниваю…"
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
    token
  });
  if (!response?.ok) {
    const hint = response?.status === 401 || response?.status === 403 ? "Нужны права модератора и scope moderator:manage:banned_users / moderator:manage:chat_messages" : response?.error || "Twitch отклонил действие";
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
function fetchJson(path, timeoutMs = 9000, init) {
  const url = `${appUrl}${path}`;
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage({ type: "freerino:fetch", url, timeout: timeoutMs, ...init ?? {} }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (response?.ok)
          resolve(response.data);
        else
          reject(new Error(response?.error || `HTTP ${response?.status}`));
      });
    } catch (error) {
      fetch(url, { ...init ?? {}, signal: AbortSignal.timeout(timeoutMs) }).then((res) => res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))).then(resolve, reject);
    }
  });
}
async function load() {
  if (!channel || !listEl)
    return;
  const current = ++loadToken;
  messages = [];
  seen = new Set;
  listEl.replaceChildren();
  setPill("загрузка");
  setStatus("Загружаю историю…");
  try {
    const history = await fetchJson(`/api/history?channel=${encodeURIComponent(channel)}`);
    const raw = Array.isArray(history?.messages) ? history.messages : [];
    const parsed = [];
    for (const line of raw) {
      const irc = parseIrcLine(line);
      if (!irc)
        continue;
      const message = parsePrivmsg(irc);
      if (message)
        parsed.push(message);
    }
    parsed.sort((a, b) => a.timestamp - b.timestamp);
    if (current !== loadToken)
      return;
    messages = parsed;
    seen = new Set(parsed.map((message) => message.id));
    render();
    setPill(history?.cached ? "кэш" : "история");
    setStatus(`${parsed.length} сообщений${history?.cached ? " · кэш" : ""}`);
    const roomId = parsed.find((message) => message.channelId)?.channelId;
    currentRoomId = roomId ?? "";
    loadVisuals(roomId, current);
  } catch (error) {
    if (current !== loadToken)
      return;
    listEl.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "Не удалось загрузить историю. Запусти freerino: bun run dev в app.";
    listEl.appendChild(empty);
    setPill("ошибка", "error");
    setStatus("Сервер недоступен");
  }
}
async function loadVisuals(roomId, current) {
  const [emoteData, badgeData] = await Promise.all([
    fetchJson(`/api/emotes?channelId=${encodeURIComponent(roomId ?? "")}`).catch(() => ({ emotes: [] })),
    fetchJson(`/api/badges?channel=${encodeURIComponent(channel ?? "")}`).catch(() => ({ badges: {} }))
  ]);
  if (current !== loadToken)
    return;
  const list = Array.isArray(emoteData?.emotes) ? [...emoteData.emotes] : [];
  const helixClientId = account?.clientId || clientId;
  if (token && helixClientId) {
    try {
      const twitchData = await fetchJson("/api/twitch-emotes", 12000, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, clientId: helixClientId, channelId: roomId ?? "" })
      });
      if (Array.isArray(twitchData?.emotes)) {
        const seen = new Set(list.map((emote) => emote.code));
        for (const emote of twitchData.emotes) {
          if (seen.has(emote.code))
            continue;
          seen.add(emote.code);
          list.push(emote);
        }
      }
    } catch {}
  }
  if (current !== loadToken)
    return;
  registry = buildRegistry(list);
  emotes = Array.from(registry.values());
  badges = badgeData?.badges ?? {};
  render();
  if (pickerEl?.classList.contains("open"))
    renderPicker();
}
function appendText(parent, text) {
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
        if (img.dataset.fallback)
          return;
        img.dataset.fallback = "1";
        img.src = emojiUrl(piece.emoji, "twemoji");
      });
      parent.appendChild(img);
    } else {
      parent.appendChild(document.createTextNode(piece.text));
    }
  }
}
function makeRow(message) {
  const row = document.createElement("div");
  row.className = "msg";
  if (message.deleted)
    row.classList.add("deleted");
  if (message.system)
    row.classList.add("system");
  if (isEmojiOnly(message.text))
    row.classList.add("emoji-only");
  const time = document.createElement("span");
  time.className = "time";
  time.textContent = new Date(message.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  row.appendChild(time);
  if (message.replyTo) {
    const context = document.createElement("span");
    context.className = "replyctx";
    context.textContent = `↪ @${message.replyTo.login || "reply"}`;
    if (message.replyTo.text)
      context.title = message.replyTo.text;
    row.appendChild(context);
  }
  if (account?.login) {
    const tokens = message.text.toLowerCase().split(/[^a-z0-9_]+/);
    if (tokens.includes(account.login.toLowerCase()))
      row.classList.add("mention");
  }
  for (const badge of message.user.badges) {
    const src = badgeImage(badges, badge);
    if (!src)
      continue;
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
      if (!url)
        continue;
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
function render() {
  if (!listEl)
    return;
  listEl.replaceChildren();
  if (messages.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "В канале пока нет сообщений.";
    listEl.appendChild(empty);
    return;
  }
  for (const message of messages.slice(-150))
    listEl.appendChild(makeRow(message));
  listEl.scrollTop = listEl.scrollHeight;
}
function appendMessage(message) {
  if (seen.has(message.id))
    return;
  seen.add(message.id);
  messages.push(message);
  if (messages.length > 1000)
    messages.shift();
  if (!listEl)
    return;
  if (listEl.querySelector(".empty"))
    listEl.replaceChildren();
  listEl.appendChild(makeRow(message));
  while (listEl.children.length > 300)
    listEl.firstElementChild?.remove();
  listEl.scrollTop = listEl.scrollHeight;
}
function sync() {
  const next = currentChannel();
  if (!next) {
    if (host)
      host.style.display = "none";
    setDockedArea(null);
    if (liveState !== "idle")
      disconnectLive();
    return;
  }
  if (host)
    host.style.display = "block";
  if (!host?.isConnected)
    ensureHost();
  if (!launcher)
    buildLauncher();
  layoutHost();
  if (next === channel)
    return;
  channel = next;
  lastNativeChannel = "";
  notifyNative(next);
  cancelReply();
  hideMention();
  const name = panel?.querySelector(".name");
  if (name)
    name.textContent = next;
  if (panel && panelOpen) {
    disconnectLive();
    load().then(() => {
      if (token)
        connectLive();
    });
  }
}
storageGet().then(() => {
  buildLauncher();
  if (channel)
    notifyNative(channel);
});
try {
  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area !== "sync")
      return;
    if (changes.dockChat)
      dockChat = changes.dockChat.newValue === true;
    if (changes.nativeHost) {
      nativeHost = changes.nativeHost.newValue === true;
      lastNativeChannel = "";
      if (channel)
        notifyNative(channel);
    }
    if (changes.clientId)
      clientId = String(changes.clientId.newValue || "");
    if (changes.appUrl)
      appUrl = String(changes.appUrl.newValue || DEFAULT_APP).replace(/\/+$/, "");
    layoutHost();
  });
} catch {}
window.addEventListener("resize", scheduleLayout);
document.addEventListener("scroll", scheduleLayout, true);
setInterval(sync, 1500);
