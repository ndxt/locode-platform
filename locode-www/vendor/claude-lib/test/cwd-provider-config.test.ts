import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readLocodeDevEnv, resolveLocodeDevEnvFile } from '../../../scripts/locode-dev-config.mjs';
import { loadExampleProviderConfig } from '../apps/cwd/src/providerConfig.js';

vi.mock('../../../scripts/locode-dev-config.mjs', () => ({
  readLocodeDevEnv: vi.fn(),
  resolveLocodeDevEnvFile: vi.fn(),
}));

const configKeys = [
  'AI_PROVIDER',
  'AI_PROVIDERS',
  'FIXTURE_BLOCK_MODEL',
  'AGENT_RUNTIME_CWD',
] as const;
let originalEnv: Map<string, string | undefined>;
let originalArgv: string[];
let root: string;

beforeEach(async () => {
  originalArgv = process.argv;
  originalEnv = new Map(configKeys.map((key) => [key, process.env[key]]));
  root = await mkdtemp(join(tmpdir(), 'locode-cwd-config-'));
  await writeFile(join(root, '.env.local'), '');
  vi.mocked(readLocodeDevEnv).mockReturnValue({
    AI_PROVIDER: 'fixture',
    AI_PROVIDERS: 'fixture',
    FIXTURE_BLOCK_MODEL: 'root-model',
    AGENT_RUNTIME_CWD: root,
  });
  vi.mocked(resolveLocodeDevEnvFile).mockReturnValue(join(root, '.env.local'));
  process.argv = ['node', 'basic-chat.ts', '--no-log', '--no-save-selection'];
});

afterEach(async () => {
  process.argv = originalArgv;
  for (const [key, value] of originalEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  expect(dirname(root)).toBe(resolve(tmpdir()));
  await rm(root, { recursive: true, force: true });
  vi.clearAllMocks();
});

describe('cwd shared startup configuration', () => {
  it('consumes the shared environment before deriving runtime paths and model defaults', async () => {
    const config = await loadExampleProviderConfig();
    expect(readLocodeDevEnv).toHaveBeenCalledOnce();
    expect(resolveLocodeDevEnvFile).toHaveBeenCalledOnce();
    expect(config.runtimeCwd).toBe(root);
    expect(config.envFile).toBe(join(root, '.env.local'));
    expect(config.provider).toBe('fixture');
    expect(config.model).toBe('root-model');
  });

  it('preserves saved user model choices over startup defaults', async () => {
    await writeFile(
      join(root, '.agent-runtime.local.json'),
      JSON.stringify({ provider: 'fixture', models: { fixture: 'saved-model' } }),
    );
    expect((await loadExampleProviderConfig()).model).toBe('saved-model');
  });

  it('preserves an explicit model choice without saving it over the user preference', async () => {
    await writeFile(
      join(root, '.agent-runtime.local.json'),
      JSON.stringify({ provider: 'fixture', models: { fixture: 'saved-model' } }),
    );
    process.argv.push('--model', 'selected-model');
    const config = await loadExampleProviderConfig();
    expect(config.model).toBe('selected-model');
    expect(config.localSelectionSaved).toBe(false);
  });

  it('rejects the removed per-invocation environment-file option', async () => {
    process.argv.push('--env-file', join(root, 'other.env'));
    await expect(loadExampleProviderConfig()).rejects.toThrow('Unknown argument: --env-file');
    expect(readLocodeDevEnv).not.toHaveBeenCalled();
  });
});
