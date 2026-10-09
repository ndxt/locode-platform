import { describe, expect, it } from 'vitest';
import {
  LocodeRuntimeLifecycle,
  changedLocodeRuntimeConfigurationKeys,
  sameLocodeHostInitializationIntent,
} from '../packages/locode-bridge/src/locodeRuntimeLifecycle.js';
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  type AgentStreamEvent,
  type AgentTraceEvent,
  type ModelAdapter,
} from '../packages/core/src/core.js';
import { browserAutoPermission, createMemoryWorkspaceAdapter } from './browserHarness.js';
import { createAgentTraceContext } from '../packages/core/src/protocol/trace.js';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function fixture() {
  const session = deferred();
  const runtime = deferred();
  const log: string[] = [];
  const host = {
    projectId: 'project-a',
    workspace: {},
    session: {
      async dispose() {
        log.push('session-cancel');
        await session.promise;
        log.push('session-closed');
      },
    },
    runtime: {
      async dispose() {
        log.push('runtime-cancel');
        await runtime.promise;
        log.push('runtime-closed');
      },
    },
    async dispose() {
      log.push('trace-flush');
      log.push('db-close');
    },
  };
  return { host, session, runtime, log };
}

describe('Locode UI lifecycle ownership', () => {
  it('cancels a pending native Edit permission and retains real terminals before host DB close', async () => {
    const enteredPermission = deferred();
    const events: AgentStreamEvent[] = [];
    const traces: AgentTraceEvent[] = [];
    const order: string[] = [];
    let requests = 0;
    const model: ModelAdapter = {
      async *stream() {
        const step = ++requests;
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `native-${step}`,
          name: step === 1 ? 'Read' : 'Edit',
          inputDelta: JSON.stringify(
            step === 1
              ? { file_path: 'saved.txt' }
              : { file_path: 'saved.txt', old_string: 'before', new_string: 'after' },
          ),
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
      },
    };
    const workspace = createMemoryWorkspaceAdapter({ 'saved.txt': 'before' });
    const storage = createMemoryStorageAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        storage,
        permissions: { decide: async () => ({ behavior: 'ask', message: 'Confirm edit' }) },
        trace: {
          emit(event) {
            traces.push(event);
            order.push(event.name);
          },
        },
      },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'pending-edit-disposal',
    });
    const host = {
      projectId: 'project-a',
      workspace,
      runtime,
      session,
      async dispose() {
        await runtime.dispose();
        order.push('trace-close');
        order.push('db-close');
      },
    };
    const lifecycle = new LocodeRuntimeLifecycle();
    const finish = lifecycle.beginConsumer(host)!;
    const consuming = (async () => {
      try {
        for await (const event of session.send({
          text: 'Read and edit this isolated file',
          executionPolicy: {
            maxCompletedModelRequests: 15,
            maxRunMs: 10_000,
            maxConsecutiveUnchangedToolResults: 3,
            stopOnOutputTokenLimit: true,
          },
          trace: createAgentTraceContext({ sessionId: session.id }),
        })) {
          events.push(event);
          if (event.type === 'permission_request' && event.toolName === 'Edit')
            enteredPermission.resolve();
        }
      } finally {
        order.push('ui-finally');
        finish();
      }
    })();
    try {
      await enteredPermission.promise;
      expect((await workspace.readTextWithMetadata('saved.txt')).content).toBe('before');
      await lifecycle.disposeHost(host, () => order.push('panel-unmount'));
      await consuming;
      expect(requests).toBe(2);
      expect((await workspace.readTextWithMetadata('saved.txt')).content).toBe('before');
      expect(events.filter((event) => event.type === 'permission_request')).toHaveLength(1);
      expect(events.filter((event) => event.type === 'permission_resolved')).toHaveLength(0);
      expect(
        events.find((event) => event.type === 'tool_result' && event.toolUseId === 'native-2'),
      ).toMatchObject({ isError: true });
      expect(
        traces.filter(
          (event) => event.name === 'tool.execution.failed' && event.data?.toolName === 'Edit',
        ),
      ).toHaveLength(1);
      expect(traces.filter((event) => event.name === 'agent.run.failed')).toHaveLength(1);
      expect(order.indexOf('agent.run.failed')).toBeLessThan(order.indexOf('trace-close'));
      expect(order.indexOf('ui-finally')).toBeLessThan(order.indexOf('db-close'));
    } finally {
      session.interrupt('Fixture cleanup');
      await runtime.dispose();
    }
  });

  it('starts cancellation, waits real model cleanup and complete consumer finally before DB close', async () => {
    const entered = deferred();
    const providerCleanup = deferred();
    const uiCleanup = deferred();
    const traces: string[] = [];
    const model: ModelAdapter = {
      name: 'isolated',
      async *stream(request) {
        entered.resolve();
        try {
          await new Promise<void>((resolve) =>
            request.signal!.addEventListener('abort', () => resolve(), { once: true }),
          );
        } finally {
          traces.push('model-aborted');
          await providerCleanup.promise;
          traces.push('model-cleaned');
        }
        throw Object.assign(new Error('isolated provider aborted'), { name: 'AbortError' });
      },
    };
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        workspace,
        storage: createMemoryStorageAdapter(),
        permissions: browserAutoPermission(),
        trace: {
          emit(event) {
            traces.push(event.name);
          },
          flush() {
            traces.push('session-flush');
          },
        },
      },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd(), sessionId: 'ui-consumer' });
    const host = {
      projectId: 'project-a',
      workspace,
      runtime,
      session,
      async dispose() {
        await runtime.dispose();
        traces.push('trace-close');
        traces.push('db-close');
      },
    };
    const lifecycle = new LocodeRuntimeLifecycle();
    const finish = lifecycle.beginConsumer(host)!;
    const consuming = (async () => {
      try {
        for await (const _event of session.send({
          text: 'isolated input',
          trace: createAgentTraceContext({ sessionId: session.id }),
        })) {
          /* actual core consumer */
        }
      } finally {
        traces.push('ui-finally');
        await uiCleanup.promise;
        traces.push('ui-cleaned');
        finish();
      }
    })();
    await entered.promise;
    let disposed = false;
    const closing = lifecycle
      .disposeHost(host, () => traces.push('project-change'))
      .then(() => {
        disposed = true;
      });
    await tick();
    expect(traces).toContain('model-aborted');
    expect(disposed).toBe(false);
    expect(traces).not.toContain('db-close');
    providerCleanup.resolve();
    await tick();
    expect(traces).toContain('ui-finally');
    expect(traces).not.toContain('db-close');
    uiCleanup.resolve();
    await Promise.all([consuming, closing]);
    expect(traces.indexOf('ui-cleaned')).toBeLessThan(traces.indexOf('trace-close'));
    expect(traces.filter((name) => name === 'agent.run.failed')).toHaveLength(1);
    expect(traces.filter((name) => name === 'model.turn.failed')).toHaveLength(1);
  });

  it('defers same-project initialization throughout consumer cleanup and allows a new project to cancel', async () => {
    const { host, log } = fixture();
    const lifecycle = new LocodeRuntimeLifecycle();
    const finish = lifecycle.beginConsumer(host)!;
    expect(lifecycle.isActiveForProject('project-a')).toBe(true);
    expect(lifecycle.isActiveForProject('project-b')).toBe(false);
    expect(lifecycle.beginConsumer(host)).toBeUndefined();
    expect(log).toEqual([]);
    finish();
    expect(lifecycle.isActiveForProject('project-a')).toBe(false);
    expect(lifecycle.beginConsumer(host)).toBeTypeOf('function');
  });

  it('keeps an old workspace usable until its owner consumer finishes', async () => {
    const { host } = fixture();
    const lifecycle = new LocodeRuntimeLifecycle();
    const finish = lifecycle.beginConsumer(host)!;
    let closed = false;
    const disposal = lifecycle.consumerSettledForWorkspace(host.workspace).then(() => {
      closed = true;
    });
    await tick();
    expect(closed).toBe(false);
    await lifecycle.consumerSettledForWorkspace({});
    finish();
    await disposal;
    expect(closed).toBe(true);
  });

  it('shares concurrent host cleanup and does not close until all started I/O and UI cleanup settle', async () => {
    const { host, session, runtime, log } = fixture();
    const lifecycle = new LocodeRuntimeLifecycle();
    const finish = lifecycle.beginConsumer(host)!;
    const first = lifecycle.disposeHost(host, () => log.push('origin'));
    const second = lifecycle.disposeHost({ ...host }, () => log.push('duplicate-origin'));
    expect(second).toBe(first);
    expect(lifecycle.beginConsumer(host)).toBeUndefined();
    session.resolve();
    await tick();
    expect(log).not.toContain('db-close');
    runtime.resolve();
    await tick();
    expect(log).not.toContain('db-close');
    finish();
    await Promise.all([first, second, lifecycle.waitForCleanup()]);
    expect(log.filter((entry) => entry === 'db-close')).toHaveLength(1);
    expect(log).not.toContain('duplicate-origin');
  });

  it('retires a session without closing the reusable runtime or Trace DB', async () => {
    const { host, session, log } = fixture();
    const lifecycle = new LocodeRuntimeLifecycle();
    const finish = lifecycle.beginConsumer(host)!;
    let retired = false;
    const retirement = lifecycle.retireSession(host).then(() => {
      retired = true;
    });
    session.resolve();
    await tick();
    expect(retired).toBe(false);
    finish();
    await retirement;
    expect(log).toEqual(['session-cancel', 'session-closed']);
  });

  it('preserves a rejected cleanup for both callers and later initialization without an unhandled tail', async () => {
    const { host, runtime, log } = fixture();
    const failure = new Error('isolated cleanup failed');
    host.session.dispose = async () => {
      log.push('session-failed');
      throw failure;
    };
    const lifecycle = new LocodeRuntimeLifecycle();
    const finish = lifecycle.beginConsumer(host)!;
    const unhandled: unknown[] = [];
    const onUnhandled = (error: unknown) => unhandled.push(error);
    process.on('unhandledRejection', onUnhandled);
    try {
      const closing = lifecycle.disposeHost(host, () => {});
      const observed = closing.catch((error) => error);
      runtime.resolve();
      await tick();
      expect(log).not.toContain('db-close');
      finish();
      expect(await observed).toBe(failure);
      await expect(lifecycle.waitForCleanup()).rejects.toBe(failure);
      expect(lifecycle.disposeHost(host, () => {})).toBe(closing);
      await tick();
      expect(unhandled).toEqual([]);
      expect(log.filter((entry) => entry === 'db-close')).toHaveLength(1);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('reuses unchanged idle intent while preserving the latest configuration, workspace and session changes', () => {
    const first = { configurationKey: 'a', workspace: {}, sessionTarget: {} };
    expect(sameLocodeHostInitializationIntent(first, { ...first })).toBe(true);
    expect(
      sameLocodeHostInitializationIntent(first, { ...first, configurationKey: 'latest-b' }),
    ).toBe(false);
    expect(sameLocodeHostInitializationIntent(first, { ...first, workspace: {} })).toBe(false);
    expect(sameLocodeHostInitializationIntent(first, { ...first, sessionTarget: {} })).toBe(false);
  });

  it('projects only finite changed key names and never configuration values', () => {
    const before = JSON.stringify({
      provider: 'first-secret',
      model: 'old',
      arbitrarySecret: 'one',
    });
    const after = JSON.stringify({
      provider: 'second-secret',
      model: 'new',
      arbitrarySecret: 'two',
    });
    expect(changedLocodeRuntimeConfigurationKeys(before, after)).toEqual(['provider', 'model']);
  });
});
