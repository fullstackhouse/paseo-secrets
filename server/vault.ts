import { randomBytes } from "node:crypto";
import type { SecretType } from "../shared/secrets";

interface Entry {
  value: string;
  type: SecretType;
}

interface Attachment extends Entry {
  name: string;
  at: number;
}

/** An attachment nobody read is dropped after this long: its message was probably never sent. */
export const UNCLAIMED_TTL_MS = 24 * 60 * 60 * 1000;

export type ReadResult = { ok: true; value: string } | { ok: false; status: number; error: string };

/**
 * Secrets in memory only, per agent. An agent proves who it is with its pass, a random string handed to it in its
 * environment when its session opens; nothing else on the machine has it unless it reads that agent's environment.
 */
export class Vault {
  private readonly passes = new Map<string, string>();
  private readonly passOf = new Map<string, string>();
  private readonly secrets = new Map<string, Map<string, Entry>>();
  private readonly attachments = new Map<string, Attachment>();

  constructor(private readonly now: () => number = Date.now) {}

  /** The agent's pass: the same one on every reopen, so a shell started before a reopen keeps working. */
  passFor(agentId: string): string {
    let pass = this.passOf.get(agentId);
    if (!pass) {
      pass = randomBytes(24).toString("base64url");
      this.passOf.set(agentId, pass);
      this.passes.set(pass, agentId);
    }
    return pass;
  }

  put(agentId: string, name: string, type: SecretType, value: string): void {
    this.store(agentId, [name], { value, type });
  }

  private store(agentId: string, names: string[], entry: Entry): void {
    let mine = this.secrets.get(agentId);
    if (!mine) this.secrets.set(agentId, (mine = new Map()));
    for (const name of names) mine.set(name, entry);
  }

  has(agentId: string, name: string): boolean {
    return Boolean(this.secrets.get(agentId)?.has(name));
  }

  /**
   * A secret attached in a composer. With the composer's agent it is that agent's at once, under its name. A draft has
   * no agent yet, so the secret gets an unguessable reference, `name.<random>`, and the first agent to read it owns it.
   * Returns what the agent reads it by.
   */
  attach(name: string, type: SecretType, value: string, agentId?: string): string {
    if (agentId) {
      this.put(agentId, name, type, value);
      return name;
    }
    const ref = `${name}.${randomBytes(9).toString("base64url").replace(/[-_]/g, "x")}`;
    this.attachments.set(ref, { name, type, value, at: this.now() });
    return ref;
  }

  /** Agents holding anything, for the sweep that drops agents deleted without being archived. */
  agentIds(): string[] {
    return [...new Set([...this.secrets.keys(), ...this.passOf.keys()])];
  }

  read(pass: string, ref: string): ReadResult {
    const agentId = this.passes.get(pass);
    if (!agentId) return { ok: false, status: 401, error: "Unknown agent pass. Secrets are cleared when the daemon or the plugin restarts." };
    const attached = this.attachments.get(ref);
    if (attached) {
      // The first agent to read an attachment owns it, under its reference and, unless it is a one-time code, its name.
      this.attachments.delete(ref);
      this.store(agentId, attached.type === "otp" ? [ref] : [ref, attached.name], { value: attached.value, type: attached.type });
    }
    const mine = this.secrets.get(agentId);
    const entry = mine?.get(ref);
    if (!entry) return { ok: false, status: 404, error: `No secret "${ref}" for this agent. Ask for it with the secret_request tool.` };
    if (entry.type === "otp") {
      // A code is dead in seconds; drop every name it goes by.
      for (const [name, other] of mine!) if (other === entry) mine!.delete(name);
    }
    return { ok: true, value: entry.value };
  }

  forget(agentId: string): void {
    this.secrets.delete(agentId);
    const pass = this.passOf.get(agentId);
    if (pass) this.passes.delete(pass);
    this.passOf.delete(agentId);
  }

  sweep(): void {
    const cutoff = this.now() - UNCLAIMED_TTL_MS;
    for (const [ref, attachment] of this.attachments) if (attachment.at < cutoff) this.attachments.delete(ref);
  }
}
