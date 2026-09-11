import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_GATEWAY_DEBUG_DRAFT,
  type GatewayDebugTarget,
  useExecutionStore,
} from './executionStore';

const firstTarget: GatewayDebugTarget = {
  fileId: 'api-1',
  fileName: 'Users API',
  taskType: 'Q',
  method: 'GET',
  path: '/users/detail',
  requestBodyType: 'obj',
  canRun: true,
};

const secondTarget: GatewayDebugTarget = {
  fileId: 'api-2',
  fileName: 'Orders API',
  taskType: 'Q',
  method: 'GET',
  path: '/orders/detail',
  requestBodyType: 'obj',
  canRun: true,
};

function resetExecutionStore() {
  useExecutionStore.setState({
    isRunning: false,
    lastResult: null,
    activeExecutionTargetKey: '',
    lastResultTargetKey: '',
    showOutput: false,
    openTestPanelId: 0,
    directExecuteId: 0,
    debugTarget: null,
    debugDraft: DEFAULT_GATEWAY_DEBUG_DRAFT,
    lastRequestParams: { query: '{}', body: '{}' },
    focusedNodeId: null,
    runTargetNodeId: null,
    responseSchemaApplyRequest: null,
  });
}

describe('executionStore', () => {
  beforeEach(() => {
    resetExecutionStore();
    useExecutionStore.getState().setWorkspaceIdentity({});
  });

  it('retains full request drafts by workspace and file without restoring execution results', () => {
    const firstWorkspace = {};
    const secondWorkspace = {};
    const store = useExecutionStore.getState();
    store.setWorkspaceIdentity(firstWorkspace);
    store.setDebugTarget(firstTarget);
    const body = JSON.stringify({ data: 'x'.repeat(100000) });
    store.setDebugDraft({ body });
    store.setDebugTarget(secondTarget);
    expect(useExecutionStore.getState().debugDraft.body).toBe('{}');
    store.setDebugTarget(firstTarget);
    expect(useExecutionStore.getState().debugDraft.body).toBe(body);
    store.setWorkspaceIdentity(secondWorkspace);
    store.setDebugTarget(firstTarget);
    expect(useExecutionStore.getState().debugDraft.body).toBe('{}');
    store.setWorkspaceIdentity(firstWorkspace);
    store.setDebugTarget(firstTarget);
    expect(useExecutionStore.getState().debugDraft.body).toBe(body);
    expect(useExecutionStore.getState().lastResult).toBeNull();
  });

  it('clears the gateway debug result when switching to another target', () => {
    const store = useExecutionStore.getState();

    store.setDebugTarget(firstTarget);
    useExecutionStore.getState().setExecutionResult(
      {
        status: 200,
        data: { source: 'users' },
        logs: [],
        duration: 12,
      },
      firstTarget,
    );

    expect(useExecutionStore.getState().lastResult?.data).toEqual({ source: 'users' });

    useExecutionStore.getState().setDebugTarget(secondTarget);

    expect(useExecutionStore.getState().lastResult).toBeNull();
    expect(useExecutionStore.getState().isRunning).toBe(false);
  });

  it('ignores delayed gateway results that belong to a previous target', () => {
    const store = useExecutionStore.getState();

    store.setDebugTarget(firstTarget);
    useExecutionStore.getState().startExecution(firstTarget);
    useExecutionStore.getState().setDebugTarget(secondTarget);
    useExecutionStore.getState().setExecutionResult(
      {
        status: 200,
        data: { source: 'users' },
        logs: [],
        duration: 12,
      },
      firstTarget,
    );

    expect(useExecutionStore.getState().debugTarget?.fileId).toBe('api-2');
    expect(useExecutionStore.getState().lastResult).toBeNull();
  });
});
