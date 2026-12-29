import { spawn } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { connect as netConnect } from 'node:net';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';
import WebSocket from 'ws';

const home = process.env.CODEX_HOME || join(homedir(), '.codex');
export const socket = process.env.CODEX_APP_SERVER_SOCKET ||
  join(home, 'app-server-control', 'app-server-control.sock');

function resolveCli() {
  if (process.env.CODEX_REAL_CLI) return process.env.CODEX_REAL_CLI;
  const managed = join(home, 'packages', 'app-server-daemon', 'current', 'bin', 'codex');
  try {
    accessSync(managed, constants.X_OK);
    if (statSync(managed).isFile()) return managed;
  } catch {
    // The managed package is optional.
  }
  return 'codex';
}

// Pass the socket path to net.connect verbatim. A ws+unix:// URL would percent-encode spaces
// and non-ASCII characters, and ws would then look up the encoded path.
export function connect(route) {
  if (!isAbsolute(socket) || socket.includes('\0'))
    throw Error('Expected an absolute Unix socket path');
  return new WebSocket('ws://localhost' + route, {
    createConnection: () => netConnect(socket),
    perMessageDeflate: false, handshakeTimeout: 8000
  });
}

export function shouldBridge(role, args) {
  if (!args.length) return role === 'paseo';
  const i = args.indexOf('app-server');
  if (i < 0 || (args[i+1] && !args[i+1].startsWith('-'))) return false;
  const probes = ['--help', '-h', '--version', '-V', '--print-startup-config',
                  '--startup-oauth', '--startup-sign-out'];
  return !args.some(arg => probes.includes(arg));
}

export function run(role) {
  const args = process.argv.slice(2);
  if (!shouldBridge(role, args)) {
    const cli = spawn(resolveCli(), args, { stdio: 'inherit' });
    cli.on('error', () => { console.error('Cannot start Codex CLI'); process.exitCode = 1; });
    cli.on('exit', code => { process.exitCode = code ?? 1; });
    return;
  }

  // Do not read stdin until connected. The OS pipe buffers early messages.
  let ws;
  try {
    ws = connect(role === 'desktop' ? '/rpc' : '/');
  } catch (error) {
    console.error(`Invalid CODEX_APP_SERVER_SOCKET: ${error.message}`);
    process.exitCode = 1;
    return;
  }
  let closing = false;
  function stop() {
    if (closing) return;
    closing = true;
    process.stdin.destroy();
    if (ws.readyState === WebSocket.CONNECTING) {
      ws.terminate();
      return;
    }
    ws.close();
    setTimeout(() => ws.terminate(), 1000).unref();
  }
  ws.once('open', () => {
    const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
    lines.on('line', line => {
      if (line && ws.readyState === WebSocket.OPEN) ws.send(line);
    });
    lines.once('close', stop);
  });
  ws.on('message', data => {
    if (!process.stdout.write(data.toString() + '\n')) {
      ws.pause();
      process.stdout.once('drain', () => ws.resume());
    }
  });
  ws.on('error', () => {
    if (!closing) {
      console.error('Shared Codex connection failed. Check daemon and socket.');
      process.exitCode = 1;
    }
  });
  ws.once('close', code => {
    if (!closing && code !== 1000) process.exitCode = 1;
    process.stdin.destroy();
  });
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
