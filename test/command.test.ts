import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installCommand, PASS_ENV } from "../server/command";
import { listen } from "../server/listener";
import { Vault } from "../server/vault";

const VALUE = "s3cret-value-with spaces & 'quotes'";

function run(command: string, args: string[], env: Record<string, string | undefined>) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile(command, args, { env: { PATH: process.env.PATH, ...env } }, (error, stdout, stderr) => {
      resolve({ code: error ? Number((error as { code?: number }).code ?? 1) : 0, stdout, stderr });
    });
  });
}

describe("secret command", () => {
  let dir: string;
  let server: Server;
  let vault: Vault;
  let command: string;
  const logged: string[] = [];

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "paseo-secrets-"));
    vault = new Vault();
    command = installCommand(dir);
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(" ")));
    }
    server = await listen(dir, vault);
  });
  afterEach(() => {
    server.close();
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
    logged.length = 0;
  });

  it.skipIf(process.platform === "win32")("prints the agent's secret byte for byte, with no newline", async () => {
    vault.put("agent-a", "ha-token", "token", VALUE);
    const result = await run(command, ["get", "ha-token"], { [PASS_ENV]: vault.passFor("agent-a") });
    expect(result).toEqual({ code: 0, stdout: VALUE, stderr: "" });
    expect(statSync(join(dir, "server.json")).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(dir, "server.json"), "utf8")).not.toContain(vault.passFor("agent-a"));
  });

  it.skipIf(process.platform === "win32")("refuses without the agent's pass and never echoes the value", async () => {
    vault.put("agent-a", "ha-token", "token", VALUE);
    const missing = await run(command, ["get", "ha-token"], {});
    expect(missing.code).toBe(1);
    expect(missing.stderr).toContain(PASS_ENV);
    const other = await run(command, ["get", "ha-token"], { [PASS_ENV]: vault.passFor("agent-b") });
    expect(other.code).toBe(1);
    expect(other.stdout).toBe("");
    expect(other.stderr).toContain("secret_request");
    for (const output of [missing, other]) expect(output.stdout + output.stderr).not.toContain(VALUE);
  });

  it.skipIf(process.platform === "win32")("says the plugin is not running when nothing listens", async () => {
    vault.put("agent-a", "ha-token", "token", VALUE);
    server.close();
    await new Promise((resolve) => server.once("close", resolve));
    const result = await run(command, ["get", "ha-token"], { [PASS_ENV]: vault.passFor("agent-a") });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("not running");
  });

  it("never logs a value or a pass", async () => {
    vault.put("agent-a", "ha-token", "token", VALUE);
    const pass = vault.passFor("agent-a");
    const port = JSON.parse(readFileSync(join(dir, "server.json"), "utf8")).port;
    for (const body of [{ pass, ref: "ha-token" }, { pass: "wrong", ref: "ha-token" }, "{not json"]) {
      await fetch(`http://127.0.0.1:${port}/read`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
    }
    expect(logged.join("\n")).not.toContain(VALUE);
    expect(logged.join("\n")).not.toContain(pass);
  });

  it("writes a Windows command that runs the script on the plugin's Node", () => {
    const winDir = mkdtempSync(join(tmpdir(), "paseo-secrets-win-"));
    try {
      const winCommand = installCommand(winDir, "C:\\Paseo\\Paseo Helper.exe", "win32");
      expect(winCommand).toBe(`"${join(winDir, "bin", "secret.cmd")}"`);
      const body = readFileSync(join(winDir, "bin", "secret.cmd"), "utf8");
      expect(body).toContain("set ELECTRON_RUN_AS_NODE=1");
      expect(body).toContain('"C:\\Paseo\\Paseo Helper.exe"');
    } finally {
      rmSync(winDir, { recursive: true, force: true });
    }
  });
});
