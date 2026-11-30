import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { join, resolve } from 'node:path';

const packageRoot = resolve(process.cwd());

test('setup and skills reject removed migration flags before installing', () => {
  for (const args of [['setup'], ['skills', 'update']]) {
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'src/cli.ts', ...args, '--migrate-known-legacy'],
      { cwd: packageRoot, encoding: 'utf8' },
    );
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Unknown option/);
    assert.equal(result.stdout, '');
  }
});

test('specialty setup prints a separate MCP connection without installing project Skills', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'locode-specialty-setup-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const result = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'src/cli.ts', 'setup', '--client', 'codex'],
    {
      cwd: packageRoot,
      encoding: 'utf8',
      env: { ...process.env, HOME: temp, CODEX_HOME: temp, LOCODE_MCP_USAGE: 'specialty' },
    },
  );
  assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(result.stdout.slice(result.stdout.indexOf('{')));
  assert.deepEqual(Object.keys(config), ['locode-specialty']);
  assert.deepEqual(Object.keys(config['locode-specialty'].env).sort(), [
    'LOCODE_API_PREFIX',
    'LOCODE_AUTH_MODE',
    'LOCODE_AUTH_TOKEN',
    'LOCODE_BASE_URL',
    'LOCODE_MCP_USAGE',
  ]);
  assert.equal(config['locode-specialty'].env.LOCODE_MCP_USAGE, 'specialty');
  assert.deepEqual(await readdir(temp), []);
});

function runDoctor(
  env: Record<string, string>,
  args: string[] = [],
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolveResult, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'doctor', ...args], {
      cwd: packageRoot,
      env: {
        ...process.env,
        LOCODE_APPLICATION_ID: '',
        LOCODE_MCP_LOCAL_ARTIFACT_ROOT: '',
        ...env,
      },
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

test('specialty doctor checks the delegated write capability without probing tenants, workspace, status, or Skills', async (t) => {
  const seen: string[] = [];
  let channel = 'mcp';
  let actions = ['release_publish'];
  const server = createServer((request, response) => {
    seen.push(`${request.method} ${request.url}`);
    assert.equal(request.headers.authorization, 'Bearer loc_pat_test.specialty-fixture');
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ code: 0, data: { channel, actions } }));
  });
  await new Promise<void>((listen) => server.listen(0, '127.0.0.1', listen));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const env = {
    LOCODE_MCP_USAGE: 'specialty',
    LOCODE_BASE_URL: `http://127.0.0.1:${address.port}`,
    LOCODE_API_PREFIX: '/api',
    LOCODE_AUTH_MODE: 'bearer',
    LOCODE_AUTH_TOKEN: 'loc_pat_test.specialty-fixture',
    LOCODE_APPLICATION_ID: 'unavailable-project',
    LOCODE_MCP_STATUS_URL: 'http://127.0.0.1:1',
    LOCODE_MCP_STATUS_SCOPE: '',
    LOCODE_MCP_LOCAL_ARTIFACT_ROOT: 'invalid-relative-root',
  };
  const success = await runDoctor(env, ['--client', 'codex', '--strict-skills']);
  assert.equal(success.code, 0, success.stderr);
  assert.match(success.stdout, /specialty MCP maintenance access verified/);
  actions = ['search'];
  assert.equal((await runDoctor(env)).code, 1);
  channel = 'web';
  actions = ['candidate_create'];
  assert.equal((await runDoctor(env)).code, 1);
  assert.deepEqual(seen, Array(3).fill('GET /api/specialty/capabilities'));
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

test('doctor verifies an application Workspace V2 snapshot when requested', async (t) => {
  const seenPaths: string[] = [];
  const server = createServer((request, response) => {
    seenPaths.push(request.url ?? '');
    response.setHeader('Content-Type', 'application/json');
    const data = request.url?.includes('/app/workspace/app%201/snapshot')
      ? { applicationId: 'app 1', mode: 'v2', revision: '17' }
      : request.url?.includes('listTenant')
        ? []
        : {};
    response.end(JSON.stringify({ code: 0, data }));
  });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  const result = await runDoctor(
    {
      LOCODE_BASE_URL: `http://127.0.0.1:${address.port}`,
      LOCODE_API_PREFIX: '/api',
      LOCODE_AUTH_MODE: 'bearer',
      LOCODE_AUTH_TOKEN: 'loc_pat_test.secret',
      LOCODE_MCP_STATUS_URL: '',
      LOCODE_MCP_STATUS_SCOPE: '',
    },
    ['--application-id', 'app 1'],
  );

  assert.equal(result.code, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /workspace access verified \(app 1, mode=v2, revision=17\)/);
  assert.equal(
    seenPaths.some((path) => path.includes('/app/workspace/app%201/snapshot')),
    true,
  );
});

test('doctor explains a Workspace PAT scope failure separately', async (t) => {
  const server = createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url?.includes('/app/workspace/app1/snapshot')) {
      response.statusCode = 403;
      response.end(JSON.stringify({ error: 'insufficient_scope' }));
      return;
    }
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
    LOCODE_APPLICATION_ID: 'app1',
    LOCODE_MCP_STATUS_URL: '',
    LOCODE_MCP_STATUS_SCOPE: '',
  });

  assert.equal(result.code, 1);
  assert.match(result.stdout, /backend PAT scope does not allow Workspace V2/);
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

test('doctor reports the separate MCP status token without requiring it for legacy hubs', async () => {
  const common = {
    LOCODE_BASE_URL: 'http://127.0.0.1:1',
    LOCODE_AUTH_MODE: 'bearer',
    LOCODE_AUTH_TOKEN: 'loc_pat_test.secret',
    LOCODE_MCP_STATUS_URL: 'http://127.0.0.1:3100/api/agent/mcp/status',
    LOCODE_MCP_STATUS_SCOPE: 'scope-test',
  };
  const configured = await runDoctor({ ...common, LOCODE_MCP_STATUS_TOKEN: 'status-secret' }, [
    '--offline',
  ]);
  assert.equal(configured.code, 0, configured.stderr || configured.stdout);
  assert.match(configured.stdout, /ok {2}LOCODE_MCP_STATUS_TOKEN/);

  const legacy = await runDoctor({ ...common, LOCODE_MCP_STATUS_TOKEN: '' }, ['--offline']);
  assert.equal(legacy.code, 0, legacy.stderr || legacy.stdout);
  assert.match(legacy.stdout, /optional {2}LOCODE_MCP_STATUS_TOKEN/);
});

test('doctor validates the optional local artifact root without exposing its path', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'locode-mcp-local-root-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const common = {
    LOCODE_BASE_URL: 'http://127.0.0.1:1',
    LOCODE_AUTH_MODE: 'bearer',
    LOCODE_AUTH_TOKEN: 'loc_pat_test.secret',
    LOCODE_MCP_STATUS_URL: '',
    LOCODE_MCP_STATUS_SCOPE: '',
  };

  const valid = await runDoctor({ ...common, LOCODE_MCP_LOCAL_ARTIFACT_ROOT: root }, ['--offline']);
  assert.equal(valid.code, 0, valid.stderr || valid.stdout);
  assert.match(valid.stdout, /ok {2}LOCODE_MCP_LOCAL_ARTIFACT_ROOT/);
  assert.equal(valid.stdout.includes(root), false);

  const invalid = await runDoctor(
    { ...common, LOCODE_MCP_LOCAL_ARTIFACT_ROOT: 'relative/project' },
    ['--offline'],
  );
  assert.equal(invalid.code, 1);
  assert.match(invalid.stdout, /missing {2}LOCODE_MCP_LOCAL_ARTIFACT_ROOT/);
  assert.equal(invalid.stdout.includes('relative/project'), false);
});
