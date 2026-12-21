/**
 * freerino native messaging host.
 * Chrome/Firefox speak: 4-byte little-endian length + UTF-8 JSON.
 * This host is a local bridge between the browser extension and the freerino app server.
 */
const APP = (process.env.FREERINO_APP_URL || "http://127.0.0.1:3124").replace(/\/+$/, "");

type Incoming = {
  id?: string | number;
  type?: string;
  channel?: string;
};

function send(payload: unknown): void {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length, 0);
  process.stdout.write(Buffer.concat([header, body]));
}

async function handle(message: Incoming): Promise<void> {
  const id = message.id;
  try {
    if (message.type === "ping") {
      send({ id, ok: true, pong: true, app: APP });
      return;
    }
    if (message.type === "watching") {
      const channel = String(message.channel || "").replace(/^#/, "").toLowerCase();
      if (!/^[a-z0-9_]{1,25}$/.test(channel)) {
        send({ id, ok: false, error: "bad channel" });
        return;
      }
      const res = await fetch(`${APP}/api/watching`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel }),
        signal: AbortSignal.timeout(5000),
      });
      const data = await res.json().catch(() => ({}));
      send({ id, ok: res.ok, data });
      return;
    }
    if (message.type === "get-state") {
      const res = await fetch(`${APP}/api/watching`, { signal: AbortSignal.timeout(5000) });
      const data = await res.json().catch(() => ({}));
      send({ id, ok: res.ok, data });
      return;
    }
    send({ id, ok: false, error: "unknown command" });
  } catch (error) {
    send({ id, ok: false, error: String((error as Error).message) });
  }
}

let buffer = Buffer.alloc(0);
process.stdin.on("data", (chunk: Buffer) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length >= 4) {
    const length = buffer.readUInt32LE(0);
    if (buffer.length < 4 + length) break;
    const body = buffer.subarray(4, 4 + length);
    buffer = buffer.subarray(4 + length);
    try {
      const message = JSON.parse(body.toString("utf8")) as Incoming;
      void handle(message);
    } catch (error) {
      send({ ok: false, error: `bad JSON: ${String(error)}` });
    }
  }
});
process.stdin.on("end", () => process.exit(0));
process.stderr.write(`[freerino-native] app=${APP}\n`);
