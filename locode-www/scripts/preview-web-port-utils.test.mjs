import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';

import { canBindPort } from './preview-web-port-utils.mjs';

function listenOnAnyIpv6() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen({ port: 0, host: '::' }, () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Failed to resolve listening port')));
        return;
      }
      resolve({ server, port: address.port });
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(resolve));
}

test('canBindPort reports an unused port as available', async () => {
  const { server, port } = await listenOnAnyIpv6();
  await closeServer(server);

  assert.equal(await canBindPort(port), true);
});

test('canBindPort detects ports occupied on the IPv6 unspecified host', async () => {
  const { server, port } = await listenOnAnyIpv6();
  try {
    assert.equal(await canBindPort(port), false);
  } finally {
    await closeServer(server);
  }
});
