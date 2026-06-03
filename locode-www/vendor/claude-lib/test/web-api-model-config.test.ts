import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../apps/web-api/src/server.js';

const TEMPERATURE_ENV_KEYS = ['AI_PROVIDER', 'OPENAI_BASE_URL'] as const;

const originalEnv = Object.fromEntries(
  TEMPERATURE_ENV_KEYS.map((key) => [key, process.env[key]] as const),
);

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of TEMPERATURE_ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe('web-api model config', () => {
  it('does not send a temperature value to model requests by default', async () => {
    process.env.AI_PROVIDER = 'openai';
    process.env.OPENAI_BASE_URL = 'https://example.test/v1';
    const fetchMock = vi.fn(async () => modelSseResponse());
    vi.stubGlobal('fetch', fetchMock);

    const response = await app.fetch(modelStreamRequest());
    await response.text();

    expect(response.status).toBe(200);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).not.toHaveProperty(
      'temperature',
    );
  });
});

function modelStreamRequest(): Request {
  return new Request('http://localhost/api/model/stream', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      provider: 'openai',
      request: {
        system: 'system',
        messages: [],
        tools: [],
      },
    }),
  });
}

function modelSseResponse(): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      controller.enqueue(
        encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'),
      );
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}
