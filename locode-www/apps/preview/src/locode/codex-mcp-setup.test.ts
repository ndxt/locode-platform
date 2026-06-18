import { describe, expect, it } from 'vitest';
import {
  buildCodexMcpAddCommand,
  buildCodexMcpToml,
  buildLocodeMcpServerScriptPath,
  getCodexMcpSetupMissingFields,
  LOCODE_MCP_SERVER_RELATIVE_SCRIPT,
  maskCodexMcpToken,
  normalizeCodexMcpWorkspacePath,
} from './codex-mcp-setup';

const completeInput = {
  localWorkspacePath: String.raw`C:\Users\zhang\Code\Centit\locode-platform\locode-www`,
  baseUrl: 'http://localhost:5173',
  apiPrefix: '/apis/locode',
  authToken: 'token-secret-1234',
  applicationId: 'app-001',
};

describe('codex-mcp-setup', () => {
  it('builds complete Codex MCP TOML', () => {
    const toml = buildCodexMcpToml(completeInput);

    expect(toml).toContain('command = "node"');
    expect(toml).toContain(`args = ["${LOCODE_MCP_SERVER_RELATIVE_SCRIPT}"]`);
    expect(toml).toContain(
      String.raw`cwd = "C:\\Users\\zhang\\Code\\Centit\\locode-platform\\locode-www"`,
    );
    expect(toml).toContain('LOCODE_BASE_URL = "http://localhost:5173"');
    expect(toml).toContain('LOCODE_API_PREFIX = "/apis/locode"');
    expect(toml).toContain('LOCODE_AUTH_TOKEN = "token-secret-1234"');
    expect(toml).toContain('LOCODE_APPLICATION_ID = "app-001"');
  });

  it('builds a PowerShell codex mcp add command', () => {
    const command = buildCodexMcpAddCommand(completeInput);

    expect(command).toContain('codex mcp add locode');
    expect(command).toContain("--env 'LOCODE_BASE_URL=http://localhost:5173'");
    expect(command).toContain("--env 'LOCODE_AUTH_TOKEN=token-secret-1234'");
    expect(command).toContain("--env 'LOCODE_APPLICATION_ID=app-001'");
    expect(command).toContain('powershell -NoProfile -ExecutionPolicy Bypass -Command');
    expect(command).toContain('Set-Location -LiteralPath');
    expect(command).toContain(
      'vendor\\claude-lib\\packages\\locode-mcp\\bin\\locode-mcp-server.mjs',
    );
  });

  it('reports blocking fields before copying full configuration', () => {
    expect(getCodexMcpSetupMissingFields({})).toEqual([
      'localWorkspacePath',
      'authToken',
      'applicationId',
    ]);
    expect(
      getCodexMcpSetupMissingFields({
        ...completeInput,
        authToken: '',
      }),
    ).toEqual(['authToken']);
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
