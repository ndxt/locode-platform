import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { before, after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const appDir = fileURLToPath(new URL('..', import.meta.url));
const runner = fileURLToPath(new URL('./fixtures/built-attachment-runner.mjs', import.meta.url));
const serverUrl = new URL('../dist/server.mjs', import.meta.url).href;
const whitepaper = resolve(
  appDir,
  '../../../../test/fixtures/documents/low-code-engine-whitepaper.pdf',
);
let workspace;
let results;

before(
  async () => {
    workspace = await mkdtemp(join(tmpdir(), 'locode-built-pdf-'));
    assert.equal(dirname(workspace), resolve(tmpdir()));
    await Promise.all([
      mkdir(join(workspace, 'apps', 'preview'), { recursive: true }),
      mkdir(join(workspace, 'vendor', 'claude-lib'), { recursive: true }),
      mkdir(join(workspace, 'skills'), { recursive: true }),
      writeFile(join(workspace, 'pnpm-workspace.yaml'), 'packages: []\n'),
    ]);
    const env = {};
    for (const key of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP']) {
      if (process.env[key] !== undefined) env[key] = process.env[key];
    }
    env.AGENT_TRACE_LEVEL = 'off';
    const { stdout } = await execFileAsync(process.execPath, [runner, serverUrl, whitepaper], {
      cwd: workspace,
      env,
      timeout: 120_000,
      maxBuffer: 1024 * 1024,
    });
    results = JSON.parse(stdout.trim());
  },
  { timeout: 130_000 },
);

after(async () => {
  if (workspace) await rm(workspace, { recursive: true, force: true });
});

test('built Web API extracts the real repository PDF through both public routes', () => {
  assert.equal(results.externalFetchCalls, 0);
  assert.equal(results.sharedEnvFileLoaded, false);
  for (const route of results.routes) {
    assert.equal(route.valid.status, 200);
    assert.equal(route.valid.extracted, true, route.valid.error);
    assert.equal(route.valid.hasContentsHeading, true);
    assert.equal(route.valid.hasLowCodeText, true);
    assert.equal(route.valid.hasLastPageMarker, true);
    assert.ok(route.valid.textLength > 1000);
    assert.equal(route.valid.error, undefined);
    assert.deepEqual(route.afterInvalid, route.valid);
  }
  assert.equal(results.routes[0].valid.textSHA256, results.routes[1].valid.textSHA256);
});

test('built Web API rejects an invalid PDF without poisoning subsequent extraction', () => {
  for (const route of results.routes) {
    assert.equal(route.invalid.status, 200);
    assert.equal(route.invalid.extracted, false);
    assert.equal(route.invalid.textLength, 0);
    assert.match(route.invalid.error, /invalid pdf/i);
    assert.equal(route.afterInvalid.extracted, true, route.afterInvalid.error);
  }
});
