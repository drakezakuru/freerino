import { connectKickChat, resolveKickChannel } from "./kick.ts";

const slug = process.env.KICK_CHANNEL || "xqc";
const channel = await resolveKickChannel(slug);
console.log("channel", channel);

let count = 0;
const connection = await connectKickChat(
  slug,
  (message) => {
    count += 1;
    console.log("message", message.login, message.text.slice(0, 120));
    if (count >= 3) {
      connection.close();
      process.exit(0);
    }
  },
  (state, message) => console.log("status", state, message || ""),
);

setTimeout(() => {
  console.log("timeout", count);
  connection.close();
  process.exit(1);
}, 25_000);
