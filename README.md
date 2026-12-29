# codex-paseo-shared

[中文指南](README.zh-CN.md) · [Paseo Discussion #15362](https://github.com/getpaseo/paseo/discussions/15362)

Minimal Unix socket adapters that let **Codex Desktop** and **Paseo** share a single standalone local `codex app-server`, so desktop and mobile can follow, steer, and interrupt the same live turn.

```text
Linux:  Codex Desktop ── native SSH (app-server proxy) ──────┐
        Paseo ─────────→ linux/control-client.mjs (/) ───────┼─ Unix Socket → Codex daemon
macOS:  Codex Desktop ─→ macos/desktop-control-client.mjs (/rpc) ┤
        Paseo ─────────→ macos/control-client.mjs (/) ───────┘
```

## Platform & verified versions

| Platform | Verified versions | Desktop | Paseo |
| --- | --- | --- | --- |
| **Linux (remote)** | `codex-cli 0.177.4` / `0.153.4` | No adapter needed (native SSH) | `linux/control-client.mjs` |
| **macOS (local)** | Standalone daemon `0.180.0` + `ChatGPT.app 26.1218.102019 (49173)` | `macos/desktop-control-client.mjs` | `macos/control-client.mjs` |

> Both Paseo adapters share [bridge.mjs](bridge.mjs), supporting non-ASCII/space socket paths and passing through CLI probes like `--version`.

## Quick start

Requires Node.js 20+ and a configured Codex CLI:

```sh
npm ci --ignore-scripts
npm test
codex app-server daemon start   # if the standalone daemon is not running
```

Default socket: `~/.codex/app-server-control/app-server-control.sock` (override via `CODEX_HOME` or `CODEX_APP_SERVER_SOCKET`).

### 1. Configure Paseo (Linux / macOS)

Merge this into `agents.providers.codex` in your Paseo config (use the absolute path) and restart Paseo:

```json
{ "command": ["/absolute/path/to/codex-paseo-shared/linux/control-client.mjs"] }
```

*(On macOS, point to `macos/control-client.mjs`. If your Paseo build supports native `PASEO_CODEX_APP_SERVER_URL`, drop the `command` override and set `"env": { "PASEO_CODEX_APP_SERVER_URL": "unix:///absolute/path/to/app-server-control.sock" }` instead.)*

### 2. Launch macOS Desktop (macOS local only)

Quit ChatGPT completely, then run from the checkout:

```sh
open -a ChatGPT \
  --env "CODEX_CLI_PATH=$PWD/macos/desktop-control-client.mjs" \
  --env "CODEX_REAL_CLI=$(command -v codex)" \
  --env "PATH=$PATH"
```

## Notes

- **`no rollout found` on new threads**: Use a Paseo build that includes [#15326](https://github.com/getpaseo/paseo/pull/15326) (older builds such as `0.11.1` lack this fix).
- **Optional watcher**: `node watch-shared-codex.mjs --restart-paseo` restarts the default Paseo instance when the socket is replaced (may interrupt active turns).
- **License**: Unofficial tool under the [MIT License](LICENSE).
