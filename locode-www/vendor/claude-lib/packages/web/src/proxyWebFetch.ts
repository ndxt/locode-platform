import type {
  RuntimeServiceFactories,
  RuntimeWebFetchService,
  WebFetchResult,
} from '@local/claude-code-agent-runtime/browser';

export interface ProxyWebFetchServiceOptions {
  fetchEndpoint?: string;
  applyEndpoint?: string;
  headers?: Record<string, string>;
  /** Trusted host opt-in for extracting fetched Word/PDF documents. */
  includeDocumentBytes?: boolean;
  maxContentBytes?: number;
}

export function createProxyWebFetchServiceFactory(
  options: ProxyWebFetchServiceOptions = {},
): (
  ...args: Parameters<NonNullable<RuntimeServiceFactories['createWebFetchService']>>
) => ProxyWebFetchService {
  return (input) =>
    new ProxyWebFetchService({
      model: input.model,
      fetchEndpoint: options.fetchEndpoint ?? '/api/webfetch/fetch',
      applyEndpoint: options.applyEndpoint ?? '/api/webfetch/apply',
      headers: options.headers,
      includeDocumentBytes: options.includeDocumentBytes ?? false,
      maxContentBytes: options.maxContentBytes ?? 10 * 1024 * 1024,
    });
}

export class ProxyWebFetchService implements RuntimeWebFetchService {
  private readonly ownedBytes = new WeakMap<object, Uint8Array>();
  constructor(
    private readonly options: {
      model?: string;
      fetchEndpoint: string;
      applyEndpoint: string;
      headers?: Record<string, string>;
      includeDocumentBytes: boolean;
      maxContentBytes: number;
    },
  ) {
    if (!Number.isSafeInteger(options.maxContentBytes) || options.maxContentBytes < 1)
      throw new Error('WebFetch proxy byte budget must be a positive integer.');
  }

  async fetch(url: string, signal?: AbortSignal): Promise<WebFetchResult> {
    const requestSignal = AbortSignal.any([
      AbortSignal.timeout(120_000),
      ...(signal ? [signal] : []),
    ]);
    requestSignal.throwIfAborted();
    const response = await fetch(this.options.fetchEndpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(this.options.headers ?? {}),
      },
      body: JSON.stringify({
        url,
        ...(this.options.includeDocumentBytes ? { includeDocumentBytes: true } : {}),
      }),
      signal: requestSignal,
    });
    if (!response.ok)
      throw new Error(`WebFetch proxy failed: ${response.status} ${response.statusText}`);
    const payload = (await response.json()) as WebFetchResult & { documentBytesBase64?: unknown };
    const { documentBytesBase64, ...result } = payload;
    if (documentBytesBase64 !== undefined) {
      if (
        !this.options.includeDocumentBytes ||
        result.type !== 'content' ||
        !isDocumentResult(result) ||
        typeof documentBytesBase64 !== 'string' ||
        documentBytesBase64.length > Math.ceil(this.options.maxContentBytes / 3) * 4 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
          documentBytesBase64,
        )
      )
        throw new Error('WebFetch proxy returned invalid document bytes.');
      const decoded = atob(documentBytesBase64);
      const bytes = Uint8Array.from(decoded, (value) => value.charCodeAt(0));
      if (bytes.byteLength !== result.bytes || bytes.byteLength > this.options.maxContentBytes)
        throw new Error('WebFetch proxy document bytes do not match their bounded receipt.');
      this.ownedBytes.set(result, bytes);
    }
    return result;
  }

  readFetchedBytes(
    result: Extract<WebFetchResult, { type: 'content' }>,
    maxBytes: number,
  ): Uint8Array {
    const bytes = this.ownedBytes.get(result);
    if (
      !Number.isSafeInteger(maxBytes) ||
      maxBytes < 1 ||
      !isDocumentResult(result) ||
      !bytes ||
      bytes.byteLength > maxBytes
    )
      throw new Error('WebFetch proxy document bytes are unavailable for this exact response.');
    return new Uint8Array(bytes);
  }

  async applyPrompt(
    prompt: string,
    markdown: string,
    signal: AbortSignal,
    sessionId?: string,
  ): Promise<string> {
    const response = await fetch(this.options.applyEndpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(this.options.headers ?? {}),
      },
      body: JSON.stringify({ prompt, markdown, model: this.options.model, sessionId }),
      signal,
    });
    if (!response.ok)
      throw new Error(`WebFetch apply proxy failed: ${response.status} ${response.statusText}`);
    const payload = (await response.json()) as { text?: string };
    return payload.text ?? '';
  }
}

function isDocumentResult(result: Extract<WebFetchResult, { type: 'content' }>): boolean {
  const type = result.contentType.split(';')[0]?.trim().toLowerCase();
  return [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ].includes(type ?? '');
}
