import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../../../../', import.meta.url);
const { LocodeArtifactService, LocodeBackendClient } = await import(
  new URL('locode-www/vendor/claude-lib/packages/locode-mcp/dist/index.js', root)
);
const base = 'http://127.0.0.1:8080';

// Existing documented development accounts. Never log credentials or response headers.
export async function connect(role = 'admin', viaFrontend = false) {
  const environment = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
  const account = role === 'admin'
    ? environment.match(/username：([^\s]+) password：([^\s。]+)/)
    : environment.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
  assert.ok(account, 'Missing documented development account');
  const response = await fetch(base + '/apis/sys/auth/testLogin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v', loginSource: 'vertical-evaluation' }),
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.json();
  assert.equal(response.status, 200, 'Development login HTTP failure');
  assert.equal(body.code, 0, 'Development login rejected');
  const token = response.headers.get('x-auth-token');
  assert.ok(token, 'Development session missing');
  const options = { baseUrl: viaFrontend ? 'http://127.0.0.1:5173' : base,
    apiPrefix: viaFrontend ? '/apis/locode' : '/apis', auth: { kind: 'session', token },
    fetchImpl: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(30000) }) };
  return { client: new LocodeBackendClient(options), service: new LocodeArtifactService({ ...options, applicationId: 'TestOnt01' }) };
}
