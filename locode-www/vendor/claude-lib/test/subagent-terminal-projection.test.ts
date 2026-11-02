import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import type { AgentStreamEvent, SubagentRun } from '../packages/core/src/browser.js';
import { SubagentCoordinator } from '../packages/core/src/runtime/SubagentCoordinator.js';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { createBrowserSubagentRunStore } from '../packages/web/src/subagentStore.js';
import {
  mergeSubagentRunViews,
  subagentRunView,
  upsertSubagentRunView,
} from '../packages/locode-bridge/src/subagentRunView.js';
import {
  reduceBackgroundSubagentRunUpdate,
  reduceTimelineEvent,
} from '../packages/web-ui/src/chat/timelineReducer.js';
import type { TimelineItem } from '../packages/web-ui/src/chat/types.js';

const databases: ClaudeWebDatabase[] = [];
const terminalStates = [
  'completed',
  'incomplete',
  'failed',
  'conflicted',
  'canceled',
  'interrupted',
] as const;
const context = {
  projectId: 'p075-fixture',
  sessionId: 'root-session',
  rootSessionId: 'root-session',
  engineId: 'claude' as const,
};
afterEach(async () => {
  for (const db of databases.splice(0)) await db.delete();
});

function fixture() {
  const db = new ClaudeWebDatabase(`p075-terminal-${crypto.randomUUID()}`);
  databases.push(db);
  return { db, store: createBrowserSubagentRunStore({ db }) };
}
function run(overrides: Partial<SubagentRun> = {}): SubagentRun {
  return {
    runId: 'child-run',
    rootRunId: 'root-run',
    traceId: 'trace',
    agentId: 'child-agent',
    agentType: 'verify',
    description: 'Synthetic read-only task',
    access: 'read',
    writeScopes: [],
    depth: 1,
    state: 'running',
    background: true,
    createdAt: '2026-10-16T01:00:00.000Z',
    startedAt: '2026-10-16T01:00:00.000Z',
    ...overrides,
  };
}
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}
function nested(event: unknown) {
  return { type: 'subagent_event', runId: 'child-run', agentId: 'child-agent', event };
}

describe('durable child terminal projection', () => {
  it.each(terminalStates)(
    'preserves %s against late active snapshots and all stream paths',
    async (state) => {
      const { db, store } = fixture();
      const completed = await store.upsertSnapshot(
        run({
          state,
          completedAt: '2026-10-16T01:01:00.000Z',
          currentActivity: 'Final result',
          result: { status: state, summary: 'Final summary', traceId: 'trace', runId: 'child-run' },
        }),
        { ...context, now: '2026-10-16T01:01:00.000Z' },
      );
      const events = [
        nested({ type: 'assistant_delta', text: 'late text' }),
        nested({ type: 'permission_request', toolName: 'Read' }),
        nested({ type: 'permission_resolved' }),
        nested({
          type: 'scheduler_status',
          state: 'queued',
          phase: 'retrying',
          retryReason: 'network',
          retryAt: '2026-10-16T01:02:10.000Z',
        }),
        nested({ type: 'runtime_error', message: 'late diagnostic' }),
        {
          type: 'subagent_start',
          agentId: 'child-agent',
          runId: 'child-run',
          agentType: 'verify',
          state: 'running',
        },
        {
          type: 'subagent_result',
          agentId: 'child-agent',
          runId: 'child-run',
          state: 'failed',
          isError: true,
          result: 'late result',
        },
      ];
      for (const event of events) {
        expect(
          await store.recordStreamEvent(event, { ...context, now: '2026-10-16T01:02:00.000Z' }),
        ).toEqual(completed);
      }
      expect(await store.upsertSnapshot(run({ state: 'running' }), context)).toEqual(completed);
      expect(await store.recoverInterrupted({ sessionId: context.sessionId })).toBe(0);
      db.close();
      await db.open();
      expect(await store.get('child-run')).toEqual(completed);
      expect(subagentRunView((await store.get('child-run'))!).state).toBe(state);
    },
  );

  it('rechecks a fallback stale read inside the actual IndexedDB write transaction', async () => {
    const { store } = fixture();
    await store.upsertSnapshot(run(), context);
    const read = store.get.bind(store);
    const captured = deferred();
    const release = deferred();
    store.get = async (id) => {
      const snapshot = await read(id);
      captured.resolve();
      await release.promise;
      return snapshot;
    };
    const late = store.recordStreamEvent(
      nested({ type: 'assistant_delta', text: 'late' }),
      context,
    );
    await captured.promise;
    const completed = await store.upsertSnapshot(
      run({
        state: 'completed',
        result: {
          status: 'completed',
          summary: 'Done',
          traceId: 'trace',
          runId: 'child-run',
        },
      }),
      context,
    );
    release.resolve();
    expect(await late).toEqual(completed);
    expect(await read('child-run')).toEqual(completed);
  });

  it('accepts later canonical terminal metrics and an independent fresh delegation', async () => {
    const { store } = fixture();
    await store.upsertSnapshot(run({ state: 'completed' }), context);
    const final = await store.upsertSnapshot(
      run({
        state: 'completed',
        result: {
          status: 'completed',
          summary: 'Final canonical summary',
          traceId: 'trace',
          runId: 'child-run',
          usage: { inputTokens: 23, outputTokens: 9 },
        },
      }),
      context,
    );
    expect(final).toMatchObject({
      state: 'completed',
      summary: 'Final canonical summary',
      inputTokens: 23,
    });
    const fresh = await store.upsertSnapshot(
      run({ runId: 'next-run', agentId: 'next-agent', rootRunId: 'next-root', state: 'starting' }),
      context,
    );
    expect(fresh.state).toBe('starting');
    expect((await store.get('child-run'))?.state).toBe('completed');
  });

  it('only interrupts still-active records and does not reopen an interrupted old run', async () => {
    const { store } = fixture();
    await store.upsertSnapshot(run(), context);
    await store.upsertSnapshot(
      run({ runId: 'done-run', agentId: 'done-agent', state: 'completed' }),
      context,
    );
    expect(await store.recoverInterrupted({ sessionId: context.sessionId })).toBe(1);
    expect((await store.upsertSnapshot(run(), context)).state).toBe('interrupted');
    expect((await store.get('done-run'))?.state).toBe('completed');
    expect(
      (await store.upsertSnapshot(run({ runId: 'resumed-new-run', agentId: 'new-agent' }), context))
        .state,
    ).toBe('running');
  });
});

describe('Panel squad merge and parent timeline', () => {
  it('merges a delayed initial list without reopening a finished run or dropping a new delegation', async () => {
    const { store } = fixture();
    const old = subagentRunView(await store.upsertSnapshot(run(), context));
    const final = subagentRunView(await store.upsertSnapshot(run({ state: 'completed' }), context));
    const fresh = subagentRunView(
      await store.upsertSnapshot(run({ runId: 'fresh-run', agentId: 'fresh-agent' }), context),
    );
    const current = [fresh, final];
    expect(mergeSubagentRunViews(current, [old])).toBe(current);
    expect(mergeSubagentRunViews([], [fresh, final])).toEqual([fresh, final]);
  });

  it.each(terminalStates)(
    'does not regress %s when a late persistence promise resolves',
    async (state) => {
      const { store } = fixture();
      const active = subagentRunView(
        await store.upsertSnapshot(run(), { ...context, now: '2026-10-16T01:03:00.000Z' }),
      );
      const final = subagentRunView(
        await store.upsertSnapshot(run({ state }), { ...context, now: '2026-10-16T01:02:00.000Z' }),
      );
      const current = upsertSubagentRunView([active], final);
      expect(current[0]?.state).toBe(state);
      expect(
        upsertSubagentRunView(current, { ...active, updatedAt: '2026-10-16T01:04:00.000Z' }),
      ).toBe(current);
      const fresh = { ...active, runId: 'new-child', agentId: 'new-agent' };
      expect(upsertSubagentRunView(current, fresh)).toEqual([fresh, final]);

      const terminal = reduceBackgroundSubagentRunUpdate([], run({ state }), undefined, 1000);
      expect(reduceBackgroundSubagentRunUpdate(terminal, run(), undefined, 2000)).toBe(terminal);
      const lateStart: AgentStreamEvent = {
        type: 'subagent_start',
        agentId: 'child-agent',
        agentType: 'verify',
        description: 'late',
        async: true,
      };
      expect(reduceTimelineEvent(terminal, lateStart, 3000)[0]).toEqual(terminal[0]);
      expect(
        reduceTimelineEvent(
          terminal,
          {
            type: 'subagent_event',
            agentId: 'child-agent',
            event: { type: 'assistant_delta', text: 'late' },
          },
          4000,
        )[0],
      ).toEqual(terminal[0]);
      const next = reduceBackgroundSubagentRunUpdate(
        terminal,
        run({ runId: 'fresh-run', agentId: 'fresh-agent' }),
        undefined,
        5000,
      );
      expect(next).toHaveLength(2);
      expect(next[1]).toMatchObject({ runId: 'fresh-run', status: 'running' });
    },
  );

  it('keeps terminal state through actual Coordinator, reducer, storage and late stream interleaving', async () => {
    const { store } = fixture();
    const coordinator = new SubagentCoordinator({ maxActive: 2, maxRunMs: 10000 });
    let timeline: TimelineItem[] = [];
    let views: ReturnType<typeof subagentRunView>[] = [];
    const saves: Promise<unknown>[] = [];
    coordinator.subscribe((update) => {
      timeline = reduceBackgroundSubagentRunUpdate(timeline, update.run, update.event);
      saves.push(
        store.upsertSnapshot(update.run, context).then((record) => {
          views = upsertSubagentRunView(views, subagentRunView(record));
        }),
      );
    });
    const finish = deferred();
    const request = {
      traceId: 'trace',
      rootRunId: 'root-run',
      sessionId: context.sessionId,
      rootSessionId: context.rootSessionId,
      agentType: 'verify',
      description: 'Synthetic',
      prompt: 'No external work',
      cwd: 'fixture',
      access: 'read' as const,
      background: true,
    };
    const handle = coordinator.start(request, async () => {
      await finish.promise;
      return { status: 'completed', summary: 'Synthetic done', stopReason: 'end_turn' };
    });
    await Promise.all(saves);
    const read = store.get.bind(store);
    const captured = deferred();
    const release = deferred();
    store.get = async (id) => {
      const record = await read(id);
      captured.resolve();
      await release.promise;
      return record;
    };
    const late = store
      .recordStreamEvent(
        {
          type: 'subagent_event',
          runId: handle.run.runId,
          agentId: handle.run.agentId,
          event: { type: 'assistant_delta', text: 'late' },
        },
        context,
      )
      .then((record) => {
        views = upsertSubagentRunView(views, subagentRunView(record!));
        return record;
      });
    await captured.promise;
    finish.resolve();
    await handle.completion;
    await Promise.all(saves);
    release.resolve();
    await late;
    expect((await read(handle.run.runId))?.state).toBe('completed');
    expect(views[0]).toMatchObject({ state: 'completed', summary: 'Synthetic done' });
    expect(timeline.find((item) => item.type === 'subagent')).toMatchObject({
      status: 'succeeded',
      runState: 'completed',
    });
    expect(coordinator.list()[0]?.state).toBe('completed');
  });
});
