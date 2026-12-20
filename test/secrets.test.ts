import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { attachmentText, SecretNameSchema, shellWord } from "../shared/secrets";

describe("secret names", () => {
  it("takes any one-line name up to 64 characters", () => {
    for (const name of ["ha-token", "GitHub 2FA", "Jacek's bank (PKO)", "hasło"]) {
      expect(SecretNameSchema.safeParse(name).success).toBe(true);
    }
    for (const name of ["", " padded", "two\nlines", "x".repeat(65)]) {
      expect(SecretNameSchema.safeParse(name).success).toBe(false);
    }
  });

  it("quotes a reference only when the shell needs it, and the shell reads it back whole", () => {
    expect(shellWord("ha-token.abc")).toBe("ha-token.abc");
    for (const ref of ["GitHub 2FA.abc", "Jacek's $HOME `x`.abc"]) {
      expect(execFileSync("sh", ["-c", `printf %s ${shellWord(ref)}`], { encoding: "utf8" })).toBe(ref);
    }
  });

  it("tells the agent the quoted command", () => {
    expect(attachmentText("secret", "GitHub 2FA", "GitHub 2FA", "token")).toContain("`secret get 'GitHub 2FA'`");
  });
});
