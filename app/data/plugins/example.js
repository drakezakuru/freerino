// freerino plugin example. Runs only when "Плагины" включены.
// API: api.onMessage((message, context) => message | null), api.log(...)
api.onMessage((message) => {
  if (message.text === "!ping") {
    message.text = "pong (example plugin)";
  }
  return message;
});
