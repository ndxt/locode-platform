import 'fake-indexeddb/auto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResearchSourceError } from '@local/claude-code-agent-runtime/browser';
import type { LocodeArtifactServiceOptions } from '../packages/locode-mcp/src/artifactService.js';
import { artifactDiffDigest } from '../packages/locode-mcp/src/artifactDiff.js';
import { createLocodeRuntimeHost } from '../packages/locode-bridge/src/runtimeHost.js';
import { createLocodeBrowserResearchSourceService } from '../packages/locode-bridge/src/locodeResearchSourceService.js';
import { createNodeResearchSourceService } from '../packages/node/src/runtime/researchSources.js';
import { createResearchSearchHandler } from '../apps/web-api/src/researchSearch.js';
import { createMemoryWorkspaceAdapter } from './browserHarness.js';

// Resolve the public entry from its production owner, which declares this workspace dependency.
const requireBridge = createRequire(
  new URL('../packages/locode-bridge/package.json', import.meta.url),
);
const { createLocodeResearchRuntimeSearchProvider } = await import(
  pathToFileURL(requireBridge.resolve('@local/claude-code-agent-locode-mcp/browser')).href
);
const requireWebApi = createRequire(new URL('../apps/web-api/package.json', import.meta.url));
const { Hono } = await import(pathToFileURL(requireWebApi.resolve('hono')).href);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Locode browser and stdio research use the same public authorized proxy', () => {
  it.each(['browser', 'stdio'] as const)(
    '%s preserves actual Hono runtime failure retryability through the public proxy and host service',
    async (host) => {
      const scope = {
        applicationId: 'http-retryability-app',
        topUnit: 'http-retryability-tenant',
        sessionId: 'http-retryability-session',
        ownerFingerprint: 'a'.repeat(64),
      };
      for (const retryable of [false, true]) {
        const nativeProvider = vi.fn(async () => {
          throw new ResearchSourceError(
            'RESEARCH_SEARCH_FAILED',
            'Untrusted remote failure detail',
            retryable,
          );
        });
        const authenticate = vi.fn(async (headers: Headers) => {
          expect(headers.get('x-auth-token')).toBe('synthetic-session-token');
          return { userId: 'verified-user' };
        });
        const app = new Hono();
        app.post(
          '/api/agent/research/search',
          createResearchSearchHandler({
            authenticate,
            async authorizeScope(input) {
              expect(input.manage).toBe(true);
              expect(input.userId).toBe('verified-user');
              expect(input.applicationId).toBe(scope.applicationId);
              return { applicationId: scope.applicationId, topUnit: scope.topUnit };
            },
            resolveProvider() {
              return nativeProvider;
            },
          }),
        );
        const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) =>
          app.fetch(new Request(url, init)),
        );
        const searchProvider = createLocodeResearchRuntimeSearchProvider({
          endpoint: 'https://agent.example/api/agent/research/search',
          auth: { kind: 'session', token: 'synthetic-session-token' },
          fetchImpl,
        });
        const service =
          host === 'browser'
            ? createLocodeBrowserResearchSourceService({ scope, searchProvider })
            : createNodeResearchSourceService({ scope, searchProvider });
        const result = await service.search({ query: 'fixture only' });
        expect(result).toMatchObject({
          status: 'failed',
          sources: [],
          error: { code: 'RESEARCH_SEARCH_FAILED', retryable },
        });
        expect(JSON.stringify(result)).not.toContain('Untrusted remote failure detail');
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(authenticate).toHaveBeenCalledTimes(1);
        expect(nativeProvider).toHaveBeenCalledTimes(1);
      }
    },
  );

  it.each(['browser', 'stdio'] as const)(
    '%s preserves known provider retryability and keeps unknown errors retryable',
    async (host) => {
      const scope = {
        applicationId: 'retryability-app',
        topUnit: 'retryability-tenant',
        sessionId: 'retryability-session',
        ownerFingerprint: 'a'.repeat(64),
      };
      for (const [error, retryable] of [
        [new ResearchSourceError('RESEARCH_SEARCH_FAILED', 'Finite search stopped', false), false],
        [
          new ResearchSourceError('RESEARCH_SEARCH_FAILED', 'Temporary provider failure', true),
          true,
        ],
        [new Error('Unknown provider failure'), true],
      ] as const) {
        const searchProvider = vi.fn(async () => {
          throw error;
        });
        const service =
          host === 'browser'
            ? createLocodeBrowserResearchSourceService({ scope, searchProvider })
            : createNodeResearchSourceService({ scope, searchProvider });
        expect(await service.search({ query: 'fixture only' })).toMatchObject({
          status: 'failed',
          sources: [],
          error: { code: 'RESEARCH_SEARCH_FAILED', retryable },
        });
        expect(searchProvider).toHaveBeenCalledTimes(1);
      }
    },
  );

  it('injects the public proxy into the actual Browser host with the same trusted scope and local filtering as stdio', async () => {
    const projectId = `research-proxy-${crypto.randomUUID()}`;
    const sessionId = 'research-proxy-session';
    const scope = {
      applicationId: projectId,
      topUnit: 'tenant-fixture',
      sessionId,
      ownerFingerprint: await artifactDiffDigest({ userCode: 'verified-user' }),
    };
    const requests: unknown[] = [];
    const endpoint = 'https://agent.example/api/agent/research/search';
    const fetchImpl: typeof fetch = async (url, init) => {
      expect(String(url)).toBe(endpoint);
      expect(new Headers(init?.headers).get('x-auth-token')).toBe('synthetic-session-token');
      requests.push(JSON.parse(init!.body as string));
      return Response.json({
        status: 'ok',
        sources: [
          { url: 'https://standards.example/norm', title: 'Norm', snippet: 'Actual host data' },
          { url: 'https://outside.example/ignored' },
        ],
      });
    };
    const provider = createLocodeResearchRuntimeSearchProvider({
      endpoint,
      auth: { kind: 'session', token: 'synthetic-session-token' },
      fetchImpl,
    });
    const genericFetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ level: 'off', maxLevel: 'off' }),
    );
    vi.stubGlobal('fetch', genericFetch);
    let factory: NonNullable<LocodeArtifactServiceOptions['researchSourceFactory']> | undefined;
    const host = await createLocodeRuntimeHost({
      projectId,
      sessionId,
      workspace: createMemoryWorkspaceAdapter() as never,
      traceLevel: 'off',
      locodeContext: {
        applicationId: projectId,
        topUnit: scope.topUnit,
        userCode: 'verified-user',
      },
      researchSearchProvider: provider,
      createArtifactService(sourceFactory) {
        factory = sourceFactory;
        return undefined as never; // Capture the actual host-created research factory without artifact writes.
      },
    });
    try {
      const browser = await factory!(scope);
      const stdio = createNodeResearchSourceService({ scope, searchProvider: provider });
      const input = { query: 'norms', domains: ['standards.example'], maxResults: 1 };
      const browserResult = await browser.search(input);
      const stdioResult = await stdio.search(input);
      expect(browserResult).toEqual(stdioResult);
      expect(browserResult.status).toBe('ok');
      expect(browserResult.sources).toHaveLength(1);
      expect(requests).toEqual(
        Array(2).fill({
          query: 'norms',
          domains: ['standards.example'],
          maxResults: 1,
          applicationId: projectId,
          topUnit: scope.topUnit,
          sessionId,
        }),
      );
      expect(genericFetch.mock.calls.some(([url]) => String(url).includes('/model/stream'))).toBe(
        false,
      );
    } finally {
      await host.dispose();
      await host.db.delete();
    }
  });
});
