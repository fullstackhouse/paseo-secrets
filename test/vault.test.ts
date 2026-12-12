import { describe, expect, it } from "vitest";
import { UNCLAIMED_TTL_MS, Vault } from "../server/vault";

describe("Vault", () => {
  it("gives each agent one stable pass and reads only that agent's secrets", () => {
    const vault = new Vault();
    const a = vault.passFor("agent-a");
    expect(vault.passFor("agent-a")).toBe(a);
    const b = vault.passFor("agent-b");
    vault.put("agent-a", "ha-token", "token", "s3cret");
    expect(vault.read(a, "ha-token")).toEqual({ ok: true, value: "s3cret" });
    expect(vault.read(b, "ha-token")).toMatchObject({ ok: false, status: 404 });
    expect(vault.read("made-up", "ha-token")).toMatchObject({ ok: false, status: 401 });
  });

  it("drops a one-time code after one read", () => {
    const vault = new Vault();
    const pass = vault.passFor("agent-a");
    vault.put("agent-a", "gh-2fa", "otp", "123456");
    expect(vault.read(pass, "gh-2fa")).toEqual({ ok: true, value: "123456" });
    expect(vault.read(pass, "gh-2fa")).toMatchObject({ ok: false, status: 404 });
  });

  it("hands an attachment to the first agent that reads it, under its reference and its name", () => {
    const vault = new Vault();
    const a = vault.passFor("agent-a");
    const b = vault.passFor("agent-b");
    const ref = vault.attach("ha-token", "token", "s3cret");
    expect(ref).toMatch(/^ha-token\.[A-Za-z0-9]{12}$/);
    expect(vault.read(a, ref)).toEqual({ ok: true, value: "s3cret" });
    expect(vault.read(a, "ha-token")).toEqual({ ok: true, value: "s3cret" });
    expect(vault.read(b, ref)).toMatchObject({ ok: false, status: 404 });
  });

  it("claims an attached one-time code under its reference only, and drops it after one read", () => {
    const vault = new Vault();
    const pass = vault.passFor("agent-a");
    vault.put("agent-a", "gh-2fa", "password", "kept");
    const ref = vault.attach("gh-2fa", "otp", "123456");
    expect(vault.read(pass, ref)).toEqual({ ok: true, value: "123456" });
    expect(vault.read(pass, ref)).toMatchObject({ ok: false, status: 404 });
    expect(vault.read(pass, "gh-2fa")).toEqual({ ok: true, value: "kept" });
  });

  it("gives an attachment from an agent's composer to that agent at once, under its name", () => {
    const vault = new Vault();
    const a = vault.passFor("agent-a");
    const b = vault.passFor("agent-b");
    expect(vault.attach("ha-token", "token", "s3cret", "agent-a")).toBe("ha-token");
    expect(vault.read(b, "ha-token")).toMatchObject({ ok: false, status: 404 });
    expect(vault.read(a, "ha-token")).toEqual({ ok: true, value: "s3cret" });
    expect(vault.agentIds().sort()).toEqual(["agent-a", "agent-b"]);
  });

  it("forgets an archived agent's secrets and pass", () => {
    const vault = new Vault();
    const pass = vault.passFor("agent-a");
    vault.put("agent-a", "ha-token", "token", "s3cret");
    vault.forget("agent-a");
    expect(vault.read(pass, "ha-token")).toMatchObject({ ok: false, status: 401 });
    expect(vault.has("agent-a", "ha-token")).toBe(false);
    expect(vault.passFor("agent-a")).not.toBe(pass);
  });

  it("sweeps attachments nobody read within a day", () => {
    let now = 0;
    const vault = new Vault(() => now);
    const pass = vault.passFor("agent-a");
    const ref = vault.attach("ha-token", "token", "s3cret");
    now = UNCLAIMED_TTL_MS + 1;
    vault.sweep();
    expect(vault.read(pass, ref)).toMatchObject({ ok: false, status: 404 });
  });
});
