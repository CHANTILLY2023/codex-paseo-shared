#!/usr/bin/env node
// Opt-in: only manage the default Paseo instance, never the Codex daemon.
import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { socket, connect } from './bridge.mjs';

if (process.argv[2] !== '--restart-paseo') {
  console.error('Requires --restart-paseo. May interrupt active Paseo sessions.');
  process.exit(2);
}
const exec = promisify(execFile);
let previous;
async function check() {
  const info = await stat(socket);
  if (!info.isSocket()) throw Error('Not a socket');
  const id = [info.dev, info.ino, info.ctimeMs].join(':');
  if (previous === id) return;
  const ws = connect('/');
  await once(ws, 'open');
  ws.on('error', () => {});
  ws.close();
  if (previous) await exec('paseo', ['restart', '--timeout', '60'], { timeout: 70000 });
  previous = id;
}
async function tick() {
  try { await check(); }
  catch { console.error('Socket or Paseo unavailable; retrying in 30 seconds.'); }
  setTimeout(tick, 30000);
}
await tick();
