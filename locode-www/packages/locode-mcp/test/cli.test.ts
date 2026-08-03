import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import test from 'node:test';
import { resolve } from 'node:path';

const packageRoot = resolve(process.cwd());

function runDoctor(
  env: Record<string, string>,
  args: string[] = [],
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolveResult, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'doctor', ...args], {
      cwd: packageRoot,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.once('error', reject);
    child.once('close', (code) => resolveResult({ code, stdout, stderr }));
  });
}

test('doctor validates bearer authentication and tenant access', async (t) => {
  const seenAuthorization: string[] = [];
  const server = createServer((request, response) => {
    seenAuthorization.push(String(request.headers.authorization ?? ''));
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ code: 0, data: request.url?.includes('listTenant') ? [] : {} }));
  });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  const result = await runDoctor({
    LOCODE_BASE_URL: `http://127.0.0.1:${address.port}`,
    LOCODE_API_PREFIX: '/api',
    LOCODE_AUTH_MODE: 'bearer',
    LOCODE_AUTH_TOKEN: 'loc_pat_test.secret',
    LOCODE_MCP_STATUS_URL: '',
    LOCODE_MCP_STATUS_SCOPE: '',
  });

  assert.equal(result.code, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /ok {2}current user authenticated/);
  assert.match(result.stdout, /ok {2}tenant access verified/);
  assert.deepEqual(seenAuthorization, ['Bearer loc_pat_test.secret', 'Bearer loc_pat_test.secret']);
});

test('doctor reports 401 separately', async (t) => {
  const server = createServer((_request, response) => {
    response.statusCode = 401;
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ error: 'invalid_token', error_description: 'revoked' }));
  });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  const result = await runDoctor({
    LOCODE_BASE_URL: `http://127.0.0.1:${address.port}`,
    LOCODE_API_PREFIX: '/api',
    LOCODE_AUTH_MODE: 'bearer',
    LOCODE_AUTH_TOKEN: 'loc_pat_test.secret',
    LOCODE_MCP_STATUS_URL: '',
    LOCODE_MCP_STATUS_SCOPE: '',
  });

  assert.equal(result.code, 1);
  assert.match(result.stdout, /invalid, expired, or revoked \(401\)/);
});

test('doctor reports 403 separately', async (t) => {
  const server = createServer((_request, response) => {
    response.statusCode = 403;
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ error: 'insufficient_scope' }));
  });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  const result = await runDoctor({
    LOCODE_BASE_URL: `http://127.0.0.1:${address.port}`,
    LOCODE_API_PREFIX: '/api',
    LOCODE_AUTH_MODE: 'bearer',
    LOCODE_AUTH_TOKEN: 'loc_pat_test.secret',
    LOCODE_MCP_STATUS_URL: '',
    LOCODE_MCP_STATUS_SCOPE: '',
  });

  assert.equal(result.code, 1);
  assert.match(result.stdout, /permission is insufficient \(403\)/);
});

test('doctor reports network failures separately', async () => {
  const result = await runDoctor({
    LOCODE_BASE_URL: 'http://127.0.0.1:1',
    LOCODE_API_PREFIX: '/api',
    LOCODE_AUTH_MODE: 'bearer',
    LOCODE_AUTH_TOKEN: 'loc_pat_test.secret',
    LOCODE_MCP_STATUS_URL: '',
    LOCODE_MCP_STATUS_SCOPE: '',
  });

  assert.equal(result.code, 1);
  assert.match(result.stdout, /failed {2}backend connectivity:/);
});

test('doctor rejects invalid auth mode before contacting the backend', async () => {
  const result = await runDoctor(
    {
      LOCODE_BASE_URL: 'http://127.0.0.1:1',
      LOCODE_AUTH_MODE: 'automatic',
      LOCODE_AUTH_TOKEN: 'token',
      LOCODE_MCP_STATUS_URL: '',
      LOCODE_MCP_STATUS_SCOPE: '',
    },
    ['--offline'],
  );

  assert.equal(result.code, 1);
  assert.match(result.stdout, /missing {2}LOCODE_AUTH_MODE/);
});
