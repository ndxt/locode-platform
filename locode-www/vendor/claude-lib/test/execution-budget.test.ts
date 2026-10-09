import { describe, expect, it } from 'vitest';
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  type AgentTraceEvent,
  type ModelAdapter,
  type PermissionAdapter,
} from '../packages/core/src/core.js';
import {
  ScriptedBrowserModel,
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
} from './browserHarness.js';
import { createTestContainer } from './helpers.js';
import { QueryEngine } from '../packages/core/src/vendor/claude-code-core/QueryEngine.js';
import {
  batchCheckpointKey,
  persistBatch,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';

const done = () =>
  browserStreamEvents([
    { type: 'text_delta', text: 'done' },
    { type: 'message_stop', stopReason: 'end_turn' },
  ]);
const write = (step: number) =>
  browserStreamEvents([
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: `write-${step}`,
      name: 'Write',
      inputDelta: JSON.stringify({ file_path: 'saved.txt', content: String(step) }),
    },
    { type: 'message_stop', stopReason: 'tool_calls', usage: { inputTokens: 1 } },
  ]);
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function fixture(
  model: ModelAdapter,
  permissions: PermissionAdapter = browserAutoPermission(),
) {
  const workspace = createMemoryWorkspaceAdapter();
  const traces: AgentTraceEvent[] = [];
  const runtime = await createClaudeCodeAgentRuntime({
    maxTurns: 80,
    adapters: {
      model,
      permissions,
      workspace,
      storage: createMemoryStorageAdapter(),
      trace: { emit: (event) => void traces.push(event) },
    },
  });
  const session = await runtime.createSession({ cwd: '/workspace' });
  return { runtime, session, workspace, traces };
}

describe('optional per-send ordinary request budget', () => {
  it('leaves the original checkpoint and stored ledger exact when a cap is rejected', async () => {
    const model = new ScriptedBrowserModel(done);
    const container = createTestContainer({ cwd: '/workspace', model });
    container.adapters.workspace = createMemoryWorkspaceAdapter();
    const batch: BatchProgress = {
      id: 'original-batch',
      objective: 'Retain unfinished work',
      scopes: [
        { id: 'original-batch', objective: 'Retain unfinished work', targets: ['saved.json'] },
      ],
      items: [{ path: 'saved.json', status: 'in_progress', checks: [] }],
      checkpoint: { reason: 'Existing bounded stop', requestedAt: 123 },
    };
    container.appState.set({ ...container.appState.get(), batchProgress: structuredClone(batch) });
    await persistBatch(container.adapters.storage, container.sessionId, batch);
    const originalStored = await container.adapters.storage?.readAgentMetadata(
      batchCheckpointKey(container.sessionId),
    );
    const engine = new QueryEngine({ container, tools: [] });
    const events = await collectBrowserEvents(
      engine.submitMessage({ text: 'invalid', executionPolicy: { maxCompletedModelRequests: 0 } }),
    );
    expect(events.at(-1)).toMatchObject({ isError: true, stopReason: 'invalid_execution_policy' });
    expect(model.requests).toHaveLength(0);
    expect(engine.getMessages()).toEqual([]);
    expect(container.appState.get().batchProgress).toEqual(batch);
    expect(
      await container.adapters.storage?.readAgentMetadata(batchCheckpointKey(container.sessionId)),
    ).toEqual(originalStored);
  });
  it('retains a pure tool-delta output-limit terminal without retrying or executing the tool', async () => {
    const model = new ScriptedBrowserModel(() =>
      browserStreamEvents([
        { type: 'thinking_delta', text: 'partial reasoning' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'incomplete-write',
          name: 'Write',
          inputDelta: JSON.stringify({ file_path: 'must-not-exist.txt', content: 'partial body' }),
        },
        { type: 'message_stop', stopReason: 'max_tokens', usage: { outputTokens: 7 } },
      ]),
    );
    const f = await fixture(model);
    try {
      const events = await collectBrowserEvents(
        f.session.send({
          text: 'bounded tool-only response',
          executionPolicy: { stopOnOutputTokenLimit: true },
        }),
      );
      expect(model.requests).toHaveLength(1);
      expect(events.at(-1)).toMatchObject({
        isError: true,
        stopReason: 'max_tokens',
        usage: { outputTokens: 7 },
      });
      const saved = (await f.session.getMessages()).find((x) => x.role === 'assistant');
      expect(saved).toMatchObject({
        content: '',
        toolCalls: [],
        metadata: {
          stopReason: 'max_tokens',
          usage: { outputTokens: 7 },
          reasoningContent: 'partial reasoning',
        },
      });
      expect((await f.workspace.stat('must-not-exist.txt')).exists).toBe(false);
      expect(events.filter((x) => x.type === 'tool_result')).toHaveLength(0);
      expect(f.traces.filter((x) => x.name === 'tool.execution.started')).toHaveLength(0);
      expect(
        (await f.session.getMessages()).some(
          (x) => x.metadata?.runtime === 'max_output_tokens_recovery',
        ),
      ).toBe(false);
    } finally {
      await f.runtime.dispose();
    }
  });
  it('retains the first output-limit response with no retry, and restores recovery next send', async () => {
    const partial = '{"page":"unfinished';
    const model = new ScriptedBrowserModel(() =>
      model.requests.length <= 2
        ? browserStreamEvents([
            { type: 'text_delta', text: partial },
            { type: 'message_stop', stopReason: 'max_tokens', usage: { outputTokens: 4 } },
          ])
        : done(),
    );
    const f = await fixture(model);
    try {
      const first = await collectBrowserEvents(
        f.session.send({
          text: 'bounded output',
          executionPolicy: { stopOnOutputTokenLimit: true },
        }),
      );
      expect(model.requests).toHaveLength(1);
      expect(first.at(-1)).toMatchObject({
        isError: true,
        stopReason: 'max_tokens',
        text: partial,
        usage: { outputTokens: 4 },
      });
      const saved = await f.session.getMessages();
      expect(saved.find((x) => x.role === 'assistant')).toMatchObject({
        content: partial,
        metadata: { stopReason: 'max_tokens', usage: { outputTokens: 4 } },
      });
      expect(saved.some((x) => x.metadata?.runtime === 'max_output_tokens_recovery')).toBe(false);
      expect(
        f.traces.filter((x) => x.name === 'agent.execution_policy.output_token_limit_stop'),
      ).toHaveLength(1);
      expect(
        (await collectBrowserEvents(f.session.send('ordinary recovery remains enabled'))).at(-1),
      ).toMatchObject({ isError: false, text: 'done' });
      expect(model.requests).toHaveLength(3);
      expect(
        (await f.session.getMessages()).filter(
          (x) => x.metadata?.runtime === 'max_output_tokens_recovery',
        ),
      ).toHaveLength(1);
    } finally {
      await f.runtime.dispose();
    }
  });
  it('caps at 15 completed requests, retains the last permitted write, and resets next send', async () => {
    let calls = 0;
    const model = new ScriptedBrowserModel(() => (++calls <= 15 ? write(calls) : done()));
    const f = await fixture(model);
    try {
      const events = await collectBrowserEvents(
        f.session.send({
          text: 'save bounded fixture',
          executionPolicy: { maxCompletedModelRequests: 15 },
        }),
      );
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        isError: true,
        stopReason: 'budget_exceeded',
      });
      expect(calls).toBe(15);
      expect((await f.workspace.readTextWithMetadata('saved.txt')).content).toBe('15');
      expect(f.traces.filter((x) => x.name === 'model.turn.completed')).toHaveLength(15);
      expect(f.traces.filter((x) => x.name === 'agent.run.failed')).toHaveLength(1);
      expect(
        f.traces.find((x) => x.name === 'agent.execution_budget.exhausted')?.data,
      ).toMatchObject({
        completedModelRequests: 15,
        dimension: 'completed_model_requests',
      });
      expect(events.at(-1)).toMatchObject({ usage: { inputTokens: 15 } });
      expect((await f.session.getMessages()).filter((x) => x.role === 'tool')).toHaveLength(15);
      expect((await collectBrowserEvents(f.session.send('next normal turn'))).at(-1)).toMatchObject(
        {
          type: 'result',
          isError: false,
          text: 'done',
        },
      );
    } finally {
      await f.runtime.dispose();
    }
  });

  it.each([1, 15])(
    'counts required-tool retry toward a cap of %i before starting it',
    async (cap) => {
      const model = new ScriptedBrowserModel((request) =>
        request.toolChoice === 'required'
          ? write(model.requests.length)
          : browserStreamEvents([
              { type: 'message_stop', stopReason: 'tool_calls', usage: { inputTokens: 1 } },
            ]),
      );
      const f = await fixture(model);
      try {
        const events = await collectBrowserEvents(
          f.session.send({
            text: 'retry fixture',
            executionPolicy: { maxCompletedModelRequests: cap },
          }),
        );
        expect(model.requests).toHaveLength(cap);
        expect(model.requests[0]?.toolChoice).toBeUndefined();
        if (cap > 1) expect(model.requests[1]?.toolChoice).toBe('required');
        expect(f.traces.filter((x) => x.name === 'model.turn.completed')).toHaveLength(cap);
        expect(events.at(-1)).toMatchObject({
          isError: true,
          stopReason: 'budget_exceeded',
          usage: { inputTokens: cap },
        });
      } finally {
        await f.runtime.dispose();
      }
    },
  );

  it('aborts an in-flight model using a real deadline and permits a subsequent send', async () => {
    let calls = 0,
      aborted = false;
    const model = new ScriptedBrowserModel(async (request) => {
      if (++calls > 1) {
        expect(request.signal?.aborted).toBe(false);
        return done();
      }
      await new Promise<void>((_resolve, reject) => {
        request.signal?.addEventListener(
          'abort',
          () => {
            aborted = true;
            reject(request.signal?.reason);
          },
          { once: true },
        );
      });
      return done();
    });
    const f = await fixture(model);
    try {
      const start = Date.now();
      const events = await collectBrowserEvents(
        f.session.send({ text: 'wait', executionPolicy: { maxRunMs: 40 } }),
      );
      expect(aborted).toBe(true);
      expect(Date.now() - start).toBeGreaterThanOrEqual(25);
      expect(events.at(-1)).toMatchObject({ isError: true, stopReason: 'budget_exceeded' });
      expect(f.traces.filter((x) => x.name === 'model.turn.failed')).toHaveLength(1);
      expect(
        f.traces.find((x) => x.name === 'agent.execution_budget.exhausted')?.data,
      ).toMatchObject({ dimension: 'deadline', completedModelRequests: 0 });
      expect((await collectBrowserEvents(f.session.send('recover'))).at(-1)).toMatchObject({
        isError: false,
      });
    } finally {
      await f.runtime.dispose();
    }
  });

  it('rejects pending permission at the deadline without executing a proposed write', async () => {
    const model = new ScriptedBrowserModel(() => (model.requests.length === 1 ? write(1) : done()));
    const f = await fixture(model, { decide: async () => ({ behavior: 'ask' }) });
    try {
      const events = await collectBrowserEvents(
        f.session.send({ text: 'wait for permission', executionPolicy: { maxRunMs: 50 } }),
      );
      const request = events.find((x) => x.type === 'permission_request');
      expect(request).toBeDefined();
      expect(events.at(-1)).toMatchObject({ isError: true, stopReason: 'budget_exceeded' });
      expect((await f.workspace.stat('saved.txt')).exists).toBe(false);
      if (request?.type === 'permission_request') {
        await expect(
          f.session.resolvePermission(request.requestId, { behavior: 'allow' }),
        ).rejects.toThrow('No pending permission');
      }
      expect((await collectBrowserEvents(f.session.send('recover'))).at(-1)).toMatchObject({
        isError: false,
      });
    } finally {
      await f.runtime.dispose();
    }
  });

  it('clears a successful turn timer before a slower second turn', async () => {
    const model = new ScriptedBrowserModel(async (request) => {
      if (model.requests.length === 2) {
        await delay(100);
        expect(request.signal?.aborted).toBe(false);
      }
      return done();
    });
    const f = await fixture(model);
    try {
      expect(
        (
          await collectBrowserEvents(
            f.session.send({ text: 'early finish', executionPolicy: { maxRunMs: 60 } }),
          )
        ).at(-1),
      ).toMatchObject({ isError: false });
      expect((await collectBrowserEvents(f.session.send('slower unbounded'))).at(-1)).toMatchObject(
        { isError: false },
      );
      expect(f.traces.filter((x) => x.name === 'agent.execution_budget.exhausted')).toHaveLength(0);
    } finally {
      await f.runtime.dispose();
    }
  });

  it.each([0, -1, 1.5, NaN])('rejects an invalid cap %s before any request', async (value) => {
    const model = new ScriptedBrowserModel(done);
    const f = await fixture(model);
    try {
      expect(
        (
          await collectBrowserEvents(
            f.session.send({
              text: 'invalid',
              executionPolicy: { maxCompletedModelRequests: value },
            }),
          )
        ).at(-1),
      ).toMatchObject({ isError: true, stopReason: 'invalid_execution_policy' });
      expect(model.requests).toHaveLength(0);
    } finally {
      await f.runtime.dispose();
    }
  });
});
