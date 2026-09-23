import type {
  RuntimeServiceFactories,
  RuntimeWebFetchService,
  WebFetchResult,
} from '@local/claude-code-agent-runtime/browser';

export interface ProxyWebFetchServiceOptions {
  fetchEndpoint?: string;
  applyEndpoint?: string;
  headers?: Record<string, string>;
}

export function createProxyWebFetchServiceFactory(
  options: ProxyWebFetchServiceOptions = {},
): NonNullable<RuntimeServiceFactories['createWebFetchService']> {
  return (input) =>
    new ProxyWebFetchService({
      model: input.model,
      fetchEndpoint: options.fetchEndpoint ?? '/api/webfetch/fetch',
      applyEndpoint: options.applyEndpoint ?? '/api/webfetch/apply',
      headers: options.headers,
    });
}

class ProxyWebFetchService implements RuntimeWebFetchService {
  constructor(
    private readonly options: {
      model?: string;
      fetchEndpoint: string;
      applyEndpoint: string;
      headers?: Record<string, string>;
    },
  ) {}

  async fetch(url: string): Promise<WebFetchResult> {
    const response = await fetch(this.options.fetchEndpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(this.options.headers ?? {}),
      },
      body: JSON.stringify({ url }),
    });
    if (!response.ok)
      throw new Error(`WebFetch proxy failed: ${response.status} ${response.statusText}`);
    return (await response.json()) as WebFetchResult;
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
