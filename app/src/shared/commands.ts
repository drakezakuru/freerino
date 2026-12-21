export interface CustomCommand {
  trigger: string;
  text: string;
}

export interface CommandContext {
  channelName: string;
  channelId?: string;
  streamTitle?: string;
  streamGame?: string;
  myName?: string;
  myId?: string;
  inputText: string;
}

export function parseCommands(raw: string): CustomCommand[] {
  const out: CustomCommand[] = [];
  const seen = new Set<string>();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const trigger = trimmed.slice(0, eq).trim();
    const text = trimmed.slice(eq + 1).trim();
    if (!trigger || !text || seen.has(trigger.toLowerCase())) continue;
    seen.add(trigger.toLowerCase());
    out.push({ trigger, text });
    if (out.length >= 200) break;
  }
  return out;
}

export function formatCommands(commands: CustomCommand[]): string {
  return commands.map((command) => `${command.trigger}=${command.text}`).join("\n");
}

export function findCommand(commands: CustomCommand[], input: string): CustomCommand | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  for (const command of commands) {
    const trigger = command.trigger.toLowerCase();
    if (lower === trigger || lower.startsWith(`${trigger} `)) return command;
  }
  return null;
}

export function expandCommand(command: CustomCommand, context: CommandContext): string {
  const args = context.inputText.trim().split(/\s+/).slice(1);
  let out = command.text;
  const replaces: Record<string, string> = {
    "{channel.name}": context.channelName,
    "{channel.id}": context.channelId ?? "",
    "{stream.title}": context.streamTitle ?? "",
    "{stream.game}": context.streamGame ?? "",
    "{my.name}": context.myName ?? "",
    "{my.id}": context.myId ?? "",
    "{input.text}": args.join(" "),
  };
  for (const [key, value] of Object.entries(replaces)) {
    out = out.split(key).join(value);
  }
  out = out.replace(/\{(\d+)\+\}/g, (_match, index) => args.slice(Number(index) - 1).join(" "));
  out = out.replace(/\{(\d+)\}/g, (_match, index) => args[Number(index) - 1] ?? "");
  return out;
}
