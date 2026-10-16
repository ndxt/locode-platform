import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentTraceEvent } from '../packages/core/src/browser.js';
import { ClaudeWebDatabase, createBrowserAgentTraceRecorder } from '../packages/web/src/index.js';

const databases: ClaudeWebDatabase[] = [];
const base = Date.parse('2026-10-15T16:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(base + 60_000));
});
afterEach(async () => {
  vi.useRealTimers();
  for (const db of databases.splice(0)) {
    db.close();
    await db.delete();
  }
});

function fixture() {
  const db = new ClaudeWebDatabase(`trace-run-status-${crypto.randomUUID()}`);
  databases.push(db);
  const errors: unknown[] = [];
  const recorder = createBrowserAgentTraceRecorder({
    db,
    level: 'metadata',
    fetchImpl: async () => new Response(null, { status: 404 }),
    onError: (error) => errors.push(error),
  });
  return { db, recorder, errors };
}

function event(
  index: number,
  name: string,
  category: AgentTraceEvent['category'] = 'run',
  overrides: Partial<AgentTraceEvent> = {},
): AgentTraceEvent {
  return {
    schemaVersion: 1,
    timestamp: new Date(base + index * 1000).toISOString(),
    source: category === 'model' ? 'browser.proxy-model' : 'core.runtime',
    sourceSequence: index,
    level: 'info',
    category,
    name,
    context: {
      traceId: 'trace-main',
      runId: 'run-main',
      rootRunId: 'run-main',
      sessionId: 'session-main',
      rootSessionId: 'session-main',
      agentId: 'main',
      modelRequestId: category === 'model' ? 'same-retried-model-request' : undefined,
      level: 'metadata',
    },
    ...overrides,
  };
}

describe('Trace run lifecycle authority', () => {
  it('records request error, retry and real completion across separate flushes without clearing diagnostics', async () => {
    const { recorder, errors } = fixture();
    try {
      await recorder.emit(event(1, 'agent.run.started'));
      await recorder.emit(
        event(2, 'model.request_error', 'model', {
          level: 'error',
          data: { bytesReceived: 0, transportEnd: 'network_error' },
          error: { message: 'connection reset', code: 'MODEL_NETWORK_ERROR', retryable: true },
        }),
      );
      await recorder.flush();
      expect((await recorder.listRuns())[0]).toMatchObject({
        status: 'error',
        errorCode: 'MODEL_NETWORK_ERROR',
      });
      await recorder.emit(event(3, 'model.request_started', 'model'));
      await recorder.flush();
      expect((await recorder.listRuns())[0]).toMatchObject({
        status: 'running',
        errorCode: 'MODEL_NETWORK_ERROR',
      });
      expect((await recorder.listRuns())[0]?.endedAt).toBeUndefined();
      await recorder.emit(
        event(4, 'model.request_completed', 'model', { data: { sawProtocolTerminal: true } }),
      );
      await recorder.emit(
        event(5, 'tool.execution.failed', 'tool', {
          level: 'error',
          data: { errorCode: 'AGENT_FILE_READ_INCOMPLETE' },
        }),
      );
      await recorder.emit(
        event(6, 'agent.run.completed', 'run', { data: { stopReason: 'batch_checkpoint' } }),
      );
      await recorder.flush();
      expect((await recorder.listRuns())[0]).toMatchObject({
        status: 'completed',
        endedAt: new Date(base + 6000).toISOString(),
        errorCode: 'AGENT_FILE_READ_INCOMPLETE',
      });
      const events = await recorder.listEvents({ traceId: 'trace-main' });
      expect(events.filter((row) => row.event === 'model.request_error')).toHaveLength(1);
      expect(events.find((row) => row.event === 'agent.run.completed')?.data?.data).toMatchObject({
        stopReason: 'batch_checkpoint',
      });
      expect(errors).toEqual([]);
    } finally {
      await recorder.close();
    }
  });

  it.each([
    'model.request_error',
    'model.request_timeout',
    'model.request_aborted',
    'model.stream_incomplete',
  ])('actual completion supersedes provisional %s', async (name) => {
    const { recorder } = fixture();
    try {
      await recorder.emit(event(1, name, 'model', { level: 'error' }));
      await recorder.flush();
      await recorder.emit(
        event(2, 'agent.run.completed', 'run', { data: { stopReason: 'end_turn' } }),
      );
      await recorder.flush();
      expect((await recorder.listRuns())[0]).toMatchObject({
        status: 'completed',
        endedAt: new Date(base + 2000).toISOString(),
      });
    } finally {
      await recorder.close();
    }
  });

  it.each([0, 8])(
    'late request error at second %i cannot alter a real completion or its end time',
    async (second) => {
      const { recorder } = fixture();
      try {
        await recorder.emit(event(5, 'agent.run.completed'));
        await recorder.flush();
        await recorder.emit(
          event(second, 'model.request_error', 'model', {
            level: 'error',
            error: { message: 'late diagnostic', code: 'LATE_REQUEST_ERROR' },
          }),
        );
        await recorder.flush();
        expect((await recorder.listRuns())[0]).toMatchObject({
          status: 'completed',
          endedAt: new Date(base + 5000).toISOString(),
          errorCode: 'LATE_REQUEST_ERROR',
        });
      } finally {
        await recorder.close();
      }
    },
  );

  it('true max_turns failure is not replaced by old model incomplete, retry or unrelated completed events', async () => {
    const { recorder } = fixture();
    try {
      await recorder.emit(event(1, 'model.stream_incomplete', 'model', { level: 'error' }));
      await recorder.emit(
        event(2, 'agent.run.failed', 'run', { level: 'error', data: { stopReason: 'max_turns' } }),
      );
      await recorder.flush();
      for (const next of [
        event(3, 'model.request_started', 'model'),
        event(4, 'model.request_completed', 'model'),
        event(5, 'run.completed', 'run', { source: 'locode.bridge' }),
      ]) {
        await recorder.emit(next);
        await recorder.flush();
      }
      expect((await recorder.listRuns())[0]).toMatchObject({
        status: 'error',
        endedAt: new Date(base + 2000).toISOString(),
      });
    } finally {
      await recorder.close();
    }
  });

  it.each([
    ['timeout', 'timeout'],
    ['interrupted', 'aborted'],
    ['stream_closed', 'incomplete'],
  ] as const)(
    'classifies true failed reason %s from the terminal itself',
    async (stopReason, status) => {
      const { recorder } = fixture();
      try {
        await recorder.emit(
          event(1, 'agent.run.failed', 'run', { level: 'error', data: { stopReason } }),
        );
        await recorder.emit(event(2, 'model.request_started', 'model'));
        await recorder.flush();
        expect((await recorder.listRuns())[0]).toMatchObject({
          status,
          endedAt: new Date(base + 1000).toISOString(),
        });
      } finally {
        await recorder.close();
      }
    },
  );

  it('keeps root and child outcomes independent and coordinator final status above the child engine', async () => {
    const { recorder } = fixture();
    const childContext = {
      ...event(1, '').context,
      runId: 'run-child',
      parentRunId: 'run-main',
      agentId: 'child-1',
    };
    try {
      await recorder.emit(event(1, 'agent.run.completed'));
      await recorder.emit(event(2, 'agent.run.completed', 'run', { context: childContext }));
      await recorder.emit(
        event(3, 'subagent.run.terminal', 'subagent', {
          source: 'core.subagent-coordinator',
          context: childContext,
          level: 'warn',
          data: { status: 'incomplete' },
        }),
      );
      await recorder.flush();
      await recorder.emit(event(4, 'agent.run.completed', 'run', { context: childContext }));
      await recorder.flush();
      const runs = await recorder.listRuns();
      expect(runs.find((row) => row.runId === 'run-main')).toMatchObject({
        status: 'completed',
        endedAt: new Date(base + 1000).toISOString(),
      });
      expect(runs.find((row) => row.runId === 'run-child')).toMatchObject({
        status: 'incomplete',
        endedAt: new Date(base + 3000).toISOString(),
      });
    } finally {
      await recorder.close();
    }
  });

  it('does not let a parent-scoped child notification finish a root that is still running', async () => {
    const { recorder } = fixture();
    try {
      await recorder.emit(event(1, 'agent.run.started'));
      await recorder.emit(
        event(2, 'subagent.run.terminal', 'subagent', {
          source: 'core.subagent-coordinator',
          data: { status: 'failed' },
        }),
      );
      await recorder.flush();
      expect((await recorder.listRuns())[0]).toMatchObject({ status: 'running' });
    } finally {
      await recorder.close();
    }
  });

  it.each(['run.completed', 'run.failed', 'run.aborted', 'run.incomplete'])(
    'honors the exact Pi terminal %s',
    async (name) => {
      const { recorder } = fixture();
      try {
        await recorder.emit(event(1, 'model.request_error', 'model', { level: 'error' }));
        await recorder.emit(
          event(2, name, 'run', {
            source: 'pi-runtime',
            level: name === 'run.completed' ? 'info' : 'error',
          }),
        );
        await recorder.emit(event(3, 'model.request_started', 'model'));
        await recorder.flush();
        expect((await recorder.listRuns())[0]).toMatchObject({
          status: name === 'run.failed' ? 'error' : name.slice(4),
          endedAt: new Date(base + 2000).toISOString(),
        });
      } finally {
        await recorder.close();
      }
    },
  );

  it('keeps a true failed terminal when conflicting same-run completed evidence arrives late', async () => {
    const { recorder } = fixture();
    try {
      await recorder.emit(
        event(5, 'agent.run.failed', 'run', { level: 'error', data: { stopReason: 'max_turns' } }),
      );
      await recorder.flush();
      await recorder.emit(event(4, 'agent.run.completed'));
      await recorder.flush();
      expect((await recorder.listRuns())[0]).toMatchObject({
        status: 'error',
        endedAt: new Date(base + 5000).toISOString(),
      });
    } finally {
      await recorder.close();
    }
  });

  it('does not infer recovery for an existing summary that has no status evidence', async () => {
    const { db, recorder } = fixture();
    try {
      await db.agentTraceRuns.put({
        id: 'trace-main:run-main',
        traceId: 'trace-main',
        runId: 'run-main',
        rootRunId: 'run-main',
        sessionId: 'session-main',
        rootSessionId: 'session-main',
        agentId: 'main',
        level: 'metadata',
        status: 'error',
        startedAt: new Date(base).toISOString(),
        endedAt: new Date(base + 1000).toISOString(),
        updatedAt: new Date(base + 1000).toISOString(),
        eventCount: 7,
        errorCode: 'OLD_UNKNOWN_DIAGNOSTIC',
      });
      await recorder.emit(event(2, 'model.request_started', 'model'));
      await recorder.flush();
      expect((await recorder.listRuns())[0]).toMatchObject({
        status: 'error',
        endedAt: new Date(base + 1000).toISOString(),
        errorCode: 'OLD_UNKNOWN_DIAGNOSTIC',
        eventCount: 8,
      });
      expect((await recorder.listRuns())[0]?.statusBasis).toBeUndefined();
    } finally {
      await recorder.close();
    }
  });

  it('preserves actual preflight failure despite later request and untrusted completion observations', async () => {
    const { recorder } = fixture();
    try {
      await recorder.emit(
        event(1, 'locode.run.preflight_failed', 'run', {
          source: 'locode.bridge',
          level: 'error',
          data: { phase: 'preflight', stopReason: 'error' },
        }),
      );
      await recorder.flush();
      await recorder.emit(event(2, 'model.request_started', 'model'));
      await recorder.emit(
        event(3, 'agent.run.completed', 'run', { source: 'browser.proxy-model' }),
      );
      await recorder.flush();
      expect((await recorder.listRuns())[0]).toMatchObject({
        status: 'error',
        endedAt: new Date(base + 1000).toISOString(),
      });
    } finally {
      await recorder.close();
    }
  });

  it('retains final outcome across recorder close and reopen without changing existing events', async () => {
    const { db, recorder } = fixture();
    await recorder.emit(event(1, 'agent.run.completed'));
    await recorder.close();
    const before = await db.agentTraceEvents.toArray();
    const reopened = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: async () => new Response(null, { status: 404 }),
    });
    try {
      await reopened.emit(event(2, 'model.request_error', 'model', { level: 'error' }));
      await reopened.flush();
      expect((await reopened.listRuns())[0]).toMatchObject({
        status: 'completed',
        endedAt: new Date(base + 1000).toISOString(),
        eventCount: 2,
      });
      expect(
        (await db.agentTraceEvents.toArray()).filter((row) =>
          before.some((old) => old.id === row.id),
        ),
      ).toEqual(before);
    } finally {
      await reopened.close();
    }
  });
});
