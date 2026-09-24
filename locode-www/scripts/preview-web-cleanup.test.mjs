import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { isWorkspaceVite, releaseWorkspaceVitePort } from './preview-web-cleanup.mjs';
import { canBindPort } from './preview-web-port-utils.mjs';

test('preview process identity requires node and the exact workspace entry point', () => {
  const root = path.resolve('workspace with spaces');
  const entry = path.join(root, 'apps/preview/node_modules/vite/bin/vite.js');
  const info = {
    name: 'node.exe',
    commandLine: `"C:\\Program Files\\nodejs\\node.exe" "${entry}"`,
  };
  assert.equal(isWorkspaceVite(info, root), true);
  assert.equal(isWorkspaceVite(info, `${root}-other`), false);
  assert.equal(isWorkspaceVite({ ...info, name: 'other.exe' }, root), false);
  assert.equal(isWorkspaceVite({ ...info, commandLine: `node other.js "${entry}"` }, root), false);
  assert.equal(isWorkspaceVite({ ...info, commandLine: `node "${entry}.other"` }, root), false);
});

test('occupied port belonging to another service is preserved', async () => {
  const server = net.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  try {
    await assert.rejects(releaseWorkspaceVitePort(port, process.cwd()), /another program/);
    assert.equal(await canBindPort(port), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

for (const app of ['preview', 'applications']) {
  test(`old workspace ${app} is stopped and its fixed port can be rebound`, async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'preview cleanup '));
    const entry = path.join(root, 'apps', app, 'node_modules/vite/bin/vite.js');
    let child;
    try {
      await mkdir(path.dirname(entry), { recursive: true });
      await writeFile(
        entry,
        `const net = require('node:net');
const server = net.createServer();
server.listen(0, '127.0.0.1', () => process.send(server.address().port));
`,
      );
      child = fork(entry, [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: [] });
      const [port] = await once(child, 'message');
      const logs = [];
      await releaseWorkspaceVitePort(port, root, (message) => logs.push(message), app);
      assert.equal(logs.length, 1);
      const server = net.createServer();
      server.listen(port, '127.0.0.1');
      await once(server, 'listening');
      await new Promise((resolve) => server.close(resolve));
      await releaseWorkspaceVitePort(
        port,
        root,
        () => assert.fail('A free port needs no cleanup'),
        app,
      );
    } finally {
      if (child && child.exitCode === null && child.signalCode === null) {
        const exited = once(child, 'exit');
        child.kill();
        await exited;
      }
      await rm(root, { recursive: true, force: true });
    }
  });
}
