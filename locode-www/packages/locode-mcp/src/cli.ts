import { inspectInstallation, installSkills, loadManifest, removeSkills } from '@locode2/skills';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  LocodeBackendClient,
  LocodeBackendError,
  resolveLocodeAuthFromEnv,
} from '../../../vendor/claude-lib/packages/locode-mcp/src/client.js';
import { resolveLocalArtifactRoot } from '../../../vendor/claude-lib/packages/locode-mcp/src/localArtifactFiles.js';
import { startStdioServer } from '../../../vendor/claude-lib/packages/locode-mcp/src/server.js';
import {
  createSpecialtyToolsFromEnv,
  isSpecialtyUsage,
} from '../../../vendor/claude-lib/packages/locode-mcp/src/specialtyTools.js';
import { isSkillsBundleReady } from './bundle-health.js';

const packageMetadata = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf8')) as {
  version: string;
  dependencies: Record<string, string>;
};
const PACKAGE_VERSION = packageMetadata.version;
const SKILLS_PACKAGE_VERSION = packageMetadata.dependencies['@locode2/skills']?.replace(
  /^workspace:/,
  '',
);

type SkillClient = 'codex' | 'opencode' | 'claude-code' | 'all';

async function main(argv = process.argv.slice(2)): Promise<void> {
  const [command = 'serve', subcommand] = argv;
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
  if (command === 'setup' || command === 'skills') {
    parseArgs({
      args: argv.slice(1),
      options: { client: { type: 'string' } },
      allowPositionals: true,
    });
  }
  if (command === 'setup') {
    const client = readClient(argv);
    if (!isSpecialtyUsage()) await installSkills({ client });
    printSetup(argv, client);
    return;
  }
  if (command === 'skills') {
    if (isSpecialtyUsage()) throw new Error('Project Skills commands require project mode.');
    const client = readClient(argv);
    if (subcommand === 'update' || subcommand === 'install') {
      await installSkills({ client });
      process.stdout.write(`Locode skills installed for ${client}.\n`);
      return;
    }
    if (subcommand === 'remove') {
      const result = await removeSkills({ client });
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    await printSkillStatus(client);
    return;
  }
  throw new Error(`Unknown command: ${command}`);
}

async function doctor(argv: string[]): Promise<void> {
  if (isSpecialtyUsage()) {
    if (!isSupportedNode()) throw new Error('Specialty mode requires Node.js >= 20.19.');
    const tools = createSpecialtyToolsFromEnv();
    if (argv.includes('--offline')) {
      process.stdout.write('ok  specialty offline configuration checked\n');
      return;
    }
    const available = await tools.list().catch((error) => {
      if (error instanceof LocodeBackendError) {
        throw new Error(
          `Specialty capabilities unavailable (code ${error.businessCode ?? error.httpStatus}).`,
        );
      }
      throw new Error('Could not read specialty capabilities.');
    });
    // Only an MCP channel can expose private write tools through the catalog.
    if (!available.some((tool) => tool.annotations?.readOnlyHint === false)) {
      throw new Error(
        'Specialty maintenance requires an MCP delegation with edit or publish access.',
      );
    }
    process.stdout.write('ok  specialty MCP maintenance access verified\n');
    return;
  }
  const statusUrlConfigured = Boolean(process.env.LOCODE_MCP_STATUS_URL?.trim());
  const localArtifactRootConfigured = Boolean(process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT?.trim());
  const requestedClient =
    readOptionalClient(argv) ?? normalizeEnvClient(process.env.LOCODE_MCP_CLIENT_KIND);
  const applicationId =
    readStringOption(argv, '--application-id') ?? process.env.LOCODE_APPLICATION_ID?.trim();
  const checks: Array<[string, boolean]> = [
    ['Node.js >= 20.19', isSupportedNode()],
    ['@locode2/skills bundle', await isSkillsBundleReady(SKILLS_PACKAGE_VERSION)],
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
  if (localArtifactRootConfigured) {
    let localArtifactRootValid = true;
    try {
      await resolveLocalArtifactRoot(process.env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT);
    } catch {
      localArtifactRootValid = false;
    }
    checks.push(['LOCODE_MCP_LOCAL_ARTIFACT_ROOT', localArtifactRootValid]);
  }
  if (requestedClient) {
    const installed = await inspectInstallation({ client: requestedClient });
    const installedOk = installed.ok === true;
    checks.push([`native skills (${requestedClient})`, installedOk]);
    if (!installedOk && !argv.includes('--strict-skills')) {
      process.stdout.write(
        'warning  native Skills 未安装或存在同名冲突；可运行 skills doctor --client <client>。\n',
      );
      checks[checks.length - 1]![1] = true;
    }
  }
  for (const [label, ok] of checks) process.stdout.write(`${ok ? 'ok' : 'missing'}  ${label}\n`);
  if (statusUrlConfigured) {
    process.stdout.write(
      `${process.env.LOCODE_MCP_STATUS_TOKEN?.trim() ? 'ok' : 'optional'}  LOCODE_MCP_STATUS_TOKEN\n`,
    );
  }
  if (!localArtifactRootConfigured) {
    process.stdout.write('optional  LOCODE_MCP_LOCAL_ARTIFACT_ROOT\n');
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
    await client.request('/sys/auth/userTenants');
    process.stdout.write('ok  tenant access verified\n');
  } catch (error) {
    process.exitCode = 1;
    if (
      error instanceof LocodeBackendError &&
      (error.httpStatus === 401 || (error.failureKind === 'business' && error.businessCode === 401))
    ) {
      process.stdout.write('failed  authentication token is invalid, expired, or revoked (401)\n');
      return;
    }
    if (
      error instanceof LocodeBackendError &&
      (error.httpStatus === 403 || (error.failureKind === 'business' && error.businessCode === 403))
    ) {
      process.stdout.write(
        'failed  authentication scope or user permission is insufficient (403)\n',
      );
      return;
    }
    process.stdout.write(
      `failed  backend connectivity: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return;
  }

  if (applicationId) {
    try {
      const snapshot = await client.request<Record<string, unknown>>(
        `/app/workspace/${encodeURIComponent(applicationId)}/snapshot`,
      );
      const mode = typeof snapshot?.mode === 'string' ? snapshot.mode : undefined;
      const revision = typeof snapshot?.revision === 'string' ? snapshot.revision : undefined;
      if (mode !== 'v2' || !revision) {
        throw new Error('workspace snapshot is missing mode or revision');
      }
      process.stdout.write(
        `ok  workspace access verified (${applicationId}, mode=${mode}, revision=${revision})\n`,
      );
    } catch (error) {
      process.exitCode = 1;
      if (
        error instanceof LocodeBackendError &&
        (error.httpStatus === 403 ||
          (error.failureKind === 'business' && error.businessCode === 403))
      ) {
        process.stdout.write(
          `failed  workspace access for ${applicationId}: backend PAT scope does not allow Workspace V2 or the user lacks developer permission (403)\n`,
        );
        return;
      }
      if (
        error instanceof LocodeBackendError &&
        (error.httpStatus === 401 ||
          (error.failureKind === 'business' && error.businessCode === 401))
      ) {
        process.stdout.write(
          `failed  workspace access for ${applicationId}: authentication token is invalid, expired, or revoked (401)\n`,
        );
        return;
      }
      process.stdout.write(
        `failed  workspace access for ${applicationId}: ${error instanceof Error ? error.message : String(error)}\n`,
      );
    }
  }
}

async function printSkillStatus(client: SkillClient): Promise<void> {
  const status = await inspectInstallation({ client });
  process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
}

function printSetup(argv: string[], client: SkillClient): void {
  const clientName =
    client === 'codex' ? 'Codex' : client === 'opencode' ? 'OpenCode' : 'Claude Code';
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
      LOCODE_MCP_STATUS_TOKEN: '${LOCODE_MCP_STATUS_TOKEN}',
      LOCODE_MCP_LOCAL_ARTIFACT_ROOT: '${LOCODE_MCP_LOCAL_ARTIFACT_ROOT}',
      LOCODE_MCP_CLIENT_KIND: client === 'claude-code' ? 'claude-code' : client,
      LOCODE_MCP_CLIENT_NAME: clientName,
    },
  };
  if (isSpecialtyUsage()) {
    const specialty = {
      command: config.command,
      args: config.args,
      env: {
        LOCODE_MCP_USAGE: 'specialty',
        LOCODE_BASE_URL: config.env.LOCODE_BASE_URL,
        LOCODE_API_PREFIX: config.env.LOCODE_API_PREFIX,
        LOCODE_AUTH_MODE: 'bearer',
        LOCODE_AUTH_TOKEN: config.env.LOCODE_AUTH_TOKEN,
      },
    };
    process.stdout.write(
      `${client} MCP configuration:\n${JSON.stringify({ 'locode-specialty': specialty }, null, 2)}\n`,
    );
    return;
  }
  process.stdout.write(
    `${client} MCP configuration:\n${JSON.stringify({ locode: config }, null, 2)}\n`,
  );
  process.stdout.write(`Skills bundle: @locode2/skills@${loadManifest().bundleVersion}\n`);
  void argv;
}

function readClient(argv: string[]): SkillClient {
  return readOptionalClient(argv) ?? 'codex';
}

function readOptionalClient(argv: string[]): SkillClient | undefined {
  const index = argv.indexOf('--client');
  const value = index >= 0 ? argv[index + 1] : undefined;
  if (!value) return undefined;
  if (value === 'claude') return 'claude-code';
  if (value === 'codex' || value === 'opencode' || value === 'claude-code' || value === 'all')
    return value;
  throw new Error(`Unsupported Skill client: ${value}`);
}

function readStringOption(argv: string[], option: string): string | undefined {
  const index = argv.indexOf(option);
  const value = index >= 0 ? argv[index + 1]?.trim() : undefined;
  if (index >= 0 && !value) throw new Error(`${option} requires a value.`);
  return value || undefined;
}

function normalizeEnvClient(value: string | undefined): SkillClient | undefined {
  if (!value?.trim()) return undefined;
  if (value === 'claude') return 'claude-code';
  if (value === 'codex' || value === 'opencode' || value === 'claude-code' || value === 'all')
    return value;
  return undefined;
}

function isSupportedNode(): boolean {
  const [major, minor] = process.versions.node.split('.').map(Number);
  return Boolean(major && (major > 20 || (major === 20 && (minor ?? 0) >= 19)));
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
