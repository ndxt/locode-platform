import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../apps/web-api/src/server.js';

const TEMPERATURE_ENV_KEYS = [
  'AI_PROVIDER',
  'OPENAI_TEMPERATURE',
  'MODEL_TEMPERATURE',
  'OPENAI_BASE_URL',
] as const;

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
  it('sends the default coding temperature to model requests', async () => {
    delete process.env.OPENAI_TEMPERATURE;
    delete process.env.MODEL_TEMPERATURE;
    process.env.AI_PROVIDER = 'openai';
    process.env.OPENAI_BASE_URL = 'https://example.test/v1';
    const fetchMock = vi.fn(async () => modelSseResponse());
    vi.stubGlobal('fetch', fetchMock);

    const response = await app.fetch(modelStreamRequest());
    await response.text();

    expect(response.status).toBe(200);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      temperature: 0.1,
    });
  });

  it('lets provider temperature override the global model temperature', async () => {
    process.env.AI_PROVIDER = 'openai';
    process.env.OPENAI_BASE_URL = 'https://example.test/v1';
    process.env.MODEL_TEMPERATURE = '0.2';
    process.env.OPENAI_TEMPERATURE = '0.05';
    const fetchMock = vi.fn(async () => modelSseResponse());
    vi.stubGlobal('fetch', fetchMock);

    const response = await app.fetch(modelStreamRequest());
    await response.text();

    expect(response.status).toBe(200);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      temperature: 0.05,
    });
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
