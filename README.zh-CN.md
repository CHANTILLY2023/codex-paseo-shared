# codex-paseo-shared

[English](README.md) · [Paseo Discussion #15362](https://github.com/getpaseo/paseo/discussions/15362)

让 **Codex Desktop** 和 **Paseo** 共用同一个独立常驻的本地 `codex app-server`（Unix Socket），实现电脑和手机实时查看、追问和中断同一个会话。

```text
Linux：  Codex 桌面 ── 原生 SSH (app-server proxy) ──────┐
         Paseo ──────→ linux/control-client.mjs (/) ─────┼─ Unix Socket → 独立 Codex 后台
macOS：  Codex 桌面 ─→ macos/desktop-control-client.mjs (/rpc) ┤
         Paseo ──────→ macos/control-client.mjs (/) ─────┘
```

## 平台与已实测版本

| 平台 | 已实测版本 | 桌面端 | Paseo 端 |
| --- | --- | --- | --- |
| **Linux（远程）** | `codex-cli 0.177.4` / `0.153.4` | 不用脚本（原生 SSH） | `linux/control-client.mjs` |
| **macOS（本机）** | 独立后台 `0.180.0` + `ChatGPT.app 26.1218.102019 (49173)` | `macos/desktop-control-client.mjs` | `macos/control-client.mjs` |

> 注：两端 Paseo 脚本逻辑相同（共用 [bridge.mjs](bridge.mjs)），已支持空格/中文 Socket 路径和 `--version` 等探针透传。

## 快速开始

需要 Node.js 20+ 和已登录的 Codex CLI：

```sh
npm ci --ignore-scripts
npm test
codex app-server daemon start   # 若独立后台未运行
```

默认连接 `~/.codex/app-server-control/app-server-control.sock`（可用 `CODEX_HOME` 或 `CODEX_APP_SERVER_SOCKET` 覆盖）。

### 1. 配置 Paseo（Linux / macOS）

将以下片段合并到 Paseo 配置的 `agents.providers.codex`（替换成你的绝对路径）并重启 Paseo：

```json
{ "command": ["/absolute/path/to/codex-paseo-shared/linux/control-client.mjs"] }
```

*(macOS 路径换成 `macos/control-client.mjs`。若 Paseo 已支持原生 `PASEO_CODEX_APP_SERVER_URL`，直接删掉 `command` 改配 `"env": { "PASEO_CODEX_APP_SERVER_URL": "unix:///绝对路径/app-server-control.sock" }` 即可。)*

### 2. 启动 macOS 桌面端（仅 macOS 本机需要）

完全退出 ChatGPT 后，在项目目录运行：

```sh
open -a ChatGPT \
  --env "CODEX_CLI_PATH=$PWD/macos/desktop-control-client.mjs" \
  --env "CODEX_REAL_CLI=$(command -v codex)" \
  --env "PATH=$PATH"
```

## 备注

- **新建会话报 `no rollout found`**：升级到包含 [#15326](https://github.com/getpaseo/paseo/pull/15326) 的 Paseo 版本（老版本如 `0.11.1` 需要订阅修复）。
- **可选守护脚本**：`node watch-shared-codex.mjs --restart-paseo` 可在 Socket 变化时自动重启默认 Paseo 实例（可能中断当前任务）。
- **许可**：非官方工具，[MIT License](LICENSE)。
