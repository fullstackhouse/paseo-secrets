import { createServer, type Server } from "node:http";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Vault } from "./vault";

const MAX_BODY = 4096;

/**
 * Localhost endpoint the `secret` command reads from. It answers only `POST /read` with an agent's pass. Nothing it
 * handles is logged: a failure says what went wrong, never with the request in it.
 */
export async function listen(dir: string, vault: Vault): Promise<Server> {
  const server = createServer(async (req, res) => {
    const reply = (status: number, value: unknown) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(value));
    };
    if (req.method !== "POST" || req.url !== "/read") return reply(404, { error: "not found" });
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > MAX_BODY) return reply(413, { error: "request too large" });
    }
    let body: { pass?: unknown; ref?: unknown };
    try {
      body = JSON.parse(raw);
    } catch {
      return reply(400, { error: "bad request" });
    }
    if (typeof body.pass !== "string" || typeof body.ref !== "string") return reply(400, { error: "bad request" });
    const result = vault.read(body.pass, body.ref);
    if (!result.ok) return reply(result.status, { error: result.error });
    reply(200, { value: result.value });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("listener has no port");
  writeFileSync(join(dir, "server.json"), JSON.stringify({ port: address.port, pid: process.pid }), { mode: 0o600 });
  return server;
}
