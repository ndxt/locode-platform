import { describe, expect, it, vi } from 'vitest';
import { captureDebugValue, DEBUG_DATA_LIMITS, type RuntimeActionDebugEvent } from '@shenbi/engine';
import { usePageDebugStore } from './pageDebugStore';
import { useRuntimeLogStore } from './runtimeLogStore';
import { connectDebugWorkspace } from './debug-data-lifecycle';
import { getDebugFileGeneration, isDebugGenerationCurrent } from './debug-data-budget';

const event = (index: number, state: unknown): RuntimeActionDebugEvent => ({
  phase: 'before',
  executionId: 'exec',
  scope: { id: 'method:test', kind: 'method' },
  actionType: 'setState',
  actionPath: String(index),
  actionKey: 'method:test@0',
  depth: 0,
  timestamp: index,
  contextSnapshot: { state: state as Record<string, unknown>, computed: {}, ds: {} },
});

describe('debug memory lifecycle', () => {
  it('keeps configuration scoped across workspace return without restoring execution data', () => {
    const first = {};
    const second = {};
    const connect = (scope: object) =>
      connectDebugWorkspace(
        scope,
        () => new Set(['page']),
        () => () => {},
      );
    let disconnect = connect(first);
    usePageDebugStore.getState().toggleBreakpoint('page', 'first');
    usePageDebugStore.getState().setMockParamsJson('page', '{"tenant":"first"}');
    usePageDebugStore.getState().recordActionEvent('page', event(0, { large: 'x' }));
    disconnect();
    disconnect = connect(second);
    expect(usePageDebugStore.getState().files.page?.breakpoints.first).toBeUndefined();
    usePageDebugStore.getState().toggleBreakpoint('page', 'second');
    disconnect();
    disconnect = connect(first);
    const restored = usePageDebugStore.getState().files.page;
    expect(restored?.breakpoints).toEqual({ first: true });
    expect(restored?.mockParamsJson).toBe('{"tenant":"first"}');
    expect(restored?.trace).toHaveLength(0);
    expect(restored?.runtime).toBeNull();
    disconnect();
  });
  it('bounds trace and logs globally, releases closed files, and rejects stale generations', async () => {
    const ids = new Set(Array.from({ length: 8 }, (_, i) => `page-${i}`));
    let notify = () => {};
    const disconnect = connectDebugWorkspace(
      {},
      () => ids,
      (cb) => {
        notify = cb;
        return () => {};
      },
    );
    const state = Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [String(i), 'x'.repeat(2048)]),
    );
    for (const id of ids) {
      for (let i = 0; i < 220; i++) {
        usePageDebugStore.getState().recordActionEvent(id, event(i, state));
        useRuntimeLogStore.getState().recordGatewayExecutionResult(id, {
          status: 200,
          data: state,
          duration: 1,
          logs: [],
        } as Parameters<
          ReturnType<typeof useRuntimeLogStore.getState>['recordGatewayExecutionResult']
        >[1]);
      }
    }
    const files = Object.values(usePageDebugStore.getState().files);
    const logs = Object.values(useRuntimeLogStore.getState().files);
    const bytes = [
      ...files.flatMap((file) => file.trace),
      ...logs.flatMap((file) => file.entries),
    ].reduce((n, item) => n + (item.estimatedBytes ?? 0), 0);
    expect(bytes).toBeLessThanOrEqual(DEBUG_DATA_LIMITS.totalBytes);
    for (const file of files) expect(file.trace.length).toBeLessThanOrEqual(500);
    for (const file of logs) expect(file.entries.length).toBeLessThanOrEqual(200);
    const token = getDebugFileGeneration('page-0');
    ids.delete('page-0');
    notify();
    expect(usePageDebugStore.getState().files['page-0']?.trace).toHaveLength(0);
    expect(useRuntimeLogStore.getState().files['page-0']).toBeUndefined();
    ids.add('page-0');
    notify();
    expect(isDebugGenerationCurrent('page-0', token)).toBe(false);
    usePageDebugStore
      .getState()
      .recordActionEvent('page-0', { ...event(1, state), executionGeneration: token });
    expect(usePageDebugStore.getState().files['page-0']?.trace).toHaveLength(0);
    disconnect();
  });
  it('keeps a pause resumable when clearing history and edits the full live state', async () => {
    const disconnect = connectDebugWorkspace(
      {},
      () => new Set(['page']),
      () => () => {},
    );
    const store = usePageDebugStore.getState();
    const frame = event(0, {});
    store.toggleBreakpoint('page', 'method:test@0');
    store.beforeActionControl('page', frame);
    const resume = store.waitForResume('page', frame);
    store.clearTrace('page');
    expect(usePageDebugStore.getState().files.page?.currentPauseFrame).not.toBeNull();
    store.continueExecution('page');
    await resume;
    const full = { large: 'z'.repeat(100000) };
    const dispatch = vi.fn();
    store.bindRuntime('page', {
      dispatch,
      readSnapshot: () => ({ state: full, computed: {}, dataSources: {} }),
    });
    store.refreshRuntimeSnapshot('page');
    expect(usePageDebugStore.getState().files.page?.runtimeSnapshot.truncated).toBe(true);
    expect(JSON.parse(store.readLiveStateJson('page'))).toEqual(full);
    expect(captureDebugValue(full).value).not.toEqual(full);
    disconnect();
  });
});
