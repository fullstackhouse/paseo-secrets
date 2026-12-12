import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Env var holding the agent's pass. No KEY/SECRET/TOKEN in the name: Codex strips those from its shells. */
export const PASS_ENV = "PASEO_VAULT_PASS";

// Runs as `secret get <ref>` in the agent's shell. Prints the value with no trailing newline, so `secret-tool store`
// and friends keep it byte for byte. Errors go to stderr and never include the value.
const SCRIPT = String.raw`
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const [verb, ref] = process.argv.slice(2);
const fail = (message) => { process.stderr.write("secret: " + message + "\n"); process.exit(1); };
if (verb !== "get" || !ref) fail("usage: secret get <name>");
const pass = process.env.${PASS_ENV};
if (!pass) fail("${PASS_ENV} is not set. Run this from a Paseo agent's shell; a session opened before the Secrets plugin started needs a new prompt first.");
let port;
try {
  ({ port } = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "server.json"), "utf8")));
} catch {
  fail("the Secrets plugin is not running on this host");
}
let res;
try {
  res = await fetch("http://127.0.0.1:" + port + "/read", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pass, ref }),
  });
} catch {
  fail("the Secrets plugin is not running on this host");
}
const json = await res.json().catch(() => ({}));
if (!res.ok) fail(json.error ?? "read failed (" + res.status + ")");
process.stdout.write(json.value);
`;

/**
 * Writes the `secret` command into the plugin's data dir. It runs on the Node the plugin runs on (Paseo's Electron
 * helper in the desktop app), so the agent's machine needs no Node of its own. Returns the command to run.
 */
export function installCommand(dir: string, nodePath: string = process.execPath, platform: NodeJS.Platform = process.platform): string {
  const script = join(dir, "secret.mjs");
  writeFileSync(script, SCRIPT);
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  if (platform === "win32") {
    const command = join(bin, "secret.cmd");
    writeFileSync(command, `@echo off\r\nsetlocal\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${nodePath}" "${script}" %*\r\n`);
    return `"${command}"`;
  }
  const command = join(bin, "secret");
  writeFileSync(command, `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec ${shellQuote(nodePath)} ${shellQuote(script)} "$@"\n`);
  chmodSync(command, 0o755);
  return /^[\w./-]+$/.test(command) ? command : shellQuote(command);
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}
