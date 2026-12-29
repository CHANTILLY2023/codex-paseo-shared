import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { WebSocketServer } from 'ws';
import { shouldBridge } from '../bridge.mjs';

test('CLI probe finds managed executable without PATH and respects override', async t => {
  const home = await mkdtemp('/tmp/cli-');
  t.after(() => rm(home, { recursive:true, force:true }));
  const bin = home + '/packages/app-server-daemon/current/bin';
  await mkdir(bin, {recursive:true});
  await symlink(process.execPath, bin + '/codex');
  const probe = env => execFileSync(process.execPath, ['linux/control-client.mjs', '--version'],
    { env: { CODEX_HOME:home, PATH:'', ...env }, encoding:'utf8' }).trim();
  assert.equal(probe({}), process.version);
  assert.equal(probe({CODEX_REAL_CLI:'/usr/bin/true'}), '');
  assert.equal(probe({CODEX_HOME:home + '/empty', PATH:bin}), process.version);
});

test('SIGTERM during handshake exits quietly', {timeout:5000}, async t => {
  const dir = await mkdtemp('/tmp/bridge-');
  const server = createServer();
  const socket = dir + '/pending.sock';
  server.listen(socket);
  await once(server, 'listening');
  const child = spawn(process.execPath, ['macos/desktop-control-client.mjs', 'app-server'],
    {env:{CODEX_APP_SERVER_SOCKET:socket}});
  t.after(async () => {
    child.kill('SIGKILL');
    server.close();
    await rm(dir, {recursive:true, force:true});
  });
  let errors = '';
  child.stderr.on('data', data => { errors += data; });
  const closed = once(child, 'close');
  const [peer] = await once(server, 'upgrade');
  child.kill('SIGTERM');
  assert.equal((await closed)[0], 0);
  peer.socket.destroy();
  assert.equal(errors, '');
});

test('routes startup but not version, daemon or login commands', () => {
  assert.equal(shouldBridge('desktop', ['-c','flag=true','app-server','--stdio']), true);
  assert.equal(shouldBridge('paseo', []), true);
  for (const args of [['--version'], ['app-server','daemon','start'],
    ['app-server','--print-startup-config'], ['app-server','--startup-oauth']])
    assert.equal(shouldBridge('desktop', args), false);
});

test('both clients reach one socket; disconnect leaves the other alive', {timeout:8000}, async t => {
  const dir = await mkdtemp('/tmp/bridge-');
  // Spaces and non-ASCII characters must reach net.connect unencoded.
  const socket = dir + '/Application Support 中文.sock';
  const server = createServer();
  const wss = new WebSocketServer({server});
  const children = [];
  t.after(async () => {
    for (const child of children) child.kill('SIGKILL');
    for (const ws of wss.clients) ws.terminate();
    wss.close();
    server.close();
    await rm(dir, {recursive:true, force:true});
  });
  wss.on('connection', (ws, req) => {
    ws.on('message', data => ws.send(req.url + ':' + data.toString()));
  });
  server.listen(socket);
  await once(server, 'listening');
  function launch(file) {
    const child = spawn(process.execPath, [file,'app-server'], {
      env: { CODEX_APP_SERVER_SOCKET:socket }
    });
    children.push(child);
    const lines = createInterface({input:child.stdout});
    async function roundtrip(text) {
      const next = once(lines, 'line');
      child.stdin.write(text + '\n');
      return (await next)[0];
    }
    return {child, roundtrip};
  }
  const desk = launch('macos/desktop-control-client.mjs');
  const phone = launch('macos/control-client.mjs');
  const linux = launch('linux/control-client.mjs');
  assert.equal(await desk.roundtrip('hello'), '/rpc:hello');
  assert.equal(await phone.roundtrip('你好'), '/:你好');
  assert.equal(await linux.roundtrip('linux'), '/:linux');
  const exit = once(desk.child, 'exit');
  desk.child.stdin.end();
  assert.equal((await exit)[0], 0);
  assert.equal(await phone.roundtrip('still here'), '/:still here');
});

test('relative socket path fails with a short message', {timeout:5000}, async () => {
  const child = spawn(process.execPath, ['linux/control-client.mjs','app-server'], {
    env:{ CODEX_APP_SERVER_SOCKET:'relative.sock' }
  });
  let errors = '';
  child.stderr.on('data', data => { errors += data; });
  assert.equal((await once(child, 'exit'))[0], 1);
  assert.match(errors, /^Invalid CODEX_APP_SERVER_SOCKET: /);
  assert.doesNotMatch(errors, /\n\s+at /);
});

test('missing socket fails without spawning a replacement', {timeout:5000}, async () => {
  const child = spawn(process.execPath, ['macos/control-client.mjs','app-server'], {
    env:{ CODEX_APP_SERVER_SOCKET:'/dev/null/nonexistent.sock' }
  });
  assert.equal((await once(child, 'exit'))[0], 1);
});
