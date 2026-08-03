import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildClaudeCodeMcpAddCommand,
  buildClaudeCodeMcpJson,
  buildCodexMcpAddCommand,
  buildCodexMcpToml,
  buildLocodeMcpServerScriptPath,
  buildOpenCodeMcpJsonc,
  buildOpenCodeMcpSetupCommand,
  buildLocodeMcpStatusScopeStorageKey,
  getCodexMcpSetupMissingFields,
  getOrCreateLocodeMcpStatusScope,
  LOCODE_MCP_NPM_PACKAGE,
  maskCodexMcpToken,
  normalizeCodexMcpWorkspacePath,
} from './codex-mcp-setup';

const completeInput = {
  baseUrl: 'http://localhost:5173',
  apiPrefix: '/locode2/api',
  authMode: 'bearer' as const,
  authToken: 'token-secret-1234',
  mcpStatusScope: 'scope-user-app',
};

describe('codex-mcp-setup', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('builds complete Codex MCP TOML', () => {
    const toml = buildCodexMcpToml(completeInput);

    expect(toml).toContain('command = "npx"');
    expect(toml).toContain(`args = ["--yes", "${LOCODE_MCP_NPM_PACKAGE}", "serve"]`);
    expect(toml).not.toContain('cwd =');
    expect(toml).toContain('LOCODE_BASE_URL = "http://localhost:5173"');
    expect(toml).toContain('LOCODE_API_PREFIX = "/locode2/api"');
    expect(toml).toContain('LOCODE_AUTH_MODE = "bearer"');
    expect(toml).toContain('LOCODE_AUTH_TOKEN = "token-secret-1234"');
    expect(toml).not.toContain('LOCODE_APPLICATION_ID');
    expect(toml).toContain(
      'LOCODE_MCP_STATUS_URL = "http://localhost:5173/locode2/agents/mcp/status"',
    );
    expect(toml).toContain('LOCODE_MCP_STATUS_SCOPE = "scope-user-app"');
    expect(toml).toContain('LOCODE_MCP_CLIENT_KIND = "codex"');
    expect(toml).toContain('LOCODE_MCP_CLIENT_NAME = "Codex"');
  });

  it('builds a replacement-safe PowerShell Codex setup command', () => {
    const command = buildCodexMcpAddCommand(completeInput);

    expect(command).toContain('codex mcp add locode');
    expect(command).toContain(`npx --yes ${LOCODE_MCP_NPM_PACKAGE} doctor`);
    expect(command).toContain('npx --yes @locode2/skills@1.0.0 install --client codex');
    expect(command).toContain('npx --yes @locode2/skills@1.0.0 doctor --client codex --strict');
    expect(command).toContain('codex mcp get locode');
    expect(command).toContain('codex mcp remove locode');
    expect(command).toContain("--env 'LOCODE_BASE_URL=http://localhost:5173'");
    expect(command).toContain("--env 'LOCODE_AUTH_MODE=bearer'");
    expect(command).toContain("--env 'LOCODE_AUTH_TOKEN=token-secret-1234'");
    expect(command).toContain("--env 'LOCODE_AUTH_MODE=bearer'");
    expect(command).not.toContain('LOCODE_APPLICATION_ID');
    expect(command).toContain(
      "--env 'LOCODE_MCP_STATUS_URL=http://localhost:5173/locode2/agents/mcp/status'",
    );
    expect(command).toContain("--env 'LOCODE_MCP_STATUS_SCOPE=scope-user-app'");
    expect(command).toContain("--env 'LOCODE_MCP_CLIENT_KIND=codex'");
    expect(command).toContain("--env 'LOCODE_MCP_CLIENT_NAME=Codex'");
    expect(command).toContain(`-- npx --yes ${LOCODE_MCP_NPM_PACKAGE} serve`);
    expect(command).not.toContain('Set-Location');
  });

  it('uses the configured Cloud agent prefix for MCP status urls', () => {
    vi.stubEnv('VITE_LOCODE_AGENT_PREFIX', '/locode/shenbi/api/agent');
    const input = {
      ...completeInput,
      baseUrl: 'https://cloud.centit.com',
      apiPrefix: '/locode/v2/api',
    };

    const toml = buildCodexMcpToml(input);
    const command = buildCodexMcpAddCommand(input);

    expect(toml).toContain('LOCODE_API_PREFIX = "/locode/v2/api"');
    expect(toml).toContain(
      'LOCODE_MCP_STATUS_URL = "https://cloud.centit.com/locode/shenbi/api/agent/mcp/status"',
    );
    expect(command).toContain(
      "--env 'LOCODE_MCP_STATUS_URL=https://cloud.centit.com/locode/shenbi/api/agent/mcp/status'",
    );
  });

  it('builds Claude Code MCP command and project JSON', () => {
    const command = buildClaudeCodeMcpAddCommand(completeInput);
    const json = buildClaudeCodeMcpJson(completeInput);

    expect(command).toContain('claude mcp add');
    expect(command).toContain('claude mcp remove locode');
    expect(command).toContain(`npx --yes ${LOCODE_MCP_NPM_PACKAGE} doctor`);
    expect(command).toContain('npx --yes @locode2/skills@1.0.0 install --client claude-code');
    expect(command).toContain(
      'npx --yes @locode2/skills@1.0.0 doctor --client claude-code --strict',
    );
    expect(command).toContain('--transport stdio');
    expect(command).toContain("--env 'LOCODE_AUTH_TOKEN=token-secret-1234'");
    expect(command).toContain("--env 'LOCODE_MCP_STATUS_SCOPE=scope-user-app'");
    expect(command).toContain("--env 'LOCODE_MCP_CLIENT_KIND=claude-code'");
    expect(command).toContain("--env 'LOCODE_MCP_CLIENT_NAME=Claude Code'");
    expect(command).toContain(`-- npx --yes ${LOCODE_MCP_NPM_PACKAGE} serve`);

    const parsed = JSON.parse(json);
    expect(parsed.mcpServers.locode.command).toBe('npx');
    expect(parsed.mcpServers.locode.args).toEqual(['--yes', LOCODE_MCP_NPM_PACKAGE, 'serve']);
    expect(parsed.mcpServers.locode.env.LOCODE_APPLICATION_ID).toBeUndefined();
    expect(parsed.mcpServers.locode.env.LOCODE_AUTH_MODE).toBe('bearer');
    expect(parsed.mcpServers.locode.env.LOCODE_MCP_STATUS_SCOPE).toBe('scope-user-app');
    expect(parsed.mcpServers.locode.env.LOCODE_MCP_CLIENT_KIND).toBe('claude-code');
    expect(parsed.mcpServers.locode.env.LOCODE_MCP_CLIENT_NAME).toBe('Claude Code');
    expect(parsed.mcpServers.locode.timeout).toBe(120000);
  });

  it('builds OpenCode MCP JSONC configuration', () => {
    const jsonc = buildOpenCodeMcpJsonc(completeInput);
    const command = buildOpenCodeMcpSetupCommand(completeInput);
    const parsed = JSON.parse(jsonc);

    expect(parsed.$schema).toBe('https://opencode.ai/config.json');
    expect(parsed.mcp.locode.type).toBe('local');
    expect(parsed.mcp.locode.command).toEqual(['npx', '--yes', LOCODE_MCP_NPM_PACKAGE, 'serve']);
    expect(parsed.mcp.locode.cwd).toBeUndefined();
    expect(parsed.mcp.locode.environment.LOCODE_AUTH_TOKEN).toBe('token-secret-1234');
    expect(parsed.mcp.locode.environment.LOCODE_AUTH_MODE).toBe('bearer');
    expect(parsed.mcp.locode.environment.LOCODE_MCP_STATUS_SCOPE).toBe('scope-user-app');
    expect(parsed.mcp.locode.environment.LOCODE_MCP_CLIENT_KIND).toBe('opencode');
    expect(parsed.mcp.locode.environment.LOCODE_MCP_CLIENT_NAME).toBe('OpenCode');
    expect(parsed.mcp.locode.environment.LOCODE_APPLICATION_ID).toBeUndefined();
    expect(parsed.mcp.locode.timeout).toBe(120000);
    expect(command).toContain('npx --yes @locode2/skills@1.0.0 install --client opencode');
    expect(command).toContain('npx --yes @locode2/skills@1.0.0 doctor --client opencode --strict');
  });

  it('reports blocking fields before copying full configuration', () => {
    expect(getCodexMcpSetupMissingFields({})).toEqual(['authToken', 'mcpStatusScope']);
    expect(
      getCodexMcpSetupMissingFields({
        ...completeInput,
        authToken: '',
      }),
    ).toEqual(['authToken']);
  });

  it('uses one account-level status scope across applications and migrates a legacy scope', () => {
    window.localStorage.clear();
    const globalKey = buildLocodeMcpStatusScopeStorageKey({ userCode: 'user-1' });
    expect(globalKey).toBe('locode.mcp.statusScope:user-1');
    window.localStorage.setItem('locode.mcp.statusScope:app-001:user-1', 'legacy-scope');

    const first = getOrCreateLocodeMcpStatusScope({
      applicationId: 'app-001',
      userCode: 'user-1',
    });
    const second = getOrCreateLocodeMcpStatusScope({
      applicationId: 'app-002',
      userCode: 'user-1',
    });

    expect(first).toBe('legacy-scope');
    expect(second).toBe('legacy-scope');
    expect(window.localStorage.getItem(globalKey!)).toBe('legacy-scope');
  });

  it('masks token display while generated content keeps the real token', () => {
    expect(maskCodexMcpToken('token-secret-1234')).toBe('toke***1234');
    expect(maskCodexMcpToken()).toBe('未读取');
    expect(buildCodexMcpToml(completeInput)).toContain('token-secret-1234');
  });

  it('keeps legacy configurations in session mode when auth mode is omitted', () => {
    const toml = buildCodexMcpToml({
      ...completeInput,
      authMode: undefined,
    });

    expect(toml).toContain('LOCODE_AUTH_MODE = "session"');
  });

  it('keeps the legacy path helper harmless while resolving the npm package', () => {
    expect(normalizeCodexMcpWorkspacePath(String.raw`C:\locode-www\\`)).toBe(
      String.raw`C:\locode-www`,
    );
    expect(buildLocodeMcpServerScriptPath(String.raw`C:\locode-www`)).toBe(LOCODE_MCP_NPM_PACKAGE);
  });
});
