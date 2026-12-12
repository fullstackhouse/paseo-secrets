# paseo-secrets

Paseo plugin: give agents passwords, tokens and 2FA codes without them entering the chat. See [OVERVIEW.md](OVERVIEW.md) for what it does and its limits.

An agent asks for a token in the chat:

<img src="docs/request.png" alt="An agent asks for a token in the chat" width="480">

Or attach one yourself from the composer's **+** menu:

<img src="docs/menu.png" alt="The + menu with Attach secret" width="200"> <img src="docs/attach.png" alt="The Attach a secret form" width="420">

## How a secret moves

```mermaid
flowchart LR
  A["+ menu: Attach secret"] -- RPC --> V[("Plugin memory, per agent")]
  B["secret_request tool: field in chat"] -- RPC --> V
  V -- "localhost, agent's pass" --> C["secret get name | command"]
```

- `server/vault.ts`: values in memory, per agent; passes; composer attachments bound to their agent, or in a draft owned by the first reader; 2FA codes dropped after one read.
- `server/requests.ts`: the `secret_request` tool. Shows a `secret-request` chat row (`timeline.append`), waits up to 9 minutes for the human, never puts the value in the row or the tool result.
- `server/listener.ts`: `POST /read` on 127.0.0.1 for the `secret` command. The port is in `server.json` (mode 0600); the pass comes from the agent's `PASEO_VAULT_PASS`. The env name avoids KEY/SECRET/TOKEN because Codex strips those from its shells.
- `server/command.ts`: writes `bin/secret` (and `secret.cmd` on Windows) into the plugin's data dir. It runs on the plugin's own Node (Paseo's Electron helper), so the agent's machine needs no Node.
- `client/`: the attach form (`addAttachmentAction`, falling back to a composer button on older apps) and the chat row.

Nothing in this plugin may log a value or a pass: `paseo plugin logs` keeps plugin output. `test/command.test.ts` checks it.

## Keeping a value beyond the session

Pipe it into your system's store. These recipes were not run as part of this plugin's tests; check them on your system first.

| System | Command |
| --- | --- |
| macOS Keychain | `security add-generic-password -U -a "$USER" -s ha-token -w "$(secret get ha-token)"` (the value is briefly visible in `ps`; acceptable on a single-user Mac) |
| Linux (Secret Service) | `secret get ha-token \| secret-tool store --label=ha-token service ha-token` |
| Windows Credential Manager | `secret get ha-token \| pwsh -c '$v = [Console]::In.ReadToEnd(); New-StoredCredential -Target ha-token -UserName $env:USERNAME -Password $v -Persist LocalMachine'` (needs the `CredentialManager` module) |
| File, headless server | `(umask 077; secret get ha-token > ~/.config/ha-token)` |

## Commands

- `npm run typecheck`, `npm test` (vitest).
- Try a change on a throwaway daemon, never the main one: `paseo daemon start --home <tmp>` with `pluginsEnabled: true` and `daemon.mcp.injectIntoAgents: true` in its `config.json`, then `paseo plugin install <this dir> --home <tmp>`. Reload with `paseo plugin reload paseo-secrets --home <tmp>`.
