import { beforeEach, describe, expect, it } from 'vitest';
import { useRuntimeLogStore } from './runtimeLogStore';

function resetRuntimeLogStore() {
  useRuntimeLogStore.setState({
    activeFile: null,
    files: {},
    nextErrorToken: 1,
  });
}

describe('runtimeLogStore', () => {
  beforeEach(() => {
    resetRuntimeLogStore();
  });

  it('按 fileId 隔离记录请求日志', () => {
    const store = useRuntimeLogStore.getState();

    store.recordDebugEvent('page-1', {
      source: 'fetch',
      phase: 'start',
      requestId: 'req-1',
      timestamp: 100,
      request: { method: 'GET', url: '/users' },
    });
    store.recordDebugEvent('page-1', {
      source: 'fetch',
      phase: 'success',
      requestId: 'req-1',
      timestamp: 140,
      duration: 40,
      status: 200,
      request: { method: 'GET', url: '/users' },
      response: { ok: true },
    });

    store.recordDebugEvent('page-2', {
      source: 'fetch',
      phase: 'start',
      requestId: 'req-2',
      timestamp: 200,
      request: { method: 'GET', url: '/orders' },
    });
    store.recordDebugEvent('page-2', {
      source: 'fetch',
      phase: 'error',
      requestId: 'req-2',
      timestamp: 230,
      duration: 30,
      status: 500,
      request: { method: 'GET', url: '/orders' },
      error: 'boom',
    });

    const state = useRuntimeLogStore.getState();
    expect(state.files['page-1']?.entries).toHaveLength(1);
    expect(state.files['page-1']?.entries[0]).toMatchObject({
      requestId: 'req-1',
      phase: 'success',
      status: 200,
      duration: 40,
    });
    expect(state.files['page-1']?.runningCount).toBe(0);

    expect(state.files['page-2']?.entries).toHaveLength(1);
    expect(state.files['page-2']?.entries[0]).toMatchObject({
      requestId: 'req-2',
      phase: 'error',
      status: 500,
    });
    expect(state.files['page-2']?.latestErrorToken).toBe(1);
  });

  it('可把网关执行结果同步为 callGateway 请求日志', () => {
    useRuntimeLogStore.getState().recordGatewayExecutionResult('api-1', {
      status: 200,
      data: { list: [1, 2] },
      duration: 12,
      logs: [
        {
          nodeId: 'start',
          nodeLabel: '开始',
          kind: 'start',
          message: 'GET /demo',
          duration: 1,
          timestamp: 1,
        },
        {
          nodeId: 'end',
          nodeLabel: '返回',
          kind: 'end',
          message: 'done',
          duration: 1,
          timestamp: 2,
        },
      ],
    }, {
      gatewayFileId: 'attendance-approval-query',
      method: 'GET',
      path: '/attendance/approval/list',
    });

    const entry = useRuntimeLogStore.getState().files['api-1']?.entries[0];
    expect(entry).toMatchObject({
      source: 'callGateway',
      phase: 'success',
      status: 200,
      request: {
        gatewayFileId: 'attendance-approval-query',
      },
    });
    expect(entry?.traceLogs).toHaveLength(2);
  });

  it('支持清空单文件日志', () => {
    const store = useRuntimeLogStore.getState();
    store.recordDebugEvent('page-1', {
      source: 'fetch',
      phase: 'start',
      requestId: 'req-1',
      timestamp: 100,
      request: { method: 'GET', url: '/users' },
    });
    expect(useRuntimeLogStore.getState().files['page-1']).toBeDefined();

    store.clearFileLogs('page-1');
    expect(useRuntimeLogStore.getState().files['page-1']).toBeUndefined();
  });
});
