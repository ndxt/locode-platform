import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveAgentApiPath } from '../../../../vendor/claude-lib/packages/locode-bridge/src/agentApi';

describe('resolveAgentApiPath', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    window.history.pushState({}, '', '/');
  });

  it('keeps the Docker /locode2 agent proxy by default', () => {
    window.history.pushState({}, '', '/locode2/');

    expect(resolveAgentApiPath('/api/agent/health')).toBe('/locode2/agents/health');
  });

  it('uses the configured Cloud agent prefix when provided', () => {
    vi.stubEnv('VITE_LOCODE_AGENT_PREFIX', '/locode/shenbi/api/agent');
    window.history.pushState({}, '', '/locode/shenbi/');

    expect(resolveAgentApiPath('/api/agent/health')).toBe('/locode/shenbi/api/agent/health');
  });

  it('keeps local development agent paths unchanged without a deployed prefix', () => {
    window.history.pushState({}, '', '/');

    expect(resolveAgentApiPath('/api/agent/health')).toBe('/api/agent/health');
  });
});
