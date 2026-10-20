import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { LRUCache } from 'lru-cache';
import TurndownService from 'turndown';
import type {
  ModelAdapter,
  RuntimeMessage,
  WebFetchRuntimeOptions,
} from '@local/claude-code-agent-core';

const DEFAULT_CACHE_TTL_MS = 15 * 60 * 1000;
const DEFAULT_MAX_CACHE_BYTES = 50 * 1024 * 1024;
const DEFAULT_MAX_CONTENT_BYTES = 10 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_MARKDOWN_CHARS = 100_000;
const MAX_REDIRECTS = 10;

export type WebFetchResult =
  | {
      type: 'content';
      url: string;
      finalUrl: string;
      status: number;
      statusText: string;
      contentType: string;
      bytes: number;
      markdown: string;
      persistedPath?: string;
      persistedSize?: number;
      fromCache?: boolean;
    }
  | {
      type: 'redirect';
      originalUrl: string;
      redirectUrl: string;
      status: number;
      statusText: string;
    };

type CacheEntry = Extract<WebFetchResult, { type: 'content' }>;

export class RuntimeWebFetchClient {
  private readonly options: Required<WebFetchRuntimeOptions>;
  private readonly cache: LRUCache<string, CacheEntry>;
  private readonly fetchedBytes = new WeakMap<CacheEntry, Buffer>();
  private turndown?: TurndownService;

  constructor(
    private readonly input: {
      model?: string;
      modelAdapter?: ModelAdapter;
      options?: WebFetchRuntimeOptions;
      /** Content-only research can retain bytes in memory without a duplicate disk artifact. */
      persistBinaryContent?: boolean;
    } = {},
  ) {
    this.options = {
      enabled: input.options?.enabled ?? false,
      cacheTtlMs: input.options?.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS,
      maxCacheBytes: input.options?.maxCacheBytes ?? DEFAULT_MAX_CACHE_BYTES,
      maxContentBytes: input.options?.maxContentBytes ?? DEFAULT_MAX_CONTENT_BYTES,
      timeoutMs: input.options?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      maxMarkdownChars: input.options?.maxMarkdownChars ?? DEFAULT_MAX_MARKDOWN_CHARS,
      summaryModel: input.options?.summaryModel ?? '',
    };
    this.cache = new LRUCache<string, CacheEntry>({
      ttl: this.options.cacheTtlMs,
      maxSize: this.options.maxCacheBytes,
      sizeCalculation: (entry) =>
        Math.max(1, entry.bytes + Buffer.byteLength(entry.markdown, 'utf8')),
    });
  }

  async fetch(url: string, signal?: AbortSignal): Promise<WebFetchResult> {
    signal?.throwIfAborted();
    const valid = validateUrl(url);
    const cached = this.cache.get(valid);
    if (cached) {
      const result = { ...cached, fromCache: true };
      const bytes = this.fetchedBytes.get(cached);
      if (bytes) this.fetchedBytes.set(result, bytes);
      return result;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
    try {
      const result = await this.fetchWithRedirects(
        upgradeHttp(valid),
        signal ? AbortSignal.any([controller.signal, signal]) : controller.signal,
        valid,
      );
      if (result.type === 'content') {
        this.cache.set(valid, result);
      }
      return result;
    } finally {
      clearTimeout(timeout);
    }
  }

  /** Only the exact response object returned by this client grants access to its owned bytes. */
  readFetchedBytes(result: CacheEntry, maxBytes: number): Uint8Array {
    const bytes = this.fetchedBytes.get(result);
    if (!bytes) throw new Error('WebFetch response bytes are not owned by this client.');
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
      throw new Error('WebFetch byte reader requires a positive byte budget.');
    }
    if (bytes.byteLength > maxBytes) {
      throw new Error(`WebFetch response exceeds the reader byte budget (${maxBytes}).`);
    }
    return Uint8Array.from(bytes);
  }

  async applyPrompt(
    prompt: string,
    markdown: string,
    signal: AbortSignal,
    sessionId?: string,
  ): Promise<string> {
    if (!this.input.modelAdapter) {
      throw new Error('WebFetch prompt processing requires a configured model adapter.');
    }
    const truncated =
      markdown.length > this.options.maxMarkdownChars
        ? `${markdown.slice(0, this.options.maxMarkdownChars)}\n\n[Content truncated due to length.]`
        : markdown;
    const userPrompt = [
      'Web page content:',
      '---',
      truncated,
      '---',
      '',
      prompt,
      '',
      'Provide a concise response based only on the content above.',
    ].join('\n');
    const messages: RuntimeMessage[] = [
      {
        id: 'webfetch_user',
        role: 'user',
        content: userPrompt,
      },
    ];
    let text = '';
    for await (const event of this.input.modelAdapter.stream({
      model: this.options.summaryModel || this.input.model,
      system: 'You summarize and extract information from fetched web content.',
      messages,
      tools: [],
      signal,
      metadata: { querySource: 'web_fetch_apply', ...(sessionId ? { sessionId } : {}) },
    })) {
      if (event.type === 'text_delta') text += event.text;
      if (event.type === 'error')
        throw event.error instanceof Error ? event.error : new Error(String(event.error));
    }
    return text.trim() || truncated;
  }

  private async fetchWithRedirects(
    url: string,
    signal: AbortSignal,
    originalUrl: string,
    depth = 0,
  ): Promise<WebFetchResult> {
    if (depth > MAX_REDIRECTS) throw new Error(`Too many redirects, exceeded ${MAX_REDIRECTS}.`);
    const response = await fetch(url, {
      redirect: 'manual',
      signal,
      headers: {
        accept: 'text/markdown, text/html, text/plain, */*',
        'user-agent': 'claude-lib-runtime-webfetch/0.1',
      },
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Redirect missing Location header.');
      const redirectUrl = new URL(location, url).toString();
      if (new URL(redirectUrl).hostname === new URL(url).hostname) {
        return this.fetchWithRedirects(redirectUrl, signal, originalUrl, depth + 1);
      }
      return {
        type: 'redirect',
        originalUrl,
        redirectUrl,
        status: response.status,
        statusText: response.statusText,
      };
    }

    if (!response.ok) {
      throw new Error(`WebFetch failed: ${response.status} ${response.statusText}`);
    }

    const contentType = response.headers.get('content-type') ?? '';
    const bytes = await readLimitedResponse(response, this.options.maxContentBytes);
    const binary = isBinaryContentType(contentType);
    const persisted =
      binary && this.input.persistBinaryContent !== false
        ? await persistBinaryContent(bytes, contentType)
        : undefined;
    const rawText = bytes.toString('utf8');
    const markdown = contentType.includes('text/html')
      ? this.getTurndown().turndown(rawText)
      : rawText;
    const result: CacheEntry = {
      type: 'content',
      url: originalUrl,
      finalUrl: url,
      status: response.status,
      statusText: response.statusText,
      contentType,
      bytes: bytes.length,
      markdown,
      persistedPath: persisted?.path,
      persistedSize: persisted?.size,
    };
    this.fetchedBytes.set(result, bytes);
    return result;
  }

  private getTurndown(): TurndownService {
    this.turndown ??= new TurndownService();
    return this.turndown;
  }
}

async function readLimitedResponse(response: Response, maxBytes: number): Promise<Buffer> {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(`WebFetch response exceeds maxContentBytes (${maxBytes}).`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
}

async function persistBinaryContent(
  bytes: Buffer,
  contentType: string,
): Promise<{ path: string; size: number }> {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 20);
  const ext = extensionForContentType(contentType);
  const dir = path.join(process.cwd(), '.agent-runtime', 'webfetch');
  await mkdir(dir, { recursive: true });
  const filePath = path.join(dir, `webfetch-${hash}${ext}`);
  await writeFile(filePath, bytes);
  return { path: filePath, size: bytes.length };
}

function validateUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('WebFetch only supports http and https URLs.');
  }
  return parsed.toString();
}

function upgradeHttp(url: string): string {
  const parsed = new URL(url);
  if (
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '::1'
  ) {
    return url;
  }
  if (parsed.protocol === 'http:') {
    parsed.protocol = 'https:';
    return parsed.toString();
  }
  return url;
}

function isBinaryContentType(contentType: string): boolean {
  const normalized = contentType.toLowerCase();
  return Boolean(
    normalized &&
    !normalized.startsWith('text/') &&
    !normalized.includes('json') &&
    !normalized.includes('xml') &&
    !normalized.includes('html') &&
    !normalized.includes('markdown'),
  );
}

function extensionForContentType(contentType: string): string {
  if (contentType.includes('pdf')) return '.pdf';
  if (contentType.includes('png')) return '.png';
  if (contentType.includes('jpeg') || contentType.includes('jpg')) return '.jpg';
  if (contentType.includes('webp')) return '.webp';
  return '.bin';
}

export function formatWebFetchResult(
  result: WebFetchResult,
  prompt: string,
  processed: string,
): string {
  if (result.type === 'redirect') {
    return [
      'REDIRECT DETECTED: The URL redirects to a different host.',
      '',
      `Original URL: ${result.originalUrl}`,
      `Redirect URL: ${result.redirectUrl}`,
      `Status: ${result.status} ${result.statusText}`,
      '',
      'To complete the request, call WebFetch again with the redirected URL.',
      `Prompt: ${prompt}`,
    ].join('\n');
  }
  return [
    processed,
    '',
    `[WebFetch metadata: url=${result.url}, finalUrl=${result.finalUrl}, status=${result.status}, bytes=${result.bytes}, contentType=${result.contentType || 'unknown'}${result.fromCache ? ', cache=hit' : ''}]`,
    result.persistedPath
      ? `[Binary content also saved to ${result.persistedPath} (${result.persistedSize ?? result.bytes} bytes).]`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
