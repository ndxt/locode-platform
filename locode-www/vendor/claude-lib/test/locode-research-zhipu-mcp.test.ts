import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  createZhipuResearchSearchProvider,
  parseZhipuSearchMcpResult,
} from '../packages/node/src/runtime/zhipuResearchSearch.js';
import { createNodeResearchSourceService } from '../packages/node/src/runtime/researchSources.js';
import { createLocodeBrowserResearchSourceService } from '../packages/locode-bridge/src/locodeResearchSourceService.js';

const fixture = JSON.parse(
  await readFile(new URL('./fixtures/zhipu_search_prime_20261013.json', import.meta.url), 'utf8'),
);
const rows = JSON.parse(JSON.parse(fixture.result.content[0].text));
const key = 'synthetic-regression-key';
const scope = {
  applicationId: 'app-fixture',
  topUnit: 'tenant-fixture',
  sessionId: 'session-fixture',
  ownerFingerprint: 'a'.repeat(64),
};
const input = { query: 'fixture search only', maxResults: 25, scope };

function peer(
  options: {
    nonnullInitializedBody?: boolean;
    initializeSse?: boolean;
    getBody?: string;
    getDelayMs?: number;
    invalidSchema?: boolean;
    wrongName?: boolean;
    wire?: unknown;
    denied?: boolean;
    hang?: boolean;
    overflow?: boolean;
    abort?: AbortController;
  },
  methods: string[],
): typeof fetch {
  return async (url, init) => {
    expect(String(url)).toBe('https://open.bigmodel.cn/api/mcp/web_search_prime/mcp');
    expect(init?.redirect).toBe('manual');
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${key}`);
    if (init?.method === 'GET') {
      methods.push('GET');
      if (options.getDelayMs)
        await new Promise((resolve) => setTimeout(resolve, options.getDelayMs));
      return new Response(options.getBody ?? null, { status: 405 });
    }
    const request = JSON.parse(init!.body as string);
    methods.push(request.method);
    const reply = (result: unknown) =>
      new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }), {
        headers: { 'content-type': 'application/json' },
      });
    if (request.method === 'initialize') {
      const result = {
        protocolVersion: request.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'mock-peer', version: '1' },
      };
      if (options.initializeSse)
        return new Response(
          `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: request.id, result })}\n\n`,
          { headers: { 'content-type': 'text/event-stream' } },
        );
      return reply(result);
    }
    if (request.method === 'notifications/initialized')
      return new Response(options.nonnullInitializedBody ? '' : null, { status: 202 });
    if (request.method === 'tools/list') {
      const tool = structuredClone(fixture.tool);
      if (options.invalidSchema) tool.inputSchema.properties.search_query.type = 'number';
      if (options.wrongName) tool.name = 'webSearchPrime';
      return reply({ tools: [tool] });
    }
    expect(request.method).toBe('tools/call');
    expect(request.params.name).toBe('web_search_prime');
    expect(request.params.arguments.search_query).toBe(input.query);
    if (options.denied) return new Response('untrusted provider body', { status: 429 });
    if (options.abort) options.abort.abort();
    if (options.hang || options.abort) return await new Promise<Response>(() => {});
    if (options.overflow)
      return new Response(
        new ReadableStream({
          start(out) {
            out.enqueue(new Uint8Array(2 * 1024 * 1024 + 1));
            out.close();
          },
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    return reply(options.wire ?? fixture.result);
  };
}

describe('official Zhipu Search MCP uses observed native protocol without a model fallback', () => {
  it('preserves all seven native title/link/content records from the exact two-layer JSON encoding', () => {
    expect(parseZhipuSearchMcpResult(fixture.result)).toEqual(
      rows.map((row: Record<string, string>) => ({
        title: row.title,
        url: row.link,
        snippet: row.content,
      })),
    );
    expect(rows).toHaveLength(7);
  });

  it.each([
    ['prose', { content: [{ type: 'text', text: 'See https://docs.bigmodel.cn' }] }],
    ['one encoding', { content: [{ type: 'text', text: JSON.stringify(rows) }] }],
    ['structured content', { structuredContent: { records: rows }, content: [] }],
    ['tool error', { ...fixture.result, isError: true }],
  ])('rejects %s without extracting guessed links or alternate response shapes', (_name, wire) => {
    expect(() => parseZhipuSearchMcpResult(wire)).toThrowError(
      expect.objectContaining({ code: 'RESEARCH_SEARCH_FAILED' }),
    );
  });

  it('performs one SDK search and applies local domain and result limits even when the live provider ignored its hint', async () => {
    for (const [domain, maxResults, status, count] of [
      ['docs.bigmodel.cn', 25, 'empty', 0],
      ['bigmodel.cn', 1, 'ok', 1],
    ] as const) {
      const methods: string[] = [];
      const searchProvider = createZhipuResearchSearchProvider({
        apiKey: key,
        fetchImpl: peer({}, methods),
      });
      const service = createNodeResearchSourceService({ scope, searchProvider });
      const result = await service.search({ query: input.query, domains: [domain], maxResults });
      expect(result.status).toBe(status);
      expect(result.sources).toHaveLength(count);
      expect(methods.filter((method) => method === 'tools/call')).toHaveLength(1);
      expect(methods.length).toBeLessThanOrEqual(8);
    }
  });

  it.each([
    ['empty nonnull 202 body', { nonnullInitializedBody: true }],
    ['nonnull 405 body', { getBody: 'Synthetic method not allowed.' }],
    [
      'SSE initialization, empty nonnull 202 and delayed nonnull 405',
      {
        initializeSse: true,
        nonnullInitializedBody: true,
        getBody: 'Synthetic method not allowed.',
        getDelayMs: 25,
      },
    ],
  ] as const)('accepts SDK response cancellation: %s', async (_label, options) => {
    const methods: string[] = [];
    const provider = createZhipuResearchSearchProvider({
      apiKey: key,
      fetchImpl: peer(options, methods),
    });
    const result = await provider(input);
    expect(result).toMatchObject({ status: 'ok', sources: expect.any(Array) });
    expect(result.status === 'ok' && result.sources).toHaveLength(7);
    expect(methods.filter((method) => method === 'GET')).toHaveLength(1);
    expect(methods.filter((method) => method === 'tools/call')).toHaveLength(1);
    expect(methods.length).toBeLessThanOrEqual(8);
  });

  it.each([
    ['wrong native name', { wrongName: true }, 0],
    ['changed schema', { invalidSchema: true }, 0],
    ['denied', { denied: true }, 1],
    ['unknown result', { wire: { content: [{ type: 'text', text: 'unknown prose' }] } }, 1],
    ['actual body overflow', { overflow: true }, 1],
    ['timeout', { hang: true }, 1],
  ])('stops %s with no alternate tool, replay or model request', async (_name, options, calls) => {
    const methods: string[] = [];
    const provider = createZhipuResearchSearchProvider({
      apiKey: key,
      fetchImpl: peer(options, methods),
      timeoutMs: 100,
    });
    await expect(provider(input)).rejects.toMatchObject({
      code: 'RESEARCH_SEARCH_FAILED',
      retryable: false,
    });
    expect(methods.filter((method) => method === 'tools/call')).toHaveLength(calls);
    expect(methods.filter((method) => method === 'initialize')).toHaveLength(1);
  });

  it('forwards caller cancellation and missing configuration before any implicit retry', async () => {
    const controller = new AbortController();
    const methods: string[] = [];
    const provider = createZhipuResearchSearchProvider({
      apiKey: key,
      fetchImpl: peer({ abort: controller }, methods),
    });
    await expect(provider({ ...input, signal: controller.signal })).rejects.toBeDefined();
    expect(methods.filter((method) => method === 'tools/call')).toHaveLength(1);
    expect((await createZhipuResearchSearchProvider({})(input)).status).toBe('not_configured');
  });

  it.each(['node', 'browser'] as const)(
    '%s keeps the actual finite MCP failure non-retryable through the shared service',
    async (host) => {
      const methods: string[] = [];
      const searchProvider = createZhipuResearchSearchProvider({
        apiKey: key,
        fetchImpl: peer({ denied: true }, methods),
      });
      const service =
        host === 'node'
          ? createNodeResearchSourceService({ scope, searchProvider })
          : createLocodeBrowserResearchSourceService({ scope, searchProvider });
      expect(await service.search({ query: input.query })).toMatchObject({
        status: 'failed',
        sources: [],
        error: { code: 'RESEARCH_SEARCH_FAILED', retryable: false },
      });
      expect(methods.filter((method) => method === 'tools/call')).toHaveLength(1);
    },
  );
});
