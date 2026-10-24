import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { createBrowserSubagentRunStore } from '../packages/web/src/subagentStore.js';
import { subagentRunView } from '../packages/locode-bridge/src/subagentRunView.js';

const databases: ClaudeWebDatabase[] = [];
afterEach(async () => {
  for (const db of databases.splice(0)) await db.delete();
});

describe('child network retry metadata reaches the durable squad view', () => {
  it.each(['claude', 'pi'] as const)(
    '%s preserves the wrapped child network wait without relabeling it as rate limiting',
    async (engineId) => {
      const { db, store, context } = await fixture(engineId);
      await store.recordStreamEvent(childEvent(waitEvent()), context);
      // An unrelated child event must not erase a still-active network wait.
      await store.recordStreamEvent(
        childEvent({ type: 'context_usage', estimatedTokens: 10 }),
        context,
      );
      const saved = await store.get('child-run');
      expect(saved).toMatchObject({
        engineId,
        state: 'queued',
        retryReason: 'network',
        schedulerRequestId: 'child-model-request',
        retryAt: '2026-10-15T02:00:05.000Z',
        attempt: 1,
      });
      expect(saved?.limitingDimension).toBeUndefined();
      expect(subagentRunView(saved!)).toMatchObject({
        state: 'queued',
        retryReason: 'network',
        schedulerRequestId: 'child-model-request',
        retryAt: '2026-10-15T02:00:05.000Z',
      });
      db.close();
      await db.open();
      expect((await store.get('child-run'))?.retryReason).toBe('network');
    },
  );

  it.each(['resumed', 'failed', 'released'])(
    'clears the wrapped child wait when its model request is %s',
    async (phase) => {
      const { store, context } = await fixture('claude');
      await store.recordStreamEvent(childEvent(waitEvent()), context);
      await store.recordStreamEvent(
        childEvent({
          type: 'scheduler_status',
          phase,
          state: 'running',
          retryReason: 'network',
          requestId: 'child-model-request',
          attempt: 1,
        }),
        context,
      );
      const saved = await store.get('child-run');
      expect(saved?.state).toBe('running');
      expect(saved?.retryAt).toBeUndefined();
      expect(saved?.retryReason).toBeUndefined();
      expect(saved?.schedulerRequestId).toBeUndefined();
    },
  );

  it('host reconstruction marks the wait interrupted and never restores an active countdown', async () => {
    const { db, store, context } = await fixture('claude');
    await store.recordStreamEvent(childEvent(waitEvent()), context);
    db.close();
    await db.open();
    expect(await store.recoverInterrupted({ projectId: context.projectId })).toBe(1);
    const recovered = await store.get('child-run');
    expect(recovered).toMatchObject({
      state: 'interrupted',
      errorCode: 'AGENT_HOST_RESTARTED',
    });
    expect(recovered?.retryAt).toBeUndefined();
    expect(recovered?.retryReason).toBeUndefined();
    expect(recovered?.schedulerRequestId).toBeUndefined();
  });

  it('clears snapshot wait metadata on cancellation and preserves existing rate limit fields', async () => {
    const { store, context } = await fixture('claude');
    await store.recordStreamEvent(childEvent(waitEvent()), context);
    await store.recordStreamEvent(
      childEvent({
        type: 'scheduler_status',
        phase: 'waiting_rate_limit',
        state: 'waiting_rate_limit',
        retryAt: '2026-10-15T02:00:10.000Z',
        limitingDimension: 'requests_per_minute',
      }),
      context,
    );
    const limited = await store.get('child-run');
    expect(limited).toMatchObject({
      state: 'waiting_rate_limit',
      retryAt: '2026-10-15T02:00:10.000Z',
      limitingDimension: 'requests_per_minute',
    });
    expect(limited?.retryReason).toBeUndefined();
    expect(limited?.schedulerRequestId).toBeUndefined();
    await store.upsertSnapshot(
      {
        runId: 'child-run',
        rootRunId: 'root-run',
        traceId: 'trace',
        agentId: 'child',
        agentType: 'verify',
        description: 'Review the saved artifacts',
        state: 'canceled',
        retryAt: '2026-10-15T02:00:05.000Z',
        retryReason: 'network',
        schedulerRequestId: 'child-model-request',
      },
      context,
    );
    const canceled = await store.get('child-run');
    expect(canceled?.state).toBe('canceled');
    expect(canceled?.retryAt).toBeUndefined();
    expect(canceled?.retryReason).toBeUndefined();
    expect(canceled?.schedulerRequestId).toBeUndefined();
  });
});

async function fixture(engineId: 'claude' | 'pi') {
  const db = new ClaudeWebDatabase(`child-network-${crypto.randomUUID()}`);
  databases.push(db);
  const store = createBrowserSubagentRunStore({ db });
  const context = {
    projectId: 'project',
    sessionId: 'session',
    rootSessionId: 'session',
    engineId,
    traceId: 'trace',
    rootRunId: 'root-run',
  };
  await store.recordStreamEvent(
    {
      type: 'subagent_start',
      runId: 'child-run',
      agentId: 'child',
      agentType: 'verify',
      description: 'Review the saved artifacts',
      async: true,
    },
    context,
  );
  return { db, store, context };
}

function childEvent(event: unknown) {
  return { type: 'subagent_event', agentId: 'child', event };
}

function waitEvent() {
  return {
    type: 'scheduler_status',
    phase: 'retrying',
    state: 'queued',
    retryReason: 'network',
    requestId: 'child-model-request',
    retryAt: '2026-10-15T02:00:05.000Z',
    attempt: 1,
  };
}
