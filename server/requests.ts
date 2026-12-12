import { randomUUID } from "node:crypto";
import { z } from "zod";
import { defineAgentTool, type AgentToolDefinition } from "@getpaseo/plugin/server";
import type { PaseoApi } from "@getpaseo/client";
import {
  SECRET_REQUEST_KIND,
  SECRET_TYPES,
  SecretNameSchema,
  TYPE_LABELS,
  readInstruction,
  type SecretRequestRow,
  type SecretType,
} from "../shared/secrets";
import type { Vault } from "./vault";

/** Under the host's 10 minute tool-call ceiling, so the agent hears "expired" instead of a transport error. */
export const REQUEST_WAIT_MS = 9 * 60 * 1000;

type Answer = { kind: "provided" } | { kind: "declined" };

interface Pending {
  agentId: string;
  row: SecretRequestRow;
  settle: (answer: Answer) => void;
}

interface NotificationActions {
  send(input: { title: string; body: string; open?: { agentId: string }; key?: string }): Promise<unknown>;
}

/** What a request needs from the daemon; the real one is `paseo`, tests pass a fake. */
export interface RequestHost {
  showRow(agentId: string, row: SecretRequestRow): Promise<void>;
  notify(agentId: string, title: string, body: string): Promise<void>;
}

export function paseoRequestHost(paseo: () => PaseoApi): RequestHost {
  return {
    async showRow(agentId, row) {
      await paseo()
        .agents.ref(agentId)
        .timeline.append({ type: "plugin", id: row.requestId, kind: SECRET_REQUEST_KIND, version: 1, data: row });
    },
    async notify(agentId, title, body) {
      // A tap opens the agent's chat, where the field is. FSH hosts only; typed locally until the npm SDK has it.
      const { notifications } = paseo() as PaseoApi & { notifications?: NotificationActions };
      await notifications?.send({ title, body, open: { agentId }, key: `secret:${agentId}` });
    },
  };
}

export class SecretRequests {
  private readonly pending = new Map<string, Pending>();

  constructor(
    private readonly vault: Vault,
    private readonly host: RequestHost,
    private readonly command: string,
    private readonly waitMs = REQUEST_WAIT_MS,
  ) {}

  tool(): AgentToolDefinition {
    return defineAgentTool({
      name: "secret_request",
      title: "Request a secret",
      description:
        "Ask the human for a secret (password, API token, 2FA code) without it entering this chat. Shows a field in " +
        "the chat; the human fills it (often from a password manager) and this call returns once it is saved. Then read " +
        "it with the `secret get <name>` command this call names, piped straight into the command that uses it. " +
        "Never ask for a secret in chat, and never print, echo, log or write a secret to a file unless the human asks. " +
        "The human may also attach a secret to a message; its reference then says how to read it.",
      input: z.object({
        name: SecretNameSchema.describe("Short name to read it by, e.g. ha-token, github-2fa"),
        type: z.enum(SECRET_TYPES).default("password").describe("otp for one-time codes: readable once"),
        reason: z.string().max(300).optional().describe("One line the human sees: what it is for"),
      }),
      execute: async ({ name, type, reason }, { agent, signal }) => {
        if (type !== "otp" && this.vault.has(agent.id, name)) {
          return { text: `Secret "${name}" is already available. ${readInstruction(this.command, name, type)}` };
        }
        const answer = await this.ask(agent.id, name, type, reason, signal);
        if (answer === "provided") return { text: `Secret "${name}" is ready. ${readInstruction(this.command, name, type)}` };
        if (answer === "declined") return { text: `The human declined to give "${name}".`, isError: true };
        if (answer === "unavailable") {
          return {
            text: `This Paseo host can't show the secret field. Ask the human to attach "${name}" with the key button in the composer.`,
            isError: true,
          };
        }
        return { text: `Nobody filled "${name}" within ${Math.round(this.waitMs / 60_000)} minutes.`, isError: true };
      },
    });
  }

  private async ask(
    agentId: string,
    name: string,
    type: SecretType,
    reason: string | undefined,
    signal: AbortSignal,
  ): Promise<"provided" | "declined" | "expired" | "unavailable"> {
    const row: SecretRequestRow = { requestId: randomUUID(), name, type, state: "waiting", ...(reason ? { reason } : {}) };
    try {
      await this.host.showRow(agentId, row);
    } catch {
      return "unavailable";
    }
    void this.host.notify(agentId, `${TYPE_LABELS[type]} needed`, reason ? `${name}: ${reason}` : name).catch(() => {});
    const answer = await new Promise<Answer | "expired">((resolve) => {
      const timer = setTimeout(() => resolve("expired"), this.waitMs);
      const onAbort = () => resolve("expired");
      signal.addEventListener("abort", onAbort, { once: true });
      this.pending.set(row.requestId, {
        agentId,
        row,
        settle: (value) => {
          clearTimeout(timer);
          signal.removeEventListener("abort", onAbort);
          resolve(value);
        },
      });
    });
    this.pending.delete(row.requestId);
    const state = answer === "expired" ? "expired" : answer.kind;
    await this.host.showRow(agentId, { ...row, state }).catch(() => {});
    return state;
  }

  provide(agentId: string, requestId: string, value: string): void {
    const pending = this.take(agentId, requestId);
    this.vault.put(agentId, pending.row.name, pending.row.type, value);
    pending.settle({ kind: "provided" });
  }

  decline(agentId: string, requestId: string): void {
    this.take(agentId, requestId).settle({ kind: "declined" });
  }

  /** Requests of an archived agent end now instead of waiting out their timer. */
  forget(agentId: string): void {
    for (const pending of [...this.pending.values()]) if (pending.agentId === agentId) pending.settle({ kind: "declined" });
  }

  private take(agentId: string, requestId: string): Pending {
    const pending = this.pending.get(requestId);
    if (!pending || pending.agentId !== agentId) throw new Error("This request is no longer waiting");
    this.pending.delete(requestId);
    return pending;
  }
}
