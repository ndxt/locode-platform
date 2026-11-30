/**
 * @vitest-environment jsdom
 * @vitest-environment-options {"url":"https://cloud.centit.com/locode/shenbi/ide?id=Psi6bunp"}
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveAgentHttpUrl, resolveAgentWebSocketUrl } from './useLocodePreviewHost';

describe('Cloud agent realtime URLs', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('uses the Cloud namespace and upgrades HTTPS to WSS', () => {
    vi.stubEnv('VITE_LOCODE_AGENT_PREFIX', '/locode/shenbi/api/agent');

    expect(resolveAgentHttpUrl('/api/agent/health')).toBe(
      'https://cloud.centit.com/locode/shenbi/api/agent/health',
    );
    expect(
      resolveAgentWebSocketUrl('/api/agent/mcp/status/ws', {
        applicationId: 'Psi6bunp',
        statusScope: 'scope-1',
      }),
    ).toBe(
      'wss://cloud.centit.com/locode/shenbi/api/agent/mcp/status/ws?applicationId=Psi6bunp&statusScope=scope-1',
    );
  });
});
