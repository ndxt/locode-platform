import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test, type TestContext } from 'node:test';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const serverUrl = new URL('../src/server.ts', import.meta.url).href;
const tsxUrl = import.meta.resolve('tsx');

async function createWorkspace(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'locode-web-api-config-'));
  assert.equal(dirname(root), resolve(tmpdir()));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = join(root, 'vendor', 'claude-lib', 'apps', 'web-api');
  await Promise.all([
    mkdir(cwd, { recursive: true }),
    mkdir(join(root, 'apps', 'preview'), { recursive: true }),
    mkdir(join(root, 'skills'), { recursive: true }),
    writeFile(join(root, 'pnpm-workspace.yaml'), 'packages: []\n'),
  ]);
  return { root, cwd };
}

async function inspectConfiguration(cwd: string, overrides: NodeJS.ProcessEnv = {}) {
  const env = { ...process.env };
  for (const key of [
    'AI_PROVIDER',
    'AI_PROVIDERS',
    'AGENT_RUNTIME_MODEL',
    'MODEL',
    'WEB_API_ENV_FILE',
    'ENV_FILE',
  ]) {
    delete env[key];
  }
  Object.assign(env, overrides);
  const { stdout } = await execFileAsync(
    process.execPath,
    [
      '--import',
      tsxUrl,
      '--input-type=module',
      '--eval',
      `const { app } = await import(${JSON.stringify(serverUrl)});
       const health = await (await app.request('/api/agent/health')).json();
       const models = await (await app.request('/api/agent/model/options')).json();
       console.log(JSON.stringify({ envFile: health.envFile,
         provider: models.defaultProvider, model: models.defaultModel }));`,
    ],
    { cwd, env, timeout: 15_000 },
  );
  return JSON.parse(stdout.trim()) as { envFile?: string; provider: string; model: string };
}

test('web-api loads the shared root file instead of nested files or stale environment pointers', async (t) => {
  const { root, cwd } = await createWorkspace(t);
  await writeFile(
    join(root, '.env.local'),
    'AI_PROVIDER=fixture\nFIXTURE_BLOCK_MODEL=root-model\n',
  );
  const shadowFile = join(cwd, '.env.local');
  await writeFile(shadowFile, 'AI_PROVIDER=shadow\nSHADOW_BLOCK_MODEL=shadow-model\n');
  await writeFile(join(root, '.env.production'), 'AI_PROVIDER=production\n');

  assert.deepEqual(
    await inspectConfiguration(cwd, { ENV_FILE: shadowFile, WEB_API_ENV_FILE: shadowFile }),
    {
      envFile: join(root, '.env.local'),
      provider: 'fixture',
      model: 'root-model',
    },
  );
});

test('process model variables override the shared file without changing its path', async (t) => {
  const { root, cwd } = await createWorkspace(t);
  await writeFile(
    join(root, '.env.local'),
    'AI_PROVIDER=fixture\nFIXTURE_BLOCK_MODEL=root-model\n',
  );

  assert.deepEqual(
    await inspectConfiguration(cwd, {
      WEB_API_ENV_FILE: '.env.local',
      AI_PROVIDER: 'process-provider',
      PROCESS_PROVIDER_BLOCK_MODEL: 'process-model',
    }),
    {
      envFile: join(root, '.env.local'),
      provider: 'process-provider',
      model: 'process-model',
    },
  );
});

test('a missing shared file does not fall back to nested or production environment files', async (t) => {
  const { root, cwd } = await createWorkspace(t);
  await writeFile(join(cwd, '.env.local'), 'AI_PROVIDER=shadow\n');
  await writeFile(join(cwd, 'env.local'), 'AI_PROVIDER=shadow\n');
  await writeFile(join(root, '.env.production'), 'AI_PROVIDER=production\n');

  const configuration = await inspectConfiguration(cwd);
  assert.equal(configuration.envFile, undefined);
  assert.equal(configuration.provider, 'openai');
});
