import { describe, expect, it, vi } from "vitest";
import type { AgentToolContext } from "@getpaseo/plugin/server";
import { SecretRequests, type RequestHost } from "../server/requests";
import { Vault } from "../server/vault";
import type { SecretRequestRow } from "../shared/secrets";

function setup({ showFails = false, waitMs = 5_000 } = {}) {
  const rows: SecretRequestRow[] = [];
  const host: RequestHost = {
    showRow: vi.fn(async (_agentId: string, row: SecretRequestRow) => {
      if (showFails) throw new Error("unknown rpc");
      rows.push(row);
    }),
    notify: vi.fn(async () => {}),
  };
  const vault = new Vault();
  const requests = new SecretRequests(vault, host, "/data/bin/secret", waitMs);
  const tool = requests.tool();
  const controller = new AbortController();
  const context = { agent: { id: "agent-a" }, signal: controller.signal } as unknown as AgentToolContext;
  // Paseo validates input before execute; parse here the same way so defaults apply.
  const call = (input: Record<string, unknown>) => tool.execute(tool.input.parse(input) as never, context);
  const waitForRow = async () => {
    await vi.waitFor(() => expect(rows.length).toBeGreaterThan(0));
    return rows[0]!;
  };
  return { rows, host, vault, requests, call, controller, waitForRow };
}

describe("secret_request", () => {
  it("shows a field, waits for the human, and tells the agent how to read it without the value", async () => {
    const { rows, vault, requests, call, waitForRow } = setup();
    const result = call({ name: "ha-token", type: "token", reason: "Push the dashboard" });
    const row = await waitForRow();
    expect(row).toMatchObject({ name: "ha-token", type: "token", reason: "Push the dashboard", state: "waiting" });
    requests.provide("agent-a", row.requestId, "s3cret");
    const { text, isError } = await result;
    expect(isError).toBeFalsy();
    expect(text).toContain("/data/bin/secret get ha-token");
    expect(text).not.toContain("s3cret");
    expect(rows.at(-1)).toMatchObject({ requestId: row.requestId, state: "provided" });
    expect(JSON.stringify(rows)).not.toContain("s3cret");
    expect(vault.read(vault.passFor("agent-a"), "ha-token")).toEqual({ ok: true, value: "s3cret" });
  });

  it("reports a decline as an error", async () => {
    const { rows, requests, call, waitForRow } = setup();
    const result = call({ name: "ha-token" });
    requests.decline("agent-a", (await waitForRow()).requestId);
    expect(await result).toMatchObject({ isError: true });
    expect(rows.at(-1)?.state).toBe("declined");
  });

  it("refuses an answer for another agent's request", async () => {
    const { requests, call, waitForRow } = setup();
    void call({ name: "ha-token" });
    const row = await waitForRow();
    expect(() => requests.provide("agent-b", row.requestId, "s3cret")).toThrow(/no longer waiting/);
  });

  it("expires when nobody answers, and when the call is cancelled", async () => {
    const short = setup({ waitMs: 20 });
    expect(await short.call({ name: "ha-token" })).toMatchObject({ isError: true });
    expect(short.rows.at(-1)?.state).toBe("expired");

    const cancelled = setup();
    const result = cancelled.call({ name: "ha-token" });
    await cancelled.waitForRow();
    cancelled.controller.abort();
    expect(await result).toMatchObject({ isError: true });
  });

  it("asks again for a name the agent already has, and replaces the value", async () => {
    const { vault, requests, call, waitForRow } = setup();
    vault.put("agent-a", "ha-token", "token", "wrong");
    const result = call({ name: "ha-token" });
    requests.provide("agent-a", (await waitForRow()).requestId, "right");
    expect((await result).isError).toBeFalsy();
    expect(vault.read(vault.passFor("agent-a"), "ha-token")).toEqual({ ok: true, value: "right" });
  });

  it("shows nothing when the call is already cancelled", async () => {
    const { host, call, controller } = setup();
    controller.abort();
    expect(await call({ name: "ha-token" })).toMatchObject({ isError: true });
    expect(host.showRow).not.toHaveBeenCalled();
  });

  it("points to the composer when the host can't show the field", async () => {
    const { call } = setup({ showFails: true });
    const { text, isError } = await call({ name: "ha-token" });
    expect(isError).toBe(true);
    expect(text).toContain("composer");
  });

  it("ends an archived agent's waiting requests", async () => {
    const { requests, call, waitForRow } = setup();
    const result = call({ name: "ha-token" });
    await waitForRow();
    requests.forget("agent-a");
    expect(await result).toMatchObject({ isError: true });
  });
});
