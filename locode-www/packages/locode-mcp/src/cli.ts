import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { startStdioServer } from '../../../vendor/claude-lib/packages/locode-mcp/src/server.js';
import {
  LocodeBackendClient,
  LocodeBackendError,
  resolveLocodeAuthFromEnv,
} from '../../../vendor/claude-lib/packages/locode-mcp/src/client.js';

declare const __dirname: string;

const PACKAGE_VERSION = '1.0.1';
const PACKAGE_ROOT = resolve(__dirname, '..');
const BUNDLED_SKILLS_ROOT = resolve(PACKAGE_ROOT, 'skills');
const NATIVE_SKILLS_ROOT = resolve(homedir(), '.agents', 'skills');

async function main(argv = process.argv.slice(2)): Promise<void> {
  const [command = 'serve', subcommand] = argv;
  process.env.LOCODE_MCP_SKILLS_DIR ||= BUNDLED_SKILLS_ROOT;
  process.env.LOCODE_MCP_SERVER_VERSION ||= PACKAGE_VERSION;

  if (command === 'serve') {
    await startStdioServer();
    return;
  }
  if (command === '--version' || command === '-v' || command === 'version') {
    process.stdout.write(`${PACKAGE_VERSION}\n`);
    return;
  }
  if (command === 'doctor') {
    await doctor(argv);
    return;
  }
  if (command === 'setup') {
    await installNativeSkills();
    printSetup(argv);
    return;
  }
  if (command === 'skills') {
    if (subcommand === 'update' || subcommand === 'install') {
      await installNativeSkills();
      process.stdout.write(`Locode skills installed in ${NATIVE_SKILLS_ROOT}\n`);
      return;
    }
    if (subcommand === 'remove') {
      await removeNativeSkills();
      process.stdout.write(`Locode skills removed from ${NATIVE_SKILLS_ROOT}\n`);
      return;
    }
    await printSkillStatus();
    return;
  }
  throw new Error(`Unknown command: ${command}`);
}

async function doctor(argv: string[]): Promise<void> {
  const statusUrlConfigured = Boolean(process.env.LOCODE_MCP_STATUS_URL?.trim());
  const checks: Array<[string, boolean]> = [
    ['Node.js >= 20.19', isSupportedNode()],
    ['Bundled skills', existsSync(BUNDLED_SKILLS_ROOT)],
    ['LOCODE_BASE_URL', Boolean(process.env.LOCODE_BASE_URL?.trim())],
    ['LOCODE_AUTH_TOKEN', Boolean(process.env.LOCODE_AUTH_TOKEN?.trim())],
    [
      'LOCODE_MCP_STATUS_SCOPE',
      !statusUrlConfigured || Boolean(process.env.LOCODE_MCP_STATUS_SCOPE?.trim()),
    ],
  ];
  let authValid = true;
  try {
    resolveLocodeAuthFromEnv(process.env);
  } catch {
    authValid = false;
  }
  checks.push(['LOCODE_AUTH_MODE', authValid]);
  for (const [label, ok] of checks) {
    process.stdout.write(`${ok ? 'ok' : 'missing'}  ${label}\n`);
  }
  if (checks.some(([, ok]) => !ok)) {
    process.exitCode = 1;
    return;
  }
  if (argv.includes('--offline')) {
    process.stdout.write('ok  offline checks completed\n');
    return;
  }

  const client = new LocodeBackendClient({
    baseUrl: process.env.LOCODE_BASE_URL?.trim(),
    apiPrefix: process.env.LOCODE_API_PREFIX?.trim(),
    auth: resolveLocodeAuthFromEnv(process.env),
  });
  try {
    await client.request('/sys/auth/currentUser');
    process.stdout.write('ok  current user authenticated\n');
    await client.request('/sys/user/listTenant');
    process.stdout.write('ok  tenant access verified\n');
  } catch (error) {
    process.exitCode = 1;
    if (error instanceof LocodeBackendError && error.status === 401) {
      process.stdout.write('failed  authentication token is invalid, expired, or revoked (401)\n');
      return;
    }
    if (error instanceof LocodeBackendError && error.status === 403) {
      process.stdout.write(
        'failed  authentication scope or user permission is insufficient (403)\n',
      );
      return;
    }
    process.stdout.write(
      `failed  backend connectivity: ${error instanceof Error ? error.message : String(error)}\n`,
    );
  }
}

async function installNativeSkills(): Promise<void> {
  if (!existsSync(BUNDLED_SKILLS_ROOT)) {
    throw new Error('Bundled Locode skills are missing. Reinstall @locode2/mcp.');
  }
  await mkdir(NATIVE_SKILLS_ROOT, { recursive: true });
  for (const name of await bundledSkillNames()) {
    await cp(join(BUNDLED_SKILLS_ROOT, name), join(NATIVE_SKILLS_ROOT, name), {
      recursive: true,
      force: true,
    });
  }
}

async function removeNativeSkills(): Promise<void> {
  for (const name of await bundledSkillNames()) {
    const target = resolve(NATIVE_SKILLS_ROOT, name);
    if (dirname(target) !== NATIVE_SKILLS_ROOT) throw new Error('Unsafe skill target.');
    await rm(target, { recursive: true, force: true });
  }
}

async function printSkillStatus(): Promise<void> {
  for (const name of await bundledSkillNames()) {
    const target = join(NATIVE_SKILLS_ROOT, name, 'SKILL.md');
    process.stdout.write(`${existsSync(target) ? 'installed' : 'missing'}  ${name}\n`);
  }
}

async function bundledSkillNames(): Promise<string[]> {
  const entries = await readdir(BUNDLED_SKILLS_ROOT, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('locode'))
    .map((entry) => entry.name)
    .sort();
}

function printSetup(argv: string[]): void {
  const clientIndex = argv.indexOf('--client');
  const client = clientIndex >= 0 ? argv[clientIndex + 1] : 'generic';
  const clientNames: Record<string, string> = {
    codex: 'Codex',
    opencode: 'OpenCode',
    'claude-code': 'Claude Code',
    claude: 'Claude Code',
  };
  const clientName = clientNames[client ?? ''] ?? 'MCP client';
  const config = {
    command: 'npx',
    args: ['--yes', `@locode2/mcp@${PACKAGE_VERSION}`, 'serve'],
    env: {
      LOCODE_BASE_URL: '${LOCODE_BASE_URL}',
      LOCODE_API_PREFIX: '${LOCODE_API_PREFIX}',
      LOCODE_AUTH_MODE: '${LOCODE_AUTH_MODE}',
      LOCODE_AUTH_TOKEN: '${LOCODE_AUTH_TOKEN}',
      LOCODE_APPLICATION_ID: '${LOCODE_APPLICATION_ID}',
      LOCODE_MCP_STATUS_URL: '${LOCODE_MCP_STATUS_URL}',
      LOCODE_MCP_STATUS_SCOPE: '${LOCODE_MCP_STATUS_SCOPE}',
      LOCODE_MCP_CLIENT_NAME: clientName,
    },
  };
  process.stdout.write(
    `${client} MCP configuration:\n${JSON.stringify({ locode: config }, null, 2)}\n`,
  );
}

function isSupportedNode(): boolean {
  const [major, minor] = process.versions.node.split('.').map(Number);
  return Boolean(major && (major > 20 || (major === 20 && (minor ?? 0) >= 19)));
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
