/** @vitest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EventEmitter } from 'node:events';
import { spawn, type ChildProcess } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocodeApiProxy } from '../../../locode-proxy.config';
import {
  readLocodeDevEnv,
  resolveLocodeApiConfig,
  resolveLocodeDevEnvFile,
  resolveLocodeServiceOrigin,
} from '../../../../scripts/locode-dev-config.mjs';
const { canBindPort, releaseWorkspaceVitePort } = vi.hoisted(() => ({
  canBindPort: vi.fn<(port: number) => Promise<boolean>>(),
  releaseWorkspaceVitePort:
    vi.fn<
      (port: number, workspaceRoot: string, log?: unknown, appName?: string) => Promise<void>
    >(),
}));

vi.mock('node:child_process', () => ({ spawn: vi.fn(), execSync: vi.fn() }));
vi.mock('../../../../scripts/preview-web-port-utils.mjs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  canBindPort,
}));
vi.mock('../../../../scripts/preview-web-cleanup.mjs', () => ({
  releaseWorkspaceVitePort,
}));

const workspaceRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const mode = 'development';
const envFiles = ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`];

let fixtureRoot: string;
let rootEnvDirectory: string;
let appRoot: string;
let originalArgv: string[];

beforeEach(() => {
  fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'locode-dev-config-'));
  rootEnvDirectory = path.join(fixtureRoot, 'workspace');
  appRoot = path.join(fixtureRoot, 'app');
  fs.mkdirSync(rootEnvDirectory);
  fs.mkdirSync(appRoot);
  fs.writeFileSync(path.join(rootEnvDirectory, '.env.local'), 'LOCODE_API_PRESET=localhost\n');

  // Redirect only the workspace env files to fixtures; never read private configuration.
  const rootEnvFixtures = new Map(
    envFiles.map((name) => [path.join(workspaceRoot, name), path.join(rootEnvDirectory, name)]),
  );
  const existsSync = fs.existsSync.bind(fs);
  const readFileSync = fs.readFileSync.bind(fs);
  vi.spyOn(fs, 'existsSync').mockImplementation((filePath) => {
    const fixture = rootEnvFixtures.get(String(filePath));
    return existsSync(fixture ?? filePath);
  });
  vi.spyOn(fs, 'readFileSync').mockImplementation((filePath, options) => {
    const fixture = rootEnvFixtures.get(String(filePath));
    return readFileSync(fixture ?? filePath, options);
  });

  for (const key of [
    'LOCODE_DEV_HOST',
    'LOCODE_API_PRESET',
    'LOCODE_API_TARGET',
    'LOCODE_API_REWRITE_PREFIX',
    'LOCODE_API_PORT',
    'LOCODE_API_LOCAL_TARGET',
    'LOCODE_API_YANG_TARGET',
    'LOCODE_API_COMPANY_IP_TARGET',
    'LOCODE_API_COMPANY_CLOUD_TARGET',
    'WEB_API_ORIGIN',
    'WEB_API_ENV_FILE',
    'APPLICATIONS_PORT',
    'PREVIEW_PORT',
    'WEB_API_PORT',
    'TEST_LLM_API_KEY',
    'TEST_SINGLE_QUOTED_PATH',
    'TEST_DOUBLE_QUOTED_PATH',
  ]) {
    vi.stubEnv(key, undefined);
  }
  originalArgv = process.argv;
  process.argv = [process.execPath, 'vitest.mjs'];
  vi.spyOn(process, 'on').mockImplementation(() => process);
  vi.mocked(spawn)
    .mockClear()
    .mockImplementation(() => new EventEmitter() as ChildProcess);
  vi.mocked(canBindPort).mockReset().mockResolvedValue(true);
  vi.mocked(releaseWorkspaceVitePort).mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  process.argv = originalArgv;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  const resolvedFixtureRoot = path.resolve(fixtureRoot);
  if (
    path.dirname(resolvedFixtureRoot) !== path.resolve(os.tmpdir()) ||
    !path.basename(resolvedFixtureRoot).startsWith('locode-dev-config-')
  ) {
    throw new Error('Unexpected development configuration fixture path');
  }
  fs.rmSync(resolvedFixtureRoot, { recursive: true, force: true });
});

function createProxy() {
  return createLocodeApiProxy({ appName: 'test' });
}

describe('shared local service configuration', () => {
  it('resolves the diagnostic root file path without an environment pointer', () => {
    vi.stubEnv('WEB_API_ENV_FILE', path.join(appRoot, '.env.local'));

    expect(resolveLocodeDevEnvFile()).toBe(path.join(workspaceRoot, '.env.local'));
    expect(resolveLocodeDevEnvFile(rootEnvDirectory)).toBe(
      path.join(rootEnvDirectory, '.env.local'),
    );
  });

  it('uses one configured host for API, IDE, applications, and Agent ports', () => {
    const env = { LOCODE_DEV_HOST: ' 127.0.0.1 ' };

    expect([8080, 5173, 8890, 3100].map((port) => resolveLocodeServiceOrigin(env, port))).toEqual([
      'http://127.0.0.1:8080',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:8890',
      'http://127.0.0.1:3100',
    ]);
  });

  it.each([undefined, '   '])('uses localhost when the shared host is %j', (host) => {
    expect(resolveLocodeServiceOrigin({ LOCODE_DEV_HOST: host }, 8890)).toBe(
      'http://localhost:8890',
    );
  });

  it('loads the root file with process overrides without adding an Agent env pointer', () => {
    fs.writeFileSync(
      path.join(rootEnvDirectory, '.env.local'),
      'LOCODE_DEV_HOST=workspace.example\nLOCODE_API_PRESET=localhost\n',
    );
    expect(readLocodeDevEnv().LOCODE_DEV_HOST).toBe('workspace.example');
    expect(readLocodeDevEnv().LOCODE_API_PRESET).toBe('localhost');

    vi.stubEnv('LOCODE_DEV_HOST', 'process.example');
    expect(readLocodeDevEnv().LOCODE_DEV_HOST).toBe('process.example');
    expect(readLocodeDevEnv()).not.toHaveProperty('WEB_API_ENV_FILE');
  });

  it('does not merge application or mode-specific env files', () => {
    fs.writeFileSync(
      path.join(rootEnvDirectory, '.env.local'),
      'LOCODE_DEV_HOST=workspace.local\n',
    );
    fs.writeFileSync(
      path.join(rootEnvDirectory, '.env.development'),
      'LOCODE_DEV_HOST=workspace.dev\n',
    );
    fs.writeFileSync(
      path.join(rootEnvDirectory, '.env.development.local'),
      'LOCODE_DEV_HOST=workspace.dev.local\n',
    );
    fs.writeFileSync(path.join(rootEnvDirectory, '.env'), 'LOCODE_DEV_HOST=workspace.base\n');

    fs.writeFileSync(path.join(appRoot, '.env.local'), 'LOCODE_DEV_HOST=application.local\n');
    fs.writeFileSync(path.join(appRoot, '.env.development'), 'LOCODE_DEV_HOST=application.dev\n');
    fs.writeFileSync(
      path.join(appRoot, '.env.development.local'),
      'LOCODE_DEV_HOST=application.dev.local\n',
    );
    expect(readLocodeDevEnv().LOCODE_DEV_HOST).toBe('workspace.local');
    expect(
      vi
        .mocked(fs.readFileSync)
        .mock.calls.map(([filePath]) => String(filePath))
        .filter((filePath) => path.basename(filePath).startsWith('.env')),
    ).toEqual([path.join(workspaceRoot, '.env.local')]);
  });

  it('retains quoted model values, escapes, and inline comments in the single source', () => {
    fs.writeFileSync(
      path.join(rootEnvDirectory, '.env.local'),
      [
        'export TEST_LLM_API_KEY="fixture#key" # ignored',
        'TEST_ESCAPED_VALUE="line\\nindent\\tquote\\"slash\\\\done" # ignored',
        "TEST_LITERAL_VALUE='line\\n#literal' # ignored",
        'TEST_COMMENT_VALUE=plain-value # ignored',
      ].join('\n'),
    );
    const env = readLocodeDevEnv();
    expect(env.TEST_LLM_API_KEY).toBe('fixture#key');
    expect(env.TEST_ESCAPED_VALUE).toBe('line\nindent\tquote"slash\\done');
    expect(env.TEST_LITERAL_VALUE).toBe('line\\n#literal');
    expect(env.TEST_COMMENT_VALUE).toBe('plain-value');
  });

  it('keeps a trailing backslash literal inside single quotes', () => {
    fs.writeFileSync(
      path.join(rootEnvDirectory, '.env.local'),
      String.raw`TEST_SINGLE_QUOTED_PATH='C:\cache\' # ignored`,
    );

    expect(readLocodeDevEnv().TEST_SINGLE_QUOTED_PATH).toBe('C:\\cache\\');
  });

  it('closes double quotes after an escaped trailing backslash', () => {
    fs.writeFileSync(
      path.join(rootEnvDirectory, '.env.local'),
      String.raw`TEST_DOUBLE_QUOTED_PATH="C:\\cache\\" # ignored`,
    );

    expect(readLocodeDevEnv().TEST_DOUBLE_QUOTED_PATH).toBe('C:\\cache\\');
  });

  it.each(['local', 'localhost'])('uses the shared API host for the %s preset', (preset) => {
    vi.stubEnv('LOCODE_API_PRESET', preset);
    vi.stubEnv('LOCODE_DEV_HOST', ' 127.0.0.1 ');

    const proxy = createProxy();
    expect(proxy.target).toBe('http://127.0.0.1:8080');
    expect(proxy.rewrite('/apis/locode/sys/auth/loginInfo')).toBe('/apis/sys/auth/loginInfo');
  });

  it('keeps an explicit Java API target ahead of the shared host', () => {
    vi.stubEnv('LOCODE_DEV_HOST', 'localhost');
    vi.stubEnv('LOCODE_API_TARGET', ' http://backend.example:8085/ ');
    vi.stubEnv('LOCODE_API_REWRITE_PREFIX', '/api');

    const proxy = createProxy();
    expect(proxy.target).toBe('http://backend.example:8085');
    expect(proxy.rewrite('/apis/locode/sys/auth/loginInfo')).toBe('/api/sys/auth/loginInfo');
  });

  it.each(['local', 'localhost'])('uses a configured Java API port for the %s preset', (preset) => {
    fs.writeFileSync(
      path.join(rootEnvDirectory, '.env.local'),
      `LOCODE_DEV_HOST=127.0.0.1\nLOCODE_API_PORT=8091\nLOCODE_API_PRESET=${preset}\n`,
    );

    expect(createProxy().target).toBe('http://127.0.0.1:8091');
  });

  it('uses the optional local target only for the local preset', () => {
    vi.stubEnv('LOCODE_API_LOCAL_TARGET', 'http://local-backend.example:8095');
    vi.stubEnv('LOCODE_API_PORT', '8091');

    expect(resolveLocodeApiConfig(readLocodeDevEnv(), { preset: 'local' }).target).toBe(
      'http://local-backend.example:8095',
    );
    expect(resolveLocodeApiConfig(readLocodeDevEnv(), { preset: 'localhost' }).target).toBe(
      'http://localhost:8091',
    );
  });

  it('does not use the Agent origin as the Java API target', () => {
    vi.stubEnv('LOCODE_DEV_HOST', 'localhost');
    vi.stubEnv('WEB_API_ORIGIN', 'http://agent.example:3100');

    expect(createProxy().target).toBe('http://localhost:8080');
  });

  it.each([
    ['yang', 'LOCODE_API_YANG_TARGET', 'http://yang.example:8085', '/apis'],
    ['company-ip', 'LOCODE_API_COMPANY_IP_TARGET', 'http://company.example:8090', '/apis'],
    ['company-cloud', 'LOCODE_API_COMPANY_CLOUD_TARGET', 'https://cloud.example/locode/v2', '/api'],
  ])('reads the %s remote target from root configuration', (preset, key, target, prefix) => {
    fs.writeFileSync(path.join(rootEnvDirectory, '.env.local'), `${key}= ${target}/\n`);
    vi.stubEnv('LOCODE_DEV_HOST', 'localhost');
    vi.stubEnv('LOCODE_API_PRESET', preset);

    const proxy = createProxy();
    expect(proxy.target).toBe(target);
    expect(proxy.rewrite('/apis/locode/sys/auth/loginInfo')).toBe(`${prefix}/sys/auth/loginInfo`);
  });

  it.each([
    ['yang', 'LOCODE_API_YANG_TARGET'],
    ['company-ip', 'LOCODE_API_COMPANY_IP_TARGET'],
    ['company-cloud', 'LOCODE_API_COMPANY_CLOUD_TARGET'],
  ])('reports the required root key when the %s target is missing', (preset, key) => {
    vi.stubEnv('LOCODE_API_TARGET', 'http://default.example:8090');
    vi.stubEnv('LOCODE_API_REWRITE_PREFIX', '/api');
    process.argv.push(`-${preset}`);

    expect(createProxy).toThrow(key);
  });

  it('keeps a CLI remote selection ahead of global target and rewrite defaults', () => {
    fs.writeFileSync(
      path.join(rootEnvDirectory, '.env.local'),
      [
        'LOCODE_API_PRESET=localhost',
        'LOCODE_API_TARGET=http://default.example:8090',
        'LOCODE_API_REWRITE_PREFIX=/api',
        'LOCODE_API_YANG_TARGET=http://yang.example:8095',
      ].join('\n'),
    );
    process.argv.push('-yang');

    const proxy = createProxy();
    expect(proxy.target).toBe('http://yang.example:8095');
    expect(proxy.rewrite('/apis/locode/sys/auth/loginInfo')).toBe('/apis/sys/auth/loginInfo');
  });

  it('uses the cloud rewrite for an explicit CLI cloud selection', () => {
    vi.stubEnv('LOCODE_API_TARGET', 'http://default.example:8090');
    vi.stubEnv('LOCODE_API_REWRITE_PREFIX', '/apis');
    vi.stubEnv('LOCODE_API_COMPANY_CLOUD_TARGET', 'https://cloud.example/locode/v2/');
    process.argv.push('--company-cloud');

    const proxy = createProxy();
    expect(proxy.target).toBe('https://cloud.example/locode/v2');
    expect(proxy.rewrite('/apis/locode/sys/auth/loginInfo')).toBe('/api/sys/auth/loginInfo');
  });
});

describe('development launchers', () => {
  function writeLaunchEnv() {
    fs.writeFileSync(
      path.join(rootEnvDirectory, '.env.local'),
      [
        'LOCODE_DEV_HOST=127.0.0.1',
        'LOCODE_API_PRESET=company-cloud',
        'LOCODE_API_PORT=8091',
        'LOCODE_API_TARGET=http://default.example:9000',
        'LOCODE_API_REWRITE_PREFIX=/api',
        'LOCODE_API_YANG_TARGET=http://yang.example:8095',
        'LOCODE_API_COMPANY_IP_TARGET=http://company.example:8090',
        'LOCODE_API_COMPANY_CLOUD_TARGET=https://cloud.example/locode/v2',
        'APPLICATIONS_PORT=9010',
        'PREVIEW_PORT=5201',
        'WEB_API_PORT=3110',
        'TEST_LLM_API_KEY=fixture-model-key',
      ].join('\n'),
    );
  }

  function spawnedEnvironment() {
    const options = vi.mocked(spawn).mock.calls[0]?.[2];
    return options && 'env' in options ? options.env : undefined;
  }

  it('passes root configuration and the CLI preset to the Vite child', async () => {
    writeLaunchEnv();
    process.argv = [process.execPath, 'vite-dev-with-preset.mjs', '-yang', '--port', '5220'];
    vi.resetModules();
    const launcher = new URL('../../../../scripts/vite-dev-with-preset.mjs', import.meta.url).href;
    await import(launcher);

    expect(vi.mocked(spawn).mock.calls.length).toBe(1);
    const env = spawnedEnvironment();
    expect(env?.LOCODE_API_PRESET).toBe('yang');
    expect(env?.LOCODE_API_TARGET).toBe('http://yang.example:8095');
    expect(env?.LOCODE_API_REWRITE_PREFIX).toBe('/apis');
    expect(env?.WEB_API_PORT).toBe('3110');
    expect(env?.TEST_LLM_API_KEY).toBe('fixture-model-key');
    expect(env).not.toHaveProperty('WEB_API_ENV_FILE');
    expect(vi.mocked(spawn).mock.calls[0]?.[1]).toContain('--port');
    expect(vi.mocked(spawn).mock.calls[0]?.[1]).toContain('5220');
  });

  it('probes the configured applications port before spawning with the same environment', async () => {
    writeLaunchEnv();
    process.argv = [process.execPath, 'applications-dev.mjs', '-yang'];
    vi.resetModules();
    const launcher = new URL('../../../applications/scripts/dev.mjs', import.meta.url).href;
    await import(launcher);
    await vi.waitFor(() => expect(vi.mocked(spawn).mock.calls.length).toBe(1));

    expect(vi.mocked(canBindPort).mock.calls[0]?.[0]).toBe(9010);
    const env = spawnedEnvironment();
    expect(env?.APPLICATIONS_PORT).toBe('9010');
    expect(env?.LOCODE_API_PRESET).toBe('yang');
    expect(env?.LOCODE_API_TARGET).toBe('http://yang.example:8095');
    expect(env?.LOCODE_API_REWRITE_PREFIX).toBe('/apis');
    expect(env).not.toHaveProperty('WEB_API_ENV_FILE');
    expect(env?.TEST_LLM_API_KEY).toBe('fixture-model-key');
  });

  it('uses root service ports and applies the preview CLI target and port override', async () => {
    writeLaunchEnv();
    process.argv = [process.execPath, 'preview-web.mjs', '-t', '0', '-p', '8099'];
    vi.resetModules();
    const launcher = new URL('../../../../scripts/preview-web.mjs', import.meta.url).href;
    await import(launcher);

    expect(vi.mocked(releaseWorkspaceVitePort).mock.calls.map(([port]) => port)).toEqual([
      5201, 9010,
    ]);
    expect(vi.mocked(canBindPort).mock.calls[0]?.[0]).toBe(3110);
    const env = spawnedEnvironment();
    expect(env?.APPLICATIONS_PORT).toBe('9010');
    expect(env?.PREVIEW_PORT).toBe('5201');
    expect(env?.WEB_API_PORT).toBe('3110');
    expect(env?.LOCODE_API_PRESET).toBe('localhost');
    expect(env?.LOCODE_API_TARGET).toBe('http://127.0.0.1:8099');
    expect(env?.LOCODE_API_REWRITE_PREFIX).toBe('/apis');
    expect(env).not.toHaveProperty('WEB_API_ENV_FILE');
    expect(env?.TEST_LLM_API_KEY).toBe('fixture-model-key');
  });

  it('reads -t yang from the root and passes its resolved target to both Vite hosts', async () => {
    writeLaunchEnv();
    process.argv = [process.execPath, 'preview-web.mjs', '-t', 'yang'];
    vi.resetModules();
    const launcher = new URL('../../../../scripts/preview-web.mjs', import.meta.url).href;
    await import(launcher);

    const env = spawnedEnvironment();
    expect(env?.LOCODE_API_PRESET).toBe('yang');
    expect(env?.LOCODE_API_TARGET).toBe('http://yang.example:8095');
    expect(env?.LOCODE_API_REWRITE_PREFIX).toBe('/apis');
    expect(resolveLocodeApiConfig(env ?? {}).target).toBe('http://yang.example:8095');
  });

  it.each([
    ['1', 'local', 'http://127.0.0.1:8091', '/apis'],
    ['2', 'yang', 'http://yang.example:8095', '/apis'],
    ['3', 'company-ip', 'http://company.example:8090', '/apis'],
    ['4', 'company-cloud', 'https://cloud.example/locode/v2', '/api'],
  ])('preserves numeric CLI target %s as %s', async (alias, preset, target, prefix) => {
    writeLaunchEnv();
    process.argv = [process.execPath, 'preview-web.mjs', '-t', alias];
    vi.resetModules();
    const launcher = new URL('../../../../scripts/preview-web.mjs', import.meta.url).href;
    await import(launcher);

    const env = spawnedEnvironment();
    expect(env?.LOCODE_API_PRESET).toBe(preset);
    expect(env?.LOCODE_API_TARGET).toBe(target);
    expect(env?.LOCODE_API_REWRITE_PREFIX).toBe(prefix);
  });

  it('shows help without requiring remote targets or starting services', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('help exit');
    });
    process.argv = [process.execPath, 'preview-web.mjs', '--help'];
    vi.resetModules();
    const launcher = new URL('../../../../scripts/preview-web.mjs', import.meta.url).href;
    await expect(import(launcher)).rejects.toThrow('help exit');

    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('LOCODE_API_YANG_TARGET'));
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining('LOCODE_API_COMPANY_IP_TARGET'),
    );
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining('LOCODE_API_COMPANY_CLOUD_TARGET'),
    );
    expect(vi.mocked(spawn).mock.calls).toHaveLength(0);
    expect(vi.mocked(releaseWorkspaceVitePort).mock.calls).toHaveLength(0);
  });

  it('rejects a port override for a remote target before touching services', async () => {
    writeLaunchEnv();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('invalid port exit');
    });
    process.argv = [process.execPath, 'preview-web.mjs', '-t', 'yang', '-p', '8099'];
    vi.resetModules();
    const launcher = new URL('../../../../scripts/preview-web.mjs', import.meta.url).href;
    await expect(import(launcher)).rejects.toThrow('invalid port exit');

    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('only valid with the localhost'),
    );
    expect(vi.mocked(spawn).mock.calls).toHaveLength(0);
    expect(vi.mocked(releaseWorkspaceVitePort).mock.calls).toHaveLength(0);
  });
});
