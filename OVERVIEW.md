Secrets lets you give an agent a password, API token or 2FA code without it entering the chat. The value never goes into the message, the transcript or the model's context. The agent reads it with a command and pipes it straight into the command that uses it.

## Two ways in

- **Attach secret** in the composer's **+** menu. Name the secret, pick its type, fill the field (a password manager such as 1Password fills it on iOS), and the message gets only a reference that tells the agent how to read it.
- **The agent asks.** Agents get a `secret_request` tool. It shows a field in the chat and a notification; the agent waits until you fill it or decline.

## How the agent reads it

`secret get <name>` prints the value with no trailing newline, so the agent pipes it on: `secret get gh-token | gh auth login --with-token`. Each agent gets a random pass in its environment when its session opens, and the command only answers to that pass, so one agent can't read another's secrets by asking for them. A secret attached in a running agent's composer belongs to that agent. A new agent's draft has no agent yet, so the reference in the message carries a random part and the first agent to read it owns it. Passwords and tokens stay readable for the agent's session. A 2FA code can be read once.

## Where it lives

Only in the plugin's memory on the host. Nothing is written to disk or logged. Secrets are cleared when the agent is archived or deleted, the plugin restarts, or the daemon restarts. An attachment nobody reads is dropped after a day. To keep a value longer, have the agent pipe it into your system's secret store; the README has recipes.

## Limits

This keeps secrets out of chats, transcripts and model providers. It does not protect a secret from the agent that holds it: an agent tricked by a web page or file it reads could still misuse it, and an agent that runs `secret get` without a pipe prints the value into its own transcript. Other programs running as your user on the host could read the agent's pass from its environment.

## Requirements

Paseo 0.17.1. The chat field needs a host with plugin timeline items, and the notification an FSH Paseo host. **Attach secret** in the **+** menu needs an app with plugin attachment actions; older apps show a key button in the composer instead. Agents get `secret_request` only where the host injects Paseo tools into agents (`daemon.mcp.injectIntoAgents` on a standalone daemon).
