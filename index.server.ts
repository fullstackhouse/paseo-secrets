import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { PaseoApi } from "@getpaseo/client";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { attachSecret, attachmentText, declineSecret, provideSecret } from "./shared/secrets";
import { installCommand, PASS_ENV } from "./server/command";
import { listen } from "./server/listener";
import { paseoRequestHost, SecretRequests } from "./server/requests";
import { Vault } from "./server/vault";

const SWEEP_EVERY_MS = 60 * 60 * 1000;

export default function contribute(server: PluginServerContext) {
  // `paths` is FSH-only until the npm SDK has it; older hosts fall back to the conventional plugin-data dir.
  const { paths } = server as PluginServerContext & { paths?: { data: string } };
  const dir = paths?.data ?? join(process.env.PASEO_HOME ?? join(homedir(), ".paseo"), "plugin-data", "secrets");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const command = installCommand(dir);
  const vault = new Vault();
  // The daemon session behind `paseo` lives as long as this subprocess; any hook or handler hands it over.
  let paseo: PaseoApi | null = null;
  const requests = new SecretRequests(
    vault,
    paseoRequestHost(() => {
      if (!paseo) throw new Error("No daemon session yet");
      return paseo;
    }),
    command,
    undefined,
    (api) => {
      paseo = api;
    },
  );
  const tool = requests.tool();

  server.addHook("agent.open.before", async ({ request }, { paseo: api }) => {
    paseo = api;
    if (request.purpose !== "interactive") return undefined;
    return {
      ...request,
      env: { ...request.env, [PASS_ENV]: vault.passFor(request.agentId), PASEO_VAULT_CMD: command },
      tools: [...request.tools, tool],
    };
  });
  server.addHook("agent.archive.after", async ({ agent }, { paseo: api }) => {
    paseo = api;
    requests.forget(agent.id);
    vault.forget(agent.id);
  });

  server.handle(provideSecret, async ({ agentId, requestId, value }, { paseo: api }) => {
    paseo = api;
    requests.provide(agentId, requestId, value);
    return { ok: true as const };
  });
  server.handle(declineSecret, async ({ agentId, requestId }, { paseo: api }) => {
    paseo = api;
    requests.decline(agentId, requestId);
    return { ok: true as const };
  });
  server.handle(attachSecret, async ({ name, type, value, agentId }) => {
    const ref = vault.attach(name, type, value, agentId);
    return { text: attachmentText(command, ref, name, type) };
  });

  const listening = listen(dir, vault);
  // Deleting an agent without archiving it fires no hook, so drop agents the daemon no longer has, or has archived.
  const dropGone = async () => {
    if (!paseo) return;
    for (const agentId of vault.agentIds()) {
      const handle = paseo.agents.ref(agentId);
      const found = await handle.refresh().catch(() => true);
      if (!found || handle.archivedAt) {
        requests.forget(agentId);
        vault.forget(agentId);
      }
    }
  };
  const sweep = setInterval(() => {
    vault.sweep();
    void dropGone();
  }, SWEEP_EVERY_MS);
  return async () => {
    clearInterval(sweep);
    (await listening).close();
  };
}
