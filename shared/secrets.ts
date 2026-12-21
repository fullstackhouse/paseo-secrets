import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const SECRET_TYPES = ["password", "otp", "token"] as const;
export type SecretType = (typeof SECRET_TYPES)[number];

/**
 * Any one-line name up to 64 characters: `ha-token`, `GitHub 2FA`. Commands quote it when it needs quoting. The pattern
 * names the control characters (Unicode Cc) by range, not `\p{Cc}`: it reaches the agent's MCP client as a JSON Schema
 * `pattern`, which clients compile without the `u` flag, and there `[^\p{Cc}]` refused every name with a p, c or C.
 */
export const SecretNameSchema = z
  .string()
  .max(64, "Use at most 64 characters")
  .regex(/^[^\x00-\x1f\x7f-\x9f]+$/, "Use one line of text")
  .refine((name) => name === name.trim(), "Remove the leading or trailing space");

/** `ref` as one shell word: bare when it is safe bare, single-quoted otherwise. */
export function shellWord(ref: string): string {
  return /^[\w.@%+=:,/-]+$/.test(ref) ? ref : `'${ref.replace(/'/g, `'\\''`)}'`;
}

/** The value itself. Never logged, never stored on disk, never put in a timeline row. */
export const SecretValueSchema = z.string().min(1).max(16_384);

/** The chat row a `secret_request` call shows. Holds what is asked for, never the value. */
export const SECRET_REQUEST_KIND = "secret-request";
export const SecretRequestRowSchema = z.object({
  requestId: z.string(),
  name: z.string(),
  type: z.enum(SECRET_TYPES),
  reason: z.string().optional(),
  state: z.enum(["waiting", "provided", "declined", "expired"]),
});
export type SecretRequestRow = z.infer<typeof SecretRequestRowSchema>;

/** The human answers a `secret_request` from its chat row. */
export const provideSecret = defineRpc({
  name: "secrets.request.provide",
  input: z.object({ agentId: z.string(), requestId: z.string(), value: SecretValueSchema }),
  output: z.object({ ok: z.literal(true) }),
});

export const declineSecret = defineRpc({
  name: "secrets.request.decline",
  input: z.object({ agentId: z.string(), requestId: z.string() }),
  output: z.object({ ok: z.literal(true) }),
});

/**
 * The human attaches a secret from the composer. With the composer's agent the secret is that agent's at once; a draft
 * has no agent yet, so the secret gets an unguessable reference and the first agent that reads it owns it.
 */
export const attachSecret = defineRpc({
  name: "secrets.attach",
  input: z.object({
    name: SecretNameSchema,
    type: z.enum(SECRET_TYPES),
    value: SecretValueSchema,
    /** The composer's running agent; absent in a draft. */
    agentId: z.string().optional(),
  }),
  output: z.object({ text: z.string() }),
});

export const TYPE_LABELS: Record<SecretType, string> = { password: "Password", otp: "2FA code", token: "Token" };

/** What the agent is told about a secret it can read. Shown in chat, so it names the secret and never holds it. */
export function readInstruction(command: string, ref: string, type: SecretType): string {
  const once = type === "otp" ? " It can be read once." : "";
  return `Read it with \`${command} get ${shellWord(ref)}\` piped straight into the command that uses it. Never print, echo or log it.${once}`;
}

export function attachmentText(command: string, ref: string, name: string, type: SecretType): string {
  return `[Secret "${name}" (${TYPE_LABELS[type]}) attached. ${readInstruction(command, ref, type)}]`;
}
