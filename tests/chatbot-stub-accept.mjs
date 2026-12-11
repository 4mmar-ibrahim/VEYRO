import { createServer } from "node:http";

const port = Number(process.env.VEYRO_TEST_CHATBOT_PORT ?? 45466);
let retryAttempts = 0;

createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== "/v1/chat") {
    response.writeHead(404).end();
    return;
  }
  let body = "";
  for await (const chunk of request) body += chunk;
  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    response.writeHead(400).end();
    return;
  }
  if (body.includes("TRIGGER_UPSTREAM_TIMEOUT") && retryAttempts++ % 2 === 0) {
    response.writeHead(503).end();
    return;
  }
  const reply = payload.locale === "ar"
    ? "توجيه تشخيصي تجريبي عبر الخادم"
    : "Stub diagnostic guidance.";
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ reply, probableCauses: ["Ignition coils"] }));
}).listen(port, "127.0.0.1", () => {
  console.log("Chatbot fixture listening on port " + port);
});
