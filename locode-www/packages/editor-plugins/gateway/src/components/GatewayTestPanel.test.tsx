import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GATEWAY_DEBUG_DRAFT,
  GatewayDebugHistoryScopeContext,
  useExecutionStore,
} from '@shenbi/editor-ui';
import { GatewayTestPanel } from './GatewayTestPanel';
import type { GatewayHostAdapter } from '../gateway-host-adapter';
import type { GatewayDocumentSchema } from '../types';

function createDocument(): GatewayDocumentSchema {
  return {
    id: 'api-post',
    name: 'Post API',
    type: 'api-gateway',
    nodes: [],
    edges: [],
    meta: {
      taskType: 'P',
      routeUrl: '/orders',
      requestBodyType: 'obj',
    },
  };
}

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

describe('GatewayTestPanel', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetExecutionStore();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    resetExecutionStore();
  });

  it('账号切换后忽略刚返回的单步调试结果', async () => {
    let current = true;
    let finish!: (value: { sessionId: string; status: string }) => void;
    const startDebugSession = vi.fn(
      () =>
        new Promise<{ sessionId: string; status: string }>((resolve) => {
          finish = resolve;
        }),
    );
    const document = createDocument();
    render(
      <GatewayDebugHistoryScopeContext.Provider
        value={{
          environment: '/api',
          userCode: 'U',
          topUnit: 'tenant',
          applicationId: 'A',
          isCurrent: () => current,
        }}
      >
        <GatewayTestPanel
          document={document}
          fileId={document.id}
          hostAdapter={{
            fileId: document.id,
            fileName: document.name,
            loadDocument: vi.fn(),
            saveDocument: vi.fn(),
            notifyError: vi.fn(),
            startDebugSession,
            sendDebugCommand: vi.fn(),
          }}
          onClose={vi.fn()}
        />
      </GatewayDebugHistoryScopeContext.Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: '单步' }));
    expect(startDebugSession).toHaveBeenCalledTimes(1);
    current = false;
    await act(async () => {
      finish({ sessionId: 'U-session', status: 'paused' });
    });
    expect(useExecutionStore.getState().lastResult).toBeNull();
    expect(screen.getByRole('button', { name: '继续' })).toBeDisabled();
  });

  it('按新的调试草稿构造 HTTP 请求', async () => {
    const executeDocument = vi.fn().mockResolvedValue({
      status: 200,
      data: { ok: true },
      logs: [],
      duration: 10,
    });
    const hostAdapter: GatewayHostAdapter = {
      fileId: 'api-post',
      fileName: 'Post API',
      loadDocument: vi.fn(),
      saveDocument: vi.fn(),
      executeDocument,
      notifyError: vi.fn(),
    };

    render(
      <GatewayTestPanel
        document={createDocument() as any}
        fileId="api-post"
        hostAdapter={hostAdapter}
        onClose={vi.fn()}
      />,
    );

    fireEvent.blur(await screen.findByLabelText('请求体 JSON 键'), {
      target: { value: 'name' },
    });
    fireEvent.change(screen.getByLabelText('请求体 JSON 值'), {
      target: { value: 'demo' },
    });
    fireEvent.click(screen.getByRole('button', { name: '查询参数' }));
    fireEvent.blur(await screen.findByLabelText('查询参数 键'), {
      target: { value: 'pageNo' },
    });
    fireEvent.change(screen.getByLabelText('查询参数 值'), {
      target: { value: '1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /开始运行/ }));

    await waitFor(() => expect(executeDocument).toHaveBeenCalledTimes(1));
    const [request, options] = executeDocument.mock.calls[0]!;
    expect(request).toMatchObject({
      method: 'POST',
      path: '/orders',
      query: { pageNo: '1' },
      params: {},
      body: { name: 'demo' },
      headers: {},
    });
    expect(options).toMatchObject({
      mode: 'debug',
      method: 'POST',
      query: { pageNo: '1' },
      headers: {},
    });
  });

  it('POST 调试可按 FormData 构造请求', async () => {
    const executeDocument = vi.fn().mockResolvedValue({
      status: 200,
      data: { ok: true },
      logs: [],
      duration: 10,
    });
    const hostAdapter: GatewayHostAdapter = {
      fileId: 'api-post',
      fileName: 'Post API',
      loadDocument: vi.fn(),
      saveDocument: vi.fn(),
      executeDocument,
      notifyError: vi.fn(),
    };

    render(
      <GatewayTestPanel
        document={createDocument() as any}
        fileId="api-post"
        hostAdapter={hostAdapter}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '表单数据' }));
    fireEvent.blur(await screen.findByLabelText('表单数据 键'), {
      target: { value: 'name' },
    });
    fireEvent.change(screen.getByLabelText('表单数据 值'), {
      target: { value: 'demo' },
    });
    fireEvent.click(screen.getByRole('button', { name: /开始运行/ }));

    await waitFor(() => expect(executeDocument).toHaveBeenCalledTimes(1));
    const [request, options] = executeDocument.mock.calls[0]!;
    expect(request).toMatchObject({
      method: 'POST',
      bodyMode: 'formData',
      body: { name: 'demo' },
      formData: { name: 'demo' },
    });
    expect(options).toMatchObject({
      bodyMode: 'formData',
      formData: { name: 'demo' },
    });
  });

  it('启动单步调试会话时会传递请求参数和目标断点', async () => {
    const startDebugSession = vi.fn().mockResolvedValue({
      sessionId: 'debug-1',
      status: 'paused',
    });
    const hostAdapter: GatewayHostAdapter = {
      fileId: 'api-post',
      fileName: 'Post API',
      loadDocument: vi.fn(),
      saveDocument: vi.fn(),
      startDebugSession,
      notifyError: vi.fn(),
    };
    useExecutionStore.setState({
      debugDraft: {
        ...DEFAULT_GATEWAY_DEBUG_DRAFT,
        query: '{"pageNo":1}',
        urlParams: '{"tenantId":"t1"}',
        body: '{"name":"demo"}',
        headers: '{"x-token":"abc"}',
        cookies: '{"sid":"cookie-1"}',
      },
      runTargetNodeId: 'data2',
    });

    render(
      <GatewayTestPanel
        document={createDocument() as any}
        fileId="api-post"
        hostAdapter={hostAdapter}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '单步' }));

    await waitFor(() => expect(startDebugSession).toHaveBeenCalledTimes(1));
    const [request, options] = startDebugSession.mock.calls[0]!;
    expect(request).toMatchObject({
      method: 'POST',
      path: '/orders',
      query: { pageNo: '1' },
      params: { tenantId: 't1' },
      body: { name: 'demo' },
      headers: { 'x-token': 'abc' },
    });
    expect(options).toMatchObject({
      mode: 'debug',
      method: 'POST',
      query: { pageNo: '1' },
      params: { tenantId: 't1' },
      headers: { 'x-token': 'abc' },
      cookies: { sid: 'cookie-1' },
      bodyMode: 'json',
      runTargetNodeId: 'data2',
      breakpoints: ['data2'],
    });
  });

  it('调试会话按钮会发送下一步、继续和停止命令', async () => {
    const startDebugSession = vi.fn().mockResolvedValue({
      sessionId: 'debug-1',
      status: 'paused',
    });
    const sendDebugCommand = vi.fn().mockResolvedValue({
      sessionId: 'debug-1',
      status: 'paused',
    });
    const stopDebugSession = vi.fn().mockResolvedValue({
      sessionId: 'debug-1',
      status: 'stopped',
    });
    const hostAdapter: GatewayHostAdapter = {
      fileId: 'api-post',
      fileName: 'Post API',
      loadDocument: vi.fn(),
      saveDocument: vi.fn(),
      startDebugSession,
      sendDebugCommand,
      stopDebugSession,
      notifyError: vi.fn(),
    };

    render(
      <GatewayTestPanel
        document={createDocument() as any}
        fileId="api-post"
        hostAdapter={hostAdapter}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '单步' }));
    await waitFor(() => expect(startDebugSession).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    await waitFor(() =>
      expect(sendDebugCommand).toHaveBeenLastCalledWith('debug-1', { command: 'stepInto' }),
    );

    fireEvent.click(screen.getByRole('button', { name: '继续' }));
    await waitFor(() =>
      expect(sendDebugCommand).toHaveBeenLastCalledWith('debug-1', { command: 'continue' }),
    );

    fireEvent.click(screen.getByRole('button', { name: '停止' }));
    await waitFor(() => expect(stopDebugSession).toHaveBeenCalledWith('debug-1'));
  });
});
