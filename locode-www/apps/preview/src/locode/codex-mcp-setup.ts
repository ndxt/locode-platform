export const CODEX_MCP_LOCAL_WORKSPACE_PATH_KEY = 'locode.codexMcp.localWorkspacePath';

export const LOCODE_MCP_SERVER_RELATIVE_SCRIPT =
  'vendor/claude-lib/packages/locode-mcp/bin/locode-mcp-server.mjs';

export type CodexMcpSetupMissingField = 'localWorkspacePath' | 'authToken' | 'applicationId';

export interface CodexMcpSetupInput {
  localWorkspacePath?: string | undefined;
  baseUrl?: string | undefined;
  apiPrefix?: string | undefined;
  authToken?: string | undefined;
  applicationId?: string | undefined;
}

export function normalizeCodexMcpWorkspacePath(value?: string | undefined): string {
  return (value ?? '').trim().replace(/[\\/]+$/g, '');
}

function normalizeText(value?: string | undefined): string {
  return (value ?? '').trim();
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
  if (!normalizeText(input.applicationId)) {
    missingFields.push('applicationId');
  }
  return missingFields;
}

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
  const baseUrl = normalizeText(input.baseUrl);
  const apiPrefix = normalizeText(input.apiPrefix) || '/apis/locode';
  const authToken = normalizeText(input.authToken);
  const applicationId = normalizeText(input.applicationId);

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
    `LOCODE_BASE_URL = ${tomlString(baseUrl)}`,
    `LOCODE_API_PREFIX = ${tomlString(apiPrefix)}`,
    `LOCODE_AUTH_TOKEN = ${tomlString(authToken)}`,
    `LOCODE_APPLICATION_ID = ${tomlString(applicationId)}`,
  ].join('\n');
}

export function buildCodexMcpAddCommand(input: CodexMcpSetupInput): string {
  const workspacePath = normalizeCodexMcpWorkspacePath(input.localWorkspacePath);
  const baseUrl = normalizeText(input.baseUrl);
  const apiPrefix = normalizeText(input.apiPrefix) || '/apis/locode';
  const authToken = normalizeText(input.authToken);
  const applicationId = normalizeText(input.applicationId);
  const relativeScriptPath = `.${getPreferredSeparator(workspacePath)}${LOCODE_MCP_SERVER_RELATIVE_SCRIPT.replace(
    /\//g,
    getPreferredSeparator(workspacePath),
  )}`;
  const command = `Set-Location -LiteralPath ${powershellSingleQuote(
    workspacePath,
  )}; node ${powershellSingleQuote(relativeScriptPath)}`;

  return [
    'codex mcp add locode `',
    `  --env ${powershellSingleQuote(`LOCODE_BASE_URL=${baseUrl}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_API_PREFIX=${apiPrefix}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_AUTH_TOKEN=${authToken}`)} \``,
    `  --env ${powershellSingleQuote(`LOCODE_APPLICATION_ID=${applicationId}`)} \``,
    `  -- powershell -NoProfile -ExecutionPolicy Bypass -Command ${powershellSingleQuote(command)}`,
  ].join('\n');
}
