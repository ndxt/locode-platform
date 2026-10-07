import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readLocodeDevEnv } from '../../../scripts/locode-dev-config.mjs';

vi.mock('../../../scripts/locode-dev-config.mjs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../scripts/locode-dev-config.mjs')>()),
  readLocodeDevEnv: vi.fn(),
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe('vendor web shared startup configuration', () => {
  it('derives the Agent proxy from the shared host and port without exposing private fields', async () => {
    vi.mocked(readLocodeDevEnv).mockReturnValue({
      WEB_API_ENV_FILE: '/fixture/.env.local',
      LOCODE_DEV_HOST: 'dev.example.test',
      WEB_API_PORT: '3107',
      AGENT_WEB_PORT: '5177',
      VITE_DEV_HOST: '0.0.0.0',
      VITE_LOCODE_AGENT_PREFIX: '/locode2/agents',
      FIXTURE_API_KEY: 'fixture-private-key',
      VITE_PRIVATE_API_KEY: 'fixture-private-key',
    });
    const { default: config } = await import('../apps/web/vite.config.ts');
    expect(config.envDir).toBe(false);
    expect(config.envPrefix).toEqual([]);
    expect(config.server?.port).toBe(5177);
    expect(config.server?.host).toBe('0.0.0.0');
    expect(config.server?.proxy?.['/api']).toMatchObject({
      target: 'http://dev.example.test:3107',
    });
    expect(config.define).toEqual({
      'import.meta.env.VITE_LOCODE_AGENT_PREFIX': '"/locode2/agents"',
    });
  });

  it('preserves an explicit Agent origin and the standalone UI default port', async () => {
    vi.mocked(readLocodeDevEnv).mockReturnValue({
      WEB_API_ENV_FILE: '/fixture/.env.local',
      LOCODE_DEV_HOST: 'dev.example.test',
      WEB_API_PORT: '3107',
      WEB_API_ORIGIN: 'https://agent.example.test',
    });
    const { default: config } = await import('../apps/web/vite.config.ts');
    expect(config.server?.port).toBe(5173);
    expect(config.server?.proxy?.['/api']).toMatchObject({
      target: 'https://agent.example.test',
    });
  });
});
