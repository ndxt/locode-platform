import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

import {
  DEFAULT_APPLICATIONS_PORT,
  isApplicationsRuntime,
  resolveApplicationsPort,
  assertApplicationsRuntimeTarget,
} from './applications-runtime-port-utils.mjs';

test('runtime reuse rejects a different backend but accepts the same target', async () => {
  const fetchImpl = async () =>
    new Response(JSON.stringify({ target: 'https://cloud.example/api/' }));
  await assertApplicationsRuntimeTarget(
    'http://localhost:8890',
    'https://cloud.example/api',
    fetchImpl,
  );
  await assert.rejects(
    assertApplicationsRuntimeTarget('http://localhost:8890', 'http://localhost:8080', fetchImpl),
    /Stop the old applications dev server/,
  );
});

test('runtime target check tolerates a starting or older runtime', async () => {
  for (const fetchImpl of [
    async () => {
      throw new Error('ECONNREFUSED');
    },
    async () => new Response('Not Found', { status: 404 }),
    async () => new Response('<html>old runtime</html>'),
    async () => new Response('{}'),
  ]) {
    await assertApplicationsRuntimeTarget(
      'http://localhost:8890',
      'http://localhost:8080',
      fetchImpl,
    );
  }
});

function listenHttpServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.once('error', reject);
    server.listen({ host: '127.0.0.1', port: 0 }, () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Failed to resolve HTTP server port')));
        return;
      }
      resolve({ server, port: address.port });
    });
  });
}

function closeHttpServer(server) {
  return new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections?.();
  });
}

test('resolveApplicationsPort keeps the configured port precedence', () => {
  assert.equal(resolveApplicationsPort({}), DEFAULT_APPLICATIONS_PORT);
  assert.equal(resolveApplicationsPort({ VITE_APPLICATIONS_PORT: '8891' }), 8891);
  assert.equal(
    resolveApplicationsPort({
      APPLICATIONS_PORT: '8892',
      VITE_APPLICATIONS_PORT: '8891',
    }),
    8892,
  );
  assert.equal(resolveApplicationsPort({ APPLICATIONS_PORT: 'invalid' }), 8890);
});

test('isApplicationsRuntime rejects a free port', async () => {
  const { server, port } = await listenHttpServer((_request, response) => {
    response.end();
  });
  await closeHttpServer(server);

  assert.equal(await isApplicationsRuntime(port, { hosts: ['127.0.0.1'], timeoutMs: 50 }), false);
});

test('isApplicationsRuntime recognizes the applications HTML marker', async () => {
  const { server, port } = await listenHttpServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(
      '<!doctype html><html><head><title>Locode Applications Runtime</title></head></html>',
    );
  });

  try {
    assert.equal(await isApplicationsRuntime(port, { hosts: ['127.0.0.1'], timeoutMs: 100 }), true);
  } finally {
    await closeHttpServer(server);
  }
});

test('isApplicationsRuntime rejects an unrelated HTTP service', async () => {
  const { server, port } = await listenHttpServer((_request, response) => {
    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('Not Found');
  });

  try {
    assert.equal(
      await isApplicationsRuntime(port, { hosts: ['127.0.0.1'], timeoutMs: 100 }),
      false,
    );
  } finally {
    await closeHttpServer(server);
  }
});

test('isApplicationsRuntime rejects a service that times out', async () => {
  const { server, port } = await listenHttpServer(() => {
    // Leave the response pending so the client-side timeout controls the result.
  });

  try {
    assert.equal(await isApplicationsRuntime(port, { hosts: ['127.0.0.1'], timeoutMs: 25 }), false);
  } finally {
    await closeHttpServer(server);
  }
});
