import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { resolveConfig } from 'vite';
import { createLocodePublicDefines } from '../../../locode-public-config';

afterEach(() => vi.unstubAllEnvs());

describe('public configuration projection', () => {
  it('projects declared public fields and excludes private and unrecognized fields', () => {
    const projected = createLocodePublicDefines({
      VITE_LOCODE_API_PREFIX: '/custom/api',
      VITE_SHOW_BRAND_FOOTER: 'false',
      VITE_APPLICATIONS_DEFAULT_LOGIN_MODE: 'ldap',
      VITE_LOCODE_MCP_STATUS_TOKEN: 'browser-status-fixture',
      QWEN_API_KEY: 'private-key-fixture',
      LOCODE_MCP_STATUS_TOKEN: 'private-status-fixture',
      VITE_UNDECLARED_API_KEY: 'private-prefixed-fixture',
      MODEL_CONTEXT_CONFIG_JSON: '{"model":{"contextWindowTokens":1000}}',
    });

    expect(projected).toEqual({
      'import.meta.env.VITE_APPLICATIONS_DEFAULT_LOGIN_MODE': '"ldap"',
      'import.meta.env.VITE_LOCODE_API_PREFIX': '"/custom/api"',
      'import.meta.env.VITE_SHOW_BRAND_FOOTER': '"false"',
      'import.meta.env.VITE_LOCODE_MCP_STATUS_TOKEN': '"browser-status-fixture"',
    });
    expect(JSON.stringify(projected)).not.toContain('private-');
  });

  it('preserves configured strings without promoting absent keys to overrides', () => {
    expect(
      createLocodePublicDefines({
        VITE_LOCODE_REQUEST_TIMEOUT_MS: '60000',
        VITE_DOCUMENTS_URL: '/guide/',
        VITE_APPLICATIONS_PUBLIC_BASE: undefined,
      }),
    ).toEqual({
      'import.meta.env.VITE_DOCUMENTS_URL': '"/guide/"',
      'import.meta.env.VITE_LOCODE_REQUEST_TIMEOUT_MS': '"60000"',
    });
  });

  it.each(['locode-shell', 'applications', 'preview'])(
    '%s exposes only declared public configuration in development and production',
    async (app) => {
      vi.stubEnv('VITE_SHOW_BRAND_FOOTER', 'false');
      vi.stubEnv('VITE_UNDECLARED_API_KEY', 'private-prefixed-fixture');
      vi.stubEnv('QWEN_API_KEY', 'private-model-fixture');
      vi.stubEnv('VITE_LOCODE_API_PREFIX', '/configured/api');
      vi.stubEnv('LOCODE_API_PRESET', 'localhost');
      vi.stubEnv('LOCODE_API_TARGET', '');
      vi.stubEnv('LOCODE_API_PORT', '19090');
      vi.stubEnv('LOCODE_DEV_HOST', 'localhost');
      vi.stubEnv('APPLICATIONS_PORT', '19091');
      vi.stubEnv('VITE_APPLICATIONS_ORIGIN', '');
      const root = fileURLToPath(new URL(`../../../${app}/`, import.meta.url));
      for (const command of ['serve', 'build'] as const) {
        const config = await resolveConfig({ root, configFile: `${root}vite.config.ts` }, command);
        expect(config.env).not.toHaveProperty('VITE_UNDECLARED_API_KEY');
        expect(config.define?.['import.meta.env.VITE_SHOW_BRAND_FOOTER']).toBe('"false"');
        expect(config.define?.['import.meta.env.VITE_LOCODE_API_PREFIX']).toBe('"/configured/api"');
        expect(config.define?.['import.meta.env.VITE_APPLICATIONS_ORIGIN']).toBe('""');
        expect(config.define?.['import.meta.env.VITE_APPLICATIONS_DEV_PORT']).toBe(
          command === 'serve' && app !== 'applications' ? '"19091"' : undefined,
        );
        if (app === 'applications') expect(config.server.port).toBe(19091);
        expect(JSON.stringify(config.define)).not.toContain('private-');
        expect(config.envDir).toBe(false);
        expect(config.envPrefix).toEqual([]);
        expect(config.server.proxy?.['/apis/locode']).toMatchObject({
          target: 'http://localhost:19090',
        });
      }
    },
  );
});
