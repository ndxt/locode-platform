import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RuntimeActionDebugEvent, RuntimeActionFrame } from '@shenbi/engine';
import { usePageDebugStore } from './pageDebugStore';

function resetPageDebugStore() {
  usePageDebugStore.setState({
    files: {},
    nextFocusToken: 1,
  });
}

function createEvent(overrides: Partial<RuntimeActionDebugEvent> = {}): RuntimeActionDebugEvent {
  return {
    executionId: 'exec:test',
    scope: { kind: 'method', id: 'method:queryList' },
    actionType: 'fetch',
    actionPath: '0',
    actionKey: 'method:queryList@0',
    depth: 0,
    timestamp: 100,
    contextSnapshot: { state: {}, computed: {}, ds: {} },
    phase: 'before',
    ...overrides,
  };
}

function createFrame(overrides: Partial<RuntimeActionFrame> = {}): RuntimeActionFrame {
  return {
    executionId: 'exec:test',
    scope: { kind: 'method', id: 'method:queryList' },
    actionType: 'fetch',
    actionPath: '0',
    actionKey: 'method:queryList@0',
    depth: 0,
    timestamp: 100,
    contextSnapshot: { state: {}, computed: {}, ds: {} },
    ...overrides,
  };
}

describe('pageDebugStore', () => {
  beforeEach(() => {
    resetPageDebugStore();
  });

  it('按 fileId 隔离断点与 trace', () => {
    const store = usePageDebugStore.getState();

    store.toggleBreakpoint('page-1', 'method:queryList@0');
    store.recordActionEvent('page-1', createEvent({ phase: 'before' }));
    store.recordActionEvent('page-2', createEvent({
      actionPath: '1',
      actionKey: 'method:loadMore@1',
      phase: 'before',
    }));

    const state = usePageDebugStore.getState();
    expect(state.files['page-1']?.breakpoints['method:queryList@0']).toBe(true);
    expect(state.files['page-2']?.breakpoints['method:queryList@0']).toBeUndefined();
    expect(state.files['page-1']?.trace).toHaveLength(1);
    expect(state.files['page-2']?.trace).toHaveLength(1);
    expect(state.files['page-2']?.trace[0]?.actionKey).toBe('method:loadMore@1');
  });

  it('命中断点后可通过 continue 恢复执行', async () => {
    const store = usePageDebugStore.getState();
    store.toggleBreakpoint('page-1', 'method:queryList@0');
    const frame = createFrame();

    const pauseControl = store.beforeActionControl('page-1', frame);
    expect(pauseControl).toMatchObject({ pause: true, reason: 'breakpoint' });

    const resumePromise = store.waitForResume('page-1', frame);
    store.continueExecution('page-1');
    await resumePromise;

    const nextState = usePageDebugStore.getState().files['page-1'];
    expect(nextState?.currentPauseFrame).toBeNull();
    expect(nextState?.pendingResume).toBeNull();
    expect(nextState?.runMode).toBe('running');
  });

  it('支持 JSON 整体编辑 state 并立即应用到运行时', () => {
    const dispatch = vi.fn();
    let snapshot = {
      state: { count: 1 },
      computed: { total: 1 },
      dataSources: {},
    };

    usePageDebugStore.getState().bindRuntime('page-1', {
      dispatch: (action) => {
        dispatch(action);
        if (action.type === 'RESET') {
          snapshot = {
            ...snapshot,
            state: action.initial,
          };
        }
      },
      readSnapshot: () => snapshot,
    });

    const result = usePageDebugStore.getState().applyStateJson('page-1', '{"count":2}');
    expect(result).toEqual({ ok: true });
    expect(dispatch).toHaveBeenCalledWith({
      type: 'RESET',
      initial: { count: 2 },
    });
    expect(usePageDebugStore.getState().files['page-1']?.runtimeSnapshot.state).toEqual({ count: 2 });
  });

  it('stepOver 设置正确的 depth/executionId 基线', () => {
    const store = usePageDebugStore.getState();
    store.toggleBreakpoint('page-1', 'method:queryList@0');
    const frame = createFrame({ depth: 1, executionId: 'exec:test-step' });

    // Pause at breakpoint
    store.beforeActionControl('page-1', frame);
    store.waitForResume('page-1', frame);

    // Step Over
    store.stepOverExecution('page-1');

    const fileState = usePageDebugStore.getState().files['page-1'];
    expect(fileState?.stepOverDepth).toBe(1);
    expect(fileState?.stepOverExecutionId).toBe('exec:test-step');
    expect(fileState?.currentPauseFrame).toBeNull();
    expect(fileState?.runMode).toBe('running');
  });

  it('stepOver 跳过更深 depth，在同层停住', () => {
    const store = usePageDebugStore.getState();
    store.toggleBreakpoint('page-1', 'method:queryList@0');

    // Pause at depth 0
    const frame0 = createFrame({ depth: 0, executionId: 'exec:s1' });
    store.beforeActionControl('page-1', frame0);
    store.waitForResume('page-1', frame0);

    // Step Over
    store.stepOverExecution('page-1');

    // Deeper action (depth 1, same executionId) → should NOT pause
    const deepFrame = createFrame({
      depth: 1,
      executionId: 'exec:s1',
      actionPath: '0.then.0',
      actionKey: 'method:queryList@0.then.0',
    });
    const deepResult = store.beforeActionControl('page-1', deepFrame);
    expect(deepResult).toBeUndefined(); // no pause

    // Same-level action (depth 0, same executionId) → should pause as step-over
    const nextFrame = createFrame({
      depth: 0,
      executionId: 'exec:s1',
      actionPath: '1',
      actionKey: 'method:queryList@1',
    });
    const nextResult = store.beforeActionControl('page-1', nextFrame);
    expect(nextResult).toMatchObject({ pause: true, reason: 'step-over' });

    // stepOver state should be cleared after pausing
    const fileState = usePageDebugStore.getState().files['page-1'];
    expect(fileState?.stepOverDepth).toBeNull();
    expect(fileState?.stepOverExecutionId).toBeNull();
  });

  it('stepOver 期间子链断点仍然触发', () => {
    const store = usePageDebugStore.getState();

    // Breakpoint at depth 0 action
    store.toggleBreakpoint('page-1', 'method:queryList@0');
    // Breakpoint at a deeper action inside a sub-chain
    store.toggleBreakpoint('page-1', 'method:queryList@0.then.1');

    // Pause at depth 0
    const frame0 = createFrame({ depth: 0, executionId: 'exec:bp' });
    store.beforeActionControl('page-1', frame0);
    store.waitForResume('page-1', frame0);

    // Step Over
    store.stepOverExecution('page-1');

    // Deeper action WITHOUT breakpoint → should NOT pause
    const noBreakpoint = createFrame({
      depth: 1,
      executionId: 'exec:bp',
      actionPath: '0.then.0',
      actionKey: 'method:queryList@0.then.0',
    });
    const result1 = store.beforeActionControl('page-1', noBreakpoint);
    expect(result1).toBeUndefined();

    // Deeper action WITH breakpoint → SHOULD pause (this is the critical fix)
    const withBreakpoint = createFrame({
      depth: 1,
      executionId: 'exec:bp',
      actionPath: '0.then.1',
      actionKey: 'method:queryList@0.then.1',
    });
    const result2 = store.beforeActionControl('page-1', withBreakpoint);
    expect(result2).toMatchObject({ pause: true, reason: 'breakpoint' });
  });
});
