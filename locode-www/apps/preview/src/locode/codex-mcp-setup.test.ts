import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildClaudeCodeMcpAddCommand,
  buildClaudeCodeMcpJson,
  buildCodexMcpAddCommand,
  buildCodexMcpToml,
  buildLocodeMcpServerScriptPath,
  buildOpenCodeMcpJsonc,
  buildLocodeMcpStatusScopeStorageKey,
  getCodexMcpSetupMissingFields,
  getOrCreateLocodeMcpStatusScope,
  LOCODE_MCP_SERVER_RELATIVE_SCRIPT,
  maskCodexMcpToken,
  normalizeCodexMcpWorkspacePath,
} from './codex-mcp-setup';

const completeInput = {
  localWorkspacePath: String.raw`C:\Users\zhang\Code\Centit\locode-platform\locode-www`,
  baseUrl: 'http://localhost:5173',
  apiPrefix: '/locode2/api',
  authToken: 'token-secret-1234',
  mcpStatusScope: 'scope-user-app',
};

describe('codex-mcp-setup', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('builds complete Codex MCP TOML', () => {
    const toml = buildCodexMcpToml(completeInput);

    expect(toml).toContain('command = "node"');
    expect(toml).toContain(`args = ["${LOCODE_MCP_SERVER_RELATIVE_SCRIPT}"]`);
    expect(toml).toContain(
      String.raw`cwd = "C:\\Users\\zhang\\Code\\Centit\\locode-platform\\locode-www"`,
    );
    expect(toml).toContain('LOCODE_BASE_URL = "http://localhost:5173"');
    expect(toml).toContain('LOCODE_API_PREFIX = "/locode2/api"');
    expect(toml).toContain('LOCODE_AUTH_TOKEN = "token-secret-1234"');
    expect(toml).not.toContain('LOCODE_APPLICATION_ID');
    expect(toml).toContain(
      'LOCODE_MCP_STATUS_URL = "http://localhost:5173/locode2/agents/mcp/status"',
    );
    expect(toml).toContain('LOCODE_MCP_STATUS_SCOPE = "scope-user-app"');
    expect(toml).toContain('LOCODE_MCP_CLIENT_NAME = "Codex"');
  });

  it('builds a PowerShell codex mcp add command', () => {
    const command = buildCodexMcpAddCommand(completeInput);

    expect(command).toContain('codex mcp add locode');
    expect(command).toContain("--env 'LOCODE_BASE_URL=http://localhost:5173'");
    expect(command).toContain("--env 'LOCODE_AUTH_TOKEN=token-secret-1234'");
    expect(command).not.toContain('LOCODE_APPLICATION_ID');
    expect(command).toContain(
      "--env 'LOCODE_MCP_STATUS_URL=http://localhost:5173/locode2/agents/mcp/status'",
    );
    expect(command).toContain("--env 'LOCODE_MCP_STATUS_SCOPE=scope-user-app'");
    expect(command).toContain("--env 'LOCODE_MCP_CLIENT_NAME=Codex'");
    expect(command).toContain('powershell -NoProfile -ExecutionPolicy Bypass -Command');
    expect(command).toContain('Set-Location -LiteralPath');
    expect(command).toContain(
      'vendor\\claude-lib\\packages\\locode-mcp\\bin\\locode-mcp-server.mjs',
    );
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
    expect(command).toContain('--transport stdio');
    expect(command).toContain("--env 'LOCODE_AUTH_TOKEN=token-secret-1234'");
    expect(command).toContain("--env 'LOCODE_MCP_STATUS_SCOPE=scope-user-app'");
    expect(command).toContain("--env 'LOCODE_MCP_CLIENT_NAME=Claude Code'");
    expect(command).toContain('powershell -NoProfile -ExecutionPolicy Bypass -Command');
    expect(command).toContain(
      'vendor\\claude-lib\\packages\\locode-mcp\\bin\\locode-mcp-server.mjs',
    );

    const parsed = JSON.parse(json);
    expect(parsed.mcpServers.locode.command).toBe('powershell');
    expect(parsed.mcpServers.locode.env.LOCODE_APPLICATION_ID).toBeUndefined();
    expect(parsed.mcpServers.locode.env.LOCODE_MCP_STATUS_SCOPE).toBe('scope-user-app');
    expect(parsed.mcpServers.locode.env.LOCODE_MCP_CLIENT_NAME).toBe('Claude Code');
    expect(parsed.mcpServers.locode.timeout).toBe(120000);
  });

  it('builds OpenCode MCP JSONC configuration', () => {
    const jsonc = buildOpenCodeMcpJsonc(completeInput);
    const parsed = JSON.parse(jsonc);

    expect(parsed.$schema).toBe('https://opencode.ai/config.json');
    expect(parsed.mcp.locode.type).toBe('local');
    expect(parsed.mcp.locode.command).toEqual(['node', LOCODE_MCP_SERVER_RELATIVE_SCRIPT]);
    expect(parsed.mcp.locode.cwd).toBe(completeInput.localWorkspacePath);
    expect(parsed.mcp.locode.environment.LOCODE_AUTH_TOKEN).toBe('token-secret-1234');
    expect(parsed.mcp.locode.environment.LOCODE_MCP_STATUS_SCOPE).toBe('scope-user-app');
    expect(parsed.mcp.locode.environment.LOCODE_MCP_CLIENT_NAME).toBe('OpenCode');
    expect(parsed.mcp.locode.environment.LOCODE_APPLICATION_ID).toBeUndefined();
    expect(parsed.mcp.locode.timeout).toBe(120000);
  });

  it('reports blocking fields before copying full configuration', () => {
    expect(getCodexMcpSetupMissingFields({})).toEqual([
      'localWorkspacePath',
      'authToken',
      'mcpStatusScope',
    ]);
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

  it('normalizes workspace paths and resolves the local server script', () => {
    expect(normalizeCodexMcpWorkspacePath(String.raw`C:\locode-www\\`)).toBe(
      String.raw`C:\locode-www`,
    );
    expect(buildLocodeMcpServerScriptPath(String.raw`C:\locode-www`)).toBe(
      String.raw`C:\locode-www\vendor\claude-lib\packages\locode-mcp\bin\locode-mcp-server.mjs`,
    );
  });
});
