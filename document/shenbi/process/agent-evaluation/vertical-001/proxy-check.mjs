import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { connect } from './backend.mjs';

assert.ok(process.argv[2], 'Explicit output required');
const transport = globalThis.fetch;
const calls = [];
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.origin === 'http://127.0.0.1:8080' && url.pathname.startsWith('/apis/')) {
    url.host = 'localhost:5173';
    url.pathname = url.pathname.replace(/^\/apis\//, '/apis/locode/');
    const headers = new Headers(init?.headers);
    headers.set('Origin', 'http://localhost:5173');
    const response = await transport(url, { ...init, headers });
    calls.push({ path: url.pathname, status: response.status });
    return response;
  }
  return transport(input, init);
};
try {
  const { service } = await connect();
  const tree = await service.listFileTree({ pathPrefix: '/VE_20260928' });
  assert.equal(calls[0]?.status, 200);
  assert.ok(tree.workspaceSync.revision);
  await writeFile(process.argv[2], JSON.stringify({ observedAt: new Date().toISOString(),
    loginThroughFrontendProxy: true, calls, workspaceRevision: tree.workspaceSync.revision,
    boundary: 'Read-only API/login probe. No credential, headers, business body, or response body recorded.',
  }, null, 2) + '\n');
  console.log(JSON.stringify({ loginThroughFrontendProxy: true, requests: calls.length, workspaceRevision: tree.workspaceSync.revision }));
} finally {
  globalThis.fetch = transport;
}
