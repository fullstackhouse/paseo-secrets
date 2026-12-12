import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const SECRET_TYPES = ["password", "otp", "token"] as const;
export type SecretType = (typeof SECRET_TYPES)[number];

/** A name the agent can type on a command line without quoting: `ha-token`, `github.2fa`. */
export const SecretNameSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/, "Use letters, digits, dot, dash or underscore (max 64)");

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
  return `Read it with \`${command} get ${ref}\` piped straight into the command that uses it. Never print, echo or log it.${once}`;
}

export function attachmentText(command: string, ref: string, name: string, type: SecretType): string {
  return `[Secret "${name}" (${TYPE_LABELS[type]}) attached. ${readInstruction(command, ref, type)}]`;
}
