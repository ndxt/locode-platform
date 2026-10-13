import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CallToolResultSchema, ListToolsResultSchema } from '@modelcontextprotocol/sdk/types.js';
import {
  ResearchSourceError,
  type ResearchSearchProvider,
  type WebSearchSource,
} from '@local/claude-code-agent-core';

const ENDPOINT = 'https://open.bigmodel.cn/api/mcp/web_search_prime/mcp';
const TOOL_NAME = 'web_search_prime';
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_EXCHANGES = 8;
const MAX_TOOLS = 100;
const MAX_PAGES = 3;
const MAX_TIME_MS = 30_000;

export interface ZhipuResearchSearchObservation {
  phase: 'started' | 'request' | 'completed' | 'failed';
  httpExchanges: number;
  toolCalls: number;
  responseBytes: number;
  durationMs: number;
}

export interface ZhipuResearchSearchOptions {
  /** Server-owned credential. Never supplied by a browser or tool argument. */
  apiKey?: string;
  fetchImpl?: typeof fetch;
  /** May shorten the fixed total deadline, never increase it. */
  timeoutMs?: number;
  /** Safe counters only; no query, key, header, session, response or sources. */
  observe?: (event: ZhipuResearchSearchObservation) => void;
}

/** Independent real MCP search; this never calls the configured language model. */
export function createZhipuResearchSearchProvider(
  options: ZhipuResearchSearchOptions,
): ResearchSearchProvider {
  const timeoutMs = options.timeoutMs ?? MAX_TIME_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_TIME_MS)
    throw new ResearchSourceError('RESEARCH_INPUT_INVALID', 'Invalid Search MCP time budget.');
  const key = options.apiKey?.trim();
  const fetcher = options.fetchImpl ?? globalThis.fetch;
  return async ({ query, domains, signal }) => {
    signal?.throwIfAborted();
    if (!key)
      return { status: 'not_configured', reason: 'Official Zhipu Search MCP is not configured.' };
    const startedAt = Date.now();
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const timer = setTimeout(() => controller.abort(searchFailed()), timeoutMs);
    const stats = { httpExchanges: 0, toolCalls: 0, responseBytes: 0 };
    const secrets = [key, `Bearer ${key}`];
    const args = {
      search_query: query,
      content_size: 'medium',
      location: 'cn',
      // The live provider ignored this hint. Local service domain filtering stays authoritative.
      ...(domains?.length === 1 ? { search_domain_filter: domains[0] } : {}),
    };
    const requestCounts = { initialize: 0, initialized: 0, list: 0, get: 0 };
    let ready = false;
    let completed = false;
    const pendingHeaders = new Set<Promise<Response>>();
    const observe = (phase: ZhipuResearchSearchObservation['phase']) =>
      options.observe?.({ phase, ...stats, durationMs: Math.max(0, Date.now() - startedAt) });
    const checkLive = () => {
      controller.signal.throwIfAborted();
      if (Date.now() - startedAt >= timeoutMs) throw searchFailed();
    };
    const guardedFetch: typeof fetch = (input, init = {}) => {
      const pending = (async () => {
        checkLive();
        if (
          new URL(typeof input === 'string' || input instanceof URL ? input : input.url).href !==
            ENDPOINT ||
          stats.httpExchanges >= MAX_EXCHANGES
        )
          throw searchFailed();
        const method = (
          init.method ?? (input instanceof Request ? input.method : 'GET')
        ).toUpperCase();
        if (method === 'GET') {
          if (requestCounts.initialized !== 1 || requestCounts.get++ !== 0) throw searchFailed();
        } else {
          if (method !== 'POST' || typeof init.body !== 'string') throw searchFailed();
          const payload: unknown = JSON.parse(init.body);
          if (
            !isRecord(payload) ||
            payload.jsonrpc !== '2.0' ||
            Object.keys(payload).some(
              (field) => !['jsonrpc', 'id', 'method', 'params'].includes(field),
            )
          )
            throw searchFailed();
          if (payload.method === 'initialize') {
            if (requestCounts.initialize++ !== 0) throw searchFailed();
          } else if (payload.method === 'notifications/initialized') {
            if (requestCounts.initialize !== 1 || requestCounts.initialized++ !== 0)
              throw searchFailed();
          } else if (payload.method === 'tools/list') {
            if (requestCounts.initialized !== 1 || requestCounts.list++ >= MAX_PAGES)
              throw searchFailed();
          } else if (payload.method === 'tools/call') {
            if (
              !ready ||
              stats.toolCalls !== 0 ||
              !isRecord(payload.params) ||
              Object.keys(payload.params).some((field) => !['name', 'arguments'].includes(field)) ||
              payload.params.name !== TOOL_NAME ||
              canonical(payload.params.arguments) !== canonical(args)
            )
              throw searchFailed();
            stats.toolCalls += 1;
          } else throw searchFailed();
        }
        const headers = new Headers(input instanceof Request ? input.headers : undefined);
        new Headers(init.headers).forEach((value, name) => headers.set(name, value));
        if (headers.has('last-event-id') || headers.has('x-auth-token')) throw searchFailed();
        headers.set('authorization', `Bearer ${key}`);
        stats.httpExchanges += 1;
        observe('request');
        const requestSignal = init.signal
          ? AbortSignal.any([controller.signal, init.signal])
          : controller.signal;
        const response = await withAbort(
          fetcher(ENDPOINT, {
            ...init,
            method,
            headers,
            signal: requestSignal,
            redirect: 'manual',
          }),
          requestSignal,
        );
        if (
          response.redirected ||
          (response.url && response.url !== ENDPOINT) ||
          (!response.ok && !(method === 'GET' && response.status === 405))
        ) {
          void response.body?.cancel().catch(() => undefined);
          throw searchFailed();
        }
        const session = response.headers.get('mcp-session-id');
        if (session) secrets.push(session);
        const declared = response.headers.get('content-length');
        if (
          declared &&
          /^\d+$/.test(declared) &&
          Number(declared) + stats.responseBytes > MAX_BYTES
        ) {
          void response.body?.cancel().catch(() => undefined);
          throw searchFailed();
        }
        if (!response.body) return response;
        const reader = response.body.getReader();
        let cancelled = false;
        const body = new ReadableStream<Uint8Array>({
          async pull(out) {
            try {
              const next = await withAbort(reader.read(), requestSignal);
              if (cancelled) return;
              if (next.done) {
                out.close();
                return;
              }
              stats.responseBytes += next.value.byteLength;
              if (stats.responseBytes > MAX_BYTES) throw searchFailed();
              out.enqueue(next.value);
            } catch {
              if (cancelled) return;
              controller.abort(searchFailed());
              void reader.cancel().catch(() => undefined);
              out.error(searchFailed());
            }
          },
          cancel() {
            cancelled = true;
            return reader.cancel().catch(() => undefined);
          },
        });
        return new Response(body, { status: response.status, headers: response.headers });
      })().catch((error: unknown) => {
        if (!controller.signal.aborted) controller.abort(searchFailed());
        throw error;
      });
      pendingHeaders.add(pending);
      void pending.finally(() => pendingHeaders.delete(pending)).catch(() => undefined);
      return pending;
    };
    const client = new Client(
      { name: 'locode-zhipu-research', version: '1.0.0' },
      { capabilities: {} },
    );
    client.onerror = () => {
      if (!controller.signal.aborted) controller.abort(searchFailed());
    };
    try {
      observe('started');
      const transport = new StreamableHTTPClientTransport(new URL(ENDPOINT), {
        fetch: guardedFetch,
        reconnectionOptions: {
          maxRetries: 0,
          initialReconnectionDelay: 1,
          maxReconnectionDelay: 1,
          reconnectionDelayGrowFactor: 1,
        },
      });
      const requestOptions = () => ({
        signal: controller.signal,
        timeout: Math.max(1, timeoutMs - (Date.now() - startedAt)),
        maxTotalTimeout: Math.max(1, timeoutMs - (Date.now() - startedAt)),
        resetTimeoutOnProgress: false,
      });
      await withAbort(client.connect(transport, requestOptions()), controller.signal);
      let cursor: string | undefined;
      const seenCursors = new Set<string>();
      const names = new Set<string>();
      let found = false;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const catalog = await withAbort(
          client.request(
            { method: 'tools/list', params: cursor ? { cursor } : {} },
            ListToolsResultSchema,
            requestOptions(),
          ),
          controller.signal,
        );
        rejectEcho(catalog, secrets);
        for (const tool of catalog.tools) {
          if (names.has(tool.name) || names.size >= MAX_TOOLS) throw searchFailed();
          names.add(tool.name);
          if (tool.name === TOOL_NAME) {
            if (!observedInputSchema(tool.inputSchema)) throw searchFailed();
            found = true;
          }
        }
        cursor = catalog.nextCursor;
        if (cursor === undefined) break;
        if (!cursor || cursor.length > 4096 || seenCursors.has(cursor)) throw searchFailed();
        seenCursors.add(cursor);
      }
      if (!found || cursor !== undefined) throw searchFailed();
      await withAbort(Promise.all([...pendingHeaders]), controller.signal);
      checkLive();
      ready = true;
      const result = await withAbort(
        client.request(
          { method: 'tools/call', params: { name: TOOL_NAME, arguments: args } },
          CallToolResultSchema,
          requestOptions(),
        ),
        controller.signal,
      );
      rejectEcho(result, secrets);
      const sources = parseZhipuSearchMcpResult(result);
      await withAbort(Promise.all([...pendingHeaders]), controller.signal);
      checkLive();
      completed = true;
      // Node/Browser ResearchSourceService applies public URL, domain, duplicate and maxResults filters.
      return { status: 'ok', sources };
    } catch {
      signal?.throwIfAborted();
      throw searchFailed();
    } finally {
      clearTimeout(timer);
      controller.abort();
      await client.close().catch(() => undefined); // Local close only; never DELETE/terminateSession.
      signal?.removeEventListener('abort', abort);
      observe(completed ? 'completed' : 'failed');
    }
  };
}

/** The one live observed wire shape: single text JSON -> string -> one JSON array parse. */
export function parseZhipuSearchMcpResult(result: unknown): WebSearchSource[] {
  if (
    !isRecord(result) ||
    result.isError === true ||
    result.structuredContent !== undefined ||
    !Array.isArray(result.content) ||
    result.content.length !== 1 ||
    !isRecord(result.content[0]) ||
    result.content[0].type !== 'text' ||
    typeof result.content[0].text !== 'string'
  )
    throw searchFailed();
  let encoded: unknown, rows: unknown;
  try {
    encoded = JSON.parse(result.content[0].text);
  } catch {
    throw searchFailed();
  }
  if (typeof encoded !== 'string') throw searchFailed();
  try {
    rows = JSON.parse(encoded);
  } catch {
    throw searchFailed();
  }
  if (!Array.isArray(rows) || rows.length > MAX_TOOLS) throw searchFailed();
  return rows.map((row: unknown) => {
    if (
      !isRecord(row) ||
      Object.keys(row).sort().join(',') !== 'content,link,refer,title' ||
      ['title', 'link', 'content', 'refer'].some((name) => typeof row[name] !== 'string') ||
      !(row.link as string).trim() ||
      !(row.title as string).trim() ||
      !(row.refer as string).trim()
    )
      throw searchFailed();
    return { title: row.title as string, url: row.link as string, snippet: row.content as string };
  });
}

function observedInputSchema(schema: unknown): boolean {
  const properties = isRecord(schema) ? schema.properties : undefined;
  return (
    isRecord(schema) &&
    schema.type === 'object' &&
    schema.additionalProperties === false &&
    canonical(schema.required) === '["search_query"]' &&
    isRecord(properties) &&
    Object.keys(properties).sort().join(',') ===
      'content_size,location,search_domain_filter,search_query,search_recency_filter' &&
    Object.values(properties).every((value) => isRecord(value) && value.type === 'string')
  );
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function canonical(value: unknown): string | undefined {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (isRecord(value))
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + canonical(value[key]))
        .join(',') +
      '}'
    );
  return JSON.stringify(value);
}
function rejectEcho(value: unknown, secrets: string[]): void {
  const text = JSON.stringify(value);
  if (secrets.some((secret) => secret && text.includes(secret))) throw searchFailed();
}
function searchFailed(): ResearchSourceError {
  return new ResearchSourceError(
    'RESEARCH_SEARCH_FAILED',
    'Official Zhipu Search MCP request failed.',
    false,
  );
}
async function withAbort<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  let onAbort: () => void;
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([pending, aborted]);
  } finally {
    signal.removeEventListener('abort', onAbort!);
  }
}
