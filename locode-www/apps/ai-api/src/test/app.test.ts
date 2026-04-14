import { promises as fs } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { createApp } from '../app.ts';
import type { AgentRuntime } from '../runtime/types.ts';
import type {
  AgentEvent,
  ChatRequest,
  ChatResponse,
  FinalizeRequest,
  RunMetadata,
} from '@shenbi/ai-contracts';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_BODY = {
  prompt: 'Build a dashboard page',
  context: {
    schemaSummary: 'empty page',
    componentSummary: 'HeroSection, DataTable',
  },
};

const FAKE_SESSION = 'test-session-1';

const FAKE_META: RunMetadata = {
  sessionId: FAKE_SESSION,
  plannerModel: 'fake',
  blockModel: 'fake',
  tokensUsed: 10,
  durationMs: 5,
};

const FAKE_EVENTS: AgentEvent[] = [
  { type: 'run:start', data: { sessionId: FAKE_SESSION } },
  { type: 'message:delta', data: { text: 'Hello' } },
  { type: 'done', data: { metadata: FAKE_META } },
];

const TRACE_DIR = path.resolve(process.cwd(), '.ai-debug', 'agent-traces');

function makeRuntime(overrides: Partial<AgentRuntime> = {}): AgentRuntime {
  return {
    async run() {
      return { events: FAKE_EVENTS, metadata: FAKE_META };
    },
    async *runStream() {
      for (const e of FAKE_EVENTS) {
        yield e;
      }
    },
    async chat() {
      return {
        content: 'chat response',
        tokensUsed: {
          input: 3,
          output: 5,
          total: 8,
        },
      };
    },
    async *chatStream() {
      yield { delta: 'chat ' };
      yield { delta: 'response' };
    },
    async finalize() {
      return {};
    },
    ...overrides,
  };
}

async function readSSE(response: Response): Promise<AgentEvent[]> {
  const text = await response.text();
  const events: AgentEvent[] = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('data: ')) {
      events.push(JSON.parse(line.slice(6)) as AgentEvent);
    }
  }
  return events;
}

async function clearTraceStore(): Promise<void> {
  await fs.rm(TRACE_DIR, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GET /health', () => {
  it('returns 200', async () => {
    const app = createApp();
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ status: 'ok' });
  });
});

describe('POST /api/ai/debug/agent-traces/sessions', () => {
  it('creates, appends, lists and reads trace sessions', async () => {
    await clearTraceStore();
    const app = createApp({ runtime: makeRuntime() });

    const createResponse = await app.request('/api/ai/debug/agent-traces/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        initialPrompt: '创建订单模块',
        model: 'demo-model',
        breakpointPolicy: 'after_planner_first_turn',
      }),
    });

    expect(createResponse.status).toBe(200);
    const created = (await createResponse.json()) as {
      success: boolean;
      data: {
        sessionId: string;
        session: {
          taskSummary: string;
          diagnosis: {
            headline: string;
            reason: string;
          };
        };
      };
    };
    expect(created.success).toBe(true);
    expect(created.data.sessionId).toBeTruthy();
    expect(created.data.session.taskSummary).toContain('创建订单模块');
    expect(created.data.session.diagnosis.headline).toBeTruthy();
    expect(created.data.session.diagnosis.reason).toBeTruthy();

    const eventResponse = await app.request(
      `/api/ai/debug/agent-traces/sessions/${created.data.sessionId}/events`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: {
            kind: 'pause',
            role: 'planner',
            summary: 'planner 首轮已暂停',
          },
        }),
      },
    );
    expect(eventResponse.status).toBe(200);

    const listResponse = await app.request('/api/ai/debug/agent-traces/sessions');
    expect(listResponse.status).toBe(200);
    const listJson = (await listResponse.json()) as {
      success: boolean;
      data: Array<{
        id: string;
        status: string;
        paused: boolean;
        diagnosis: { headline: string; reason: string };
      }>;
    };
    expect(listJson.data).toEqual([
      expect.objectContaining({
        id: created.data.sessionId,
        status: 'paused',
        paused: true,
        diagnosis: expect.objectContaining({
          headline: expect.any(String),
          reason: expect.any(String),
        }),
      }),
    ]);

    const detailResponse = await app.request(
      `/api/ai/debug/agent-traces/sessions/${created.data.sessionId}`,
    );
    expect(detailResponse.status).toBe(200);
    const detailJson = (await detailResponse.json()) as {
      success: boolean;
      data: {
        id: string;
        status: string;
        diagnosis: {
          headline: string;
        };
        clientEvents: Array<{ kind: string; summary: string }>;
      };
    };
    expect(detailJson.data.id).toBe(created.data.sessionId);
    expect(detailJson.data.status).toBe('paused');
    expect(detailJson.data.diagnosis.headline).toBe('已暂停等待继续');
    expect(detailJson.data.clientEvents).toEqual([
      expect.objectContaining({
        kind: 'pause',
        summary: 'planner 首轮已暂停',
      }),
    ]);
  });

  it('deletes a completed trace session and clears history without touching active sessions', async () => {
    await clearTraceStore();
    const app = createApp({ runtime: makeRuntime() });

    const runningResponse = await app.request('/api/ai/debug/agent-traces/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        initialPrompt: '运行中的会话',
        model: 'demo-model',
      }),
    });
    const runningJson = (await runningResponse.json()) as {
      data: { sessionId: string };
    };

    const completedResponse = await app.request('/api/ai/debug/agent-traces/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        initialPrompt: '待删除的历史会话',
        model: 'demo-model',
      }),
    });
    const completedJson = (await completedResponse.json()) as {
      data: { sessionId: string };
    };

    const finalizeResponse = await app.request(
      `/api/ai/debug/agent-traces/sessions/${completedJson.data.sessionId}/events`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: {
            kind: 'final_status',
            summary: '执行完成',
            payload: { status: 'completed' },
          },
        }),
      },
    );
    expect(finalizeResponse.status).toBe(200);

    const deleteResponse = await app.request(
      `/api/ai/debug/agent-traces/sessions/${completedJson.data.sessionId}`,
      {
        method: 'DELETE',
      },
    );
    expect(deleteResponse.status).toBe(200);
    expect(await deleteResponse.json()).toEqual({
      success: true,
      data: {
        sessionId: completedJson.data.sessionId,
        deleted: true,
      },
    });

    const missingResponse = await app.request(
      `/api/ai/debug/agent-traces/sessions/${completedJson.data.sessionId}`,
    );
    expect(missingResponse.status).toBe(404);

    const rejectDeleteRunning = await app.request(
      `/api/ai/debug/agent-traces/sessions/${runningJson.data.sessionId}`,
      {
        method: 'DELETE',
      },
    );
    expect(rejectDeleteRunning.status).toBe(409);

    const secondCompletedResponse = await app.request('/api/ai/debug/agent-traces/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        initialPrompt: '待清空历史会话',
        model: 'demo-model',
      }),
    });
    const secondCompletedJson = (await secondCompletedResponse.json()) as {
      data: { sessionId: string };
    };
    await app.request(
      `/api/ai/debug/agent-traces/sessions/${secondCompletedJson.data.sessionId}/events`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: {
            kind: 'final_status',
            summary: '执行完成',
            payload: { status: 'completed' },
          },
        }),
      },
    );

    const clearResponse = await app.request('/api/ai/debug/agent-traces/sessions', {
      method: 'DELETE',
    });
    expect(clearResponse.status).toBe(200);
    expect(await clearResponse.json()).toEqual({
      success: true,
      data: {
        deletedSessionIds: [secondCompletedJson.data.sessionId],
        deletedCount: 1,
      },
    });

    const listResponse = await app.request('/api/ai/debug/agent-traces/sessions');
    const listJson = (await listResponse.json()) as {
      data: Array<{ id: string; status: string }>;
    };
    expect(listJson.data).toEqual([
      expect.objectContaining({
        id: runningJson.data.sessionId,
        status: 'running',
      }),
    ]);
  });
});

describe('GET /api/ai/models', () => {
  it('returns model list', async () => {
    const previousProvider = process.env.AI_PROVIDER;
    const previousProviders = process.env.AI_PROVIDERS;
    const previousModels = process.env.AI_AVAILABLE_MODELS;
    try {
      process.env.AI_PROVIDER = 'openai-compatible';
      process.env.AI_PROVIDERS = 'openai-compatible';
      process.env.AI_AVAILABLE_MODELS = 'GLM-4.7,GLM-4.6';
      const app = createApp();
      const res = await app.request('/api/ai/models');
      expect(res.status).toBe(200);
      const json = (await res.json()) as { success: boolean; data: unknown[] };
      expect(json.success).toBe(true);
      expect(Array.isArray(json.data)).toBe(true);
      expect((json.data as Array<{ id: string }>).length).toBeGreaterThan(0);
      const model = (json.data as Array<{ id: string; provider: string }>)[0];
      expect(typeof model?.id).toBe('string');
      expect(typeof model?.provider).toBe('string');
      expect(model?.id).toContain('openai-compatible::');
    } finally {
      if (previousProvider === undefined) {
        delete process.env.AI_PROVIDER;
      } else {
        process.env.AI_PROVIDER = previousProvider;
      }
      if (previousProviders === undefined) {
        delete process.env.AI_PROVIDERS;
      } else {
        process.env.AI_PROVIDERS = previousProviders;
      }
      if (previousModels === undefined) {
        delete process.env.AI_AVAILABLE_MODELS;
      } else {
        process.env.AI_AVAILABLE_MODELS = previousModels;
      }
    }
  });

  it('returns provider-specific model list for arbitrary openai-compatible vendors', async () => {
    const previousProvider = process.env.AI_PROVIDER;
    const previousProviders = process.env.AI_PROVIDERS;
    const previousModels = process.env.NEXTAI_MODELS;
    try {
      process.env.AI_PROVIDER = 'nextai';
      process.env.AI_PROVIDERS = 'openai-compatible,nextai';
      process.env.NEXTAI_MODELS = 'gemini-2.5-pro, gemini-2.5-flash';
      const app = createApp();
      const res = await app.request('/api/ai/models');
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data: Array<{ id: string; provider: string }>;
      };
      expect(json.success).toBe(true);
      expect(json.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'nextai::gemini-2.5-pro',
            provider: 'nextai',
          }),
          expect.objectContaining({
            id: 'nextai::gemini-2.5-flash',
            provider: 'nextai',
          }),
        ]),
      );
    } finally {
      if (previousProvider === undefined) {
        delete process.env.AI_PROVIDER;
      } else {
        process.env.AI_PROVIDER = previousProvider;
      }
      if (previousProviders === undefined) {
        delete process.env.AI_PROVIDERS;
      } else {
        process.env.AI_PROVIDERS = previousProviders;
      }
      if (previousModels === undefined) {
        delete process.env.NEXTAI_MODELS;
      } else {
        process.env.NEXTAI_MODELS = previousModels;
      }
    }
  });
});

describe('POST /api/ai/run — happy path', () => {
  it('returns full RunResponse', async () => {
    const app = createApp({ runtime: makeRuntime() });
    const res = await app.request('/api/ai/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_BODY),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: { events: AgentEvent[]; metadata: RunMetadata };
    };
    expect(json.success).toBe(true);
    expect(Array.isArray(json.data.events)).toBe(true);
    expect(json.data.metadata.sessionId).toBe(FAKE_SESSION);
  });
});

describe('POST /api/ai/run — validation 400', () => {
  it('rejects missing prompt', async () => {
    const app = createApp();
    const res = await app.request('/api/ai/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context: { schemaSummary: 'x', componentSummary: 'y' } }),
    });
    expect(res.status).toBe(400);
    const json = (await res.json()) as { success: boolean; error: string };
    expect(json.success).toBe(false);
    expect(json.error).toMatch(/prompt/i);
  });

  it('rejects missing context.schemaSummary', async () => {
    const app = createApp();
    const res = await app.request('/api/ai/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'hi', context: { componentSummary: 'y' } }),
    });
    expect(res.status).toBe(400);
    const json = (await res.json()) as { success: boolean; error: string };
    expect(json.error).toMatch(/schemaSummary/i);
  });

  it('rejects missing context.componentSummary', async () => {
    const app = createApp();
    const res = await app.request('/api/ai/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'hi', context: { schemaSummary: 'x' } }),
    });
    expect(res.status).toBe(400);
    const json = (await res.json()) as { success: boolean; error: string };
    expect(json.error).toMatch(/componentSummary/i);
  });

  it('rejects non-JSON body', async () => {
    const app = createApp();
    const res = await app.request('/api/ai/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not json',
    });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/ai/run/finalize', () => {
  it('passes FinalizeRequest to runtime.finalize', async () => {
    let received: FinalizeRequest | undefined;
    const app = createApp({
      runtime: makeRuntime({
        async finalize(request) {
          received = request;
          return {
            memoryDebugFile: '.ai-debug/memory/finalize.json',
          };
        },
      }),
    });

    const res = await app.request('/api/ai/run/finalize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversationId: 'conv-1',
        sessionId: 'session-1',
        success: false,
        failedOpIndex: 0,
        error: 'node not found',
        schemaDigest: 'fnv1a-12345678',
      }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: {
        memoryDebugFile: '.ai-debug/memory/finalize.json',
      },
    });
    expect(received).toEqual({
      conversationId: 'conv-1',
      sessionId: 'session-1',
      success: false,
      failedOpIndex: 0,
      error: 'node not found',
      schemaDigest: 'fnv1a-12345678',
    });
  });
});

describe('POST /api/ai/chat', () => {
  const VALID_CHAT_BODY = {
    model: 'openai-compatible::glm-4.6',
    messages: [
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: 'List the next step.' },
    ],
  };

  it('returns non-stream chat response', async () => {
    await clearTraceStore();
    let received: ChatRequest | undefined;
    const app = createApp({
      runtime: makeRuntime({
        async chat(request) {
          received = request;
          return {
            content: 'next step',
            tokensUsed: { input: 4, output: 6, total: 10 },
            durationMs: 12,
          } satisfies ChatResponse;
        },
      }),
    });

    const res = await app.request('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_CHAT_BODY),
    });

    expect(res.status).toBe(200);
    expect(received).toEqual(VALID_CHAT_BODY);
    expect(await res.json()).toEqual({
      success: true,
      data: {
        content: 'next step',
        tokensUsed: { input: 4, output: 6, total: 10 },
        durationMs: 12,
      },
    });
  });

  it('records model turns into the trace store when trace metadata is present', async () => {
    await clearTraceStore();
    const app = createApp({
      runtime: makeRuntime({
        async chat() {
          return {
            content: '<execution_plan>{"summary":"test","tasks":[]}</execution_plan>',
            preparedUserMessage: '整理后的用户请求',
            durationMs: 18,
            requestId: 'provider-req-1',
            providerReasoning: 'planner reasoning',
            tokensUsed: { input: 9, output: 6, total: 15 },
          };
        },
      }),
    });

    const sessionResponse = await app.request('/api/ai/debug/agent-traces/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        initialPrompt: '生成订单管理模块',
        model: 'demo-model',
      }),
    });
    const sessionJson = (await sessionResponse.json()) as {
      data: { sessionId: string };
    };

    const res = await app.request('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...VALID_CHAT_BODY,
        trace: {
          traceSessionId: sessionJson.data.sessionId,
          clientCallId: 'call-1',
          turnId: 'turn-1',
          role: 'planner',
          iteration: 0,
          phase: 'planning',
          taskSummary: '生成订单管理模块',
          promptSections: [
            {
              id: 'section-1',
              kind: 'system_base',
              title: 'System Prompt',
              source: 'planner/base',
              content: '你是 planner',
              charCount: 8,
            },
          ],
        },
      }),
    });

    expect(res.status).toBe(200);
    const detailResponse = await app.request(
      `/api/ai/debug/agent-traces/sessions/${sessionJson.data.sessionId}`,
    );
    const detailJson = (await detailResponse.json()) as {
      success: boolean;
      data: {
        status: string;
        modelTurns: Array<{
          id: string;
          role: string;
          requestId?: string;
          preparedUserMessage?: string;
          providerReasoning?: string;
          tokensUsed?: { total?: number };
          derived: { promptChars: number };
        }>;
      };
    };
    expect(detailJson.data.status).toBe('completed');
    expect(detailJson.data.modelTurns).toEqual([
      expect.objectContaining({
        id: 'turn-1',
        role: 'planner',
        requestId: 'provider-req-1',
        preparedUserMessage: '整理后的用户请求',
        providerReasoning: 'planner reasoning',
        tokensUsed: expect.objectContaining({ total: 15 }),
        derived: expect.objectContaining({ promptChars: 8 }),
      }),
    ]);
  });

  it('streams chat deltas over SSE when stream=true', async () => {
    const app = createApp({
      runtime: makeRuntime({
        async *chatStream() {
          yield { delta: 'step ' };
          yield { delta: 'one' };
        },
      }),
    });

    const res = await app.request('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...VALID_CHAT_BODY, stream: true }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/event-stream');
    expect(await res.text()).toContain('"delta":"step "');
    expect(await app.request('/health')).toBeTruthy();
  });

  it('rejects invalid chat payloads', async () => {
    const app = createApp();
    const res = await app.request('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: '', messages: [] }),
    });

    expect(res.status).toBe(400);
    const json = (await res.json()) as { success: boolean; error: string };
    expect(json.success).toBe(false);
    expect(json.error).toMatch(/model|messages/i);
  });
});

describe('POST /api/ai/debug/client-error', () => {
  it('writes a client debug dump and returns the debug file path', async () => {
    const app = createApp({ runtime: makeRuntime() });
    const res = await app.request('/api/ai/debug/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'agent-loop-react-parse',
        error: 'Missing Action field in ReAct response',
        rawResponse: '我先分析一下需求',
      }),
    });

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: {
        debugFile: string;
      };
    };
    expect(json.success).toBe(true);
    expect(json.data.debugFile).toMatch(/\.ai-debug[\\/]+errors[\\/]+/);
  });

  it('is not blocked by the AI request rate limit', async () => {
    const rateLimitStore = new Map<string, { count: number; resetAt: number }>();
    const app = createApp({
      runtime: makeRuntime(),
      rateLimitStore,
      rateLimitMaxRequests: 1,
    });

    const runRes = await app.request('/api/ai/run', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '9.9.9.9',
      },
      body: JSON.stringify(VALID_BODY),
    });
    expect(runRes.status).toBe(200);

    const debugRes = await app.request('/api/ai/debug/client-error', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '9.9.9.9',
      },
      body: JSON.stringify({
        source: 'agent-loop-react-parse',
        error: 'debug only',
      }),
    });
    expect(debugRes.status).toBe(200);
  });

  it('writes a trace dump and returns the trace file path', async () => {
    const app = createApp({ runtime: makeRuntime() });
    const res = await app.request('/api/ai/debug/trace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'success',
        trace: {
          steps: [{ action: 'listWorkspaceFiles' }],
        },
      }),
    });

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: {
        traceFile: string;
      };
    };
    expect(json.success).toBe(true);
    expect(json.data.traceFile).toMatch(/\.ai-debug[\\/]+traces[\\/]+/);
  });
});

describe('POST /api/ai/run — 503 LLM error', () => {
  it('maps LLMError to 503', async () => {
    const { LLMError } = await import('../adapters/errors.ts');
    const runtime = makeRuntime({
      async run() {
        throw new LLMError('Provider unavailable');
      },
    });
    const app = createApp({ runtime });
    const res = await app.request('/api/ai/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_BODY),
    });
    expect(res.status).toBe(503);
    const json = (await res.json()) as { success: boolean; error: string };
    expect(json.success).toBe(false);
    expect(json.error).toContain('Provider unavailable');
    expect(json.error).toContain('Debug file: .ai-debug');
  });
});

describe('POST /api/ai/run — 429 rate limit', () => {
  it('rejects after exceeding limit', async () => {
    // 独立 store 确保测试隔离，不受其他用例影响
    const rateLimitStore = new Map<string, { count: number; resetAt: number }>();
    const app = createApp({ runtime: makeRuntime(), rateLimitStore, rateLimitMaxRequests: 10 });

    const results: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await app.request('/api/ai/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '9.9.9.9',
        },
        body: JSON.stringify(VALID_BODY),
      });
      results.push(res.status);
    }

    expect(results.filter((s) => s === 429).length).toBeGreaterThan(0);
    expect(results.filter((s) => s === 200).length).toBe(10);
  });
});

describe('POST /api/ai/run/stream — SSE', () => {
  it('returns text/event-stream with AgentEvents', async () => {
    const app = createApp({ runtime: makeRuntime() });
    const res = await app.request('/api/ai/run/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_BODY),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    const events = await readSSE(res);
    expect(events.length).toBeGreaterThan(0);
    expect(events[0]?.type).toBe('run:start');
    expect(events.at(-1)?.type).toBe('done');
  });

  it('returns 400 for invalid request', async () => {
    const app = createApp();
    const res = await app.request('/api/ai/run/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: '' }),
    });
    expect(res.status).toBe(400);
  });

  it('emits error event on stream runtime failure', async () => {
    const { LLMError } = await import('../adapters/errors.ts');
    const runtime = makeRuntime({
      async *runStream() {
        throw new LLMError('stream blow up');
      },
    });
    const app = createApp({ runtime });
    const res = await app.request('/api/ai/run/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_BODY),
    });
    expect(res.status).toBe(200);
    const events = await readSSE(res);
    const errorEvent = events.find((e) => e.type === 'error');
    expect(errorEvent).toBeDefined();
  });
});
