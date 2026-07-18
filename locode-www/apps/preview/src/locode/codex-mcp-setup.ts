export const CODEX_MCP_LOCAL_WORKSPACE_PATH_KEY = 'locode.codexMcp.localWorkspacePath';
export const LOCODE_MCP_STATUS_SCOPE_KEY_PREFIX = 'locode.mcp.statusScope';

export const LOCODE_MCP_SERVER_RELATIVE_SCRIPT =
  'vendor/claude-lib/packages/locode-mcp/bin/locode-mcp-server.mjs';

const DEFAULT_LOCODE_AGENT_PREFIX = '/locode2/agents';

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    VITE_LOCODE_AGENT_PREFIX?: string | undefined;
  };
};

declare const process:
  | {
      env?: Record<string, string | undefined>;
    }
  | undefined;

export type CodexMcpSetupMissingField = 'localWorkspacePath' | 'authToken' | 'mcpStatusScope';
export type LocodeMcpSetupMissingField = CodexMcpSetupMissingField;

export interface CodexMcpSetupInput {
  localWorkspacePath?: string | undefined;
  baseUrl?: string | undefined;
  apiPrefix?: string | undefined;
  authToken?: string | undefined;
  mcpStatusScope?: string | undefined;
}
export type LocodeMcpSetupInput = CodexMcpSetupInput;

interface LocodeMcpEnv {
  LOCODE_BASE_URL: string;
  LOCODE_API_PREFIX: string;
  LOCODE_AUTH_TOKEN: string;
  LOCODE_MCP_STATUS_URL: string;
  LOCODE_MCP_STATUS_SCOPE: string;
  LOCODE_MCP_CLIENT_NAME: string;
}

export function normalizeCodexMcpWorkspacePath(value?: string | undefined): string {
  return (value ?? '').trim().replace(/[\\/]+$/g, '');
}

function normalizeText(value?: string | undefined): string {
  return (value ?? '').trim();
}

function createRandomStatusScope(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `mcp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function buildLocodeMcpStatusScopeStorageKey(input: {
  userCode?: string | undefined;
}): string | undefined {
  const userCode = normalizeText(input.userCode);
  if (!userCode) {
    return undefined;
  }
  return `${LOCODE_MCP_STATUS_SCOPE_KEY_PREFIX}:${userCode}`;
}

function buildLegacyLocodeMcpStatusScopeStorageKey(input: {
  applicationId?: string | undefined;
  userCode?: string | undefined;
}): string | undefined {
  const applicationId = normalizeText(input.applicationId);
  const userCode = normalizeText(input.userCode);
  return applicationId && userCode
    ? `${LOCODE_MCP_STATUS_SCOPE_KEY_PREFIX}:${applicationId}:${userCode}`
    : undefined;
}

export function getOrCreateLocodeMcpStatusScope(input: {
  applicationId?: string | undefined;
  userCode?: string | undefined;
}): string | undefined {
  const key = buildLocodeMcpStatusScopeStorageKey(input);
  if (!key || typeof localStorage === 'undefined') {
    return undefined;
  }
  try {
    const existing = normalizeText(localStorage.getItem(key) ?? undefined);
    if (existing) {
      return existing;
    }
    const legacyKey = buildLegacyLocodeMcpStatusScopeStorageKey(input);
    const legacyScope = legacyKey
      ? normalizeText(localStorage.getItem(legacyKey) ?? undefined)
      : '';
    if (legacyScope) {
      localStorage.setItem(key, legacyScope);
      return legacyScope;
    }
    const next = createRandomStatusScope();
    localStorage.setItem(key, next);
    return next;
  } catch {
    return undefined;
  }
}

export function regenerateLocodeMcpStatusScope(input: {
  applicationId?: string | undefined;
  userCode?: string | undefined;
}): string | undefined {
  const key = buildLocodeMcpStatusScopeStorageKey(input);
  if (!key || typeof localStorage === 'undefined') {
    return undefined;
  }
  try {
    const next = createRandomStatusScope();
    localStorage.setItem(key, next);
    return next;
  } catch {
    return undefined;
  }
}

function tomlString(value: string): string {
  return JSON.stringify(value);
}

function powershellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function getPreferredSeparator(workspacePath: string): '\\' | '/' {
  return workspacePath.includes('\\') ? '\\' : '/';
}

function normalizePathPrefix(prefix: string | undefined, fallback: string): string {
  const trimmed = prefix?.trim() || fallback;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return normalized.replace(/\/+$/g, '');
}

function resolveLocodeAgentPrefix(): string {
  const configuredPrefix =
    (import.meta as ImportMetaWithOptionalEnv).env?.VITE_LOCODE_AGENT_PREFIX ??
    (typeof process !== 'undefined' ? process.env?.VITE_LOCODE_AGENT_PREFIX : undefined);
  return normalizePathPrefix(configuredPrefix, DEFAULT_LOCODE_AGENT_PREFIX);
}

export function buildLocodeMcpStatusUrl(baseUrl?: string | undefined): string {
  const statusPath = `${resolveLocodeAgentPrefix()}/mcp/status`;
  const normalizedBaseUrl = normalizeText(baseUrl);
  if (!normalizedBaseUrl) {
    return statusPath;
  }
  try {
    return new URL(statusPath, normalizedBaseUrl).toString();
  } catch {
    return statusPath;
  }
}

function buildLocodeMcpEnv(
  input: LocodeMcpSetupInput,
  clientName: 'Codex' | 'Claude Code' | 'OpenCode' = 'Codex',
): LocodeMcpEnv {
  return {
    LOCODE_BASE_URL: normalizeText(input.baseUrl),
    LOCODE_API_PREFIX: normalizeText(input.apiPrefix) || '/locode2/api',
    LOCODE_AUTH_TOKEN: normalizeText(input.authToken),
    LOCODE_MCP_STATUS_URL: buildLocodeMcpStatusUrl(input.baseUrl),
    LOCODE_MCP_STATUS_SCOPE: normalizeText(input.mcpStatusScope),
    LOCODE_MCP_CLIENT_NAME: clientName,
  };
}

function buildPowerShellLaunchCommand(localWorkspacePath?: string | undefined): string {
  const workspacePath = normalizeCodexMcpWorkspacePath(localWorkspacePath);
  const relativeScriptPath = `.${getPreferredSeparator(
    workspacePath,
  )}${LOCODE_MCP_SERVER_RELATIVE_SCRIPT.replace(/\//g, getPreferredSeparator(workspacePath))}`;

  return `Set-Location -LiteralPath ${powershellSingleQuote(
    workspacePath,
  )}; node ${powershellSingleQuote(relativeScriptPath)}`;
}

export function buildLocodeMcpServerScriptPath(localWorkspacePath?: string | undefined): string {
  const workspacePath = normalizeCodexMcpWorkspacePath(localWorkspacePath);
  if (!workspacePath) {
    return LOCODE_MCP_SERVER_RELATIVE_SCRIPT;
  }
  const separator = getPreferredSeparator(workspacePath);
  return `${workspacePath}${separator}${LOCODE_MCP_SERVER_RELATIVE_SCRIPT.replace(/\//g, separator)}`;
}

export function getCodexMcpSetupMissingFields(
  input: CodexMcpSetupInput,
): CodexMcpSetupMissingField[] {
  const missingFields: CodexMcpSetupMissingField[] = [];
  if (!normalizeCodexMcpWorkspacePath(input.localWorkspacePath)) {
    missingFields.push('localWorkspacePath');
  }
  if (!normalizeText(input.authToken)) {
    missingFields.push('authToken');
  }
  if (!normalizeText(input.mcpStatusScope)) {
    missingFields.push('mcpStatusScope');
  }
  return missingFields;
}

export const getLocodeMcpSetupMissingFields = getCodexMcpSetupMissingFields;

export function maskCodexMcpToken(token?: string | undefined): string {
  const normalized = normalizeText(token);
  if (!normalized) {
    return '未读取';
  }
  if (normalized.length <= 8) {
    return `${normalized.slice(0, 1)}***${normalized.slice(-1)}`;
  }
  return `${normalized.slice(0, 4)}***${normalized.slice(-4)}`;
}

export function buildCodexMcpToml(input: CodexMcpSetupInput): string {
  const workspacePath = normalizeCodexMcpWorkspacePath(input.localWorkspacePath);
  const env = buildLocodeMcpEnv(input, 'Codex');

  return [
    '[mcp_servers.locode]',
    'command = "node"',
    `args = [${tomlString(LOCODE_MCP_SERVER_RELATIVE_SCRIPT)}]`,
    `cwd = ${tomlString(workspacePath)}`,
    'startup_timeout_sec = 20',
    'tool_timeout_sec = 120',
    'default_tools_approval_mode = "prompt"',
    '',
    '[mcp_servers.locode.env]',
    `LOCODE_BASE_URL = ${tomlString(env.LOCODE_BASE_URL)}`,
    `LOCODE_API_PREFIX = ${tomlString(env.LOCODE_API_PREFIX)}`,
    `LOCODE_AUTH_TOKEN = ${tomlString(env.LOCODE_AUTH_TOKEN)}`,
    `LOCODE_MCP_STATUS_URL = ${tomlString(env.LOCODE_MCP_STATUS_URL)}`,
    `LOCODE_MCP_STATUS_SCOPE = ${tomlString(env.LOCODE_MCP_STATUS_SCOPE)}`,
    `LOCODE_MCP_CLIENT_NAME = ${tomlString(env.LOCODE_MCP_CLIENT_NAME)}`,
  ].join('\n');
}

export function buildCodexMcpAddCommand(input: CodexMcpSetupInput): string {
  const env = buildLocodeMcpEnv(input, 'Codex');
  const command = buildPowerShellLaunchCommand(input.localWorkspacePath);

  return [
    'codex mcp add locode `',
    `  --env ${powershellSingleQuote(`LOCODE_BASE_URL=${env.LOCODE_BASE_URL}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_API_PREFIX=${env.LOCODE_API_PREFIX}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_AUTH_TOKEN=${env.LOCODE_AUTH_TOKEN}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_MCP_STATUS_URL=${env.LOCODE_MCP_STATUS_URL}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_MCP_STATUS_SCOPE=${env.LOCODE_MCP_STATUS_SCOPE}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_MCP_CLIENT_NAME=${env.LOCODE_MCP_CLIENT_NAME}`)} \``,
    `  -- powershell -NoProfile -ExecutionPolicy Bypass -Command ${powershellSingleQuote(command)}`,
  ].join('\n');
}

export function buildClaudeCodeMcpAddCommand(input: LocodeMcpSetupInput): string {
  const env = buildLocodeMcpEnv(input, 'Claude Code');
  const command = buildPowerShellLaunchCommand(input.localWorkspacePath);

  return [
    'claude mcp add `',
    `  --env ${powershellSingleQuote(`LOCODE_BASE_URL=${env.LOCODE_BASE_URL}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_API_PREFIX=${env.LOCODE_API_PREFIX}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_AUTH_TOKEN=${env.LOCODE_AUTH_TOKEN}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_MCP_STATUS_URL=${env.LOCODE_MCP_STATUS_URL}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_MCP_STATUS_SCOPE=${env.LOCODE_MCP_STATUS_SCOPE}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_MCP_CLIENT_NAME=${env.LOCODE_MCP_CLIENT_NAME}`)} \``,
    '  --transport stdio `',
    '  locode `',
    `  -- powershell -NoProfile -ExecutionPolicy Bypass -Command ${powershellSingleQuote(command)}`,
  ].join('\n');
}

export function buildClaudeCodeMcpJson(input: LocodeMcpSetupInput): string {
  const command = buildPowerShellLaunchCommand(input.localWorkspacePath);

  return JSON.stringify(
    {
      mcpServers: {
        locode: {
          command: 'powershell',
          args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
          env: buildLocodeMcpEnv(input, 'Claude Code'),
          timeout: 120000,
        },
      },
    },
    null,
    2,
  );
}

export function buildOpenCodeMcpJsonc(input: LocodeMcpSetupInput): string {
  const workspacePath = normalizeCodexMcpWorkspacePath(input.localWorkspacePath);

  return JSON.stringify(
    {
      $schema: 'https://opencode.ai/config.json',
      mcp: {
        locode: {
          type: 'local',
          command: ['node', LOCODE_MCP_SERVER_RELATIVE_SCRIPT],
          cwd: workspacePath,
          enabled: true,
          environment: buildLocodeMcpEnv(input, 'OpenCode'),
          timeout: 120000,
        },
      },
    },
    null,
    2,
  );
}
